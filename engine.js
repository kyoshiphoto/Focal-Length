/* Background worker: runs the depth model, then the camera move, so the page stays responsive. */
import * as ort from './model/ort.js';
import './lens.js';
import './move.js';
import './match.js';
const Move = globalThis.Move, Lens = globalThis.Lens, Match = globalThis.Match;
let net = null, sc = null;
const angles = new Map(); // other photos of the room, by id
// rgb: the straightened photo, w x h, RGBA; `up` means the bottom row comes first. F: lens frame. g: how much wider than the photo.
function build({ depth, rgb, w, h, F, g, horizon, up }) {
  const S = 518, asp = h / w, flat = new Float32Array(S * S), out = new Uint8Array(w * h), hd = Math.hypot(F.w, F.h) / 2;
  const to = (x, y) => Lens.bend(F, (x - .5) * g * F.w / hd, (.5 - y) * g * F.h / hd);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const p = to((x + .5) / S, (y + .5) / S), u = Math.max(0, Math.min(S - 1.001, p.x * S - .5)), v = Math.max(0, Math.min(S - 1.001, p.y * S - .5)), a = u | 0, b = v | 0, c = u - a, e = v - b, i = b * S + a;
    flat[y * S + x] = (depth[i] * (1 - c) + depth[i + 1] * c) * (1 - e) + (depth[i + S] * (1 - c) + depth[i + S + 1] * c) * e;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!to((x + .5) / w, (y + .5) / h).ok) out[y * w + x] = 1;
  const photo = new Uint8Array(w * h * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) photo[(y * w + x) * 3 + k] = rgb[((up ? h - 1 - y : y) * w + x) * 4 + k];
  const P = Move.planes(flat, S, S, asp), cal = Move.calibrate(P, flat, horizon);
  const n = Move.crisp(Move.resize(Move.flatten(flat, S, S, asp, P), S, S, w, h), photo, w, h, P);
  for (let i = 0; i < n.length; i++) n[i] = out[i] ? -1 : Math.max(1e-3, n[i] + cal.b);
  const sorted = n.filter(v => v > 0).sort(); return { lb: Move.label(n, w, h, P, cal.b), n, photo, w, h, asp, P, b: cal.b, sorted, focal: cal.focal, how: cal.how };
}
const jobs = {
  async init({ model, wasm }) {
    ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = wasm; ort.env.wasm.wasmPaths = { mjs: new URL('./model/ort-loader.js', import.meta.url).href }; ort.env.logLevel = 'error';
    net = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] });
  },
  // px: 518 x 518 RGBA of the whole photo. Returns nearness, up to an unknown constant.
  async depth({ px }) {
    const S = 518, n = S * S, x = new Float32Array(n * 3), a = [.485, .456, .406], b = [.229, .224, .225];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) x[k * n + i] = (px[i * 4 + k] / 255 - a[k]) / b[k];
    const o = await net.run({ [net.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, S, S]) });
    return { depth: Float32Array.from(o[net.outputNames[0]].data) };
  },
  scene(a) { sc = build(a); return { focal: sc.focal, how: sc.how }; },
  // Another photo of the room: its own depth and distinct points.
  angle({ aid, f, ...a }) { const o = build(a); o.f = f || null; o.ft = Match.features(o.photo, o.w, o.h); delete o.sorted; angles.set(aid, o); return {}; },
  // Where that photo was taken from, relative to the main one.
  match({ aid, f, hint }) {
    const o = angles.get(aid); if (!o) return { points: 0 }; sc.ft ||= Match.features(sc.photo, sc.w, sc.h);
    const r = Match.locate({ ...sc, f }, { ...o, f: o.f || o.focal }, hint); o.pose = r.points ? r : null; if (!r.points) return { points: 0 };
    o.near = o.n.map(v => v > 0 ? Math.max(1e-4, v * r.a + r.b) : -1); return { points: r.points, err: r.err, f: r.f, at: r.at, turn: -r.yaw };
  },
  forget({ aid }) { angles.delete(aid); },
  // Where a point of the straightened photo ranks from far (0) to near (100).
  rank({ x, y }) { const v = sc.n[Math.min(sc.h - 1, y * sc.h | 0) * sc.w + Math.min(sc.w - 1, x * sc.w | 0)]; let a = 0; for (const s of sc.sorted) if (s < v) a++; return { rank: Math.round(a / sc.sorted.length * 100) }; },
  map({ ratio, pivot, f, dir, view, size, gen, use = [] }) {
    const { lb, n, photo, w, h, asp, P, b, sorted } = sc, n0 = sorted[Math.min(sorted.length - 1, sorted.length * pivot / 100 | 0)], cam = { f, dir, t: (ratio - 1) / n0 };
    const W0 = view.x1 - view.x0, H0 = view.y1 - view.y0, k = size / Math.max(W0, H0), v = { ...view, w: Math.round(W0 * k), h: Math.round(H0 * k) };
    const pr = Move.project(n, w, h, asp, cam, v, lb);
    let made = 0, real = 0; const others = [];
    if (gen) {
      for (const id of use) { const o = angles.get(id); others.push(o && o.pose ? { photo: o.photo, w: o.w, h: o.h, pr: Move.project(o.near, o.w, o.h, o.asp, cam, v, o.lb, o.pose, n0) } : { photo: o.photo, w: 1, h: 1, pr: { near: new Float32Array(v.w * v.h), map: new Float32Array(0) } }); }
      if (others.length) real = Move.merge(pr, photo, n, w, h, asp, P, b, cam, v, others);
      made = Move.extend(pr, photo, n, w, h, asp, P, b, cam, v, lb, Move.paint(pr, photo, w, h, others)); made += Move.fill(pr, Move.paint(pr, photo, w, h, others), lb);
    }
    const N = v.w * v.h, tint = new Uint8Array(N * 4); for (let i = 0; i < N; i++) { for (let c = 0; c < 3; c++) tint[i * 4 + c] = Math.max(0, Math.min(255, Math.round(pr.tint[i * 3 + c]) + 128)); tint[i * 4 + 3] = pr.made[i] ? 255 : pr.src[i] ? 128 : 0; if (pr.map[i * 2] !== pr.map[i * 2]) pr.map[i * 2] = pr.map[i * 2 + 1] = -9; else if (pr.src[i]) pr.map[i * 2] += pr.src[i] * 10; } // tens of x say which photo
    return { m: { map: pr.map, tint, w: v.w, h: v.h, view, f, zoom: ratio, use: use.map(id => ({ id, f: angles.get(id).pose?.f || 1 })) }, made, real };
  }
};
onmessage = async e => {
  const { id, type, ...a } = e.data;
  try { const r = await jobs[type](a) || {}; postMessage({ id, r }, r.m ? [r.m.map.buffer, r.m.tint.buffer] : []); } catch (x) { postMessage({ id, error: String(x && x.message || x) }); }
};

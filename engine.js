/* Background worker: runs the depth model, then the camera move, so the page stays responsive. */
import * as ort from './model/ort.js';
import './lens.js';
import './move.js';
const Move = globalThis.Move, Lens = globalThis.Lens;
let net = null, sc = null;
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
  // rgb: the straightened photo, w x h, RGBA with the bottom row first. F: lens frame. g: how much wider than the photo.
  scene({ depth, rgb, w, h, F, g, horizon }) {
    const S = 518, asp = h / w, flat = new Float32Array(S * S), out = new Uint8Array(w * h), hd = Math.hypot(F.w, F.h) / 2;
    const to = (x, y) => Lens.bend(F, (x - .5) * g * F.w / hd, (.5 - y) * g * F.h / hd);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const p = to((x + .5) / S, (y + .5) / S), u = Math.max(0, Math.min(S - 1.001, p.x * S - .5)), v = Math.max(0, Math.min(S - 1.001, p.y * S - .5)), a = u | 0, b = v | 0, c = u - a, e = v - b, i = b * S + a;
      flat[y * S + x] = (depth[i] * (1 - c) + depth[i + 1] * c) * (1 - e) + (depth[i + S] * (1 - c) + depth[i + S + 1] * c) * e;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!to((x + .5) / w, (y + .5) / h).ok) out[y * w + x] = 1;
    const photo = new Uint8Array(w * h * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) photo[(y * w + x) * 3 + k] = rgb[((h - 1 - y) * w + x) * 4 + k];
    const P = Move.planes(flat, S, S, asp), cal = Move.calibrate(P, flat, horizon);
    const n = Move.crisp(Move.resize(Move.flatten(flat, S, S, asp, P), S, S, w, h), photo, w, h, P);
    for (let i = 0; i < n.length; i++) n[i] = out[i] ? -1 : Math.max(1e-3, n[i] + cal.b);
    const sorted = n.filter(v => v > 0).sort(); sc = { lb: Move.label(n, w, h, P, cal.b), n, photo, w, h, asp, P, b: cal.b, sorted };
    return { focal: cal.focal, how: cal.how };
  },
  // Where a point of the straightened photo ranks from far (0) to near (100).
  rank({ x, y }) { const v = sc.n[Math.min(sc.h - 1, y * sc.h | 0) * sc.w + Math.min(sc.w - 1, x * sc.w | 0)]; let a = 0; for (const s of sc.sorted) if (s < v) a++; return { rank: Math.round(a / sc.sorted.length * 100) }; },
  map({ ratio, pivot, f, dir, view, size, gen }) {
    const { lb, n, photo, w, h, asp, P, b, sorted } = sc, n0 = sorted[Math.min(sorted.length - 1, sorted.length * pivot / 100 | 0)], cam = { f, dir, t: (ratio - 1) / n0 };
    const W0 = view.x1 - view.x0, H0 = view.y1 - view.y0, k = size / Math.max(W0, H0), v = { ...view, w: Math.round(W0 * k), h: Math.round(H0 * k) };
    const pr = Move.project(n, w, h, asp, cam, v, lb);
    let made = 0; if (gen) { made = Move.extend(pr, photo, n, w, h, asp, P, b, cam, v, lb); made += Move.fill(pr, Move.paint(pr, photo, w, h), lb); }
    const N = v.w * v.h, tint = new Uint8Array(N * 4); for (let i = 0; i < N; i++) { for (let c = 0; c < 3; c++) tint[i * 4 + c] = Math.max(0, Math.min(255, Math.round(pr.tint[i * 3 + c]) + 128)); tint[i * 4 + 3] = pr.made[i] ? 255 : 0; if (pr.map[i * 2] !== pr.map[i * 2]) pr.map[i * 2] = pr.map[i * 2 + 1] = -9; }
    return { m: { map: pr.map, tint, w: v.w, h: v.h, view, f, zoom: ratio }, made };
  }
};
onmessage = async e => {
  const { id, type, ...a } = e.data;
  try { const r = await jobs[type](a) || {}; postMessage({ id, r }, r.m ? [r.m.map.buffer, r.m.tint.buffer] : []); } catch (x) { postMessage({ id, error: String(x && x.message || x) }); }
};

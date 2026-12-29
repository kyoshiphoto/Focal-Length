/* Works out where another photo of the same room was taken from. No page code in here.
   Units follow move.js: photo widths from the centre, y down, nearness n = 1 / distance. */
const Match = (() => {
  const rng = s => () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };

  function blur(a, w, h, s) {
    const r = Math.ceil(s * 2.5), k = []; let t = 0; for (let i = -r; i <= r; i++) { k.push(Math.exp(-i * i / 2 / s / s)); t += k[i + r]; }
    const b = new Float32Array(w * h), o = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let i = -r; i <= r; i++) v += a[y * w + Math.max(0, Math.min(w - 1, x + i))] * k[i + r]; b[y * w + x] = v / t; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let i = -r; i <= r; i++) v += b[Math.max(0, Math.min(h - 1, y + i)) * w + x] * k[i + r]; o[y * w + x] = v / t; }
    return o;
  }
  function shrink(a, w, h, W, H) { const o = new Float32Array(W * H); for (let y = 0; y < H; y++) { const v = Math.min(h - 1.001, Math.max(0, (y + .5) * h / H - .5)), b = v | 0, e = v - b; for (let x = 0; x < W; x++) { const u = Math.min(w - 1.001, Math.max(0, (x + .5) * w / W - .5)), c = u | 0, d = u - c, i = b * w + c; o[y * W + x] = (a[i] * (1 - d) + a[i + 1] * d) * (1 - e) + (a[i + w] * (1 - d) + a[i + w + 1] * d) * e; } } return o; }

  // Distinct points at several sizes, each with a 128-number description of the edges around it.
  function features(rgb, w0, h0, per = 380) {
    let g = new Float32Array(w0 * h0); for (let i = 0; i < g.length; i++) g[i] = Math.sqrt(rgb[i * 3] * .3 + rgb[i * 3 + 1] * .59 + rgb[i * 3 + 2] * .11) * 16;
    const base = blur(g, w0, h0, .8), X = [], Y = [], S = [], D = [];
    for (let l = 0, z = 1; l < 9 && Math.min(w0, h0) / z > 90; l++, z *= 1.26) {
      const w = Math.round(w0 / z), h = Math.round(h0 / z), a = l ? shrink(blur(base, w0, h0, .5 * z), w0, h0, w, h) : base, n = w * h, gx = new Float32Array(n), gy = new Float32Array(n), xx = new Float32Array(n), yy = new Float32Array(n), xy = new Float32Array(n);
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, p = gx[i] = a[i + 1] - a[i - 1], q = gy[i] = a[i + w] - a[i - w]; xx[i] = p * p; yy[i] = q * q; xy[i] = p * q; }
      const A = blur(xx, w, h, 1.6), B = blur(yy, w, h, 1.6), C = blur(xy, w, h, 1.6), R = new Float32Array(n); for (let i = 0; i < n; i++) { const t = A[i] + B[i]; R[i] = (t - Math.sqrt((A[i] - B[i]) ** 2 + 4 * C[i] * C[i])) / 2; }
      // spread points over the picture: the best few in every tile
      const T = 8, cells = Array.from({ length: T * T }, () => []);
      for (let y = 10; y < h - 10; y++) for (let x = 10; x < w - 10; x++) { const i = y * w + x, v = R[i]; if (v < .25 || v < R[i - 1] || v < R[i + 1] || v < R[i - w] || v < R[i + w] || v < R[i - w - 1] || v < R[i - w + 1] || v < R[i + w - 1] || v < R[i + w + 1]) continue; cells[(y * T / h | 0) * T + (x * T / w | 0)].push([v, x, y]); }
      const quota = Math.ceil(per / z ** .7 / (T * T) * 1.6);
      for (const c of cells) for (const [, x, y] of c.sort((p, q) => q[0] - p[0]).slice(0, quota)) {
        const d = new Float32Array(128);
        for (let v = -9; v <= 9; v++) for (let u = -9; u <= 9; u++) {
          const i = (y + v) * w + x + u, m = Math.hypot(gx[i], gy[i]) * Math.exp(-(u * u + v * v) / 90); if (!m) continue;
          const o = (Math.atan2(gy[i], gx[i]) / Math.PI * 4 + 8) % 8, o0 = o | 0, of = o - o0, cx = (u + 9.5) / 19 * 4 - .5, cy = (v + 9.5) / 19 * 4 - .5, x0 = Math.floor(cx), y0 = Math.floor(cy), fx = cx - x0, fy = cy - y0;
          for (let b = 0; b < 2; b++) for (let e = 0; e < 2; e++) { const p = x0 + e, q = y0 + b; if (p < 0 || q < 0 || p > 3 || q > 3) continue; const k = m * (e ? fx : 1 - fx) * (b ? fy : 1 - fy), s = (q * 4 + p) * 8; d[s + o0 % 8] += k * (1 - of); d[s + (o0 + 1) % 8] += k * of; }
        }
        for (let pass = 0; pass < 2; pass++) { let t = 1e-6; for (const v of d) t += v * v; t = Math.sqrt(t); for (let i = 0; i < 128; i++) d[i] = Math.min(pass ? 9 : .2, d[i] / t); }
        X.push((x + .5) / w); Y.push((y + .5) / h); S.push(z); D.push(d);
      }
    }
    return { x: X, y: Y, s: S, d: D };
  }

  function pairs(A, B, ratio = .82) {
    const best = (P, Q) => P.d.map(d => { let a = 9, b = 9, k = -1; for (let j = 0; j < Q.d.length; j++) { const e = Q.d[j]; let s = 0; for (let i = 0; i < 128; i += 8) { const p0 = d[i] - e[i], p1 = d[i + 1] - e[i + 1], p2 = d[i + 2] - e[i + 2], p3 = d[i + 3] - e[i + 3], p4 = d[i + 4] - e[i + 4], p5 = d[i + 5] - e[i + 5], p6 = d[i + 6] - e[i + 6], p7 = d[i + 7] - e[i + 7]; s += p0 * p0 + p1 * p1 + p2 * p2 + p3 * p3 + p4 * p4 + p5 * p5 + p6 * p6 + p7 * p7; if (s > b) break; }
      if (s < a) { if (k < 0 || Math.hypot(Q.x[k] - Q.x[j], Q.y[k] - Q.y[j]) > .012) b = a; a = s; k = j; } else if (s < b && Math.hypot(Q.x[k] - Q.x[j], Q.y[k] - Q.y[j]) > .012) b = s; } return [k, a / b]; });
    const ab = best(A, B), ba = best(B, A), o = [];
    ab.forEach(([j, r], i) => { if (j < 0 || r > ratio * ratio) return; const k = ba[j][0]; if (k >= 0 && Math.hypot(A.x[k] - A.x[i], A.y[k] - A.y[i]) < .01) o.push([i, j]); });
    return o;
  }

  function gauss(M, v) { const n = v.length; for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r; if (Math.abs(M[p][i]) < 1e-12) return null; [M[i], M[p]] = [M[p], M[i]]; [v[i], v[p]] = [v[p], v[i]]; for (let r = i + 1; r < n; r++) { const k = M[r][i] / M[i][i]; if (k) { for (let c = i; c < n; c++) M[r][c] -= k * M[i][c]; v[r] -= k * v[i]; } } } for (let i = n - 1; i >= 0; i--) { for (let c = i + 1; c < n; c++) v[i] -= M[i][c] * v[c]; v[i] /= M[i][i]; } return v; }

  // q: yaw, pitch, roll, tx, ty, tz, log focal, vertical offset
  const pose = q => { const [a, b, c] = q, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c); return { r: [cc * ca - sc * sb * sa, -sc * cb, cc * sa + sc * sb * ca, sc * ca + cc * sb * sa, cc * cb, sc * sa - cc * sb * ca, -cb * sa, sb, cb * ca], t: [q[3], q[4], q[5]], f: Math.exp(q[6]), cy: q[7] }; };
  const see = (o, P) => { const [a, b, c, d, e, f, g, h, i] = o.r, z = g * P[0] + h * P[1] + i * P[2] + o.t[2]; return [o.f * (a * P[0] + b * P[1] + c * P[2] + o.t[0]) / z, o.f * (d * P[0] + e * P[1] + f * P[2] + o.t[1]) / z + o.cy, z]; };

  /* A: main scene {n, w, h, asp, f, ft}, B: other scene {n, w, h, asp, ft, f or null}. Distances come from A.
     hint: roughly how far B is turned to the right of A, in radians, or null.
     Returns the pose of B, its focal length, and how to rescale B's nearness to match A, or null. */
  function locate(A, B, hint = null) {
    const m = pairs(A.ft, B.ft, hint === null ? .82 : .87), P = [], q = [];
    for (const [i, j] of m) { const n = A.n[Math.min(A.h - 1, A.ft.y[i] * A.h | 0) * A.w + Math.min(A.w - 1, A.ft.x[i] * A.w | 0)]; if (n <= 0) continue; P.push([(A.ft.x[i] - .5) / A.f / n, (A.ft.y[i] - .5) * A.asp / A.f / n, 1 / n]); q.push([B.ft.x[j] - .5, (B.ft.y[j] - .5) * B.asp, j]); }
    if (P.length < 14) return { found: P.length };
    const r = rng(99), N = P.length, unit = P.map(p => p[2]).sort((a, b) => a - b)[N >> 1], fs = B.f ? [B.f, B.f * .9, B.f * 1.1] : [.4, .5, .62, .78, .97, 1.2, 1.5];
    const count = (o, lim) => { let c = 0; for (let i = 0; i < N; i++) { const e = see(o, P[i]); if (e[2] > 0 && Math.hypot(e[0] - q[i][0], e[1] - q[i][1]) < lim) c++; } return c; };
    let best = 0, bo = null;
    for (let t = 0; t < 6000; t++) {
      // three points fix a level camera's turn and position once its focal length is given
      const f = fs[t % fs.length], M = Array.from({ length: 5 }, () => [0, 0, 0, 0, 0]), v = [0, 0, 0, 0, 0];
      const row = (e, b) => { for (let i = 0; i < 5; i++) { v[i] += e[i] * b; for (let j = 0; j < 5; j++) M[i][j] += e[i] * e[j]; } };
      for (let k = 0; k < 3; k++) { const i = r() * N | 0, [X, Y, Z] = P[i], [x, y] = q[i]; row([x * Z - f * X, -x * X - f * Z, -f, 0, x], 0); row([y * Z, -y * X, 0, -f, y], f * Y); }
      const s = gauss(M, v); if (!s) continue; const k = Math.hypot(s[0], s[1]); if (k < .75 || k > 1.33) continue; if (hint !== null) { const d = Math.atan2(s[1], s[0]) + hint; if (Math.cos(d) < .7) continue; }
      const o = pose([Math.atan2(s[1], s[0]), 0, 0, s[2] / k, s[3] / k, s[4] / k, Math.log(f), 0]), c = count(o, .016); if (c > best) { best = c; bo = [Math.atan2(s[1], s[0]), 0, 0, s[2] / k, s[3] / k, s[4] / k, Math.log(f), 0]; }
    }
    if (!bo || best < 12) return { found: P.length, best };
    // refine everything together, trusting close matches most
    const f0 = Math.log(B.f || Math.exp(bo[6])), prior = [[1, 0, .06], [2, 0, .03], [6, f0, B.f ? .06 : .6], [7, 0, .05]], step = [1e-5, 1e-5, 1e-5, 1e-5 * unit, 1e-5 * unit, 1e-5 * unit, 1e-5, 1e-5];
    let lim = .02, mu = 1e-3, x = bo;
    const cost = x => { const o = pose(x); let c = 0; for (let i = 0; i < N; i++) { const e = see(o, P[i]), d = e[2] > 0 ? ((e[0] - q[i][0]) ** 2 + (e[1] - q[i][1]) ** 2) / lim / lim : 9; c += d / (1 + d); } for (const [k, a, s] of prior) c += ((x[k] - a) / s) ** 2; return c; };
    for (let it = 0; it < 60; it++) {
      if (it % 10 === 9) lim = Math.max(.0035, lim * .65);
      const M = Array.from({ length: 8 }, () => new Array(8).fill(0)), v = new Array(8).fill(0), o = pose(x), O = step.map((s, k) => { const y = x.slice(); y[k] += s; return pose(y); });
      for (let i = 0; i < N; i++) { const e = see(o, P[i]); if (e[2] <= 0) continue; const a = e[0] - q[i][0], b = e[1] - q[i][1], w = 1 / (1 + (a * a + b * b) / lim / lim) ** 2 / lim / lim, J = O.map((p, k) => { const g = see(p, P[i]); return [(g[0] - e[0]) / step[k], (g[1] - e[1]) / step[k]]; }); for (let c = 0; c < 8; c++) { v[c] -= w * (J[c][0] * a + J[c][1] * b); for (let d = 0; d < 8; d++) M[c][d] += w * (J[c][0] * J[d][0] + J[c][1] * J[d][1]); } }
      for (const [k, a, s] of prior) { M[k][k] += 1 / s / s; v[k] -= (x[k] - a) / s / s; }
      for (let c = 0; c < 8; c++) M[c][c] *= 1 + mu; const d = gauss(M, v); if (!d) break; const y = x.map((a, k) => a + d[k]); if (cost(y) < cost(x)) { x = y; mu = Math.max(1e-7, mu * .4); } else mu = Math.min(1e3, mu * 6);
    }
    const o = pose(x), err = [], zs = [];
    for (let i = 0; i < N; i++) { const e = see(o, P[i]), d = Math.hypot(e[0] - q[i][0], e[1] - q[i][1]); if (e[2] > 0 && d < .012) { err.push(d); const j = q[i][2], n = B.n[Math.min(B.h - 1, B.ft.y[j] * B.h | 0) * B.w + Math.min(B.w - 1, B.ft.x[j] * B.w | 0)]; if (n > 0) zs.push([n, 1 / e[2]]); } }
    if (err.length < 14 || err.length < N * (hint === null ? .2 : .13) || zs.length < 10) return { found: N, best: err.length };
    // B's own nearness, rescaled to A's distances
    let a = 1, b = 0; const W = zs.map(() => 1);
    for (let it = 0; it < 12; it++) { let s = 0, sx = 0, sy = 0, xx = 0, xy = 0; zs.forEach(([p, q2], i) => { const w = W[i] / (q2 * q2); s += w; sx += w * p; sy += w * q2; xx += w * p * p; xy += w * p * q2; }); const D = s * xx - sx * sx; a = (s * xy - sx * sy) / D; b = (sy - a * sx) / s; if (!(a > 0) || D < 1e-9 * s * xx) { a = sy / sx; b = 0; } zs.forEach(([p, q2], i) => { const e = (a * p + b - q2) / q2 / .06; W[i] = 1 / (1 + e * e); }); }
    err.sort((p, q2) => p - q2);
    const u = o.r, at = [0, 1, 2].map(k => -(u[k] * o.t[0] + u[k + 3] * o.t[1] + u[k + 6] * o.t[2]) / unit);
    return { ...o, a, b, at, points: err.length, found: N, err: err[err.length >> 1], yaw: x[0] * 180 / Math.PI, deg: x.slice(1, 3).map(v => v * 180 / Math.PI) };
  }
  return { features, pairs, locate, see };
})();
globalThis.Match = Match;
if (typeof module !== 'undefined') module.exports = Match;

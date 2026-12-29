/* Virtual camera move. Turns a depth map into flat surfaces and objects, moves the camera, and fills what it uncovers.
   No page code in here. Units: x and y are measured in photo widths from the centre, y down. `d` is nearness (1 / distance). */
const Move = (() => {
  // Small repeatable random generator, so a photo gives the same result every time.
  const rng = s => () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };

  function resize(a, w, h, W, H) {
    const o = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      const v = Math.max(0, Math.min(h - 1, (y + .5) * h / H - .5)), y0 = Math.floor(v), y1 = Math.min(h - 1, y0 + 1), b = v - y0;
      for (let x = 0; x < W; x++) {
        const u = Math.max(0, Math.min(w - 1, (x + .5) * w / W - .5)), x0 = Math.floor(u), x1 = Math.min(w - 1, x0 + 1), c = u - x0;
        o[y * W + x] = (a[y0 * w + x0] * (1 - c) + a[y0 * w + x1] * c) * (1 - b) + (a[y1 * w + x0] * (1 - c) + a[y1 * w + x1] * c) * b;
      }
    }
    return o;
  }

  function solve3(m, v) {
    const [a, b, c, d, e, f, g, h, i] = m, D = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    if (Math.abs(D) < 1e-7) return null;
    return [(v[0] * (e * i - f * h) - b * (v[1] * i - f * v[2]) + c * (v[1] * h - e * v[2])) / D,
      (a * (v[1] * i - f * v[2]) - v[0] * (d * i - f * g) + c * (d * v[2] - v[1] * g)) / D,
      (a * (e * v[2] - v[1] * h) - b * (d * v[2] - v[1] * g) + v[0] * (d * h - e * g)) / D];
  }

  // Finds flat surfaces: on a flat surface, nearness is a straight-line function of x and y.
  function planes(depth, w, h, asp, max = 10) {
    const S = 132, R = Math.max(40, Math.round(S * asp)), z = resize(depth, w, h, S, R), n = S * R, r = rng(12345);
    const X = i => (i % S + .5) / S - .5, Y = i => (((i / S | 0) + .5) / R - .5) * asp, lab = new Int8Array(n).fill(-1), out = [];
    const at = (c, i) => c[0] * X(i) + c[1] * Y(i) + c[2];
    const xs = new Float32Array(n), ys = new Float32Array(n); for (let i = 0; i < n; i++) { xs[i] = X(i); ys[i] = Y(i); }
    for (let k = 0; k < max; k++) {
      const free = []; for (let i = 0; i < n; i++) if (lab[i] < 0) free.push(i);
      if (free.length < n * .02) break;
      let best = 0, bc = null;
      for (let t = 0; t < 700; t++) {
        const c = free[r() * free.length | 0], q = 6 + r() * 26 | 0, cx = c % S, cy = c / S | 0;
        const pick = () => Math.max(0, Math.min(R - 1, cy + ((r() * 2 - 1) * q | 0))) * S + Math.max(0, Math.min(S - 1, cx + ((r() * 2 - 1) * q | 0)));
        const a = pick(), b = pick(); if (lab[a] >= 0 || lab[b] >= 0) continue;
        const m = solve3([xs[c], ys[c], 1, xs[a], ys[a], 1, xs[b], ys[b], 1], [z[c], z[a], z[b]]); if (!m) continue;
        let s = 0; for (let j = t & 1; j < free.length; j += 2) { const i = free[j]; if (Math.abs(m[0] * xs[i] + m[1] * ys[i] + m[2] - z[i]) < .02 * z[i] + .01) s += 2; }
        if (s > best) { best = s; bc = m; }
      }
      if (best < n * .012 || !bc) break;
      let ins = [];
      for (let p = 0; p < 3; p++) {
        ins = free.filter(i => Math.abs(at(bc, i) - z[i]) < .025 * z[i] + .012); if (ins.length < 10) break;
        const m = new Float64Array(9), v = [0, 0, 0];
        for (const i of ins) { const e = [xs[i], ys[i], 1]; for (let a = 0; a < 3; a++) { v[a] += e[a] * z[i]; for (let b = 0; b < 3; b++) m[a * 3 + b] += e[a] * e[b]; } }
        bc = solve3(m, v) || bc;
      }
      // keep only the largest connected piece
      const on = new Uint8Array(n), seen = new Uint8Array(n); for (const i of ins) on[i] = 1;
      let big = [];
      for (const s of ins) if (!seen[s]) {
        const q = [s]; seen[s] = 1;
        for (let a = 0; a < q.length; a++) { const i = q[a], x = i % S, y = i / S | 0; for (const [e, f] of [[-1, 0], [1, 0], [0, -1], [0, 1], [2, 0], [-2, 0], [0, 2], [0, -2]]) { const u = x + e, t = y + f, j = t * S + u; if (u >= 0 && u < S && t >= 0 && t < R && on[j] && !seen[j]) { seen[j] = 1; q.push(j); } } }
        if (q.length > big.length) big = q;
      }
      for (const i of big) lab[i] = k;
      let my = 0; for (const i of big) my += ys[i];
      out.push({ c: bc, area: big.length / n, y: my / big.length });
    }
    // Pieces of one surface share a group. A room surface is one that nothing lies behind.
    out.forEach((p, k) => {
      const mine = []; for (let i = 0; i < n; i += 3) if (lab[i] === k) mine.push(i);
      p.group = k; for (let j = 0; j < k; j++) if (mine.length && mine.filter(i => Math.abs(at(out[j].c, i) - z[i]) < .06 * z[i] + .02).length > .8 * mine.length) { p.group = out[j].group; break; }
      let behind = 0; for (let i = 0; i < n; i++) if (z[i] < at(p.c, i) * .93 - .03) behind++; p.room = behind < n * .04;
    });
    return { list: out, lab, w: S, h: R, asp };
  }

  // Works out the constant missing from the depth map (and the focal length, in photo widths) by squaring up the room.
  function calibrate(P, depth, horizon = 0) {
    const L = P.list, flat = L.filter(p => Math.abs(p.c[0]) < .15 * Math.abs(p.c[1]) && Math.abs(p.c[1]) > 4);
    const top = a => a.sort((p, q) => q.area - p.area)[0], floor = top(flat.filter(p => p.c[1] > 0 && p.y > horizon + .05)), ceil = top(flat.filter(p => p.c[1] < 0 && p.y < horizon - .05));
    let b = null, yh = horizon, how = 'guess';
    if (floor && ceil && floor.area > .03 && ceil.area > .02) { const y = (ceil.c[2] - floor.c[2]) / (floor.c[1] - ceil.c[1]); if (Math.abs(y - horizon) < .12) { yh = y; how = 'room'; } }
    if (floor && floor.area > .02) { b = -(floor.c[1] * yh + floor.c[2]); if (how === 'guess') how = 'floor'; }
    else if (ceil) { b = -(ceil.c[1] * yh + ceil.c[2]); how = 'ceiling'; }
    const s = Float32Array.from(depth).sort(), lo = s[s.length * .01 | 0], mid = s[s.length >> 1];
    if (b === null || b + lo < .04 * mid) { b = Math.max(.35 * mid - lo, 0); how = 'guess'; }
    // Two walls that meet at a right angle give the focal length.
    const walls = L.filter(p => Math.abs(p.c[1]) < .15 * Math.abs(p.c[0]) && p.area > .02); let fe = null, bw = 0;
    if (how === 'room') for (const p of walls) for (const q of walls) if (p.c[0] > 0 && q.c[0] < 0) {
      const v = Math.sqrt((p.c[2] + b) * (q.c[2] + b) / -(p.c[0] * q.c[0])); if (v > .25 && v < 3 && p.area * q.area > bw) { bw = p.area * q.area; fe = v; }
    }
    return { b, how, focal: fe };
  }

  // Pulls surfaces truly flat, so straight edges stay straight after the move.
  function flatten(depth, w, h, asp, P) {
    const o = Float32Array.from(depth);
    P.list.forEach(({ c }, k) => {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const u = x * P.w / w | 0, v = y * P.h / h | 0; let on = false;
        for (let b = -2; b < 3 && !on; b++) for (let a = -2; a < 3; a++) { const s = u + a, t = v + b; if (s >= 0 && t >= 0 && s < P.w && t < P.h && P.lab[t * P.w + s] === k) { on = true; break; } }
        if (!on) continue;
        const i = y * w + x, p = c[0] * ((x + .5) / w - .5) + c[1] * ((y + .5) / h - .5) * asp + c[2], r = o[i] - p, t = Math.max(0, Math.min(1, (Math.abs(r) / o[i] - .03) / .05));
        o[i] = p + r * t * t * (3 - 2 * t);
      }
    });
    return o;
  }

  // Makes object outlines crisp: each blurry pixel joins the near or far side, whichever its colour matches.
  function crisp(d, rgb, w, h, P) {
    const flat = (x, y) => { if (!P) return false; const u = (x + .5) * P.w / w | 0, v = (y + .5) * P.h / h | 0, k = P.lab[v * P.w + u]; if (k < 0) return false; const c = P.list[k].c, i = y * w + x; return Math.abs(c[0] * ((x + .5) / w - .5) + c[1] * ((y + .5) / h - .5) * P.asp + c[2] - d[i]) < .025 * d[i]; };
    const run = (src, R) => {
      const mn = new Float32Array(w * h), mx = new Float32Array(w * h), t1 = new Float32Array(w * h), t2 = new Float32Array(w * h), o = Float32Array.from(src);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let a = 1e9, b = 0; for (let k = Math.max(0, x - R); k <= Math.min(w - 1, x + R); k++) { const v = src[y * w + k]; if (v < a) a = v; if (v > b) b = v; } t1[y * w + x] = a; t2[y * w + x] = b; }
      for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) { let a = 1e9, b = 0; for (let k = Math.max(0, y - R); k <= Math.min(h - 1, y + R); k++) { const v = t1[k * w + x], u = t2[k * w + x]; if (v < a) a = v; if (u > b) b = u; } mn[y * w + x] = a; mx[y * w + x] = b; }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, lo = mn[i], hi = mx[i], g = hi - lo; if (g < .14 * hi || flat(x, y)) continue;
        const mid = (lo + hi) / 2, N = [0, 0, 0, 0, 0], F = [0, 0, 0, 0, 0]; let between = 0, all = 0;
        for (let q = Math.max(0, y - R); q <= Math.min(h - 1, y + R); q++) for (let p = Math.max(0, x - R); p <= Math.min(w - 1, x + R); p++) {
          const j = q * w + p, v = src[j], A = v > mid + .22 * g ? N : v < mid - .22 * g ? F : null; all++; if (!A) { between++; continue; }
          const k = 1 / (1 + (p - x) ** 2 + (q - y) ** 2); A[0] += rgb[j * 3] * k; A[1] += rgb[j * 3 + 1] * k; A[2] += rgb[j * 3 + 2] * k; A[3] += v * k; A[4] += k;
        }
        if (!N[4] || !F[4] || between > .34 * all) continue; // a steady slope is a surface, not an outline
        const D = A => Math.hypot(rgb[i * 3] - A[0] / A[4], rgb[i * 3 + 1] - A[1] / A[4], rgb[i * 3 + 2] - A[2] / A[4]), a = D(N), c = D(F);
        o[i] = (a - c) / (a + c + 14) + .75 * (mid - src[i]) / (g / 2) < .08 ? N[3] / N[4] : F[3] / F[4];
      }
      return o;
    };
    const R = Math.max(2, Math.round(w / 220));
    let o = run(run(d, R), Math.max(2, R - 1));
    // Even out ragged outlines: each pixel near one takes the middle value of its neighbours.
    for (let pass = 0; pass < 3; pass++) { const q = Float32Array.from(o), v = new Float32Array(9); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (Math.max(Math.abs(q[i - 1] - q[i + 1]), Math.abs(q[i - w] - q[i + w]), Math.abs(q[i] - q[i + 1]), Math.abs(q[i] - q[i + w])) < .05 * q[i]) continue; let k = 0; for (let b = -w; b <= w; b += w) for (let a = -1; a < 2; a++) v[k++] = q[i + b + a]; o[i] = v.sort()[4]; } }
    return o;
  }

  // Surface of every photo pixel, checked against its real depth, and the thin rim of background that touches a nearer object.
  function label(n, w, h, P, b) {
    const full = new Int8Array(w * h).fill(-1), rim = new Uint8Array(w * h), near = []; for (let v = -2; v < 3; v++) for (let u = -2; u < 3; u++) near.push([u, v]); near.sort((p, q) => Math.hypot(...p) - Math.hypot(...q));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (n[i] <= 0) continue; const X = (x + .5) / w - .5, Y = ((y + .5) / h - .5) * P.asp, U = (x + .5) * P.w / w | 0, V = (y + .5) * P.h / h | 0;
      for (const [u, v] of near) { const a = U + u, c = V + v; if (a < 0 || c < 0 || a >= P.w || c >= P.h) continue; const l = P.lab[c * P.w + a]; if (l < 0) continue; const q = P.list[l].c; if (Math.abs(q[0] * X + q[1] * Y + q[2] + b - n[i]) < .03 * n[i]) { full[i] = l; break; } }
      for (const [u, v] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-1, -1], [1, 1], [1, -1], [-1, 1], [-1, 0], [1, 0], [0, 1], [0, -1]]) { const a = x + u, c = y + v; if (a >= 0 && c >= 0 && a < w && c < h && n[c * w + a] > 1.12 * n[i]) { rim[i] = 1; break; } }
    }
    return { full, rim, w, h };
  }

  /* Draws the scene from the new position. n: nearness including the calibration constant, w x h over the photo.
     cam: {f: photo focal, t: distance moved back, dir: [x,y,z] unit direction}. view: {x0,y0,x1,y1,w,h} window in new-camera
     coordinates, in photo widths at the photo's focal length. Returns, per window pixel, where to look in the photo. */
  function project(n, w, h, asp, cam, view, lb, pose, n0 = 1) {
    const { w: W, h: H } = view, map = new Float32Array(W * H * 2).fill(NaN), near = new Float32Array(W * H), U = new Float32Array(w * h), V = new Float32Array(w * h), Q = new Float32Array(w * h);
    const kx = W / (view.x1 - view.x0), ky = H / (view.y1 - view.y0), [tx, ty, tz] = cam.dir.map(v => v * cam.t);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, px = (x + .5) / w - .5, py = ((y + .5) / h - .5) * asp;
      if (pose) { // another photo: bring its point into the main photo's space first
        if (n[i] <= 0) { Q[i] = -1; continue; }
        const d = 1 / n[i], a = px / pose.f * d - pose.t[0], b = (py - pose.cy) / pose.f * d - pose.t[1], c = d - pose.t[2], q = pose.r, Z = q[2] * a + q[5] * b + q[8] * c + tz; if (Z * n0 < .02) { Q[i] = -1; continue; }
        U[i] = (cam.f * (q[0] * a + q[3] * b + q[6] * c + tx) / Z - view.x0) * kx - .5; V[i] = (cam.f * (q[1] * a + q[4] * b + q[7] * c - ty) / Z - view.y0) * ky - .5; Q[i] = 1 / Z; continue;
      }
      const k = 1 + tz * n[i];
      if (k < .03 || n[i] <= 0) { Q[i] = -1; continue; }
      U[i] = ((px + cam.f * tx * n[i]) / k - view.x0) * kx - .5; V[i] = ((py - cam.f * ty * n[i]) / k - view.y0) * ky - .5; Q[i] = n[i] / k;
    }
    const tri = (a, b, c) => {
      const x0 = U[a], y0 = V[a], x1 = U[b], y1 = V[b], x2 = U[c], y2 = V[c], A = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (A < 1e-7) return; // seen from behind
      const X0 = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - .001)), X1 = Math.min(W - 1, Math.floor(Math.max(x0, x1, x2) + .001)), Y0 = Math.max(0, Math.ceil(Math.min(y0, y1, y2) - .001)), Y1 = Math.min(H - 1, Math.floor(Math.max(y0, y1, y2) + .001));
      for (let Y = Y0; Y <= Y1; Y++) for (let X = X0; X <= X1; X++) {
        const p = ((X - x0) * (y2 - y0) - (x2 - x0) * (Y - y0)) / A, q = ((x1 - x0) * (Y - y0) - (X - x0) * (y1 - y0)) / A, r = 1 - p - q;
        if (p < -.002 || q < -.002 || r < -.002) continue;
        const z = Q[a] * r + Q[b] * p + Q[c] * q, i = Y * W + X; if (z <= near[i]) continue;
        near[i] = z; map[i * 2] = ((a % w) * r + (b % w) * p + (c % w) * q + .5) / w; map[i * 2 + 1] = ((a / w | 0) * r + (b / w | 0) * p + (c / w | 0) * q + .5) / h;
      }
    };
    const cut = 60 / w;
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
      const a = y * w + x, b = a + 1, c = a + w, d = c + 1, hi = Math.max(n[a], n[b], n[c], n[d]);
      if (hi - Math.min(n[a], n[b], n[c], n[d]) > cut * hi || ((cam.t || pose) && lb && (lb.rim[a] || lb.rim[b] || lb.rim[c] || lb.rim[d])) || Q[a] < 0 || Q[b] < 0 || Q[c] < 0 || Q[d] < 0) continue;
      tri(a, b, c); tri(b, d, c);
    }
    // One-pixel cracks and lone specks are noise, not gaps.
    const ok = i => map[i * 2] === map[i * 2];
    for (let pass = 0; pass < 2; pass++) for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x; let c = 0, s = -1; for (const j of [i - 1, i + 1, i - W, i + W, i - W - 1, i - W + 1, i + W - 1, i + W + 1]) if (ok(j)) { c++; if (s < 0 || near[j] < near[s]) s = j; }
      if (!ok(i) && c >= 6) { map[i * 2] = map[s * 2]; map[i * 2 + 1] = map[s * 2 + 1]; near[i] = near[s]; }
      else if (ok(i) && c <= 2) { map[i * 2] = NaN; near[i] = 0; }
    }
    return { map, near, tint: new Float32Array(W * H * 3), made: new Uint8Array(W * H), src: new Uint8Array(W * H), lab: new Int8Array(W * H).fill(-1), w: W, h: H };
  }

  /* Fills gaps with real pixels from other photos of the room. helpers: [{pr, photo, w, h}], best first, each already
     projected into the same window. Only takes what the main photo could not see. Returns the share of the picture filled. */
  function merge(pr, photo, n, w, h, asp, P, b, cam, view, helpers) {
    const { map, near, tint, src, lab, w: W, h: H } = pr, N = W * H, T = [cam.dir[0] * cam.t, -cam.dir[1] * cam.t, cam.dir[2] * cam.t], f = cam.f, ok = i => map[i * 2] === map[i * 2];
    const gap = new Uint8Array(N); for (let i = 0; i < N; i++) gap[i] = ok(i) ? 0 : 1;
    const px = (a, aw, ah, m, i) => (Math.max(0, Math.min(ah - 1, m[i * 2 + 1] * ah | 0)) * aw + Math.max(0, Math.min(aw - 1, m[i * 2] * aw | 0))) * 3;
    let total = 0;
    helpers.forEach((o, k) => {
      const q = o.pr, C = 24, cw = Math.ceil(W / C), ch = Math.ceil(H / C), sum = new Float32Array(cw * ch * 4), all = [0, 0, 0, 0];
      // Light and colour: compare the two photos wherever both show the same surface, tile by tile.
      for (let i = 0; i < N; i += 2) if (!gap[i] && q.near[i] > 0 && Math.abs(q.near[i] / near[i] - 1) < .1) { const a = px(photo, w, h, map, i), c = px(o.photo, o.w, o.h, q.map, i), j = ((i / W | 0) / C | 0) * cw + ((i % W) / C | 0), d = [photo[a] - o.photo[c], photo[a + 1] - o.photo[c + 1], photo[a + 2] - o.photo[c + 2]], g = 1 / (1 + (Math.hypot(...d) / 60) ** 2); for (let e = 0; e < 3; e++) { sum[j * 4 + e] += d[e] * g; all[e] += d[e] * g; } sum[j * 4 + 3] += g; all[3] += g; }
      const mean = all[3] ? all.map(v => v / all[3]) : [0, 0, 0], off = new Float32Array(cw * ch * 3);
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { let t = 25, c = mean.slice(0, 3).map(v => v * 25); for (let v = -7; v <= 7; v++) for (let u = -7; u <= 7; u++) { const X = x + u, Y = y + v; if (X < 0 || Y < 0 || X >= cw || Y >= ch) continue; const j = (Y * cw + X) * 4, e = 1 / (1 + (u * u + v * v) ** 1.3); t += sum[j + 3] * e; for (let z = 0; z < 3; z++) c[z] += sum[j + z] * e; } for (let z = 0; z < 3; z++) off[(y * cw + x) * 3 + z] = c[z] / t; }
      const take = new Uint8Array(N);
      for (let i = 0; i < N; i++) if (gap[i] && !src[i] && q.near[i] > 0) {
        // Where would this point be in the main photo? Skip it if the main photo shows that very surface, or something behind it.
        const x = view.x0 + (i % W + .5) / W * (view.x1 - view.x0), y = view.y0 + ((i / W | 0) + .5) / H * (view.y1 - view.y0), d = 1 / q.near[i], X = x / f * d - T[0], Y = y / f * d - T[1], Z = d - T[2]; let good = 1;
        if (Z > 0) { const u = f * X / Z + .5, v = f * Y / Z / asp + .5; if (u > .002 && v > .002 && u < .998 && v < .998) { const m = n[(v * h | 0) * w + (u * w | 0)]; if (m > 0 && 1 / Z > m * .93) good = 0; } }
        take[i] = good;
      }
      // keep solid areas, drop specks
      const seen = new Uint8Array(N); for (let s = 0; s < N; s++) if (take[s] && !seen[s]) { const a = [s]; seen[s] = 1; for (let e = 0; e < a.length; e++) { const i = a[e], x = i % W; for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < N && take[j] && !seen[j]) { seen[j] = 1; a.push(j); } } if (a.length < 60) for (const i of a) take[i] = 0; }
      for (let i = 0; i < N; i++) if (take[i]) {
        src[i] = k + 1; map[i * 2] = q.map[i * 2]; map[i * 2 + 1] = q.map[i * 2 + 1]; near[i] = q.near[i]; total++;
        const gx = Math.max(0, Math.min(cw - 1.001, (i % W) / C - .5)), gy = Math.max(0, Math.min(ch - 1.001, (i / W | 0) / C - .5)), a = gx | 0, c = gy | 0, e = gx - a, g = gy - c, a1 = Math.min(cw - 1, a + 1), c1 = Math.min(ch - 1, c + 1);
        for (let z = 0; z < 3; z++) tint[i * 3 + z] = Math.max(-80, Math.min(80, (off[(c * cw + a) * 3 + z] * (1 - e) + off[(c * cw + a1) * 3 + z] * e) * (1 - g) + (off[(c1 * cw + a) * 3 + z] * (1 - e) + off[(c1 * cw + a1) * 3 + z] * e) * g));
        const x = view.x0 + (i % W + .5) / W * (view.x1 - view.x0), y = view.y0 + ((i / W | 0) + .5) / H * (view.y1 - view.y0), d = 1 / near[i], X = x / f * d - T[0], Y = y / f * d - T[1], Z = d - T[2];
        if (Z > 0) { let best = .04; P.list.forEach((p, l) => { const e = Math.abs((p.c[0] * f * X / Z + p.c[1] * f * Y / Z + p.c[2] + b) * Z - 1); if (e < best) { best = e; lab[i] = l; } }); }
      }
    });
    return total / N;
  }

  /* Extends floors, walls and ceilings into the gaps by sliding a copy along the surface itself, so boards and joints
     keep their perspective. photo: rgb on the same w x h grid as n. b: calibration constant. */
  function extend(pr, photo, n, w, h, asp, P, b, cam, view, lb, now, size = 420) {
    const { map, near, tint, made, w: MW, h: MH } = pr, k = Math.max(1, Math.max(MW, MH) / size), W = Math.round(MW / k), H = Math.round(MH / k), N = W * H, r = rng(4242), f = cam.f, L = P.list;
    const T = [cam.dir[0] * cam.t, -cam.dir[1] * cam.t, cam.dir[2] * cam.t], nrm = L.map(p => [p.c[0] * f, p.c[1] * f, p.c[2] + b]), far = nrm.map(q => 1 + q[0] * T[0] + q[1] * T[1] + q[2] * T[2]);
    const good = i => map[i * 2] === map[i * 2], big = (x, y) => Math.min(MH - 1, (y + .5) * k | 0) * MW + Math.min(MW - 1, (x + .5) * k | 0);
    // point on surface q seen at window position (u, v), both 0..1, in photo-camera space, or null
    const hit = (q, u, v) => { const x = (view.x0 + u * (view.x1 - view.x0)) / f, y = (view.y0 + v * (view.y1 - view.y0)) / f, m = nrm[q], e = m[0] * x + m[1] * y + m[2]; if (e * far[q] <= 1e-6) return null; const d = far[q] / e; return [x * d - T[0], y * d - T[1], d - T[2]]; };
    const labAt = (x, y) => lb.full[Math.max(0, Math.min(h - 1, y * h | 0)) * w + Math.max(0, Math.min(w - 1, x * w | 0))];
    const pure = new Uint8Array(P.w * P.h); // away from the outlines of objects
    for (let y = 0; y < P.h; y++) for (let x = 0; x < P.w; x++) { const l = P.lab[y * P.w + x]; if (l < 0) continue; let o = 1; for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = x + a, v = y + c; if (u >= 0 && v >= 0 && u < P.w && v < P.h && (P.lab[v * P.w + u] < 0 || L[P.lab[v * P.w + u]].group !== L[l].group)) o = 0; } pure[y * P.w + x] = o; }
    // marks, feet and shadows that stand out from their surface are not worth copying
    const B = 16, bw = Math.ceil(w / B), bh = Math.ceil(h / B), mean = new Float32Array(bw * bh), cnt = new Float32Array(bw * bh), lum = i => (photo[i * 3] + photo[i * 3 + 1] + photo[i * 3 + 2]) / 3;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const j = (y / B | 0) * bw + (x / B | 0); mean[j] += lum(y * w + x); cnt[j]++; }
    for (let j = 0; j < mean.length; j++) mean[j] /= cnt[j];
    const wide = resize(mean, bw, bh, w, h), odd = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (lum(i) < wide[i] * .72 - 6) for (let b = -3; b < 4; b++) for (let a = -3; a < 4; a++) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < w && Y < h) odd[Y * w + X] = 1; } }
    // photo position of a point, if the photo really shows surface group g there
    const see = (p, g) => { if (p[2] < 1e-4) return null; const x = f * p[0] / p[2] + .5, y = f * p[1] / p[2] / asp + .5; if (x < .003 || y < .003 || x > .997 || y > .997) return null; const i = (y * h | 0) * w + (x * w | 0); if (odd[i] || Math.abs(n[i] * p[2] - 1) > .035 || !pure[Math.min(P.h - 1, y * P.h | 0) * P.w + Math.min(P.w - 1, x * P.w | 0)]) return null; const l = labAt(x, y); return l >= 0 && L[l].group === g ? [x, y, i] : null; };
    const gap = new Uint8Array(N), lab = new Int8Array(N).fill(-1);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = big(x, y); if (!good(i)) gap[y * W + x] = 1; else lab[y * W + x] = pr.src[i] ? pr.lab[i] : labAt(map[i * 2], map[i * 2 + 1]); }
    const want = new Int8Array(N).fill(-1), dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; if (!gap[i]) continue; let win = 9e9, wl = -1; const seen = [], met = [];
      for (const [dx, dy] of dirs) for (let u = x, v = y, t = 0; u >= 0 && v >= 0 && u < W && v < H; u += dx, v += dy, t++) { const j = v * W + u; if (gap[j]) continue; const c = near[big(u, v)]; let l = lab[j]; for (let e = 1; e < 9 && l < 0; e++) { const a = u + dx * e, z = v + dy * e, q = z * W + a; if (a < 0 || z < 0 || a >= W || z >= H || gap[q]) break; if (Math.abs(near[big(a, z)] / c - 1) < .15) l = lab[q]; } if (l >= 0) seen.push(l); met.push([c, t, l]); break; }
      const lim = 1.3 * Math.min(...met.map(a => a[0])); for (const [c, t, l] of met) if (c <= lim && t < win) { win = t; wl = l; } // the closest surface that is behind the object
      if (wl >= 0 && L[wl].room) { let top = 0; for (const l of seen) if (L[l].room) { const p = hit(l, (x + .5) / W, (y + .5) / H); if (p) { const z = 1 / (p[2] + T[2]); if (z > top) { top = z; wl = l; } } } }
      want[i] = wl;
    }
    // each connected gap on one surface gets the slide that joins best
    const done = new Uint8Array(N), region = new Int16Array(N).fill(-1), slides = [];
    for (let s = 0; s < N; s++) if (gap[s] && want[s] >= 0 && !done[s]) {
      const q = want[s], g = L[q].group, area = [s]; done[s] = 1; const ring = [];
      for (let a = 0; a < area.length; a++) { const i = area[a], x = i % W, y = i / W | 0; for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) { const X = x + u, Y = y + v, j = Y * W + X; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; if (gap[j]) { if (!done[j] && want[j] >= 0 && L[want[j]].group === g) { done[j] = 1; area.push(j); } } } }
      if (area.length < 40) continue;
      const mark = new Set(); for (const i of area) for (let v = -5; v <= 5; v++) for (let u = -5; u <= 5; u++) { const X = i % W + u, Y = (i / W | 0) + v, j = Y * W + X; if (X >= 0 && Y >= 0 && X < W && Y < H && !gap[j] && lab[j] >= 0 && L[lab[j]].group === g && !mark.has(j)) { mark.add(j); const p = hit(q, (X + .5) / W, (Y + .5) / H); if (p) ring.push([j, p]); } }
      if (ring.length < 12) continue;
      const col = j => big(j % W, j / W | 0) * 3;
      let left = area.map(i => [i, hit(q, (i % W + .5) / W, ((i / W | 0) + .5) / H)]).filter(a => a[1]);
      for (let round = 0; round < 8 && left.length > Math.max(12, area.length * .008); round++) {
        const some = Array.from({ length: Math.min(160, left.length) }, () => left[r() * left.length | 0]), rs = Array.from({ length: Math.min(140, ring.length) }, () => ring[r() * ring.length | 0]);
        let best = 1e9, bs = null; const mv = (p, t) => [p[0] + t[0], p[1] + t[1], p[2] + t[2]];
        const test = t => {
          let c = 0, zoom = 0; for (const [, p] of some) { const e = mv(p, t); if (see(e, g)) { c++; zoom += Math.max(0, Math.log(e[2] / (p[2] + T[2])) - .1); } } if (c < 12) return; c /= some.length; zoom /= c * some.length;
          let D = 0, m = 0, e1 = [0, 0, 0]; const ds = []; for (const [j, p] of rs) { const e = see(mv(p, t), g); if (!e) continue; const a = col(j), z = e[2] * 3; const d = [now[a] - photo[z], now[a + 1] - photo[z + 1], now[a + 2] - photo[z + 2]]; ds.push(d); m++; for (let o = 0; o < 3; o++) e1[o] += d[o]; }
          if (m < rs.length * .25 || m < 8) return; for (const d of ds) D += Math.abs(d[0] - e1[0] / m) + Math.abs(d[1] - e1[1] / m) + Math.abs(d[2] - e1[2] / m); D /= m;
          const s = D + .35 * (Math.abs(e1[0]) + Math.abs(e1[1]) + Math.abs(e1[2])) / m + 90 * (1 - c) + 45 * zoom; if (s < best) { best = s; bs = t; }
        };
        for (let a = 0; a < 500; a++) { const p = some[r() * some.length | 0][1], x = r() * w | 0, y = r() * h | 0, l = labAt(x / w, y / h); if (l < 0 || L[l].group !== g) continue; const m = nrm[q], X = ((x + .5) / w - .5) / f, Y = ((y + .5) / h - .5) * asp / f, e = m[0] * X + m[1] * Y + m[2]; if (e < 1e-6) continue; test([X / e - p[0], Y / e - p[1], 1 / e - p[2]]); }
        if (!bs) break;
        for (let a = 0; a < 200; a++) { const m = nrm[q], z = left[0][1][2] * .08 * Math.pow(.98, a), d = [0, 0, 0].map(() => (r() * 2 - 1) * z), e = (d[0] * m[0] + d[1] * m[1] + d[2] * m[2]) / (m[0] ** 2 + m[1] ** 2 + m[2] ** 2); test(bs.map((v, o) => v + d[o] - m[o] * e)); }
        const id = slides.length, joins = []; for (const [j, p] of ring) { const e = see(mv(p, bs), g); if (e && joins.length < 400 && r() < 400 / ring.length) { const a = col(j), z = e[2] * 3; joins.push([j % W, j / W | 0, now[a] - photo[z], now[a + 1] - photo[z + 1], now[a + 2] - photo[z + 2]]); } }
        if (joins.length > 5) { const md = [2, 3, 4].map(o => joins.map(v => v[o]).sort((a, b) => a - b)[joins.length >> 1]), same = joins.filter(v => Math.hypot(v[2] - md[0], v[3] - md[1], v[4] - md[2]) < 38); if (same.length > 3) joins.splice(0, joins.length, ...same); if (Math.hypot(...md) > 42) for (const v of joins) v[2] = v[3] = v[4] = 0; } // ignore a rug or shadow at the join
        slides.push({ q, g, t: bs, joins }); const rest = []; for (const a of left) if (see(mv(a[1], bs), g)) region[a[0]] = id; else rest.push(a); if (rest.length === left.length) break; left = rest;
      }
    }
    // colour change that hides the join, spread from the edges inward
    const add = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) if (region[i] >= 0) { const J = slides[region[i]].joins; let W0 = 1e-6, c = [0, 0, 0]; for (const [x, y, a, b2, c2] of J) { const e = 1 / (4 + (x - i % W) ** 2 + (y - (i / W | 0)) ** 2) ** 1.25; W0 += e; c[0] += a * e; c[1] += b2 * e; c[2] += c2 * e; } for (let o = 0; o < 3; o++) add[i * 3 + o] = Math.max(-45, Math.min(45, c[o] / W0)); }
    let count = 0;
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      const i = y * MW + x; if (good(i)) continue; const j = Math.min(H - 1, y / k | 0) * W + Math.min(W - 1, x / k | 0); let id = region[j]; if (id < 0) for (const o of [-1, 1, -W, W]) if (region[j + o] >= 0) id = region[j + o]; if (id < 0) continue;
      const S = slides[id], p = hit(S.q, (x + .5) / MW, (y + .5) / MH); if (!p) continue; const e = see([p[0] + S.t[0], p[1] + S.t[1], p[2] + S.t[2]], S.g); if (!e) continue;
      made[i] = 1; count++; map[i * 2] = f * (p[0] + S.t[0]) / (p[2] + S.t[2]) + .5; map[i * 2 + 1] = f * (p[1] + S.t[1]) / (p[2] + S.t[2]) / asp + .5; near[i] = 1 / (p[2] + T[2]); for (let o = 0; o < 3; o++) tint[i * 3 + o] = add[j * 3 + o];
    }
    return count / (MW * MH);
  }

  /* Fills gaps with matching pieces of the same picture (PatchMatch), taking only from surfaces at or behind the gap.
     Works small, then returns positions, so the final picture uses full-detail pixels. rgb: colours of the projected view. */
  function fill(pr, rgb, lb, size = 560) {
    const { map, near, tint, made, w, h } = pr, ok = i => map[i * 2] === map[i * 2], k = Math.max(1, Math.max(w, h) / size), W = Math.round(w / k), H = Math.round(h / k), N = W * H, r = rng(777), P = 3;
    const hole = new Uint8Array(N), C = new Float32Array(N * 3), Z = new Float32Array(N), L = new Int8Array(N).fill(-1); let count = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let n = 0, a = 0, b = 0, c = 0, z = 0, m = 0; const i = y * W + x;
      for (let v = Math.floor(y * k); v < Math.min(h, Math.max(Math.floor(y * k) + 1, Math.floor((y + 1) * k))); v++) for (let u = Math.floor(x * k); u < Math.min(w, Math.max(Math.floor(x * k) + 1, Math.floor((x + 1) * k))); u++) { const j = v * w + u; m++; if (ok(j)) { n++; a += rgb[j * 3]; b += rgb[j * 3 + 1]; c += rgb[j * 3 + 2]; z += near[j]; } }
      if (n < m || !m) { hole[i] = 1; count++; } else { C[i * 3] = a / n; C[i * 3 + 1] = b / n; C[i * 3 + 2] = c / n; Z[i] = z / n; const j = Math.min(h - 1, (y + .5) * k | 0) * w + Math.min(w - 1, (x + .5) * k | 0); if (lb && ok(j)) L[i] = pr.src[j] ? pr.lab[j] : lb.full[Math.max(0, Math.min(lb.h - 1, map[j * 2 + 1] * lb.h | 0)) * lb.w + Math.max(0, Math.min(lb.w - 1, map[j * 2] * lb.w | 0))]; }
    }
    const add = new Float32Array(N * 3); if (!count) return 0;
    if (count > N * .97) return 0;
    // Widen gaps by one pixel so no fringe of the object in front is copied.
    const h0 = Uint8Array.from(hole); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (!h0[i] && (h0[i - 1] || h0[i + 1] || h0[i - W] || h0[i + W])) { const o = Math.min(...[i - 1, i + 1, i - W, i + W, i - 2, i + 2, i - 2 * W, i + 2 * W].map(j => j >= 0 && j < N && !h0[j] ? Z[j] : 9e9)); if (Z[i] < o * 1.02) hole[i] = 1; } }
    // What lies behind each gap: the farthest surface met along eight directions, weighted to the closest.
    const G = new Float32Array(N), ray = (dx, dy) => { const o = new Float32Array(N), t = new Float32Array(N), l = new Int8Array(N).fill(-1); const ys = dy > 0 ? [...Array(H).keys()] : [...Array(H).keys()].reverse(), xs = dx > 0 ? [...Array(W).keys()] : [...Array(W).keys()].reverse(); for (const y of ys) for (const x of xs) { const i = y * W + x; if (!hole[i]) { o[i] = Z[i]; l[i] = L[i]; continue; } const u = x - dx, v = y - dy; if (u < 0 || v < 0 || u >= W || v >= H) { t[i] = 1e6; continue; } const j = v * W + u; o[i] = o[j]; l[i] = l[j]; t[i] = t[j] + 1; } return [o, t, l]; };
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]], rays = dirs.map(a => ray(...a)), first = new Int32Array(N).fill(-1);
    for (let i = 0; i < N; i++) { if (!hole[i]) { G[i] = Z[i]; continue; } let best = 9e9, lo = 9e9, e = 0, back0 = 9e9; for (const [o] of rays) if (o[i] > 0 && o[i] < back0) back0 = o[i]; rays.forEach(([o, t, l], q) => { if (o[i] > 0 && o[i] <= 1.3 * back0) { const c = t[i]; if (c < best) { best = c; lo = o[i]; L[i] = l[i]; e = q; } } }); if (lo < 9e9) { const t = rays[e][1][i], [dx, dy] = dirs[e], x = i % W, y = i / W | 0; for (const back of [2 * t + 2, 1.5 * t + 3, t + 5, t + 3, t + 1]) { const u = x - dx * (back | 0), v = y - dy * (back | 0), j = v * W + u; if (u >= 0 && v >= 0 && u < W && v < H && !hole[j] && Math.abs(Z[j] / lo - 1) < .35 && (L[j] === L[i] || back === t + 1)) { first[i] = j; break; } } } G[i] = lo < 9e9 ? lo : 1; }

    const lev = []; let s = 1; while (Math.min(W, H) / s > 60 && lev.length < 5) { lev.push(s); s *= 1.8; } lev.reverse();
    let pw = 0, ph = 0, nn = null, col = null;
    lev.forEach((q, li) => {
      const a = Math.round(W / q), b = Math.round(H / q), n = a * b, c = new Float32Array(n * 3), m = new Uint8Array(n), z = new Float32Array(n), lb = new Int8Array(n);
      for (let y = 0; y < b; y++) for (let x = 0; x < a; x++) { let e = 0, t = [0, 0, 0, 0], T = 0; const i = y * a + x; for (let v = Math.floor(y * H / b); v < Math.min(H, Math.ceil((y + 1) * H / b)); v++) for (let u = Math.floor(x * W / a); u < Math.min(W, Math.ceil((x + 1) * W / a)); u++) { const j = v * W + u; T++; t[3] += G[j]; if (!hole[j]) { e++; t[0] += C[j * 3]; t[1] += C[j * 3 + 1]; t[2] += C[j * 3 + 2]; } } m[i] = e < T * .6 ? 1 : 0; z[i] = t[3] / T; if (!nn && m[i]) { const j = first[Math.min(H - 1, (y + .5) * H / b | 0) * W + Math.min(W - 1, (x + .5) * W / a | 0)]; if (j >= 0) { e = 1; t[0] = C[j * 3]; t[1] = C[j * 3 + 1]; t[2] = C[j * 3 + 2]; m[i] = 2; } } lb[i] = L[Math.min(H - 1, (y + .5) * H / b | 0) * W + Math.min(W - 1, (x + .5) * W / a | 0)]; if (e) for (let f = 0; f < 3; f++) c[i * 3 + f] = t[f] / e; }
      // where a whole patch of real picture exists
      const good = new Uint8Array(n), list = []; for (let y = P; y < b - P; y++) for (let x = P; x < a - P; x++) { let g = 1; for (let v = -P; v <= P && g; v++) for (let u = -P; u <= P; u++) { const j = (y + v) * a + x + u; if (m[j] || z[j] > 1.3 * z[y * a + x]) { g = 0; break; } } if (g) { good[y * a + x] = 1; list.push(y * a + x); } }
      if (!list.length) return;
      const f = new Int32Array(n).fill(-1), cost = new Float32Array(n).fill(1e12), todo = []; for (let i = 0; i < n; i++) if (m[i]) todo.push(i);
      for (const i of todo) {
        const x = i % a, y = i / a | 0;
        if (nn) { const X = Math.min(pw - 1, x * pw / a | 0), Y = Math.min(ph - 1, y * ph / b | 0), o = nn[Y * pw + X]; if (o >= 0) { const u = Math.round(x + (o % pw - X) * a / pw), v = Math.round(y + ((o / pw | 0) - Y) * b / ph), j = v * a + u; if (u >= 0 && v >= 0 && u < a && v < b && good[j]) f[i] = j; } for (let e = 0; e < 3; e++) c[i * 3 + e] = col[(Y * pw + X) * 3 + e]; }
        if (f[i] < 0) { let bj = list[r() * list.length | 0], bd = 1e9; for (let t = 0; t < 40; t++) { const j = list[r() * list.length | 0], e = (lb[j] !== lb[i]) + Math.abs(Math.log(z[j] / z[i])) * 4 + Math.hypot(j % a - x, (j / a | 0) - y) / a; if (e < bd) { bd = e; bj = j; } } f[i] = bj; }
      }
      const known = new Float32Array(n); if (!nn) { // first guess: spread the surroundings inward
        for (let i = 0; i < n; i++) known[i] = m[i] === 1 ? 0 : 1;
        for (let left = todo.filter(i => m[i] === 1); left.length;) { const next = [], set = []; for (const i of left) { const x = i % a, y = i / a | 0; let T = 0, t = [0, 0, 0]; for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) { const X = x + u, Y = y + v, j = Y * a + X; if (X < 0 || Y < 0 || X >= a || Y >= b || !known[j]) continue; const g = Math.exp(-(z[j] > z[i] ? 25 : 8) * Math.abs(Math.log(z[j] / z[i])) - (lb[j] !== lb[i] ? 2 : 0)) + 1e-7; T += g; for (let e = 0; e < 3; e++) t[e] += c[j * 3 + e] * g; } if (T) set.push(i, t[0] / T, t[1] / T, t[2] / T); else next.push(i); } if (!set.length) break; for (let e = 0; e < set.length; e += 4) { known[set[e]] = 1; c[set[e] * 3] = set[e + 1]; c[set[e] * 3 + 1] = set[e + 2]; c[set[e] * 3 + 2] = set[e + 3]; } left = next; }
      }
      const dist = (i, j, lim) => {
        const x = i % a, y = i / a | 0; let zz = Math.log(z[j] / z[i]); let D = 49 * ((zz > 0 ? 16000 : 7000) * zz * zz + (lb[i] !== lb[j] ? 700 : 0)) + 500 * 49 * (((j % a - x) / a) ** 2 + ((((j / a | 0) - y)) / a) ** 2) * .25, T = 0, S = 0;
        for (let v = -P; v <= P; v++) { const Y = y + v; if (Y < 0 || Y >= b) continue; for (let u = -P; u <= P; u++) { const X = x + u; if (X < 0 || X >= a) continue; const p0 = Y * a + X; if (!m[p0] && z[p0] > 1.12 * z[i]) continue; const p = p0 * 3, q = (j + v * a + u) * 3, g = m[Y * a + X] ? 1 : 2.5, e = c[p] - c[q], f1 = c[p + 1] - c[q + 1], f2 = c[p + 2] - c[q + 2]; S += g * (e * e + f1 * f1 + f2 * f2); T += g; } if (S / 49 / 2.5 + D / 49 > lim) return 1e12; }
        return (T ? S / T : 3000) + D / 49;
      };
      const it = li === lev.length - 1 ? 2 : li === 0 ? 8 : 4;
      for (let e = 0; e < it; e++) {
        for (const i of todo) cost[i] = dist(i, f[i], 1e12);
        for (let pass = 0; pass < 3; pass++) {
          const back = pass & 1, dx = back ? 1 : -1;
          for (let t = 0; t < todo.length; t++) {
            const i = todo[back ? todo.length - 1 - t : t], x = i % a, y = i / a | 0;
            const go = j => { if (j < 0 || j >= n || !good[j] || j === f[i]) return; const D = dist(i, j, cost[i]); if (D < cost[i]) { cost[i] = D; f[i] = j; } };
            if (x + dx >= 0 && x + dx < a && m[i + dx]) go(f[i + dx] - dx); if (y + dx >= 0 && y + dx < b && m[i + dx * a]) go(f[i + dx * a] - dx * a);
            for (let R = a * .5; R > 1.5; R *= .5) { const u = Math.round(f[i] % a + (r() * 2 - 1) * R), v = Math.round((f[i] / a | 0) + (r() * 2 - 1) * R); if (u >= P && v >= P && u < a - P && v < b - P) go(v * a + u); }
          }
        }
        const sum = new Float32Array(n * 3), wt = new Float32Array(n);
        for (const i of todo) { const x = i % a, y = i / a | 0, g = 1 / (40 + cost[i]); for (let v = -P; v <= P; v++) for (let u = -P; u <= P; u++) { const X = x + u, Y = y + v; if (X < 0 || Y < 0 || X >= a || Y >= b) continue; const p = Y * a + X; if (!m[p]) continue; const q = f[i] + v * a + u, G2 = g * Math.exp(-(u * u + v * v) / 5); wt[p] += G2; for (let o = 0; o < 3; o++) sum[p * 3 + o] += c[q * 3 + o] * G2; } }
        for (const i of todo) if (wt[i]) for (let o = 0; o < 3; o++) c[i * 3 + o] = sum[i * 3 + o] / wt[i];
      }
      pw = a; ph = b; nn = f; col = c;
    });
    if (!nn) return 0;
    // Copy positions back at full map size, and note the small colour change that hides the joins.
    const X2 = i => Math.min(pw - 1, i * pw / W | 0), Y2 = i => Math.min(ph - 1, i * ph / H | 0);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = Y2(y) * pw + X2(x), o = nn[i]; if (o >= 0 && hole[y * W + x]) for (let e = 0; e < 3; e++) add[(y * W + x) * 3 + e] = Math.max(-14, Math.min(14, col[i * 3 + e] - col[o * 3 + e])); }
    const src = Float32Array.from(map), t0 = Float32Array.from(tint); let total = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (ok(i) && !hole[Math.min(H - 1, y / k | 0) * W + Math.min(W - 1, x / k | 0)]) continue;
      if (ok(i)) { const j = Math.min(H - 1, y / k | 0) * W + Math.min(W - 1, x / k | 0); if (h0[j]) continue; }
      const X = Math.min(pw - 1, (x + .5) * pw / w | 0), Y = Math.min(ph - 1, (y + .5) * ph / h | 0); let o = nn[Y * pw + X];
      if (o < 0) for (const j of [-1, 1, -pw, pw]) { const q = Y * pw + X + j; if (q >= 0 && q < nn.length && nn[q] >= 0) { o = nn[q] - j; break; } }
      if (o < 0) continue;
      const u = Math.max(0, Math.min(w - 1, Math.round(x + (o % pw - X) * w / pw))), v = Math.max(0, Math.min(h - 1, Math.round(y + ((o / pw | 0) - Y) * h / ph))), j = v * w + u;
      if (src[j * 2] === src[j * 2]) { map[i * 2] = src[j * 2]; map[i * 2 + 1] = src[j * 2 + 1]; pr.src[i] = pr.src[j]; made[i] = 1; total++; const q = (Math.min(H - 1, y / k | 0) * W + Math.min(W - 1, x / k | 0)) * 3; for (let e = 0; e < 3; e++) tint[i * 3 + e] = t0[j * 3 + e] + add[q + e]; }
    }
    return total / (w * h);
  }

    // Colours of the projected view, from the photo on a w x h grid.
  function paint(pr, photo, w, h, others = []) {
    const { map, tint } = pr, n = pr.w * pr.h, o = new Uint8ClampedArray(n * 3);
    for (let i = 0; i < n; i++) { const x = map[i * 2]; if (x !== x) continue; const p = pr.src[i] ? others[pr.src[i] - 1] : { photo, w, h }, j = Math.max(0, Math.min(p.h - 1, map[i * 2 + 1] * p.h | 0)) * p.w + Math.max(0, Math.min(p.w - 1, x * p.w | 0)); for (let k = 0; k < 3; k++) o[i * 3 + k] = p.photo[j * 3 + k] + tint[i * 3 + k]; }
    return o;
  }

  return { resize, planes, calibrate, flatten, crisp, label, project, merge, extend, fill, paint };
})();
globalThis.Move = Move;
if (typeof module !== 'undefined') module.exports = Move;

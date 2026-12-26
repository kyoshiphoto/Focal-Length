/* Lens geometry. No page code in here, so it can be reused in a desktop app or a Photoshop plugin.
   Camera model: a pinhole of focal length `f35` (35mm equivalent by diagonal) plus a radial lens curve. */
const Lens = (() => {
  const D35 = Math.hypot(36, 24), RAD = Math.PI / 180;

  // w and h are usable image areas in mm, not nominal film sizes.
  const formats = [
    { id: '35', group: '35mm', name: '35mm full frame', w: 36, h: 24, f: [14, 16, 20, 24, 28, 35, 50] },
    { id: '44', group: 'Medium format', name: 'Digital 44 × 33', w: 43.8, h: 32.9, f: [20, 23, 30, 35, 45, 55, 63] },
    { id: '645', group: 'Medium format', name: '6 × 4.5', w: 56, h: 41.5, f: [35, 45, 55, 75, 80] },
    { id: '66', group: 'Medium format', name: '6 × 6', w: 56, h: 56, f: [40, 50, 60, 80] },
    { id: '67', group: 'Medium format', name: '6 × 7', w: 69.5, h: 56, f: [43, 50, 65, 80, 90, 110] },
    { id: '69', group: 'Medium format', name: '6 × 9', w: 84, h: 56, f: [47, 58, 65, 75, 90, 105] },
    { id: '45', group: 'Large format', name: '4 × 5 inch', w: 120, h: 95, f: [65, 75, 90, 110, 135, 150] },
    { id: '57', group: 'Large format', name: '5 × 7 inch', w: 170, h: 120, f: [90, 120, 150, 180, 210] },
    { id: '810', group: 'Large format', name: '8 × 10 inch', w: 245, h: 195, f: [150, 180, 210, 240, 300] }
  ];
  const format = id => formats.find(f => f.id === id) || formats[0];
  const diag = f => Math.hypot(f.w, f.h);

  // Settings a photo carries. curve > 0 straightens barrel, curve < 0 straightens pincushion.
  const defaults = { f35: 24, curve: 0, curve2: 0, pitch: 0, roll: 0, relax: 0, shiftX: 0, shiftY: 0, fmt: '35', focal: 24, shape: 'photo', edge: 'generate', move: true, pivot: 75 };

  const k = s => [-s.curve / 400, -s.curve2 / 600];

  // Radius past which the lens curve folds back on itself. Anything beyond is outside the photo.
  function rMax(k1, k2) {
    for (let r = 0; r < 3; r += .01) if (1 + 3 * k1 * r * r + 5 * k2 * r ** 4 <= .02) return r;
    return 3;
  }

  // w,h: photo size in px. focal: focal length to frame, in mm of the chosen format.
  function frame(w, h, s, focal) {
    const g = format(s.fmt), tall = h > w;
    let ex, ey;
    if (s.shape === 'format') {
      ex = (tall ? g.h : g.w) / 2 / focal; ey = (tall ? g.w : g.h) / 2 / focal;
    } else {
      const t = diag(g) / 2 / focal, d = Math.hypot(w, h);
      ex = t * w / d; ey = t * h / d;
    }
    const d = s.relax / 100, H = Math.atan(ex), S = (d + 1) / (d + Math.cos(H));
    const [k1, k2] = k(s);
    return { w, h, ex, ey, d, scale: S * Math.sin(H) / ex, shift: Math.tan(s.pitch * RAD) + (s.shiftY || 0) / 50 * ey, shx: (s.shiftX || 0) / 50 * ex,
      cp: Math.cos(s.pitch * RAD), sp: Math.sin(s.pitch * RAD), cr: Math.cos(s.roll * RAD), sr: Math.sin(s.roll * RAD),
      f: s.f35 / (D35 / 2), k1, k2, rmax: rMax(k1, k2) };
  }

  // Output position (-1..1, y up) to a direction from the photo's camera, as x/z and y/z.
  function ray(F, u, v) {
    const x = u * F.ex * F.scale + F.shx, y = v * F.ey * F.scale + F.shift, d = F.d;
    const q = x * x / ((d + 1) * (d + 1)), dis = Math.max(0, q * q * d * d - (q + 1) * (q * d * d - 1));
    const c = (-q * d + Math.sqrt(dis)) / (q + 1), S = (d + 1) / (d + c);
    const X = x / S, Y = y / S, Z = c;
    const y1 = Y * F.cp - Z * F.sp, z1 = Y * F.sp + Z * F.cp;
    const x2 = X * F.cr - y1 * F.sr, y2 = X * F.sr + y1 * F.cr;
    return z1 < .02 ? null : [x2 / z1, y2 / z1];
  }

  // Output position to photo position (0..1, y down). The shader in render.js is the same maths.
  function toPhoto(F, u, v) { const m = ray(F, u, v); return m ? bend(F, m[0] * F.f, m[1] * F.f) : { x: 9, y: 9, ok: false }; }

  // Straight-line position, in half-diagonals, to where the lens put it in the photo.
  function bend(F, px, py) {
    const r = Math.hypot(px, py), rc = Math.min(r, F.rmax), m = (1 + F.k1 * rc * rc + F.k2 * rc ** 4) * (r > 0 ? rc / r : 1);
    px *= m; py *= m;
    const hd = Math.hypot(F.w, F.h) / 2, X0 = .5 + px * hd / F.w, Y0 = .5 - py * hd / F.h;
    return { x: X0, y: Y0, ok: r <= F.rmax && X0 >= 0 && X0 <= 1 && Y0 >= 0 && Y0 <= 1 };
  }

  function border(F, n = 24) {
    const p = [];
    for (let i = 0; i < n; i++) p.push(toPhoto(F, -1 + 2 * i / n, 1));
    for (let i = 0; i < n; i++) p.push(toPhoto(F, 1, 1 - 2 * i / n));
    for (let i = 0; i < n; i++) p.push(toPhoto(F, 1 - 2 * i / n, -1));
    for (let i = 0; i < n; i++) p.push(toPhoto(F, -1, -1 + 2 * i / n));
    return p;
  }
  const covered = (w, h, s, focal) => border(frame(w, h, s, focal)).every(p => p.ok);

  // Shortest focal length in the chosen format that needs nothing from outside the photo.
  function widest(w, h, s) {
    const same = s.f35 * diag(format(s.fmt)) / D35;
    let lo = same * .4, hi = same * 6;
    if (!covered(w, h, s, hi)) return hi;
    for (let i = 0; i < 24; i++) { const m = Math.sqrt(lo * hi); covered(w, h, s, m) ? hi = m : lo = m; }
    return hi;
  }

  function solve(w, h, s) {
    const wide = widest(w, h, s), limited = s.edge === 'stay' && !s.move && s.focal < wide * .999;
    const focal = limited ? wide : s.focal, F = frame(w, h, s, focal), g = format(s.fmt);
    const eq35 = focal * D35 / diag(g), zoom = s.move ? eq35 / s.f35 : 1; // a moved camera keeps the subject at full size
    const fpx = F.f * Math.hypot(w, h) / 2 * Math.max(zoom, zoom ** .5);
    return { F, focal, wide, limited, gap: !limited && s.focal < wide * .999,
      eq35, angle: 2 * Math.atan(F.ex) / RAD,
      width: Math.round(2 * F.ex * fpx), height: Math.round(2 * F.ey * fpx) };
  }

  // Photo position to a straight-line (undistorted) position, in half-diagonal units, y up.
  function undistort(w, h, p, k1, k2) {
    const hd = Math.hypot(w, h) / 2, x = (p.x - .5) * w / hd, y = (.5 - p.y) * h / hd, rd = Math.hypot(x, y);
    let r = rd;
    for (let i = 0; i < 12; i++) { const r2 = r * r, dv = 1 + 3 * k1 * r2 + 5 * k2 * r2 * r2; if (dv < .05) return null; r -= (r * (1 + k1 * r2 + k2 * r2 * r2) - rd) / dv; }
    const m = rd > 1e-9 ? r / rd : 1;
    return [x * m, y * m];
  }

  // Finds the curve setting that makes the traced points lie on one straight line.
  function fitCurve(w, h, pts, s) {
    const k2 = k(s)[1];
    const cost = c => {
      const q = pts.map(p => undistort(w, h, p, -c / 400, k2));
      if (q.some(a => !a)) return 1e9;
      const n = q.length, mx = q.reduce((a, b) => a + b[0], 0) / n, my = q.reduce((a, b) => a + b[1], 0) / n;
      let a = 0, b = 0, c2 = 0;
      for (const [x, y] of q) { a += (x - mx) ** 2; b += (x - mx) * (y - my); c2 += (y - my) ** 2; }
      const t = a + c2, e = Math.sqrt((a - c2) ** 2 + 4 * b * b);
      return (t - e) / (t + e);
    };
    let best = 0, bc = Infinity;
    for (let c = -100; c <= 100; c++) { const v = cost(c); if (v < bc) { bc = v; best = c; } }
    for (let c = best - 1, m = best; c <= m + 1; c += .1) { const v = cost(c); if (v < bc) { bc = v; best = c; } }
    return Math.max(-100, Math.min(100, Math.round(best * 10) / 10));
  }

  // Two traced uprights (a-b, c-d) give the direction of "up", hence camera tilt and roll.
  function fitVerticals(w, h, [a, b, c, d], s) {
    const [k1, k2] = k(s), f = s.f35 / (D35 / 2);
    const ray = p => { const q = undistort(w, h, p, k1, k2); return q && [q[0], q[1], f]; };
    const X = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    const r = [a, b, c, d].map(ray);
    if (r.some(q => !q)) return null;
    let up = X(X(r[0], r[1]), X(r[2], r[3]));
    const n = Math.hypot(...up);
    if (n < 1e-9) return null;
    up = up.map(v => v / n * (up[1] < 0 ? -1 : 1));
    const pitch = Math.asin(up[2]) / RAD, roll = Math.atan2(-up[0], up[1]) / RAD;
    return Math.abs(pitch) > 25 || Math.abs(roll) > 15 ? null : { pitch: Math.round(pitch * 10) / 10, roll: Math.round(roll * 10) / 10 };
  }

  // Focal length and camera names from a JPEG's EXIF block.
  function exif(buf) {
    const v = new DataView(buf), out = {};
    try {
      if (v.getUint16(0) !== 0xFFD8) return out;
      let p = 2;
      while (p < v.byteLength - 4) {
        const m = v.getUint16(p), len = v.getUint16(p + 2);
        if (m === 0xFFE1 && v.getUint32(p + 4) === 0x45786966) {
          const t = p + 10, le = v.getUint16(t) === 0x4949, u16 = o => v.getUint16(o, le), u32 = o => v.getUint32(o, le);
          const read = o => {
            const tags = {};
            for (let i = 0, n = u16(o); i < n; i++) {
              const e = o + 2 + i * 12, id = u16(e), ty = u16(e + 2), c = u32(e + 4), at = c * ({ 2: 1, 3: 2, 4: 4, 5: 8 }[ty] || 1) > 4 ? t + u32(e + 8) : e + 8;
              if (ty === 2) { let s = ''; for (let j = 0; j < c && v.getUint8(at + j); j++) s += String.fromCharCode(v.getUint8(at + j)); tags[id] = s.trim(); }
              else if (ty === 3) tags[id] = u16(at); else if (ty === 4) tags[id] = u32(at); else if (ty === 5) tags[id] = u32(at) / (u32(at + 4) || 1);
            }
            return tags;
          };
          const a = read(t + u32(t + 4)), b = a[0x8769] ? read(t + a[0x8769]) : {};
          out.camera = a[0x0110]; out.lens = b[0xA434]; out.focal = b[0x920A];
          if (b[0xA405] > 0) out.f35 = b[0xA405];
          else if (out.focal > 0 && b[0xA20E] > 0 && b[0xA002] > 0) {
            // No equivalent recorded: work out the sensor size from its pixel pitch.
            const unit = { 2: 25.4, 3: 10, 4: 1 }[b[0xA210] || 2], sd = Math.hypot(b[0xA002], b[0xA003] || b[0xA002] * 2 / 3) / b[0xA20E] * unit;
            if (sd > 4 && sd < 80) out.f35 = Math.round(out.focal * D35 / sd * 10) / 10;
          }
          return out;
        }
        if ((m & 0xFF00) !== 0xFF00 || m === 0xFFDA) break;
        p += 2 + len;
      }
    } catch { /* damaged or missing EXIF: the person types the focal length */ }
    return out;
  }

  /* What the virtual camera needs. The photo is laid flat on a grid `g` times as wide as itself, so that straightened
     corners fit. Returns null when the picture needs no move and nothing generated. */
  function camera(w, h, s) {
    const r = solve(w, h, s), F = r.F, ratio = s.move ? r.eq35 / s.f35 : 1;
    if (Math.abs(ratio - 1) < .004 && !(r.gap && s.edge === 'generate')) return null;
    const [k1, k2] = k(s), hd = Math.hypot(w, h) / 2;
    let g = 1; for (const p of [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: .5, y: 0 }, { x: 0, y: .5 }]) { const q = undistort(w, h, p, k1, k2); if (q) g = Math.max(g, Math.abs(q[0]) * hd / (w / 2), Math.abs(q[1]) * hd / (h / 2)); }
    g = Math.min(g, 1.5);
    const f = s.f35 / D35 * 2 * hd / w / g, m = [];
    for (let i = 0; i <= 24; i++) { const t = -1 + i / 12; m.push(ray(F, t, 1), ray(F, t, -1), ray(F, 1, t), ray(F, -1, t)); }
    if (m.some(q => !q)) return null;
    const xs = m.map(q => q[0] * f), ys = m.map(q => -q[1] * f), pad = .004;
    return { r, ratio, g, f, dir: [F.sp * F.sr, -F.sp * F.cr, F.cp], horizon: Math.tan(s.pitch * RAD) * f,
      view: { x0: Math.min(...xs) - pad, x1: Math.max(...xs) + pad, y0: Math.min(...ys) - pad, y1: Math.max(...ys) + pad } };
  }

  return { D35, formats, format, diag, defaults, frame, toPhoto, bend, camera, border, widest, solve, fitCurve, fitVerticals, exif };
})();
globalThis.Lens = Lens;
if (typeof module !== 'undefined') module.exports = Lens;

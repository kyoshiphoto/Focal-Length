// Run with: node --test
const test = require('node:test'), assert = require('node:assert'), Match = require('../match.js');

test('finds a camera that moved right, back and turned', () => {
  // made-up room points seen by two cameras, with matching descriptions
  let s = 7; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const w = 300, h = 200, asp = h / w, f = .5, g = .7, yaw = -.2, C = [.4, 0, -.6], A = { n: new Float32Array(w * h).fill(-1), w, h, asp, f }, B = { n: new Float32Array(w * h).fill(-1), w, h, asp, f: g };
  const fa = { x: [], y: [], d: [] }, fb = { x: [], y: [], d: [] };
  while (fa.x.length < 150) {
    const P = [(r() - .5) * 4, (r() - .5) * 2, 2 + r() * 3], x = f * P[0] / P[2] + .5, y = f * P[1] / P[2] / asp + .5;
    const q = [P[0] - C[0], P[1] - C[1], P[2] - C[2]], X = Math.cos(yaw) * q[0] + Math.sin(yaw) * q[2], Z = -Math.sin(yaw) * q[0] + Math.cos(yaw) * q[2], u = g * X / Z + .5, v = g * q[1] / Z / asp + .5;
    if ([x, y, u, v].some(a => a < .02 || a > .98)) continue;
    const i = (y * h | 0) * w + (x * w | 0), j = (v * h | 0) * w + (u * w | 0); if (A.n[i] > 0 || B.n[j] > 0) continue;
    A.n[i] = 1 / P[2]; B.n[j] = 1 / Z; const d = Float32Array.from({ length: 128 }, r), m = Math.hypot(...d); for (let k = 0; k < 128; k++) d[k] /= m;
    fa.x.push(x); fa.y.push(y); fa.d.push(d); fb.x.push(u); fb.y.push(v); fb.d.push(d);
  }
  const o = Match.locate({ ...A, ft: fa }, { ...B, ft: fb });
  assert.ok(o.points > 120, 'points ' + o.points); assert.ok(Math.abs(o.yaw - yaw * 180 / Math.PI) < 1, 'yaw ' + o.yaw); assert.ok(Math.abs(o.f - g) < .03, 'f ' + o.f); assert.ok(o.at[0] > 0 && o.at[2] < 0, 'position ' + o.at);
});

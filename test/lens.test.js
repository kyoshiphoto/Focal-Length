// Run with: node --test
const test = require('node:test'), assert = require('node:assert'), Lens = require('../lens.js');
const w = 1800, h = 1200, d = Lens.defaults, near = (a, b, e = .15) => assert.ok(Math.abs(a - b) < e, `${a} should be ${b}`);
const s = { ...d, f35: 17, curve: 24, pitch: -5, roll: 1.2 }, F = Lens.frame(w, h, s, 20), P = (u, v) => Lens.toPhoto(F, u, v);

test('a longer focal length crops in proportion', () => {
  for (const f of [20, 24, 35, 50]) near(Lens.solve(w, h, { ...d, move: false, f35: 17, focal: f }).width, w * 17 / f, 1.1);
});
test('the same focal length returns the whole photo', () => near(Lens.widest(w, h, { ...d, f35: 17 }), 17, .01));
test('4x5 at 90 mm sees about what 25 mm sees on 35mm', () => near(Lens.solve(w, h, { ...d, f35: 17, fmt: '45', focal: 90 }).eq35, 25.4));
test('tracing a bent edge finds the lens curve', () => near(Lens.fitCurve(w, h, [-.9, -.4, 0, .4, .9].map(u => P(u, .85)), d), 24));
test('tracing two walls finds tilt and roll', () => {
  const v = Lens.fitVerticals(w, h, [P(-.8, .7), P(-.8, -.7), P(.7, .6), P(.7, -.6)], s);
  near(v.pitch, -5); near(v.roll, 1.2);
});
test('the widest clean frame never leaves the photo', () => {
  for (const relax of [0, 50, 100]) { const t = { ...s, relax }; assert.ok(Lens.border(Lens.frame(w, h, t, Lens.widest(w, h, t))).every(p => p.ok)); }
});
test('a camera move keeps full size when going longer', () => near(Lens.solve(w, h, { ...d, f35: 17, focal: 34 }).width, w, 1.1));
test('10% shift slides the frame by a tenth of its height', () => {
  const y = s => Lens.toPhoto(Lens.frame(w, h, { ...d, f35: 17, shiftY: s }, 34), 0, 0).y; near(y(0) - y(10), .05, .002);
});

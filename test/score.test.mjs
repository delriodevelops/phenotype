// The scale's arithmetic (public/js/app/score.js), checked against what its comments and the README promise.
//   npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TIER_CUTS, tierFor, tierNames, tierLabel, facePercentile, hypergamyAt, hypergamy, HYPER_REACH, geometryNudge, potentials } from '../public/js/app/score.js';

test('each tier cut opens the next tier', () => {
  for (const sex of ['m', 'f']) {
    const names = tierNames(sex);
    assert.equal(tierFor(1, sex), names[0]);
    TIER_CUTS.forEach((c, i) => {
      assert.equal(tierFor(c - 0.001, sex), names[i]);
      assert.equal(tierFor(c, sex), names[i + 1]);
    });
    assert.equal(tierFor(8, sex), names[6]);
  }
});

test('a provisional tier near a cut reads as both neighbours', () => {
  assert.equal(tierLabel(4.2, 'm', true), 'LTN/MTN');
  assert.equal(tierLabel(4.2, 'm', false), 'LTN');
  assert.equal(tierLabel(4.6, 'm', true), 'MTN');
});

test('the face percentile follows the scale bands and never goes down', () => {
  assert.equal(facePercentile(1), 0);
  assert.equal(facePercentile(3.5), 20);
  assert.equal(facePercentile(5), 75);
  assert.equal(facePercentile(6.5), 99);
  assert.equal(facePercentile(9), 99.99);
  assert.ok(Number.isNaN(facePercentile(NaN)));
  let last = -1;
  for (let p = 1; p <= 8; p += 0.05) { const v = facePercentile(p); assert.ok(v >= last, `P at ${p}`); last = v; }
});

test('hypergamy: he reaches her exactly when she reaches him', () => {
  for (let i = 0; i < 7; i++) {
    const f = hypergamyAt(i, 'f'), m = hypergamyAt(i, 'm');
    assert.equal(f.stable.index, i);
    assert.equal(f.apps.index, Math.min(6, i + HYPER_REACH));
    assert.equal(m.apps.index, Math.max(0, i - HYPER_REACH));
    if (i + HYPER_REACH <= 6) assert.equal(hypergamyAt(i + HYPER_REACH, 'm').apps.index, i);
  }
  assert.equal(hypergamy(NaN, 'm').own, 50);
});

test('the geometry nudge stays within ±0.3', () => {
  assert.equal(geometryNudge({}), 0);
  assert.equal(geometryNudge({ canthal_tilt_deg: 6, fwhr: 1.9, midface_ratio: 1, jaw_ratio: 0.9, symmetry: 95 }), 0.3);
  assert.equal(geometryNudge({ canthal_tilt_deg: 0, fwhr: 1.5, midface_ratio: 0.5, jaw_ratio: 0.5, symmetry: 10 }), -0.3);
});

test('potentials stay on the 0–10 scale, and up to 9 they never lower a face', () => {
  // above ~9.2 the softmaxxed face is capped at 9.2, so `natural` can drop below `now` there
  for (let f = 0; f <= 10; f += 0.5) {
    const p = potentials(f, {});
    assert.ok(p.natural >= 0 && p.extreme <= 10, `face ${f}`);
    if (f <= 9) assert.ok(p.natural >= f && p.extreme >= p.natural, `face ${f}`);
  }
});

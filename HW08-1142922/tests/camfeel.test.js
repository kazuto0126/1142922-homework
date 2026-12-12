import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pulse, breath, isSwing } from '../js/core/camfeel.js';

test('pulse rises to 1 then settles back to 0', () => {
  assert.equal(pulse(0, 180, 520), 0);
  assert.equal(pulse(180, 180, 520), 1);
  assert.equal(pulse(700, 180, 520), 0);
  assert.equal(pulse(5000, 180, 520), 0);
  assert.equal(pulse(-10, 180, 520), 0);
  const mid = pulse(90, 180, 520); assert.ok(mid > 0 && mid < 1);
});

test('idle breathing drift stays small and moves smoothly', () => {
  let prev = breath(0);
  for (let t = 0; t < 60; t += 0.05) {
    const b = breath(t);
    for (const v of b) assert.ok(Math.abs(v) <= 0.6);
    assert.ok(Math.hypot(b[0] - prev[0], b[1] - prev[1], b[2] - prev[2]) < 0.05);
    prev = b;
  }
});

test('a swing is a black win-rate change of at least 15 points', () => {
  assert.equal(isSwing(0.5, 0.64), false);
  assert.equal(isSwing(0.5, 0.66), true);
  assert.equal(isSwing(0.7, 0.5), true);
  assert.equal(isSwing(null, 0.9), false);
});

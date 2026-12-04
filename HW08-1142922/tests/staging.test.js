import { test } from 'node:test';
import assert from 'node:assert/strict';
import { captureTier, stormLevel, openingEase } from '../js/core/staging.js';

test('capture tiers follow the spec table', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 9].map(captureTier), [0, 1, 2, 2, 3, 3]);
});

test('sky stays dusk early and becomes a storm late, monotonic', () => {
  assert.equal(stormLevel(10, 9), 0);
  assert.equal(stormLevel(60, 9), 1);
  assert.equal(stormLevel(30, 13), 0);
  let prev = 0;
  for (let m = 0; m <= 140; m++) { const s = stormLevel(m, 13); assert.ok(s >= prev); prev = s; }
});

test('opening easing starts at 0, ends at 1 and never goes backwards', () => {
  assert.equal(openingEase(0), 0);
  assert.ok(Math.abs(openingEase(1) - 1) < 1e-9);
  let prev = 0;
  for (let i = 1; i <= 100; i++) { const v = openingEase(i / 100); assert.ok(v >= prev - 1e-12); prev = v; }
});

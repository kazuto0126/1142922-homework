import { test } from 'node:test';
import assert from 'node:assert/strict';
import { captureTier, stormLevel, openingEase, nightLevel, NIGHT_CAP, sunElevation, keyLightMix, wetness, endgameHeat } from '../js/core/staging.js';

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

test('night deepens with every move, starts at dusk and stops short of full night until the moonrise', () => {
  assert.equal(nightLevel(0, 9), 0);
  assert.equal(nightLevel(60, 9), NIGHT_CAP);
  assert.equal(nightLevel(400, 13), NIGHT_CAP);
  assert.ok(NIGHT_CAP < 1);
  let prev = 0;
  for (let m = 1; m <= 130; m++) { const n = nightLevel(m, 13); assert.ok(n >= prev); if (m > 6 && m < 130) assert.ok(n > prev); prev = n; }
  // 中盤已經明顯偏暗，但還沒到深夜
  const mid = nightLevel(65, 13);
  assert.ok(mid > 0.3 && mid < 0.6, `mid-game night ${mid}`);
});

test('sun sits just above the horizon at dusk and below it by mid-game', () => {
  assert.ok(sunElevation(0) > 0.05);
  assert.ok(sunElevation(0.5) < 0);
  assert.ok(sunElevation(1) < -0.2);
});

test('key light hands over from sun to moon; storm dims both', () => {
  const dusk = keyLightMix({ night: 0, moon: 0, storm: 0 });
  assert.ok(dusk.sun > 0.9 && dusk.moon === 0);
  const lateStorm = keyLightMix({ night: NIGHT_CAP, moon: 0, storm: 1 });
  assert.ok(lateStorm.sun === 0 && lateStorm.moon < 0.05);
  const moonrise = keyLightMix({ night: 1, moon: 1, storm: 0.1 });
  assert.ok(moonrise.moon > 0.85 && moonrise.sun === 0);
});

test('board wetness: dry until the rain starts, fully wet in a heavy storm', () => {
  assert.equal(wetness(0), 0);
  assert.equal(wetness(0.25), 0);
  assert.equal(wetness(1), 1);
  let prev = -1;
  for (let s = 0; s <= 1.0001; s += 0.05) { const w = wetness(s); assert.ok(w >= prev); prev = w; }
});

test('end-game heat: none while the board is open, full once it is mostly filled', () => {
  assert.equal(endgameHeat(81, 81), 0);
  assert.equal(endgameHeat(50, 81), 0);
  assert.equal(endgameHeat(30, 81), 1);
  let prev = -1;
  for (let e = 81; e >= 0; e--) { const h = endgameHeat(e, 81); assert.ok(h >= prev && h <= 1); prev = h; }
});

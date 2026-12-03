import test from 'node:test';
import assert from 'node:assert/strict';
import { pickTier, tierSettings, FULL_MS, REDUCED_MS, MIN_SAMPLES } from '../js/core/autoQuality.js';

test('依開場畫面量到的中位數分三級', () => {
  assert.equal(pickTier({ median: 8, n: 90 }), 'full');
  assert.equal(pickTier({ median: FULL_MS, n: 90 }), 'full');
  assert.equal(pickTier({ median: FULL_MS + 1, n: 90 }), 'reduced');
  assert.equal(pickTier({ median: REDUCED_MS, n: 90 }), 'reduced');
  assert.equal(pickTier({ median: REDUCED_MS + 0.1, n: 90 }), 'lite');
});

test('樣本太少、沒量到、或分頁在背景被節流時不決定', () => {
  assert.equal(pickTier(null), null);
  assert.equal(pickTier({ median: NaN, n: 90 }), null);
  assert.equal(pickTier({ median: 10, n: MIN_SAMPLES - 1 }), null);
  assert.equal(pickTier({ median: 400, n: 90 }), null); // 背景分頁約 1 秒一幀，不代表機器慢
});

test('等級對應的畫質：越低越省', () => {
  const f = tierSettings('full'), r = tierSettings('reduced'), l = tierSettings('lite');
  assert.deepEqual(f, { pixelRatioCap: 1.5, bloom: true, shadows: true, particles: 1 });
  assert.ok(r.pixelRatioCap < f.pixelRatioCap && r.particles < 1 && r.bloom && !r.shadows);
  assert.ok(l.pixelRatioCap < r.pixelRatioCap && l.particles < r.particles && !l.bloom && !l.shadows);
});

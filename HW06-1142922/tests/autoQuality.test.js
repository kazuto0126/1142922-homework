import test from 'node:test';
import assert from 'node:assert/strict';
import { pickTier, tierSettings, FULL_MS, REDUCED_MS } from '../js/core/autoQuality.js';

test('依中位數分三級', () => {
  assert.equal(pickTier({ median: 12 }), 'full');
  assert.equal(pickTier({ median: FULL_MS }), 'full');
  assert.equal(pickTier({ median: FULL_MS + 1 }), 'reduced');
  assert.equal(pickTier({ median: REDUCED_MS }), 'reduced');
  assert.equal(pickTier({ median: REDUCED_MS + 0.1 }), 'lite');
});

test('沒量到就不決定', () => {
  assert.equal(pickTier(null), null);
  assert.equal(pickTier({ median: NaN }), null);
});

test('等級對應的畫質', () => {
  assert.deepEqual(tierSettings('full'), { quality: 'high', perfLevel: 0 });
  assert.deepEqual(tierSettings('reduced'), { quality: 'high', perfLevel: 1 });
  assert.deepEqual(tierSettings('lite'), { quality: 'low', perfLevel: 0 });
});

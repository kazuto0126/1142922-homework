import test from 'node:test';
import assert from 'node:assert/strict';
import { SHOTS, TOTAL, shotAt } from '../js/fx/openingPlan.js';

test('開場分鏡依序是固拉多、蓋歐卡、天空之柱，時間首尾相接', () => {
  assert.deepEqual(SHOTS.map(s => s.id), ['groudon', 'kyogre', 'pillar']);
  assert.equal(SHOTS[0].start, 0);
  for (let i = 1; i < SHOTS.length; i++) assert.equal(SHOTS[i].start, SHOTS[i - 1].end);
  assert.equal(TOTAL, SHOTS.at(-1).end);
});

test('整段開場不超過 12 秒（可以跳過，但也不要太長）', () => {
  assert.ok(TOTAL >= 8 && TOTAL <= 12, `TOTAL=${TOTAL}`);
});

test('shotAt 回傳某個時間點正在播的鏡頭與鏡頭內進度', () => {
  assert.deepEqual(shotAt(0), { id: 'groudon', k: 0 });
  const mid = SHOTS[1];
  const r = shotAt((mid.start + mid.end) / 2);
  assert.equal(r.id, 'kyogre'); assert.ok(Math.abs(r.k - 0.5) < 1e-9);
  assert.equal(shotAt(TOTAL + 1), null);
  assert.equal(shotAt(-0.1), null);
});

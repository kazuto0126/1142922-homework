import test from 'node:test';
import assert from 'node:assert/strict';
import { RED, BLUE } from '../js/core/rules.js';
import { ALLIES, ALLY_NAMES, allyFor, summonPlan } from '../js/core/allies.js';

test('四個角、兩邊共 8 隻都不重複，而且都有中文名', () => {
  const ids = Object.values(ALLIES).flatMap(a => [a.red, a.blue]);
  assert.equal(ids.length, 8);
  assert.equal(new Set(ids).size, 8);
  for (const id of ids) assert.ok(ALLY_NAMES[id], id);
  assert.equal(allyFor(0, RED), 'camerupt');
  assert.equal(allyFor(0, BLUE), 'sharpedo');
  assert.equal(allyFor(63, BLUE), 'milotic');
  assert.equal(allyFor(56, RED), 'blaziken');
});

test('summonPlan：佔角、大量翻子、兩者都有、都沒有', () => {
  const base = { side: BLUE, idx: 7, corner: false, bigFlip: false };
  const cases = [
    [{ ...base, corner: true }, { legend: true, ally: 'wailord', reason: 'corner', short: false }],
    [{ ...base, idx: 20, bigFlip: true }, { legend: true, ally: null, reason: 'big', short: false }],
    [{ ...base, corner: true, bigFlip: true }, { legend: true, ally: 'wailord', reason: 'corner', short: false }],
    [{ ...base, idx: 20 }, { legend: false, ally: null, reason: null, short: false }],
  ];
  for (const [res, want] of cases) assert.deepEqual(summonPlan(res, []), want);
});

test('summonPlan：最近 3 手內同一原因觸發過 → 短版', () => {
  const res = { side: RED, idx: 20, corner: false, bigFlip: true };
  assert.equal(summonPlan(res, ['big', null, null]).short, true);
  assert.equal(summonPlan(res, [null, null, 'big']).short, true);
  assert.equal(summonPlan(res, ['big', null, null, null]).short, false); // 超過 3 手
  assert.equal(summonPlan(res, ['corner']).short, false);
  // 佔角永遠完整演出（每個角只會發生一次，而且是重頭戲）
  assert.equal(summonPlan({ ...res, idx: 0, corner: true }, ['corner']).short, false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { flipTier, flipNote, TIER_MOVES } from '../js/core/flipTiers.js';
import { RED, BLUE } from '../js/core/rules.js';

test('翻的數量決定等級：1 顆 0 級、2–3 顆 1 級、4–5 顆 2 級、6–8 顆 3 級、9 顆以上 4 級', () => {
  const want = { 1: 0, 2: 1, 3: 1, 4: 2, 5: 2, 6: 3, 7: 3, 8: 3, 9: 4, 12: 4, 18: 4 };
  for (const [n, lv] of Object.entries(want)) assert.equal(flipTier(Number(n), RED).level, lv, `翻 ${n} 顆`);
});

test('每一級有該陣營專屬的招式名稱，最高級是兩隻神獸的招牌招式', () => {
  assert.equal(flipTier(1, RED).move, null);
  assert.equal(flipTier(10, RED).move, '斷崖之劍');
  assert.equal(flipTier(10, BLUE).move, '根源波動');
  for (const side of ['red', 'blue']) {
    const names = TIER_MOVES[side].slice(1);
    assert.equal(new Set(names).size, 4, `${side} 四個等級的招式名稱都不一樣`);
  }
  assert.notEqual(flipTier(4, RED).move, flipTier(4, BLUE).move);
});

test('翻第 i 顆的音高沿著音階一路往上，不會重複也不會超出可聽範圍', () => {
  for (const side of [RED, BLUE]) {
    let prev = 0;
    for (let i = 0; i < 20; i++) {
      const f = flipNote(i, side);
      assert.ok(f > prev, `第 ${i} 顆要比前一顆高`);
      assert.ok(f < 4200, `第 ${i} 顆 ${f}Hz 太高`);
      prev = f;
    }
  }
  assert.notEqual(flipNote(3, RED), flipNote(3, BLUE)); // 兩邊的音階不同
});

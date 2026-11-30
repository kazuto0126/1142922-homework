import test from 'node:test';
import assert from 'node:assert/strict';
import { matchStats, rankOf } from '../js/core/settle.js';

const mv = (faction, block = false) => ({ cell: 0, faction, classification: { block } });

test('統計：只算玩家自己的手、擋下次數、造成傷害、剩餘血量', () => {
  const moves = [mv('gojo'), mv('sukuna'), mv('gojo', true), mv('sukuna'), mv('gojo', true)];
  assert.deepEqual(matchStats(moves, { gojo: 42, sukuna: 61 }), { moves: 3, blocks: 2, damage: 39, hpLeft: 42 });
});

test('統計：沒有血量資料也不會壞', () => {
  assert.deepEqual(matchStats([], null), { moves: 0, blocks: 0, damage: 0, hpLeft: 0 });
});

test('評價', () => {
  assert.equal(rankOf('win', { hpLeft: 1, moves: 3 }), 'S');
  assert.equal(rankOf('draw', { hpLeft: 70 }), 'S');
  assert.equal(rankOf('draw', { hpLeft: 40 }), 'A');
  assert.equal(rankOf('draw', { hpLeft: 10 }), 'B');
  assert.equal(rankOf('lose', { moves: 4 }), 'B');
  assert.equal(rankOf('lose', { moves: 3 }), 'C');
  assert.equal(rankOf('lose', { moves: 2 }), 'D');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Board, BLACK, WHITE } from '../js/go/board.js';
import { trueEyes, analyzeLife } from '../js/go/life.js';

// 從字串擺盤：X 黑、O 白、. 空
function setup(rows) {
  const n = rows.length, b = new Board(n);
  rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch !== '.') b.stones[y * n + x] = ch === 'X' ? BLACK : WHITE; }));
  return b;
}

test('corner group with two true eyes is alive', () => {
  const b = setup([
    '.X.X.',
    'XXXXX',
    '.....',
    '.....',
    '.....',
  ]);
  const r = analyzeLife(b);
  assert.equal(r.alive.length, 1);
  assert.equal(r.alive[0].color, BLACK);
  assert.deepEqual(r.alive[0].eyes.sort((a, c) => a - c), [0, 2, 4]);
});

test('false eye (opponent on edge diagonal) does not count', () => {
  const b = setup([
    '.X.X.',
    'XXOXX',
    '.....',
    '.....',
    '.....',
  ]);
  const eyes = trueEyes(b).map((e) => e.i);
  assert.ok(!eyes.includes(2));
});

test('single eye is not alive', () => {
  const b = setup([
    '.X...',
    'XX...',
    '.....',
    '.....',
    '.....',
  ]);
  assert.equal(analyzeLife(b).alive.length, 0);
  assert.deepEqual(trueEyes(b).map((e) => e.i), [0]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY, RED, BLUE, other, createBoard, flipsFor, legalMoves, applyMove,
  count, isCorner, CORNERS, toCoord, fromCoord,
} from '../js/core/rules.js';

test('開局 4 子，紅方有 4 個合法步', () => {
  const b = createBoard();
  assert.deepEqual(count(b), { red: 2, blue: 2, empty: 60 });
  assert.deepEqual(legalMoves(b, RED), [19, 26, 37, 44]);
  assert.equal(other(RED), BLUE);
});

test('紅下 D3 翻掉 D4', () => {
  const b = createBoard();
  assert.deepEqual(applyMove(b, 19, RED), [27]);
  assert.equal(b[19], RED);
  assert.equal(b[27], RED);
  assert.deepEqual(count(b), { red: 4, blue: 1, empty: 59 });
});

test('座標轉換', () => {
  assert.equal(toCoord(19), 'D3');
  assert.equal(fromCoord('H8'), 63);
  assert.equal(fromCoord('a1'), 0);
});

test('不合法落子會 throw，棋盤不變', () => {
  const b = createBoard();
  assert.throws(() => applyMove(b, 0, RED));
  assert.throws(() => applyMove(b, 27, RED)); // 已有子
  assert.deepEqual(count(b), { red: 2, blue: 2, empty: 60 });
});

test('八個方向都會翻', () => {
  const b = new Int8Array(64);
  // 中心 D4(27)，周圍一圈放藍，再外一圈放紅
  const c = 27;
  for (const [dr, dc] of [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]]) {
    b[c + dr * 8 + dc] = BLUE;
    b[c + 2 * dr * 8 + 2 * dc] = RED;
  }
  assert.equal(flipsFor(b, c, RED).length, 8);
});

test('不會跨過棋盤左右邊界翻子', () => {
  const b = new Int8Array(64);
  // H1(7) 藍，A2(8) 紅：在 G1(6) 下紅不能往右「繞行」到 A2
  b[7] = BLUE; b[8] = RED;
  assert.deepEqual(flipsFor(b, 6, RED), []);
  // A 欄：A3(16) 下紅，H2(15) 藍、G2(14) 紅：往左上不能繞
  const b2 = new Int8Array(64);
  b2[15] = BLUE; b2[14] = RED;
  assert.deepEqual(flipsFor(b2, 16, RED), []);
});

test('isCorner 只對四角為真', () => {
  assert.deepEqual(CORNERS, [0, 7, 56, 63]);
  for (let i = 0; i < 64; i++) assert.equal(isCorner(i), CORNERS.includes(i));
  assert.equal(EMPTY, 0);
});

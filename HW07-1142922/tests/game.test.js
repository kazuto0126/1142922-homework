import test from 'node:test';
import assert from 'node:assert/strict';
import { RED, BLUE, count } from '../js/core/rules.js';
import { Game } from '../js/core/game.js';
import { flipWaves } from '../js/core/flipOrder.js';

const boardOf = cells => { const b = new Int8Array(64); for (const [i, s] of cells) b[i] = s; return b; };

test('第一手紅 D3 後換藍，並記錄', () => {
  const g = new Game();
  assert.equal(g.turn, RED);
  const r = g.play(19, RED);
  assert.deepEqual(r.flips, [27]);
  assert.equal(r.passed, null);
  assert.equal(g.turn, BLUE);
  assert.equal(g.moveNo, 1);
  assert.deepEqual(g.log[0], { side: RED, idx: 19, flips: [27], coord: 'D3' });
});

test('非玩家回合 play 會被拒絕，不合法也拒絕', () => {
  const g = new Game();
  assert.ok(g.play(19, RED));
  const before = Array.from(g.board);
  assert.equal(g.play(26, RED), null);   // 不是紅方回合
  assert.equal(g.play(0, BLUE), null);   // 不合法
  assert.deepEqual(Array.from(g.board), before);
  assert.equal(g.turn, BLUE);
});

test('pass 與雙方皆無步', () => {
  const cases = [
    { name: '對方無步 → 跳過對方，仍輪到自己',
      cells: [[0, RED], [1, BLUE], [8, RED], [9, BLUE]], move: 2,
      expect: { passed: BLUE, over: false, turn: RED } },
    { name: '雙方都無步 → 結束',
      cells: [[0, RED], [1, BLUE]], move: 2,
      expect: { passed: null, over: true, winner: RED } },
  ];
  for (const c of cases) {
    const g = new Game(boardOf(c.cells), RED);
    const r = g.play(c.move, RED);
    assert.ok(r, c.name);
    assert.equal(r.passed, c.expect.passed, c.name);
    assert.equal(r.over, c.expect.over, c.name);
    if (c.expect.turn) assert.equal(g.turn, c.expect.turn, c.name);
    if (c.expect.winner) assert.equal(r.winner, c.expect.winner, c.name);
    if (r.over) assert.equal(g.play(10, RED), null, c.name + '：結束後不能再下');
  }
});

test('棋盤下滿 → 結束，依子數判勝', () => {
  const b = new Int8Array(64).fill(BLUE);
  for (let i = 0; i < 40; i++) b[i] = RED;
  b[63] = 0; b[62] = BLUE; b[61] = RED;
  const g = new Game(b, RED);
  const r = g.play(63, RED);
  assert.equal(r.over, true);
  assert.equal(count(g.board).empty, 0);
  assert.equal(r.winner, RED);
});

test('佔角：corner 為真並記錄是誰佔的', () => {
  const g = new Game(boardOf([[1, BLUE], [2, RED], [20, BLUE]]), RED);
  const r = g.play(0, RED);
  assert.equal(r.corner, true);
  assert.equal(g.corners[0], RED);
  assert.equal(g.corners[63], 0);
});

test('一次翻 6 顆以上是 bigFlip', () => {
  const cells = [[0, RED]];
  for (let i = 1; i <= 6; i++) cells.push([i, BLUE]);
  const g = new Game(boardOf([...cells, [30, BLUE]]), RED);
  const r = g.play(7, RED);
  assert.equal(r.flips.length, 6);
  assert.equal(r.bigFlip, true);
});

test('restart 回到開局', () => {
  const g = new Game();
  g.play(19, RED);
  g.restart();
  assert.equal(g.turn, RED);
  assert.equal(g.moveNo, 0);
  assert.deepEqual(g.log, []);
  assert.deepEqual(count(g.board), { red: 2, blue: 2, empty: 60 });
});

test('flipWaves 依距離由近到遠分組', () => {
  assert.deepEqual(flipWaves(27, [28, 29, 45]), [[28], [29, 45]]);
  assert.deepEqual(flipWaves(0, []), []);
});

test('玩家選蓋歐卡也是先手：setFirst(BLUE) 後藍先下，重新開始仍然藍先', () => {
  const g = new Game();
  g.setFirst(BLUE);
  assert.equal(g.turn, BLUE);
  assert.equal(g.play(19, RED), null, '紅不能先下');
  assert.ok(g.legal(BLUE).length > 0);
  const res = g.play(g.legal(BLUE)[0], BLUE);
  assert.ok(res && g.turn === RED);
  g.restart();
  assert.equal(g.turn, BLUE);
  assert.equal(g.moveNo, 0);
});

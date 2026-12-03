import test from 'node:test';
import assert from 'node:assert/strict';
import { SEA, LAND, floodLevel, lavaRadius, burnOrder, VOLCANO, BOARD_TOP, isFinalMove } from '../js/fx/endingPlan.js';

const inc = o => Object.values(o).every((v, i, a) => i === 0 || v >= a[i - 1]);

test('兩種結局的時間表都是依序往後排的', () => {
  assert.ok(inc(SEA), JSON.stringify(SEA));
  assert.ok(inc(LAND), JSON.stringify(LAND));
});

test('蓋歐卡贏：海面一開始在原位，結束時淹過棋盤', () => {
  assert.equal(floodLevel(0), floodLevel(SEA.rise));
  assert.ok(floodLevel(SEA.rise) < BOARD_TOP - 1);
  assert.ok(floodLevel(SEA.end) > BOARD_TOP + 0.3);
  for (let t = SEA.rise; t < SEA.end; t += 0.1) assert.ok(floodLevel(t + 0.1) >= floodLevel(t) - 1e-9, '只漲不退');
});

test('固拉多贏：熔岩海從火山擴散，開始燒棋子之前已經漫到棋盤', () => {
  assert.equal(lavaRadius(LAND.spread - 0.01), 0);
  const toBoard = Math.hypot(VOLCANO[0], VOLCANO[2]);
  assert.ok(lavaRadius(LAND.burn) > toBoard, `半徑 ${lavaRadius(LAND.burn)} 還沒到棋盤 ${toBoard}`);
});

test('藍棋子從離火山近的先燒', () => {
  const cells = [63, 0, 7, 56, 27];
  const pos = i => [(i & 7) - 3.5, 0, (i >> 3) - 3.5];
  const order = burnOrder(cells, pos);
  const d = i => Math.hypot(pos(i)[0] - VOLCANO[0], pos(i)[2] - VOLCANO[2]);
  for (let k = 1; k < order.length; k++) assert.ok(d(order[k]) >= d(order[k - 1]));
  assert.deepEqual([...order].sort(), [...cells].sort());
});

test('最後一擊：這一手下完對局就結束才算', () => {
  assert.equal(isFinalMove({ over: true }), true);
  assert.equal(isFinalMove({ over: false }), false);
});

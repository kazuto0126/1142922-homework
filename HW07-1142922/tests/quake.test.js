import test from 'node:test';
import assert from 'node:assert/strict';
import { hopPlan, hopHeight, hopSpin, QUAKE_LEVEL } from '../js/fx/quake.js';

const cells = [0, 7, 27, 28, 35, 36, 63];
const pos = i => ({ x: (i & 7) - 3.5, z: (i >> 3) - 3.5 });
const plan = (lv, at = 27) => hopPlan(cells, pos, pos(at), lv);
const of = (p, idx) => p.find(e => e.idx === idx);

test('翻 4 顆以上（2 級）整盤棋子就會被震起來，1 級不會', () => {
  assert.equal(QUAKE_LEVEL, 2);
  assert.deepEqual(plan(1), []);
  assert.equal(plan(2).length, cells.length);
});

test('跳動從落子點像波一樣往外傳：越近越早跳、跳得越高', () => {
  const p = plan(3);
  assert.ok(of(p, 28).delay < of(p, 63).delay, '近的先跳');
  assert.ok(of(p, 28).h > of(p, 63).h, '近的跳得高');
  assert.ok(of(p, 63).h > 0.8, '最遠的也要明顯飛起來');
});

test('是「震飛」不是小跳：3 級近處飛超過 1.5 格高，4 級超過 2.5 格高，而且越高級越高', () => {
  assert.ok(of(plan(3), 28).h > 1.5);
  assert.ok(of(plan(4), 28).h > 2.5);
  assert.ok(of(plan(2), 28).h < of(plan(3), 28).h);
});

test('3 級以上棋子在空中翻滾整圈（落地時顏色不變），4 級近處翻兩圈；2 級不翻滾', () => {
  for (const e of plan(3)) assert.ok(Number.isInteger(e.spins) && e.spins >= 1);
  assert.equal(of(plan(4), 28).spins, 2);
  for (const e of plan(2)) assert.equal(e.spins, 0);
});

test('被往落子點的反方向推出去（翻滾軸垂直於推的方向），落子點那格自己往上', () => {
  const e = of(plan(3), 28); // 28 在 27 的 +x 方向
  assert.ok(e.dx > 0.99 && Math.abs(e.dz) < 1e-9);
  assert.ok(e.push > 0);
  const self = of(plan(3), 27);
  assert.equal(self.push, 0);
});

test('越高飛越久（不是每顆都一樣 0.6 秒）', () => {
  const p = plan(4);
  assert.ok(of(p, 28).dur > of(p, 63).dur);
  assert.ok(of(p, 28).dur >= 1);
});

test('跳躍曲線：起點與終點都貼地，中間有高點，落地後還有一次小彈跳', () => {
  assert.equal(hopHeight(0), 0);
  assert.ok(Math.abs(hopHeight(1)) < 1e-9);
  const main = Math.max(...Array.from({ length: 50 }, (_, i) => hopHeight(i / 100)));
  const second = Math.max(...Array.from({ length: 30 }, (_, i) => hopHeight(0.7 + i / 100)));
  assert.ok(main > 0.9 && second > 0.1 && second < main * 0.4);
  for (let i = 0; i <= 100; i++) assert.ok(hopHeight(i / 100) >= 0);
});

test('翻滾進度：起跳時 0、在空中轉完、落地前就回到 1（落地時是平的）', () => {
  assert.equal(hopSpin(0), 0);
  assert.equal(hopSpin(0.65), 1);
  assert.equal(hopSpin(0.9), 1);
  assert.ok(hopSpin(0.3) > 0.2 && hopSpin(0.3) < 0.8);
});

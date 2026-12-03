import test from 'node:test';
import assert from 'node:assert/strict';
import { hopPlan, hopHeight, QUAKE_LEVEL } from '../js/fx/quake.js';

const cells = [0, 7, 27, 28, 35, 36, 63];
const pos = i => ({ x: (i & 7) - 3.5, z: (i >> 3) - 3.5 });

test('一次翻很多顆（3 級以上）才讓整盤棋子跳起來', () => {
  assert.equal(QUAKE_LEVEL, 3);
  assert.deepEqual(hopPlan(cells, pos, pos(27), 2), []);
  assert.equal(hopPlan(cells, pos, pos(27), 3).length, cells.length);
});

test('跳動從落子點像波一樣往外傳：越近越早跳、跳得越高', () => {
  const plan = hopPlan(cells, pos, pos(27), 3);
  const near = plan.find(p => p.idx === 28), far = plan.find(p => p.idx === 63);
  assert.ok(near.delay < far.delay, '近的先跳');
  assert.ok(near.h > far.h, '近的跳得高');
  assert.ok(far.h > 0, '最遠的也要跳');
});

test('4 級比 3 級跳得更高', () => {
  const h3 = hopPlan(cells, pos, pos(27), 3).find(p => p.idx === 36).h;
  const h4 = hopPlan(cells, pos, pos(27), 4).find(p => p.idx === 36).h;
  assert.ok(h4 > h3);
});

test('跳躍曲線：起點與終點都貼地，中間有高點，落地後還有一次小彈跳', () => {
  assert.equal(hopHeight(0), 0);
  assert.ok(Math.abs(hopHeight(1)) < 1e-9);
  const main = Math.max(...Array.from({ length: 50 }, (_, i) => hopHeight(i / 100)));
  const second = Math.max(...Array.from({ length: 30 }, (_, i) => hopHeight(0.7 + i / 100)));
  assert.ok(main > 0.9 && second > 0.1 && second < main * 0.4);
  for (let i = 0; i <= 100; i++) assert.ok(hopHeight(i / 100) >= 0);
});

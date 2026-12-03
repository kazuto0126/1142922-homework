import test from 'node:test';
import assert from 'node:assert/strict';
import { lookAroundPose, LOOK_AROUND_MS } from '../js/fx/lookAround.js';

const START = { pos: [2, 4.2, 14.8], target: [0, 3.2, -6] };   // 標題畫面的鏡頭
const HOME = { pos: [0, 11.5, 10.5], target: [0, 0, 0.3] };    // 對局預設視角
const near = (a, b, msg) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-6, `${msg}: ${a} vs ${b}`));

test('開始對戰的環顧：從標題鏡頭出發，最後剛好停在對局預設視角', () => {
  near(lookAroundPose(0, START, HOME).pos, START.pos, '起點位置');
  near(lookAroundPose(0, START, HOME).target, START.target, '起點目標');
  near(lookAroundPose(1, START, HOME).pos, HOME.pos, '終點位置');
  near(lookAroundPose(1, START, HOME).target, HOME.target, '終點目標');
});

test('中途繞著場地轉滿一圈（看到火山、海、天柱），而且一直往同一個方向轉、不會鑽到地面下', () => {
  let total = 0, prev = Math.atan2(START.pos[0], START.pos[2]);
  for (let i = 1; i <= 200; i++) {
    const { pos } = lookAroundPose(i / 200, START, HOME);
    const a = Math.atan2(pos[0], pos[2]);
    let d = a - prev; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
    assert.ok(d >= -1e-9, `第 ${i} 步倒轉了`);
    total += d; prev = a;
    assert.ok(pos[1] > 2, `第 ${i} 步太低：${pos[1]}`);
  }
  assert.ok(total > 2 * Math.PI - 0.5 && total < 2 * Math.PI + 0.5, `總共轉了 ${total} 弧度`);
});

test('環顧不會太久（玩家想趕快下棋）', () => {
  assert.ok(LOOK_AROUND_MS >= 4000 && LOOK_AROUND_MS <= 8000);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { STRIKE, arcPoint, chaseCam, waveStart } from '../js/fx/cornerStrikePlan.js';

const CRATER = [-34, 11.8, -26], CORNER = [-3.5, 0, -3.5];
const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const close = (a, b, eps = 1e-6) => a.every((v, i) => Math.abs(v - b[i]) < eps);

test('火球從火山口出發、最後落在被佔的角落，中途飛得比兩端都高', () => {
  assert.ok(close(arcPoint(0, CRATER, CORNER, 26), CRATER));
  assert.ok(close(arcPoint(1, CRATER, CORNER, 26), CORNER));
  const mid = arcPoint(0.5, CRATER, CORNER, 26);
  assert.ok(mid[1] > CRATER[1] + 5 && mid[1] > CORNER[1] + 5);
});

test('追隨鏡頭在物體後上方、看向前進方向', () => {
  for (const k of [0.2, 0.5, 0.8]) {
    const p = arcPoint(k, CRATER, CORNER, 26), ahead = arcPoint(k + 0.02, CRATER, CORNER, 26);
    const vel = sub(ahead, p);
    const cam = chaseCam(p, vel, { back: 8, up: 3 });
    assert.ok(dot(sub(p, cam.pos), vel) > 0, '鏡頭在後面');
    assert.ok(cam.pos[1] > p[1], '鏡頭在上方');
    assert.ok(dot(sub(cam.target, p), vel) > 0, '看向前方');
  }
});

test('大浪從海那一側（棋盤外、離角落夠遠）往角落衝', () => {
  for (const corner of [[-3.5, 0, -3.5], [3.5, 0, -3.5], [-3.5, 0, 3.5], [3.5, 0, 3.5]]) {
    const s = waveStart(corner, 32);
    const d = Math.hypot(s[0] - corner[0], s[2] - corner[2]);
    assert.ok(d > 25, '起點夠遠');
    assert.ok(Math.max(Math.abs(s[0]), Math.abs(s[2])) > 20, '起點在棋盤外的海上');
    assert.ok(s[0] > corner[0], '從東邊（海那側）來');
  }
});

test('演出時間：每段首尾相接，總長 3～4.5 秒', () => {
  for (const side of ['red', 'blue']) {
    const t = STRIKE[side];
    assert.ok(t.launch < t.impact && t.impact < t.back && t.back < t.end);
    assert.ok(t.end >= 3 && t.end <= 4.5, `${side} ${t.end}`);
  }
});

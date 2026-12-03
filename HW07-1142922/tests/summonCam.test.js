import test from 'node:test';
import assert from 'node:assert/strict';
import { legendShot, allyShot } from '../js/fx/summonCamPlan.js';

const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const len = a => Math.hypot(...a);
const norm = a => a.map(v => v / len(a));

test('神獸登場：鏡頭看向神獸那一側，並且站在神獸的對面（看得到正面與棋盤）', () => {
  const LEG = { red: [-5.6, 4.1, -7.6], blue: [5.7, 3.8, -7.6] };
  for (const side of ['red', 'blue']) {
    const s = legendShot(side, LEG[side]);
    const look = norm(sub(s.target, s.pos)), toLeg = norm(sub(LEG[side], s.pos));
    assert.ok(dot(look, toLeg) > 0.9, '神獸在畫面中央附近');
    assert.ok(Math.sign(s.pos[0]) === -Math.sign(LEG[side][0]), '鏡頭在另一側');
    assert.ok(s.pos[2] > 0, '鏡頭在棋盤前方');
    assert.ok(len(sub(LEG[side], s.pos)) > 10 && len(sub(LEG[side], s.pos)) < 22, '距離剛好框住全身');
  }
});

test('同陣營寶可夢：鏡頭從棋盤中央那側斜上方看向角落，四個角都看得到', () => {
  for (const corner of [[-3.5, 0, -3.5], [3.5, 0, -3.5], [-3.5, 0, 3.5], [3.5, 0, 3.5]]) {
    const s = allyShot(corner);
    const toCorner = norm(sub(corner, s.pos)), look = norm(sub(s.target, s.pos));
    assert.ok(dot(look, toCorner) > 0.85, '角落在畫面中');
    assert.ok(s.pos[1] > 3, '從上方看');
    assert.ok(len([s.pos[0], s.pos[2]]) < len([corner[0], corner[2]]) + 4, '不會跑到棋盤外的背景模型裡');
    assert.ok(len(sub(corner, s.pos)) > 5 && len(sub(corner, s.pos)) < 11);
  }
});

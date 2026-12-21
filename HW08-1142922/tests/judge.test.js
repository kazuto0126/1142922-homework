import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgeMove, comboOf, isComboMilestone, ninjaRank, turningPoint } from '../js/core/judge.js';

test('judgeMove grades the winrate change of the player move', () => {
  assert.equal(judgeMove(0.5, 0.56), 'brilliant');
  assert.equal(judgeMove(0.5, 0.49), 'good');
  assert.equal(judgeMove(0.5, 0.44), 'slack');
  assert.equal(judgeMove(0.5, 0.3), 'blunder');
  assert.equal(judgeMove(undefined, 0.5), null);
  assert.equal(judgeMove(0.5, NaN), null);
});

test('comboOf counts the trailing run of good moves', () => {
  assert.equal(comboOf([]), 0);
  assert.equal(comboOf(['good', 'brilliant', 'good']), 3);
  assert.equal(comboOf(['good', 'blunder', 'good', 'good']), 2);
  assert.equal(comboOf(['good', 'slack']), 0);
  assert.equal(comboOf(['good', null]), 0);
});

test('combo milestones', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 8, 12, 14, 16].filter(isComboMilestone), [3, 5, 8, 12, 16]);
});

test('ninjaRank: accuracy, win and help penalty', () => {
  const perfect = Array(10).fill('good');
  assert.equal(ninjaRank({ grades: perfect, won: true }).title, '火影');
  assert.equal(ninjaRank({ grades: perfect, won: false }).title, '上忍');
  assert.equal(ninjaRank({ grades: ['good', 'slack'], won: false }).title, '中忍');
  assert.equal(ninjaRank({ grades: ['blunder', 'slack', 'good'], won: false }).title, '下忍');
  assert.equal(ninjaRank({ grades: ['blunder'], won: true }).title, '上忍');
  // 用了太多寫輪眼／逆轉，滿分也當不了火影
  const helped = ninjaRank({ grades: perfect, won: true, hints: 3, undos: 4 });
  assert.equal(helped.title, '上忍');
  assert.ok(Math.abs(helped.accuracy - 0.79) < 1e-9);
  const r = ninjaRank({ grades: ['brilliant', 'good', 'slack', 'blunder', null] });
  assert.deepEqual([r.judged, r.brilliant, r.good, r.slack, r.blunder], [4, 1, 1, 1, 1]);
});

test('turningPoint finds the biggest swing, ignores small ones', () => {
  assert.equal(turningPoint([]), null);
  assert.equal(turningPoint([{ n: 1, b: 0.5 }, { n: 3, b: 0.52 }]), null);
  const tp = turningPoint([{ n: 1, b: 0.5 }, { n: 3, b: 0.55 }, { n: 5, b: 0.2 }, { n: 7, b: 0.3 }]);
  assert.equal(tp.n, 5);
  assert.ok(tp.delta < -0.3);
});

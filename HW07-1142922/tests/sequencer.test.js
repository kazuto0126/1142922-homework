import test from 'node:test';
import assert from 'node:assert/strict';
import { createSequencer } from '../js/core/sequencer.js';

const tick = ms => new Promise(r => setTimeout(r, ms));

test('sequencer 依序執行而且 busy 正確', async () => {
  const seq = createSequencer();
  const order = [];
  assert.equal(seq.busy, false);
  const a = seq.run(async () => { await tick(20); order.push('a'); });
  const b = seq.run(async () => { order.push('b'); });
  assert.equal(seq.busy, true);
  await Promise.all([a, b]);
  assert.deepEqual(order, ['a', 'b']);
  assert.equal(seq.busy, false);
});

test('前一個工作 throw 不會卡住後面的工作', async () => {
  const seq = createSequencer();
  const bad = seq.run(async () => { throw new Error('boom'); });
  const good = seq.run(async () => 42);
  await assert.rejects(bad, /boom/);
  assert.equal(await good, 42);
  assert.equal(seq.busy, false);
});

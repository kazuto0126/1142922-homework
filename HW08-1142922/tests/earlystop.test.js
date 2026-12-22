import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, fromGtp } from '../js/go/board.js';
import { Engine } from '../js/ai/engine.js';
import { Search } from '../js/ai/search.js';

test('early stop: a leader that can no longer be caught ends the search', () => {
  const s = new Search(async () => []);
  s.root = { n: 300, children: [{ n: 200 }, { n: 60 }, { n: 40 }] };
  // 100 new visits in 1000 ms → 0.1 per ms; 1500 ms left → at most ~150 more; lead 140 → keep searching
  assert.equal(s._settled(1000, 2500, 150, 200, Infinity), false);
  s.root.children[0].n = 260;   // lead 200 → the choice cannot change any more
  assert.equal(s._settled(1000, 2500, 150, 200, Infinity), true);
  assert.equal(s._settled(100, 2500, 150, 200, Infinity), false, 'never before minMs');
});

test('early stop: enough visits (reused ones included) ends the search', () => {
  const s = new Search(async () => []);
  s.root = { n: 420, children: [{ n: 150 }, { n: 140 }] };
  assert.equal(s._settled(200, 2500, 150, 400, 400), true);
  assert.equal(s._settled(200, 2500, 150, 400, 500), false);
});

test('engine with earlyStop answers quickly from a pondered tree', async () => {
  const e = new Engine(null, { batch: 2 });   // fallback evaluator: no network needed
  const g = new Game(9, 7.5); g.play(fromGtp('E5', 9));
  await e.think(g, { timeMs: 1e9, maxVisits: 300 });   // stands in for pondering while the human thinks
  const g2 = g.clone(); g2.play(e.search.summary().best);
  const t0 = Date.now();
  const { move, summary } = await e.think(g2, { timeMs: 5000, earlyStop: true, targetVisits: 30 });
  assert.ok(Date.now() - t0 < 2000, 'the reused subtree already holds enough visits');
  assert.ok(summary.visits >= 30);
  assert.ok(g2.isLegal(move));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, fromGtp, PASS, BLACK } from '../js/go/board.js';
import { KataNet, evaluateGames } from '../js/ai/nn.js';
import { Engine } from '../js/ai/engine.js';
import { fillFeatures, NUM_SPATIAL, NUM_GLOBAL, currentArea } from '../js/ai/features.js';
import { fallbackEvaluate } from '../js/ai/fallback.js';

const net = await KataNet.create();
const run = (s, g, B, n) => net.runRaw(s, g, B, n);
const setup = (n, list) => { const g = new Game(n, 7.5); for (const m of list) g.play(m === 'pass' ? PASS : fromGtp(m, n)); return g; };

test('empty 9x9 matches the official KataGo raw output', async () => {
  const [r] = await evaluateGames(run, [new Game(9, 7.5)], [0]);
  // reference: katago kata-raw-nn 0 → E6 0.244493, whiteWin 0.730105
  assert.ok(Math.abs(r.policy[fromGtp('E6', 9)] - 0.244493) < 1e-4);
  assert.ok(Math.abs((1 - r.winrate) - 0.730105) < 1e-3);
});

test('ladder feature marks a working ladder', () => {
  // white C3 in atari (B3, C2, D3 black, D4 black blocks the escape): extending at C4 only reaches 2 liberties
  const g = setup(9, ['B3', 'C3', 'C2', 'pass', 'D4', 'pass', 'D3']);
  const sp = new Float32Array(NUM_SPATIAL * 81), gl = new Float32Array(NUM_GLOBAL);
  fillFeatures(g, sp, 0, gl, 0, 0);
  assert.equal(sp[14 * 81 + fromGtp('C3', 9)], 1, 'stone in a working ladder is flagged');
});

test('current area: lone stone owns the whole empty board', () => {
  const g = setup(9, ['E5']);
  const a = currentArea(g.board);
  assert.ok(a.every((v) => v === BLACK));
});

test('engine answers with a legal move and honest winrates', async () => {
  const g = setup(9, ['E5', 'F5', 'E6', 'F6', 'G5', 'A1', 'G6', 'A2', 'F4', 'A3']);
  const e = new Engine(run, { batch: 2 });
  const { move, summary } = await e.think(g, { timeMs: 1e9, maxVisits: 40 });
  assert.ok(g.isLegal(move));
  assert.ok(summary.visits >= 40);
  for (const c of summary.candidates) assert.ok(c.winrate >= 0 && c.winrate <= 1);
  assert.ok(summary.winrate > 0.9, 'black is clearly winning here');
});

test('engine does not pass while the opponent still has a gain', async () => {
  const g = setup(9, ['E5', 'pass']);
  const e = new Engine(run, { batch: 2 });
  const { move } = await e.think(g, { timeMs: 1e9, maxVisits: 30 });
  assert.notEqual(move, PASS);
});

test('fallback evaluator returns a normalized policy', () => {
  const r = fallbackEvaluate(new Game(9, 7.5));
  const s = r.policy.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(s - 1) < 1e-4);
  assert.ok(r.winrate > 0 && r.winrate < 1);
});

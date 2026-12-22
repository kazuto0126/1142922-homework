import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENES, HINTS, CHAPTERS, TOTAL_MS, gameOf, movesOf } from '../js/core/showcase.js';
import { chainSteps } from '../js/go/links.js';
import { Game, BLACK, WHITE } from '../js/go/board.js';

const libs = (g, i) => chainSteps(g.board, i).libs.length;
/** 照規則一手一手下，回傳每一手提了幾子；不合法就讓測試失敗 */
function playAll(g, moves) {
  return moves.map((m) => { assert.equal(g.whyIllegal(m), null, `(${m % 9},${(m / 9) | 0}) 不合法`); return g.play(m).length; });
}

test('every set-up position is reached by legal alternating moves without a capture', () => {
  for (const [name, s] of Object.entries(SCENES)) {
    const moves = Array.isArray(s) ? s.map((m) => m.i) : s.moves, g = new Game(9, 7.5);
    assert.ok(playAll(g, moves).every((n) => n === 0), `${name} 擺到一半有子被提掉`);
    assert.equal(g.toPlay, BLACK);
  }
  assert.throws(() => movesOf('X X\nO .'));
});

test('the first six stones are part of the next position, so it can fast-forward without moving anything', () => {
  const g = gameOf(SCENES.battle.moves);
  SCENES.duel.forEach((m, k) => assert.equal(g.board.stones[m.i], k % 2 ? WHITE : BLACK));
});

test('liberties go from safe to two to one, and running still gets captured', () => {
  const s = SCENES.battle, g = gameOf(s.moves);
  assert.ok(libs(g, s.strong) >= 3); assert.equal(libs(g, s.weak), 2);
  assert.deepEqual(playAll(g, [s.atari.i]), [0]); assert.equal(libs(g, s.weak), 1);
  assert.deepEqual(playAll(g, [s.run.i]), [0]); assert.equal(libs(g, s.weak), 1);
  assert.deepEqual(playAll(g, [s.capture.i]), [4]);
});

test('the greedy move loses six stones, the correct one saves them', () => {
  const s = SCENES.trap, bad = gameOf(s.moves), good = gameOf(s.moves);
  assert.deepEqual(playAll(bad, [s.slip.i, s.punish.i]), [0, 6]);
  assert.deepEqual(playAll(good, [s.rescue.i, s.reply.i]), [0, 0]);
  assert.ok(libs(good, s.rescue.i) >= 2);
  // 寫輪眼的三個點都能下，由好到壞
  assert.ok(HINTS.every((h) => good.whyIllegal(h.i) === null));
  assert.deepEqual([...HINTS].sort((a, b) => b.winrate - a.winrate), HINTS);
});

test('the finished board has no neutral point and black wins', () => {
  const { black, white, owner } = gameOf(SCENES.final.moves).score();
  assert.deepEqual([black, white], [47, 41.5]);
  assert.ok([...owner].every((o) => o !== 0));
});

test('the show lasts about a minute and every chapter after the opening has a caption', () => {
  assert.ok(TOTAL_MS >= 50000 && TOTAL_MS <= 65000, `${TOTAL_MS} ms`);
  assert.equal(new Set(CHAPTERS.map((c) => c.id)).size, CHAPTERS.length);
  for (const c of CHAPTERS.slice(1)) assert.ok(c.title && c.text.length, c.id);
});

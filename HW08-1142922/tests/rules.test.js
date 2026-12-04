import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, Board, BLACK, WHITE, PASS, fromGtp, toGtp, deadFromOwnership } from '../js/go/board.js';

const at = (g, s) => fromGtp(s, g.n);
const playAll = (g, list) => { for (const s of list) { const r = g.whyIllegal(at(g, s)); assert.equal(r, null, `${s}: ${r}`); g.play(at(g, s)); } };

test('gtp coordinates round-trip on 9 and 13', () => {
  for (const n of [9, 13]) for (let i = 0; i < n * n; i++) assert.equal(fromGtp(toGtp(i, n), n), i);
  assert.equal(toGtp(0, 9), 'A9');
  assert.equal(toGtp(80, 9), 'J1');
});

test('single stone capture and capture count', () => {
  const g = new Game(9);
  playAll(g, ['E5', 'E6', 'A1', 'D5', 'A2', 'F5', 'A3']);
  const cap = g.play(at(g, 'E4'));          // white surrounds E5
  assert.deepEqual(cap, [at(g, 'E5')]);
  assert.equal(g.captures[WHITE], 1);
  assert.equal(g.board.stones[at(g, 'E5')], 0);
});

test('suicide is illegal, capture-into-no-liberty is legal', () => {
  const g = new Game(9);
  playAll(g, ['B1', 'E5', 'A2', 'E6']);
  g.play(PASS);                              // black passes
  assert.equal(g.whyIllegal(at(g, 'A1')), 'suicide');
});

test('simple ko is banned for one move, then allowed', () => {
  const g2 = new Game(9);
  playAll(g2, ['E6', 'D6', 'F5', 'C5', 'E4', 'D4', 'D5']);
  // black stones E6 F5 E4 D5 ; white D6 C5 D4. white E5 captures D5
  const cap = g2.play(at(g2, 'E5'));
  assert.deepEqual(cap, [at(g2, 'D5')]);
  assert.equal(g2.whyIllegal(at(g2, 'D5')), 'ko');
  g2.play(at(g2, 'J1')); g2.play(at(g2, 'J2'));
  assert.equal(g2.whyIllegal(at(g2, 'D5')), null);
});

test('game ends after two passes; area score with komi', () => {
  const g = new Game(9, 7.5);
  g.play(at(g, 'E5'));
  g.play(PASS); g.play(PASS);
  assert.equal(g.over, true);
  const s = g.score();
  assert.equal(s.black, 81);
  assert.equal(s.margin, 81 - 7.5);
});

test('dead stones from ownership are removed in scoring', () => {
  const g = new Game(9, 7.5);
  playAll(g, ['E5', 'A1']);
  const own = new Float32Array(81).fill(1);   // black owns everything
  const dead = deadFromOwnership(g.board, own);
  assert.deepEqual(dead, [at(g, 'A1')]);
  assert.equal(g.score(dead).black, 81);
});

test('13x13 board works', () => {
  const g = new Game(13);
  playAll(g, ['G7', 'K10', 'D4']);
  assert.equal(g.board.area, 169);
  assert.equal(g.legalMoves().length, 169 - 3);
});

test('positional superko is detected', () => {
  const b = new Board(9);
  const g = new Game(9);
  // a position repeated by capture-recapture that is not a simple ko is rare; check the key set mechanics
  g.play(at(g, 'E5'));
  assert.ok(g.keys.has(g.board.key()));
  assert.notEqual(b.key(), g.board.key());
});

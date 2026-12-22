import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, PASS, BLACK, fromGtp, deadFromOwnership } from '../js/go/board.js';
import { KataNet } from '../js/ai/nn.js';
import { Engine, acceptPass, isSettled } from '../js/ai/engine.js';

const net = await KataNet.create();
const engine = () => new Engine((s, g, B, n) => net.runRaw(s, g, B, n), { batch: 2 });
const play = (list) => { const g = new Game(9, 7.5); for (const m of list.split(',')) g.play(fromGtp(m, 9)); return g; };
const REAL = { timeMs: 1800, minVisits: 24, earlyStop: true, targetVisits: 250, friendlyPass: true };   // same as the game

// White is far ahead; the eight black stones in the top left are dead but still on the board.
const DEAD_ON_BOARD = 'F5,D5,E3,C3,F7,G3,F4,E6,F6,E8,E2,F8,C6,D6,C5,C4,C8,D8,B5,E4,F3,C9,B8,B9,G8,B4,C2,B2,D3,D4,B1,G9,H9,H8,F9,G7,H7,G9,A2,B3,G8,C1,D1,G9,A4,A3,G8,A1,J8,C1,E7,D7,B1,G2,C1,H5,H4,G4,H3,H2,G1,F1,F2,H1,J2,J4,J3,J1,J3,H3,C7,A8,A6,A5,D9,E9,A4,G9,G6,A5,B7,A9,F9,D9,G9,A7,A4,J2,J6,A5,J5,G5';
// The game from the intro video: black wins 50 : 38.5.
const BLACK_WINS = 'E5,F4,E4,F5,F6,G6,D3,D4,D5,F2,C4,G7,F3,G3,E2,E3,F7,G8,F3,G9,E3,H9,F8,J8,F9,F1,C2,A8,B2,B8,A2,A9,B1,B9,D1,H6,C8,H3,C9,J5,A7,H4,B7,J6,E1,G2';

test('when to answer a pass with a pass', () => {
  assert.equal(acceptPass({ margin: 20, settled: true, passes: 0 }), false, 'the opponent has not passed');
  assert.equal(acceptPass({ margin: 0.5, settled: true, passes: 1 }), true, 'winning and nothing left to play');
  assert.equal(acceptPass({ margin: 20, settled: false, passes: 1 }), false, 'one stray pass does not end an open game');
  assert.equal(acceptPass({ margin: 20, settled: false, passes: 2 }), true, 'passing twice in a row means it');
  assert.equal(acceptPass({ margin: -3, settled: true, passes: 1 }), false, 'behind: try once more');
  assert.equal(acceptPass({ margin: -3, settled: true, passes: 2 }), true, 'behind and settled: accept the loss');
  assert.equal(acceptPass({ margin: -3, settled: false, passes: 5 }), false, 'behind in an open position: play on');
});

test('settled means at most 5% loose points', () => {
  const own = new Float32Array(81).fill(1), owner = new Int8Array(81).fill(1);
  own.fill(0.2, 0, 4); assert.equal(isSettled(own, owner), true);
  own.fill(-0.2, 0, 5); assert.equal(isSettled(own, owner), false);
  own.fill(1); owner.fill(0, 0, 5); assert.equal(isSettled(own, owner), false, 'open space that touches both colours');
});

test('dead stones left on the board are counted as dead, before and after the final passes', async () => {
  const e = engine(), g = play(DEAD_ON_BOARD), margins = [];
  for (let k = 0; k < 3; k++) {
    const dead = deadFromOwnership(g.board, await e.finalOwnership(g));
    assert.ok(dead.includes(fromGtp('C7', 9)) && dead.includes(fromGtp('B5', 9)), `dead group recognised after ${k} passes`);
    margins.push(g.score(dead).margin); if (k < 2) g.play(PASS);
  }
  assert.deepEqual(margins, [-29.5, -29.5, -29.5]);
});

test('a winning engine ends the game when the player passes', async () => {
  const g = play(DEAD_ON_BOARD); g.play(PASS);
  const { move, summary } = await engine().think(g, REAL);
  assert.equal(move, PASS); assert.equal(summary.winrate, 1); assert.equal(summary.toPlay, g.toPlay);
});

test('a losing engine accepts the loss after at most two passes', async () => {
  const e = engine(), g = play(BLACK_WINS); let passes = 0;
  while (!g.over && passes < 5) { g.play(PASS); passes++; if (!g.over) g.play((await e.think(g, REAL)).move); }
  assert.ok(g.over && passes <= 2, `took ${passes} passes`);
  assert.equal(g.score(deadFromOwnership(g.board, await e.finalOwnership(g))).margin, 11.5);
  assert.equal(g.moves.at(-1).move, PASS); assert.equal(g.toPlay, BLACK);
});

test('one pass in an open game does not end it, with the network or the fallback engine', async () => {
  for (const e of [engine(), new Engine(null, { batch: 1 })]) for (const list of ['E5,C3', 'E5,C3,G7,G3,C6,E3,F6,D5']) {
    const g = play(list); g.play(PASS);
    const { move, summary } = await e.think(g, { ...REAL, timeMs: 400 });
    assert.notEqual(move, PASS); assert.ok(g.isLegal(move)); assert.ok(summary.winrate >= 0 && summary.winrate <= 1);
  }
});

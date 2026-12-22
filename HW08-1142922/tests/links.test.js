import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Board, BLACK, WHITE } from '../js/go/board.js';
import { stoneLinks, edgeOwners, chainSteps, safety } from '../js/go/links.js';

const put = (b, pts, c) => { for (const [x, y] of pts) b.play(y * b.n + x, c); };

test('links join orthogonally adjacent stones of the same colour, once per pair', () => {
  const b = new Board(9);
  put(b, [[0, 0], [1, 0], [1, 1]], BLACK);
  put(b, [[2, 0], [5, 5]], WHITE);
  const L = stoneLinks(b).map(([a, c, col]) => [Math.min(a, c), Math.max(a, c), col]).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  assert.deepEqual(L, [[0, 1, BLACK], [1, 10, BLACK]]);
});

test('diagonal stones are not linked', () => {
  const b = new Board(9);
  put(b, [[3, 3], [4, 4]], WHITE);
  assert.equal(stoneLinks(b).length, 0);
});

test('edge owners walk the border clockwise from the top-left corner', () => {
  const n = 3, own = new Float32Array(9);
  own[0] = 1; own[2] = -1;
  const e = edgeOwners(own, n);
  assert.equal(e.length, 4 * (n - 1));
  assert.equal(e[0], 1);            // (0,0)
  assert.equal(e[2], -1);           // (2,0) top-right corner
});

test('chain steps walk outwards from the played stone and find every liberty once', () => {
  const b = new Board(9), at = (x, y) => y * 9 + x;
  put(b, [[4, 4], [5, 4], [6, 4], [6, 5]], BLACK);
  put(b, [[4, 3], [3, 4]], WHITE);
  const { chain, libs } = chainSteps(b, at(4, 4));
  assert.deepEqual(chain.map((c) => [c.i, c.step]), [[at(4, 4), 0], [at(5, 4), 1], [at(6, 4), 2], [at(6, 5), 3]]);
  assert.deepEqual(libs.map((l) => l.i).sort((p, q) => p - q), b.libPoints(at(4, 4)).sort((p, q) => p - q));
  assert.equal(new Set(libs.map((l) => l.i)).size, libs.length);
  assert.equal(libs.find((l) => l.i === at(4, 5)).step, 1);     // 出發的那顆子旁邊
  assert.equal(libs.find((l) => l.i === at(6, 6)).step, 4);     // 最遠那顆子的下方
});

test('chain steps stay on the board at the corners and ignore empty points', () => {
  const b = new Board(9);
  put(b, [[0, 0], [8, 8]], BLACK);
  assert.deepEqual(chainSteps(b, 0).libs.map((l) => l.i).sort((p, q) => p - q), [1, 9]);
  assert.deepEqual(chainSteps(b, 80).libs.map((l) => l.i).sort((p, q) => p - q), [71, 79]);
  assert.deepEqual(chainSteps(b, 40), { chain: [], libs: [] });
});

test('safety colour depends on how many liberties are left', () => {
  assert.deepEqual([1, 2, 3, 8].map(safety), ['danger', 'warn', 'safe', 'safe']);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Board, BLACK, WHITE } from '../js/go/board.js';
import { stoneLinks, edgeOwners } from '../js/go/links.js';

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

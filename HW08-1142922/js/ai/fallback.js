// Fallback evaluator used when the network cannot load (no WASM, model fetch failed).
// Policy: tactical heuristics (capture, escape atari, atari, no own-eye filling, edge penalty).
// Value / ownership: a handful of light random playouts with Tromp-Taylor scoring.

import { EMPTY, BLACK, PASS, other } from '../go/board.js';

const PLAYOUTS = 24;

function isOwnEye(b, i, c) {
  let own = 0, tot = 0;
  for (let k = 0; k < 4; k++) { const q = b.nbr[i * 4 + k]; if (q < 0) continue; tot++; if (b.stones[q] === c) own++; }
  return own === tot;
}

function heuristicPolicy(g) {
  const b = g.board, A = b.area, n = b.n, c = g.toPlay, o = other(c);
  const w = new Float32Array(A + 1);
  let sum = 0;
  for (let i = 0; i < A; i++) {
    if (!g.isLegal(i)) continue;
    let s = 1;
    const x = i % n, y = (i / n) | 0, edge = Math.min(x, y, n - 1 - x, n - 1 - y);
    if (edge === 0) s *= 0.15; else if (edge === 1) s *= 0.6;
    if (isOwnEye(b, i, c)) s *= 0.001;
    for (let k = 0; k < 4; k++) {
      const q = b.nbr[i * 4 + k];
      if (q < 0 || b.stones[q] === EMPTY) continue;
      const l = b.libs(q, 3);
      if (b.stones[q] === o) { if (l === 1) s *= 30; else if (l === 2) s *= 3; }
      else if (l === 1) s *= 12;
    }
    w[i] = s; sum += s;
  }
  w[A] = sum > 0 ? sum * 0.002 + (g.passes ? sum * 0.05 : 0) : 1;
  sum += w[A];
  for (let i = 0; i <= A; i++) w[i] /= sum;
  return w;
}

function playout(g, rnd) {
  const b = g.board.clone(), A = b.area;
  let c = g.toPlay, passes = 0;
  for (let t = 0; t < A * 3 && passes < 2; t++) {
    let played = false;
    const start = Math.floor(rnd() * A);
    for (let k = 0; k < A; k++) {
      const i = (start + k) % A;
      if (b.stones[i] !== EMPTY || isOwnEye(b, i, c) || !b.isLegal(i, c)) continue;
      b.play(i, c); played = true; break;
    }
    passes = played ? 0 : passes + 1;
    c = other(c);
  }
  return b.areaOwners();
}

let seed = 12345;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

export function fallbackEvaluate(g) {
  const A = g.board.area, own = new Float32Array(A);
  let wins = 0, leadSum = 0;
  const sign = g.toPlay === BLACK ? 1 : -1;
  for (let p = 0; p < PLAYOUTS; p++) {
    const o = playout(g, rnd);
    let s = 0;
    for (let i = 0; i < A; i++) { s += o[i]; own[i] += o[i] / PLAYOUTS; }
    const margin = sign * (s - g.komi);
    leadSum += margin;
    if (margin > 0) wins++;
  }
  return { policy: heuristicPolicy(g), winrate: (wins + 0.5) / (PLAYOUTS + 1), lead: leadSum / PLAYOUTS, ownership: own };
}


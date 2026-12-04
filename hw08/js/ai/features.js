// KataGo input features, version 7 (used by model version 8 networks), Chinese rules / simple ko.
// Mirrors KataGo's NNInputs::fillRowV7 for an n x n board where the net runs at exactly n x n.

import { EMPTY, BLACK, WHITE, PASS, other } from '../go/board.js';

export const NUM_SPATIAL = 22, NUM_GLOBAL = 19;

// ---------- ladders ----------
const LADDER_BUDGET = 400;

function hasFriend(board, p, c) {
  for (let k = 0; k < 4; k++) { const q = board.nbr[p * 4 + k]; if (q >= 0 && board.stones[q] === c) return true; }
  return false;
}

function ladderCaptured(board, stone, defenderToMove, budget) {
  if (budget.n-- <= 0) return false;
  const libs = board.libPoints(stone);
  const c = board.stones[stone], att = other(c);
  if (defenderToMove) {
    if (libs.length >= 2) return false;
    if (libs.length === 0) return true;
    // defender options: capture an adjacent attacker chain in atari, or extend
    const options = [libs[0]];
    const grp = []; board.chain(stone, grp);
    const seen = new Set();
    for (const p of grp) for (let k = 0; k < 4; k++) {
      const q = board.nbr[p * 4 + k];
      if (q < 0 || board.stones[q] !== att || seen.has(q)) continue;
      const ag = []; const al = []; board.chain(q, ag, al);
      for (const a of ag) seen.add(a);
      if (al.length === 1 && !options.includes(al[0])) options.push(al[0]);
    }
    for (const m of options) {
      if (!board.isLegal(m, c)) continue;
      const b2 = board.clone(); b2.play(m, c);
      const l2 = b2.libs(stone, 3);
      if (l2 >= 3) return false;
      if (l2 === 2 && !ladderCaptured(b2, stone, false, budget)) return false;
    }
    return true;
  }
  if (libs.length === 1) return true;
  if (libs.length !== 2) return false;
  // KataGo's pruning: a liberty with 3+ empty neighbours is where the defender would escape,
  // so the attacker must take it; if both are like that the defender escapes.
  const imm = (p) => { let e = 0; for (let k = 0; k < 4; k++) { const q = board.nbr[p * 4 + k]; if (q >= 0 && board.stones[q] === EMPTY) e++; } return e; };
  const l0 = imm(libs[0]), l1 = imm(libs[1]);
  let tries = libs;
  if (l0 >= 3 && l1 >= 3) return false;
  else if (l0 >= 3) tries = [libs[0]];
  else if (l1 >= 3) tries = [libs[1]];
  for (const m of tries) {
    if (!board.isLegal(m, att)) continue;
    const b2 = board.clone(); b2.play(m, att);
    if (b2.stones[stone] !== c) return true;
    if (b2.libs(stone, 2) === 1 && ladderCaptured(b2, stone, true, budget)) return true;
  }
  return false;
}

/** Calls f(stonePoint, workingMoves) for every stone of a laddered chain. */
function iterLadders(board, f) {
  const seen = new Uint8Array(board.area);
  for (let i = 0; i < board.area; i++) {
    if (board.stones[i] === EMPTY || seen[i]) continue;
    const grp = [], libs = []; board.chain(i, grp, libs);
    for (const p of grp) seen[p] = 1;
    let laddered = false; const working = [];
    if (libs.length === 1) {
      const b0 = board.clone(); b0.ko = -1;   // KataGo: all kos work for the defender at the root
      laddered = ladderCaptured(b0, i, true, { n: LADDER_BUDGET });
    } else if (libs.length === 2) {
      const c = board.stones[i], att = other(c);
      for (const m of libs) {
        if (!board.isLegal(m, att)) continue;
        const b2 = board.clone(); b2.play(m, att);
        if (b2.stones[i] !== c) continue;
        if (b2.libs(i, 2) === 1 && ladderCaptured(b2, i, true, { n: LADDER_BUDGET })) working.push(m);
      }
      laddered = working.length > 0;
    }
    if (laddered) for (const p of grp) f(p, working);
  }
}

// ---------- Benson pass-alive area ----------
/** Returns Int8Array: 1 where the point is pass-alive area (stone or territory) of `color`. */
export function passAliveArea(board, color) {
  const n = board.area, s = board.stones, nbr = board.nbr;
  const chainId = new Int32Array(n).fill(-1), chains = [];
  for (let i = 0; i < n; i++) {
    if (s[i] !== color || chainId[i] >= 0) continue;
    const grp = []; board.chain(i, grp);
    for (const p of grp) chainId[p] = chains.length;
    chains.push({ stones: grp, alive: true });
  }
  const out = new Int8Array(n);
  if (!chains.length) return out;
  const regionId = new Int32Array(n).fill(-1), regions = [];
  for (let i = 0; i < n; i++) {
    if (s[i] === color || regionId[i] >= 0) continue;
    const pts = [], border = new Set(), stack = [i]; regionId[i] = regions.length;
    while (stack.length) {
      const p = stack.pop(); pts.push(p);
      for (let k = 0; k < 4; k++) {
        const q = nbr[p * 4 + k];
        if (q < 0) continue;
        if (s[q] === color) border.add(chainId[q]);
        else if (regionId[q] < 0) { regionId[q] = regions.length; stack.push(q); }
      }
    }
    // vital[c] = every empty point of the region is a liberty of chain c
    const vital = new Set();
    for (const c of border) {
      let ok = true;
      for (const p of pts) {
        if (s[p] !== EMPTY) continue;
        let adj = false;
        for (let k = 0; k < 4 && !adj; k++) { const q = nbr[p * 4 + k]; if (q >= 0 && chainId[q] === c) adj = true; }
        if (!adj) { ok = false; break; }
      }
      if (ok) vital.add(c);
    }
    regions.push({ pts, border, vital, alive: true });
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (let c = 0; c < chains.length; c++) {
      if (!chains[c].alive) continue;
      let v = 0;
      for (const r of regions) if (r.alive && r.vital.has(c)) v++;
      if (v < 2) { chains[c].alive = false; changed = true; }
    }
    for (const r of regions) {
      if (!r.alive) continue;
      for (const c of r.border) if (!chains[c].alive) { r.alive = false; changed = true; break; }
    }
  }
  for (const ch of chains) if (ch.alive) for (const p of ch.stones) out[p] = 1;
  for (const r of regions) {
    if (!r.alive || r.border.size === 0 || r.vital.size === 0) continue;
    for (const p of r.pts) out[p] = 1;
  }
  return out;
}

/** Area owner per point (EMPTY / BLACK / WHITE), KataGo "current territory" semantics. */
export function currentArea(board) {
  const A = board.area, s = board.stones, nbr = board.nbr;
  const out = new Uint8Array(A);
  const pb = passAliveArea(board, BLACK), pw = passAliveArea(board, WHITE);
  for (let i = 0; i < A; i++) if (pb[i]) out[i] = BLACK; else if (pw[i]) out[i] = WHITE;
  const seen = new Uint8Array(A);
  for (let i = 0; i < A; i++) {
    if (out[i] || seen[i]) continue;
    if (s[i] !== EMPTY) { out[i] = s[i]; continue; }
    const region = [], stack = [i]; let touch = 0; seen[i] = 1;
    while (stack.length) {
      const p = stack.pop(); region.push(p);
      for (let k = 0; k < 4; k++) {
        const q = nbr[p * 4 + k];
        if (q < 0) continue;
        if (s[q] === EMPTY && !out[q]) { if (!seen[q]) { seen[q] = 1; stack.push(q); } }
        else if (s[q] !== EMPTY) touch |= out[q] || s[q];
        else touch |= out[q];
      }
    }
    if (touch === BLACK || touch === WHITE) for (const p of region) out[p] = touch;
  }
  return out;
}

// ---------- symmetry ----------
/** perm[i] = index of point i after symmetry `sym` (0..7). */
export function symmetryPerm(n, sym) {
  const perm = new Int16Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let a = x, b = y;
    if (sym & 1) a = n - 1 - a;
    if (sym & 2) b = n - 1 - b;
    if (sym & 4) { const t = a; a = b; b = t; }
    perm[y * n + x] = b * n + a;
  }
  return perm;
}

// ---------- fill ----------
/**
 * Fill KataGo inputs for the side to move of `game`.
 * spatial: Float32Array(22*n*n) at offset; glob: Float32Array(19) at offset.
 */
export function fillFeatures(game, spatial, sOff, glob, gOff, sym = 0) {
  const board = game.board, n = board.n, A = board.area, pla = game.toPlay, opp = other(pla);
  const perm = symmetryPerm(n, sym);
  spatial.fill(0, sOff, sOff + NUM_SPATIAL * A);
  glob.fill(0, gOff, gOff + NUM_GLOBAL);
  const set = (ch, i, v = 1) => { spatial[sOff + ch * A + perm[i]] = v; };

  const s = board.stones, libsSeen = new Int8Array(A).fill(-1);
  for (let i = 0; i < A; i++) {
    set(0, i);
    const c = s[i];
    if (c === EMPTY) continue;
    set(c === pla ? 1 : 2, i);
    if (libsSeen[i] < 0) {
      const grp = []; board.chain(i, grp, null, 4);
      const l = board._lastLibs;
      for (const p of grp) libsSeen[p] = l;
    }
    const l = libsSeen[i];
    if (l === 1) set(3, i); else if (l === 2) set(4, i); else if (l === 3) set(5, i);
  }

  // ko / superko bans for the side to move
  if (board.ko >= 0) set(6, board.ko);
  for (let i = 0; i < A; i++) {
    if (s[i] !== EMPTY || i === board.ko) continue;
    if (game.whyIllegal(i, pla) === 'superko') set(6, i);
  }

  // move history (alternating, most recent = opponent's)
  const mv = game.moves, L = mv.length;
  const expect = [opp, pla, opp, pla, opp];
  for (let k = 0; k < 5 && k < L; k++) {
    const m = mv[L - 1 - k];
    if (m.color !== expect[k]) break;
    if (m.move === PASS) glob[gOff + k] = 1;
    else set(9 + k, m.move);
  }

  // ladders on the current board and the previous two boards
  iterLadders(board, (p, working) => {
    set(14, p);
    if (s[p] === opp && board.libs(p, 2) > 1) for (const w of working) set(17, w);
  });
  const prev1 = game.recent[0] || board, prev2 = game.recent[1] || prev1;
  iterLadders(prev1, (p) => set(15, p));
  iterLadders(prev2, (p) => set(16, p));

  // current territory (KataGo calculateArea with nonPassAliveStones/safe/unsafe big territories on):
  // pass-alive area first, then remaining stones and empty regions bordered by one colour only
  const area = currentArea(board);
  for (let i = 0; i < A; i++) { if (area[i] === pla) set(18, i); else if (area[i] === opp) set(19, i); }

  // globals: komi, rules (area scoring, simple ko, no suicide), pass-ends-phase, komi parity wave
  const selfKomi = pla === WHITE ? game.komi : -game.komi;
  glob[gOff + 5] = selfKomi / 20;
  if (L > 0 && mv[L - 1].move === PASS) glob[gOff + 14] = 1;
  const evenArea = (A % 2) === 0;
  const floorK = evenArea ? Math.floor(selfKomi / 2) * 2 : Math.floor((selfKomi - 1) / 2) * 2 + 1;
  const d = selfKomi - floorK;
  glob[gOff + 18] = d < 0.5 ? d : d < 1.5 ? 1 - d : d - 2;
  return perm;
}

/**
 * Convert raw network outputs (for one position) into side-to-move-independent results.
 * Returns { policy: Float32Array(A+1) probabilities over legal moves (index A = pass),
 *           winrate (side to move), lead (side to move), ownership: Float32Array(A) black perspective }.
 */
export function decodeOutputs(game, perm, pol, polOff, val, valOff, sc, scOff, own, ownOff, legalMask) {
  const A = game.board.area, pla = game.toPlay;
  const logits = new Float32Array(A + 1);
  let mx = -1e30;
  for (let i = 0; i < A; i++) {
    logits[i] = legalMask[i] ? pol[polOff + perm[i]] : -1e30;
    if (logits[i] > mx) mx = logits[i];
  }
  logits[A] = pol[polOff + A];
  if (logits[A] > mx) mx = logits[A];
  let sum = 0;
  for (let i = 0; i <= A; i++) { const e = logits[i] <= -1e29 ? 0 : Math.exp(logits[i] - mx); logits[i] = e; sum += e; }
  for (let i = 0; i <= A; i++) logits[i] /= sum;
  const v0 = val[valOff], v1 = val[valOff + 1], v2 = val[valOff + 2];
  const m = Math.max(v0, v1, v2), e0 = Math.exp(v0 - m), e1 = Math.exp(v1 - m), e2 = Math.exp(v2 - m);
  const z = e0 + e1 + e2;
  const winrate = (e0 + 0.5 * e2) / z;
  const lead = sc[scOff + 2] * 20;
  const ownership = new Float32Array(A), sign = pla === BLACK ? 1 : -1;
  for (let i = 0; i < A; i++) ownership[i] = sign * own[ownOff + perm[i]];
  return { policy: logits, winrate, lead, ownership };
}

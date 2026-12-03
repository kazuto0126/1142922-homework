// 蓋歐卡的大腦：迭代加深 negamax alpha-beta ＋置換表。
// 搜尋深度一旦達到剩餘空格數，結果就是「算到底」的精確值（終盤精算）。
// 評估：角、穩定邊子、行動力（壓縮對手能下的位置）、外圍子、位置表（角還空著時避開 X/C 位）。
import { EMPTY } from './rules.js';

const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];

// RAYS[idx] = 從 idx 往 8 個方向走出去的格子（長度至少 2 才可能翻子）
const RAYS = [];
const NEIGHBORS = [];
for (let i = 0; i < 64; i++) {
  const r0 = i >> 3, c0 = i & 7, rays = [], nb = [];
  for (const [dr, dc] of DIRS) {
    const ray = [];
    let r = r0 + dr, c = c0 + dc;
    if (r >= 0 && r < 8 && c >= 0 && c < 8) nb.push(r * 8 + c);
    while (r >= 0 && r < 8 && c >= 0 && c < 8) { ray.push(r * 8 + c); r += dr; c += dc; }
    if (ray.length >= 2) rays.push(Int8Array.from(ray));
  }
  RAYS.push(rays);
  NEIGHBORS.push(Int8Array.from(nb));
}

const BASE_W = Int16Array.from([
  100, -25, 10, 5, 5, 10, -25, 100,
  -25, -50, -2, -2, -2, -2, -50, -25,
  10, -2, 2, 1, 1, 2, -2, 10,
  5, -2, 1, 0, 0, 1, -2, 5,
  5, -2, 1, 0, 0, 1, -2, 5,
  10, -2, 2, 1, 1, 2, -2, 10,
  -25, -50, -2, -2, -2, -2, -50, -25,
  100, -25, 10, 5, 5, 10, -25, 100,
]);
// 每個角對應的 X 位與 C 位
const CORNER_ZONE = [[0, [9, 1, 8]], [7, [14, 6, 15]], [56, [49, 57, 48]], [63, [54, 62, 55]]];
// 每個角沿兩條邊走的方向
const EDGE_WALK = [[0, 1, 8], [7, -1, 8], [56, 1, -8], [63, -1, -8]];
// 搜尋時的落子順序（靜態）：角優先、X 位最後
const STATIC_ORDER = Array.from({ length: 64 }, (_, i) => i).sort((a, b) => BASE_W[b] - BASE_W[a]);

const WIN = 100000;
const ABORT = Symbol('abort');

// ---------- 走子 ----------
const flipStack = new Int8Array(64 * 64);
let sp = 0;

function doMove(b, idx, side) {
  const opp = 3 - side;
  let n = 0;
  for (const ray of RAYS[idx]) {
    let k = 0;
    while (k < ray.length && b[ray[k]] === opp) k++;
    if (k > 0 && k < ray.length && b[ray[k]] === side) {
      for (let j = 0; j < k; j++) { b[ray[j]] = side; flipStack[sp++] = ray[j]; }
      n += k;
    }
  }
  if (n) b[idx] = side;
  return n;
}

function undoMove(b, idx, n, side) {
  const opp = 3 - side;
  b[idx] = EMPTY;
  for (let j = 0; j < n; j++) b[flipStack[--sp]] = opp;
}

function canMove(b, idx, side) {
  if (b[idx] !== EMPTY) return false;
  const opp = 3 - side;
  for (const ray of RAYS[idx]) {
    let k = 0;
    while (k < ray.length && b[ray[k]] === opp) k++;
    if (k > 0 && k < ray.length && b[ray[k]] === side) return true;
  }
  return false;
}

function genMoves(b, side, out) {
  let n = 0;
  for (let t = 0; t < 64; t++) { const i = STATIC_ORDER[t]; if (canMove(b, i, side)) out[n++] = i; }
  return n;
}

function mobility(b, side) {
  let n = 0;
  for (let i = 0; i < 64; i++) if (canMove(b, i, side)) n++;
  return n;
}

// ---------- 評估 ----------
function terminal(b, side) {
  let d = 0;
  for (let i = 0; i < 64; i++) { if (b[i] === side) d++; else if (b[i] !== EMPTY) d--; }
  return d > 0 ? WIN + d : d < 0 ? -WIN + d : 0;
}

const W = new Int16Array(64);
const stable = new Uint8Array(64);

export function evaluate(b, side) {
  const opp = 3 - side;
  W.set(BASE_W);
  let corner = 0, empties = 0;
  for (const [c, zone] of CORNER_ZONE) {
    if (b[c] !== EMPTY) {
      corner += b[c] === side ? 1 : -1;
      for (const z of zone) W[z] = 4; // 角已經有人，旁邊就不危險了
    }
  }
  // 穩定邊子：從已佔的角沿著邊連續同色
  stable.fill(0);
  let stab = 0;
  for (const [c, d1, d2] of EDGE_WALK) {
    const owner = b[c];
    if (owner === EMPTY) continue;
    for (const d of [d1, d2]) {
      for (let k = 0, i = c; k < 8 && b[i] === owner; k++, i += d) {
        if (!stable[i]) { stable[i] = 1; stab += owner === side ? 1 : -1; }
      }
    }
  }
  let pos = 0, frontier = 0;
  for (let i = 0; i < 64; i++) {
    const v = b[i];
    if (v === EMPTY) { empties++; continue; }
    const s = v === side ? 1 : -1;
    pos += s * W[i];
    const nb = NEIGHBORS[i];
    for (let k = 0; k < nb.length; k++) if (b[nb[k]] === EMPTY) { frontier -= s; break; }
  }
  const my = mobility(b, side), op = mobility(b, opp);
  const mob = my + op ? (100 * (my - op)) / (my + op + 2) : 0;
  const mobW = empties > 40 ? 10 : empties > 20 ? 8 : 4;
  return Math.round(pos * 2 + corner * 60 + stab * 25 + mob * mobW / 4 + frontier * 6);
}

// ---------- 置換表 ----------
const TT_BITS = 19, TT_SIZE = 1 << TT_BITS, TT_MASK = TT_SIZE - 1;
const ttKey = new Int32Array(TT_SIZE);
const ttScore = new Int32Array(TT_SIZE);
const ttDepth = new Int8Array(TT_SIZE).fill(-1);
const ttFlag = new Int8Array(TT_SIZE); // 0 精確、1 下界、2 上界
const ttMove = new Int8Array(TT_SIZE).fill(-1);

const Z1 = new Int32Array(64 * 3), Z2 = new Int32Array(64 * 3);
{
  let s = 0x9e3779b9;
  const next = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s | 0; };
  for (let i = 0; i < Z1.length; i++) { Z1[i] = next(); Z2[i] = next(); }
}
function hash(b, side) {
  let h1 = side === 1 ? 0x1234567 : 0, h2 = side === 1 ? 0x7654321 : 0;
  for (let i = 0; i < 64; i++) if (b[i]) { h1 ^= Z1[i * 3 + b[i]]; h2 ^= Z2[i * 3 + b[i]]; }
  return [h1, h2];
}

// ---------- 搜尋 ----------
let nodes = 0, deadline = 0;
const moveBufs = Array.from({ length: 80 }, () => new Int8Array(32));

function negamax(b, side, depth, alpha, beta, ply, passed) {
  if ((++nodes & 1023) === 0 && Date.now() > deadline) throw ABORT;
  const moves = moveBufs[ply];
  const n = genMoves(b, side, moves);
  if (n === 0) {
    if (passed) return terminal(b, side);
    return -negamax(b, 3 - side, depth, -beta, -alpha, ply + 1, true);
  }
  if (depth <= 0) return evaluate(b, side);

  const [h1, h2] = hash(b, side);
  const slot = h1 & TT_MASK;
  let ttBest = -1;
  if (ttKey[slot] === h2) {
    ttBest = ttMove[slot];
    if (ttDepth[slot] >= depth) {
      const s = ttScore[slot], f = ttFlag[slot];
      if (f === 0) return s;
      if (f === 1 && s >= beta) return s;
      if (f === 2 && s <= alpha) return s;
    }
  }
  if (ttBest >= 0) {
    for (let k = 1; k < n; k++) if (moves[k] === ttBest) { moves[k] = moves[0]; moves[0] = ttBest; break; }
  }

  const alpha0 = alpha;
  let best = -Infinity, bestMove = moves[0];
  for (let k = 0; k < n; k++) {
    const m = moves[k];
    const f = doMove(b, m, side);
    const s = -negamax(b, 3 - side, depth - 1, -beta, -alpha, ply + 1, false);
    undoMove(b, m, f, side);
    if (s > best) { best = s; bestMove = m; }
    if (s > alpha) alpha = s;
    if (alpha >= beta) break;
  }
  ttKey[slot] = h2; ttScore[slot] = best; ttDepth[slot] = depth; ttMove[slot] = bestMove;
  ttFlag[slot] = best <= alpha0 ? 2 : best >= beta ? 1 : 0;
  return best;
}

function searchRoot(b, side, depth, order) {
  let alpha = -Infinity, bestIdx = order[0], bestScore = -Infinity;
  for (const m of order) {
    const f = doMove(b, m, side);
    let s;
    try { s = -negamax(b, 3 - side, depth - 1, -Infinity, -alpha, 1, false); }
    finally { undoMove(b, m, f, side); }
    if (s > bestScore) { bestScore = s; bestIdx = m; }
    if (s > alpha) alpha = s;
  }
  return { idx: bestIdx, score: bestScore };
}

/**
 * 選一手。純函式，不會改動傳入的 board。
 * 剩餘空格 ≤ exactEmpties 時，會給足時間一路算到底。
 */
export function chooseMove(board, side, { timeMs = 900, exactEmpties = 14 } = {}) {
  const b = Int8Array.from(board);
  const buf = new Int8Array(32);
  const n = genMoves(b, side, buf);
  if (n === 0) return { idx: -1, score: 0, depth: 0, exact: false };
  let order = Array.from(buf.subarray(0, n));
  if (n === 1) return { idx: order[0], score: 0, depth: 0, exact: false };

  let empties = 0;
  for (let i = 0; i < 64; i++) if (b[i] === EMPTY) empties++;
  const start = Date.now();
  deadline = start + (empties <= exactEmpties ? Math.max(timeMs, 6000) : timeMs);
  nodes = 0; sp = 0;

  let result = { idx: order[0], score: 0, depth: 0, exact: false };
  for (let depth = 1; depth <= empties; depth++) {
    try {
      const r = searchRoot(b, side, depth, order);
      result = { idx: r.idx, score: r.score, depth, exact: depth >= empties };
      order = [r.idx, ...order.filter(m => m !== r.idx)];
    } catch (e) {
      if (e !== ABORT) throw e;
      sp = 0;
      break;
    }
    if (empties <= exactEmpties && depth < empties) { depth = empties - 1; continue; } // 終盤直接跳到算到底
    if (Math.abs(result.score) >= WIN - 64) { result.exact = true; break; } // 已經算出勝負
  }
  return result;
}

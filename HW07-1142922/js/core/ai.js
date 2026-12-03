// 蓋歐卡的大腦：位元棋盤（64 格拆成兩個 32 位元整數）＋迭代加深 negamax alpha-beta＋置換表。
// - 排序：置換表最佳步 → 「讓對手可下位置最少」的步優先（fastest-first），剪枝效率高很多。
// - 評估：行動力、角、角旁危險格、外圍子、位置權重、子數（後期）。
// - 終盤：剩餘空格 ≤ exactEmpties 就直接算到底，選出最後子數差最大的一手。
import { EMPTY } from './rules.js';

// ---------- 位元工具 ----------
const NOT_A = 0xfefefefe | 0; // 去掉 A 欄（往東移時避免從 H 繞到 A）
const NOT_H = 0x7f7f7f7f | 0;
// 8 個方向用編號 k 表示：位移量與防繞邊遮罩
const DIRS = Int32Array.from([1, -1, 8, -8, 9, 7, -7, -9]);
const DMASK = Int32Array.from([NOT_A, NOT_H, -1, -1, NOT_A, NOT_H, NOT_A, NOT_H]);

let RH = 0, RL = 0; // shift 的結果（避免配置物件）
function shift(h, l, k) {
  const d = DIRS[k], m = DMASK[k];
  if (d > 0) { RH = ((h << d) | (l >>> (32 - d))) & m; RL = (l << d) & m; }
  else { const n = -d; RL = ((l >>> n) | (h << (32 - n))) & m; RH = (h >>> n) & m; }
}

function pop(x) {
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24);
}

let MH = 0, ML = 0; // moves() 的結果
function moves(ph, pl, oh, ol) {
  const eh = ~(ph | oh), el = ~(pl | ol);
  let mh = 0, ml = 0;
  for (let k = 0; k < 8; k++) {
    shift(ph, pl, k);
    let xh = RH & oh, xl = RL & ol;
    for (let s = 0; s < 5; s++) { shift(xh, xl, k); xh |= RH & oh; xl |= RL & ol; }
    shift(xh, xl, k);
    mh |= RH & eh; ml |= RL & el;
  }
  MH = mh; ML = ml;
}

// 每格 8 個方向的射線（翻子用）
const RAYS = [];
for (let i = 0; i < 64; i++) {
  const r0 = i >> 3, c0 = i & 7, rays = [];
  for (const [dr, dc] of [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]]) {
    const ray = [];
    for (let r = r0 + dr, c = c0 + dc; r >= 0 && r < 8 && c >= 0 && c < 8; r += dr, c += dc) ray.push(r * 8 + c);
    if (ray.length >= 2) rays.push(Int8Array.from(ray));
  }
  RAYS.push(rays);
}
const bit = (h, l, i) => (i < 32 ? (l >>> i) & 1 : (h >>> (i - 32)) & 1);

let FH = 0, FL = 0; // flips() 的結果
function flips(ph, pl, oh, ol, sq) {
  let fh = 0, fl = 0;
  for (const ray of RAYS[sq]) {
    let th = 0, tl = 0, k = 0;
    for (; k < ray.length; k++) {
      const i = ray[k];
      if (bit(oh, ol, i)) { if (i < 32) tl |= 1 << i; else th |= 1 << (i - 32); }
      else break;
    }
    if (k > 0 && k < ray.length && bit(ph, pl, ray[k])) { fh |= th; fl |= tl; }
  }
  FH = fh; FL = fl;
}

// ---------- 評估 ----------
const SQW = [
  20, -3, 11, 8, 8, 11, -3, 20,
  -3, -7, -4, 1, 1, -4, -7, -3,
  11, -4, 2, 2, 2, 2, -4, 11,
  8, 1, 2, -3, -3, 2, 1, 8,
  8, 1, 2, -3, -3, 2, 1, 8,
  11, -4, 2, 2, 2, 2, -4, 11,
  -3, -7, -4, 1, 1, -4, -7, -3,
  20, -3, 11, 8, 8, 11, -3, 20,
];
// 把權重表拆成「同權重格子」的遮罩，評估時只要 popcount
const W_GROUPS = [];
{
  const byW = new Map();
  SQW.forEach((w, i) => { if (!byW.has(w)) byW.set(w, [0, 0]); const g = byW.get(w); if (i < 32) g[1] |= 1 << i; else g[0] |= 1 << (i - 32); });
  for (const [w, [h, l]] of byW) W_GROUPS.push([w, h, l]);
}
const CORNER_SQ = [0, 7, 56, 63];
const CLOSE = { 0: [1, 8, 9], 7: [6, 14, 15], 56: [48, 49, 57], 63: [54, 55, 62] };

function frontierCount(xh, xl, eh, el) {
  let nh = 0, nl = 0;
  for (let k = 0; k < 8; k++) { shift(eh, el, k); nh |= RH; nl |= RL; }
  return pop(xh & nh) + pop(xl & nl);
}

function evalBits(ph, pl, oh, ol) {
  const eh = ~(ph | oh), el = ~(pl | ol);
  const myD = pop(ph) + pop(pl), opD = pop(oh) + pop(ol);
  const empties = 64 - myD - opD;

  moves(ph, pl, oh, ol); const m1 = pop(MH) + pop(ML);
  moves(oh, ol, ph, pl); const m2 = pop(MH) + pop(ML);
  const mob = m1 + m2 ? (100 * (m1 - m2)) / (m1 + m2) : 0;

  let corner = 0, close = 0;
  for (const c of CORNER_SQ) {
    if (bit(ph, pl, c)) corner++;
    else if (bit(oh, ol, c)) corner--;
    else for (const x of CLOSE[c]) { if (bit(ph, pl, x)) close++; else if (bit(oh, ol, x)) close--; }
  }

  const f1 = frontierCount(ph, pl, eh, el), f2 = frontierCount(oh, ol, eh, el);
  const front = f1 + f2 ? (-100 * (f1 - f2)) / (f1 + f2) : 0;

  let sq = 0;
  for (const [w, h, l] of W_GROUPS) sq += w * (pop(ph & h) + pop(pl & l) - pop(oh & h) - pop(ol & l));

  const parity = (100 * (myD - opD)) / (myD + opD);
  const late = empties < 14 ? 3 : 0.5;
  // 係數參考常見的黑白棋啟發式組合：角 ≫ 角旁危險格 > 行動力 ≈ 外圍子 > 位置 > 子數
  return Math.round(801 * 25 * corner - 382 * 12.5 * close + 79 * mob + 74 * front + 10 * sq + late * 10 * parity);
}

// ---------- 置換表 ----------
const TT_BITS = 20, TT_MASK = (1 << TT_BITS) - 1;
const ttKey = new Int32Array(1 << TT_BITS);
const ttScore = new Int32Array(1 << TT_BITS);
const ttDepth = new Int8Array(1 << TT_BITS).fill(-1);
const ttFlag = new Int8Array(1 << TT_BITS);
const ttMove = new Int8Array(1 << TT_BITS).fill(-1);
let H1 = 0, H2 = 0;
function hash(ph, pl, oh, ol) {
  let a = Math.imul(pl ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(ph ^ 0x7f4a7c15, 0xc2b2ae35);
  let b = Math.imul(ol ^ 0x27d4eb2f, 0x165667b1) ^ Math.imul(oh ^ 0x61c88647, 0x1b873593);
  a ^= a >>> 15; b ^= b >>> 13;
  H1 = Math.imul(a ^ (b << 7), 0x2c1b3c6d) ^ (b >>> 3);
  H2 = Math.imul(b ^ (a >>> 5), 0x297a2d39) ^ a;
}

// ---------- 搜尋 ----------
const WIN = 10000000;
const ABORT = Symbol('abort');
export let nodes = 0; let deadline = 0;
export const stats = () => nodes;
const listBuf = Array.from({ length: 80 }, () => new Int8Array(32));
const keyBuf = Array.from({ length: 80 }, () => new Int32Array(32));

function terminalScore(ph, pl, oh, ol) {
  const d = pop(ph) + pop(pl) - pop(oh) - pop(ol);
  return d > 0 ? WIN + d : d < 0 ? -WIN + d : 0;
}

/** 把 moves 的位元展開到 list；depth 夠深時依「對手可下數」排序。回傳步數。 */
function orderMoves(ph, pl, oh, ol, mh, ml, ply, ttBest, sortIt) {
  const list = listBuf[ply], keys = keyBuf[ply];
  let n = 0;
  for (let half = 0; half < 2; half++) {
    let x = half ? mh : ml;
    while (x) {
      const b = x & -x; x ^= b;
      const sq = (31 - Math.clz32(b)) + (half ? 32 : 0);
      let key = -SQW[sq] * 10;
      if (sq === ttBest) key = -1e9;
      else if (sortIt) {
        flips(ph, pl, oh, ol, sq);
        const nph = ph | FH | (sq >= 32 ? 1 << (sq - 32) : 0), npl = pl | FL | (sq < 32 ? 1 << sq : 0);
        moves(oh & ~FH, ol & ~FL, nph, npl);
        key += (pop(MH) + pop(ML)) * 100;
        if (sq === 0 || sq === 7 || sq === 56 || sq === 63) key -= 5000;
      }
      list[n] = sq; keys[n] = key; n++;
    }
  }
  for (let i = 1; i < n; i++) {
    const s = list[i], k = keys[i];
    let j = i - 1;
    while (j >= 0 && keys[j] > k) { list[j + 1] = list[j]; keys[j + 1] = keys[j]; j--; }
    list[j + 1] = s; keys[j + 1] = k;
  }
  return n;
}

function negamax(ph, pl, oh, ol, depth, alpha, beta, ply, passed) {
  if ((++nodes & 4095) === 0 && Date.now() > deadline) throw ABORT;
  moves(ph, pl, oh, ol);
  const mh = MH, ml = ML;
  if (!mh && !ml) {
    if (passed) return terminalScore(ph, pl, oh, ol);
    return -negamax(oh, ol, ph, pl, depth, -beta, -alpha, ply + 1, true);
  }
  if (depth <= 0) return evalBits(ph, pl, oh, ol);

  hash(ph, pl, oh, ol);
  const slot = H1 & TT_MASK, key = H2;
  let ttBest = -1;
  if (ttKey[slot] === key) {
    ttBest = ttMove[slot];
    if (ttDepth[slot] >= depth) {
      const s = ttScore[slot], f = ttFlag[slot];
      if (f === 0) return s;
      if (f === 1 && s >= beta) return s;
      if (f === 2 && s <= alpha) return s;
    }
  }
  const n = orderMoves(ph, pl, oh, ol, mh, ml, ply, ttBest, depth >= 3);
  const list = listBuf[ply];
  const alpha0 = alpha;
  let best = -Infinity, bestMove = list[0];
  for (let k = 0; k < n; k++) {
    const sq = list[k];
    flips(ph, pl, oh, ol, sq);
    const sh = sq >= 32 ? 1 << (sq - 32) : 0, sl = sq < 32 ? 1 << sq : 0;
    const nph = ph | FH | sh, npl = pl | FL | sl, noh = oh & ~FH, nol = ol & ~FL;
    let s;
    if (k === 0) s = -negamax(noh, nol, nph, npl, depth - 1, -beta, -alpha, ply + 1, false);
    else {
      // PVS：先用零寬窗口確認，不夠才完整重搜
      s = -negamax(noh, nol, nph, npl, depth - 1, -alpha - 1, -alpha, ply + 1, false);
      if (s > alpha && s < beta) s = -negamax(noh, nol, nph, npl, depth - 1, -beta, -s, ply + 1, false);
    }
    if (s > best) { best = s; bestMove = sq; }
    if (s > alpha) alpha = s;
    if (alpha >= beta) break;
  }
  ttKey[slot] = key; ttScore[slot] = best; ttDepth[slot] = depth; ttMove[slot] = bestMove;
  ttFlag[slot] = best <= alpha0 ? 2 : best >= beta ? 1 : 0;
  return best;
}

function toBits(board, side) {
  let ph = 0, pl = 0, oh = 0, ol = 0;
  for (let i = 0; i < 64; i++) {
    const v = board[i];
    if (v === EMPTY) continue;
    const mine = v === side;
    if (i < 32) { if (mine) pl |= 1 << i; else ol |= 1 << i; }
    else if (mine) ph |= 1 << (i - 32); else oh |= 1 << (i - 32);
  }
  return [ph, pl, oh, ol];
}

/** 給測試與介面用的評估（side 的觀點）。 */
export function evaluate(board, side) {
  const [ph, pl, oh, ol] = toBits(board, side);
  return evalBits(ph, pl, oh, ol);
}

/**
 * 選一手。純函式，不改動傳入的 board。
 * 回傳 { idx, score, depth, exact }；score ≥ WIN 代表必勝（WIN + 最終子數差）。
 */
export function chooseMove(board, side, { timeMs = 1300, exactEmpties = 16, exactBudgetMs = 6000 } = {}) {
  const [ph, pl, oh, ol] = toBits(board, side);
  moves(ph, pl, oh, ol);
  const mh = MH, ml = ML;
  const all = [];
  for (let i = 0; i < 64; i++) if (bit(mh, ml, i)) all.push(i);
  if (!all.length) return { idx: -1, score: 0, depth: 0, exact: false };
  if (all.length === 1) return { idx: all[0], score: 0, depth: 0, exact: false };

  const empties = 64 - pop(ph) - pop(pl) - pop(oh) - pop(ol);
  const start = Date.now();
  nodes = 0;
  let order = all.sort((a, b) => SQW[b] - SQW[a]);
  let result = { idx: order[0], score: 0, depth: 0, exact: false };

  const searchDepth = depth => {
    let alpha = -Infinity, bestIdx = order[0];
    for (let k = 0; k < order.length; k++) {
      const sq = order[k];
      flips(ph, pl, oh, ol, sq);
      const sh = sq >= 32 ? 1 << (sq - 32) : 0, sl = sq < 32 ? 1 << sq : 0;
      const a = [oh & ~FH, ol & ~FL, ph | FH | sh, pl | FL | sl];
      let s;
      if (k === 0) s = -negamax(a[0], a[1], a[2], a[3], depth - 1, -Infinity, Infinity, 1, false);
      else {
        s = -negamax(a[0], a[1], a[2], a[3], depth - 1, -alpha - 1, -alpha, 1, false);
        if (s > alpha) s = -negamax(a[0], a[1], a[2], a[3], depth - 1, -Infinity, -s, 1, false);
      }
      if (s > alpha) { alpha = s; bestIdx = sq; }
    }
    return { idx: bestIdx, score: alpha };
  };

  const plan = [];
  if (empties <= exactEmpties) plan.push(empties);
  else for (let d = 1; d <= Math.min(empties, 40); d++) plan.push(d);
  deadline = start + (empties <= exactEmpties ? Math.max(timeMs, exactBudgetMs) : timeMs);

  if (empties <= exactEmpties) {
    // 先用淺層搜尋排好順序，再一次算到底
    try { const r = searchDepth(Math.min(6, empties)); result = { ...r, depth: Math.min(6, empties), exact: false }; order = [r.idx, ...order.filter(m => m !== r.idx)]; } catch (e) { if (e !== ABORT) throw e; }
  }
  for (const depth of plan) {
    try {
      const r = searchDepth(depth);
      result = { idx: r.idx, score: r.score, depth, exact: depth >= empties };
      order = [r.idx, ...order.filter(m => m !== r.idx)];
    } catch (e) {
      if (e !== ABORT) throw e;
      break;
    }
    if (Math.abs(result.score) >= WIN) { result.exact = true; break; } // 勝負已定
    if (Date.now() - start > timeMs * 0.45) break; // 下一層大概做不完，省時間
  }
  return result;
}

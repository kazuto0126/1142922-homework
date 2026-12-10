// 眼與活棋（教學用的簡化判斷）：
// 真眼＝四周上下左右都是同色子（盤外也算），且斜角的對方子：盤中最多 1 顆、盤邊／角 0 顆。
// 一塊棋（含用真眼連起來的同色棋串）擁有兩個以上獨立的真眼，就是「活棋」。
import { EMPTY, other } from './board.js';

export function trueEyes(b) {
  const n = b.n, s = b.stones, out = [];
  for (let i = 0; i < b.area; i++) {
    if (s[i] !== EMPTY) continue;
    let c = 0, ok = true;
    for (let k = 0; k < 4; k++) {
      const q = b.nbr[i * 4 + k];
      if (q < 0) continue;
      if (s[q] === EMPTY) { ok = false; break; }
      if (!c) c = s[q]; else if (s[q] !== c) { ok = false; break; }
    }
    if (!ok || !c) continue;
    const x = i % n, y = (i / n) | 0;
    let bad = 0, inside = 0;
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= n || yy >= n) continue;
      inside++;
      if (s[yy * n + xx] === other(c)) bad++;
    }
    if (inside === 4 ? bad <= 1 : bad === 0) out.push({ i, color: c });
  }
  return out;
}

/** 回傳 { eyes:[{i,color}], alive:[{color, stones:[...], eyes:[...]}] } */
export function analyzeLife(b) {
  const eyes = trueEyes(b);
  const eyeAt = new Map(eyes.map((e) => [e.i, e]));
  // 用 union-find 把「同一個真眼旁邊的同色棋串」合成一塊
  const chainId = new Int32Array(b.area).fill(-1), chains = [];
  for (let i = 0; i < b.area; i++) {
    if (b.stones[i] === EMPTY || chainId[i] >= 0) continue;
    const grp = []; b.chain(i, grp);
    for (const p of grp) chainId[p] = chains.length;
    chains.push({ color: b.stones[i], stones: grp });
  }
  const parent = chains.map((_, k) => k);
  const find = (k) => (parent[k] === k ? k : (parent[k] = find(parent[k])));
  for (const e of eyes) {
    let first = -1;
    for (let k = 0; k < 4; k++) {
      const q = b.nbr[e.i * 4 + k]; if (q < 0) continue;
      const c = chainId[q];
      if (first < 0) first = c; else parent[find(c)] = find(first);
    }
  }
  const blocks = new Map();
  for (let k = 0; k < chains.length; k++) {
    const r = find(k);
    if (!blocks.has(r)) blocks.set(r, { color: chains[k].color, stones: [], eyes: new Set() });
    blocks.get(r).stones.push(...chains[k].stones);
  }
  for (const e of eyes) {
    const q = [0, 1, 2, 3].map((k) => b.nbr[e.i * 4 + k]).find((p) => p >= 0);
    blocks.get(find(chainId[q])).eyes.add(e.i);
  }
  const alive = [];
  for (const bl of blocks.values()) if (bl.eyes.size >= 2) alive.push({ color: bl.color, stones: bl.stones, eyes: [...bl.eyes] });
  return { eyes: eyes.filter((e) => eyeAt.has(e.i)), alive };
}

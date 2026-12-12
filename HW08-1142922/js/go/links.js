// 特效用的盤面查詢（純邏輯，可在 node 測試）

/** 上下左右相鄰的同色棋子，每一對回傳一次：[a, b, color]（a 在 b 的左邊或上面） */
export function stoneLinks(b) {
  const out = [], n = b.n, st = b.stones;
  for (let i = 0; i < b.area; i++) {
    const c = st[i];
    if (!c) continue;
    const x = i % n;
    if (x < n - 1 && st[i + 1] === c) out.push([i, i + 1, c]);
    if (i + n < b.area && st[i + n] === c) out.push([i, i + n, c]);
  }
  return out;
}

/**
 * 沿著棋盤外圈、從左上角順時針走一圈，回傳每個邊上點的歸屬（ownership 值，黑正白負）。
 * 長度 4(n-1)：上邊 x=0..n-2、右邊 y=0..n-2、下邊 x=n-1..1、左邊 y=n-1..1。
 */
export function edgeOwners(own, n) {
  const out = [];
  for (let x = 0; x < n - 1; x++) out.push(own[x]);
  for (let y = 0; y < n - 1; y++) out.push(own[y * n + n - 1]);
  for (let x = n - 1; x > 0; x--) out.push(own[(n - 1) * n + x]);
  for (let y = n - 1; y > 0; y--) out.push(own[y * n]);
  return out;
}

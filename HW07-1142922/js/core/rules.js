// 黑白棋規則（純邏輯）。棋盤是 Int8Array(64)，idx = row*8 + col。
// 紅＝固拉多＝玩家＝先手；藍＝蓋歐卡＝電腦＝後手。

export const EMPTY = 0;
export const RED = 1;
export const BLUE = 2;
export const CORNERS = [0, 7, 56, 63];

const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];

export const other = side => (side === RED ? BLUE : RED);
export const isCorner = idx => idx === 0 || idx === 7 || idx === 56 || idx === 63;

export function createBoard() {
  const b = new Int8Array(64);
  b[27] = BLUE; b[36] = BLUE; // D4、E5
  b[28] = RED; b[35] = RED;   // E4、D5
  return b;
}

/** 在 idx 下 side 會翻掉哪些棋子（不合法時回傳空陣列）。 */
export function flipsFor(board, idx, side) {
  if (board[idx] !== EMPTY) return [];
  const opp = other(side);
  const r0 = idx >> 3, c0 = idx & 7;
  const out = [];
  for (const [dr, dc] of DIRS) {
    let r = r0 + dr, c = c0 + dc;
    const line = [];
    while (r >= 0 && r < 8 && c >= 0 && c < 8 && board[r * 8 + c] === opp) {
      line.push(r * 8 + c);
      r += dr; c += dc;
    }
    if (line.length && r >= 0 && r < 8 && c >= 0 && c < 8 && board[r * 8 + c] === side) out.push(...line);
  }
  return out;
}

export function legalMoves(board, side) {
  const out = [];
  for (let i = 0; i < 64; i++) if (board[i] === EMPTY && flipsFor(board, i, side).length) out.push(i);
  return out;
}

/** 直接修改 board，回傳翻掉的格子；不合法時 throw。 */
export function applyMove(board, idx, side) {
  const flips = flipsFor(board, idx, side);
  if (!flips.length) throw new Error(`不合法的落子：${toCoord(idx)}`);
  board[idx] = side;
  for (const f of flips) board[f] = side;
  return flips;
}

export function count(board) {
  let red = 0, blue = 0;
  for (let i = 0; i < 64; i++) { if (board[i] === RED) red++; else if (board[i] === BLUE) blue++; }
  return { red, blue, empty: 64 - red - blue };
}

export const toCoord = idx => 'ABCDEFGH'[idx & 7] + ((idx >> 3) + 1);
export const fromCoord = s => (Number(s[1]) - 1) * 8 + 'ABCDEFGH'.indexOf(s[0].toUpperCase());

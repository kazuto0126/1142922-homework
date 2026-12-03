// 寶可夢登場時的運鏡構圖（純數學，可以單元測試）。座標都用 [x, y, z] 陣列。
const BOARD_MID = [0, 1, -2];
const lerp = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

/** 神獸登場：鏡頭移到棋盤前方的另一側，斜斜看向神獸，連同半個棋盤一起入鏡。 */
export function legendShot(side, legPos) {
  const sx = Math.sign(legPos[0]) || (side === 'red' ? -1 : 1);
  return { pos: [-sx * 4.5, 6.5, 6], target: lerp(legPos, BOARD_MID, 0.22) };
}

/** 同陣營寶可夢：從棋盤中央那側的斜上方看向那個角落。 */
export function allyShot(corner) {
  const h = Math.hypot(corner[0], corner[2]) || 1, out = [corner[0] / h, 0, corner[2] / h];
  return {
    pos: [corner[0] - out[0] * 6, 5, corner[2] - out[2] * 6],
    target: [corner[0] * 0.9, 1.4, corner[2] * 0.9],
  };
}

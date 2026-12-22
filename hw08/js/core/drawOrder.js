// 不透明物件的繪製順序：會擋住別人的（棋子、棋盤、石台）先畫，天空最後畫。
// 後畫的東西只要被擋住，顯示卡就會直接跳過那些像素，畫面完全一樣、負擔卻少很多。
// 不指定的話，three.js 是照材質建立的先後畫：天空最早建立，每一格都會先把整片雲和星空算完，再被棋盤和崖壁蓋掉。
// 半透明的東西一律在不透明的全部畫完之後才畫，不受這裡影響。
export const ORDER = {
  stones: -90, pillars: -85, board: -80, platform: -70, statues: -60,
  cliffs: -50, terrain: -40, forest: -38, boulders: -36, river: -30, ranges: -20, sky: 100,
};

/** 把 obj 底下所有不透明的網格排到 order 這個順位 */
export function setOrder(obj, order) {
  obj.traverse((o) => { if (o.isMesh && ![].concat(o.material).some((m) => m.transparent)) o.renderOrder = order; });
  return obj;
}

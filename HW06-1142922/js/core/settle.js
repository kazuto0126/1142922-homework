// 結算畫面用的統計與評價（純邏輯，可以單元測試）。

/**
 * moves：這一局每一手 [{ cell, faction, classification }]（依下棋順序）。
 * hp：結束時雙方血量 { gojo, sukuna }。player：玩家的陣營（固定五條悟）。
 */
export function matchStats(moves, hp, player = 'gojo') {
  const mine = moves.filter(m => m.faction === player);
  const foe = player === 'gojo' ? 'sukuna' : 'gojo';
  return {
    moves: mine.length,
    blocks: mine.filter(m => m.classification?.block).length,
    damage: Math.max(0, 100 - (hp?.[foe] ?? 100)),
    hpLeft: Math.max(0, hp?.[player] ?? 0),
  };
}

/** 評價：outcome = 'win' | 'draw' | 'lose'。電腦絕對不會輸，所以平手就是最好的結果。 */
export function rankOf(outcome, stats) {
  if (outcome === 'win') return 'S';
  if (outcome === 'draw') return stats.hpLeft >= 55 ? 'S' : stats.hpLeft >= 30 ? 'A' : 'B';
  return stats.moves >= 4 ? 'B' : stats.moves >= 3 ? 'C' : 'D';
}

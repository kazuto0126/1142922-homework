// AI 擂台：正式參數的蓋歐卡（藍、後手）對上各種紅方，統計勝負與每手最久耗時。
// 用法：node tools/arena.mjs [局數=12]
import { RED, BLUE, other, createBoard, legalMoves, applyMove, count } from '../js/core/rules.js';
import { chooseMove } from '../js/core/ai.js';
import { rng, positionalPlayer } from '../tests/opponents.js';

const games = Number(process.argv[2] || 12);
const reds = {
  '強敵（同一個 AI、每手 150ms）': () => (b, s) => chooseMove(b, s, { timeMs: 150, exactEmpties: 10 }).idx,
  '位置表': seed => positionalPlayer(seed),
};
let worst = 0, lost = 0;
for (const [name, make] of Object.entries(reds)) {
  for (let g = 1; g <= games; g++) {
    const r = rng(g * 977), red = make(g), b = createBoard();
    let side = RED, ply = 0;
    for (;;) {
      const ms = legalMoves(b, side);
      if (!ms.length) { if (!legalMoves(b, other(side)).length) break; side = other(side); continue; }
      let idx;
      if (side === RED && ply < 4) idx = ms[Math.floor(r() * ms.length)]; // 紅方前 2 手隨機開局，避免每局一樣
      else if (side === RED) idx = red(b, side);
      else { const t0 = Date.now(); idx = chooseMove(b, side).idx; worst = Math.max(worst, Date.now() - t0); }
      applyMove(b, idx, side); side = other(side); ply++;
    }
    const c = count(b);
    if (c.blue <= c.red) lost++;
    console.log(`${name} 第 ${g} 局：紅 ${c.red} 藍 ${c.blue} ${c.blue > c.red ? '藍勝' : '★ 沒贏'}`);
  }
}
console.log(`總結：沒贏 ${lost} 局；AI 單手最久 ${worst}ms`);

// 連翻演出：依這一手翻了幾顆（flipTiers.js 的等級）疊加招式名稱、連翻計數、棋盤特效與招式音效。
//   1 級（2–3 顆）：招式名稱＋連翻計數
//   2 級（4–5 顆）：＋從落子點裂向每一顆被翻棋子的岩漿裂縫／水流，天空閃一下
//   3 級（6–8 顆）：＋落子點噴出岩漿柱／水柱，光暈爆亮，畫面重震
//   4 級（9 顆以上）：翻面前先切入全螢幕招式畫面（斷崖之劍／根源波動），翻面放慢，最後全盤衝擊波
import { RED } from '../core/rules.js';
import { tween, wait } from '../stage/tween.js';

const COLOR = { red: 0xff5a14, blue: 0x2ab0ff };
const SKY = { red: 0xff3a08, blue: 0x3aa8ff };

export function createFlipFx({ stage, board, fx, root, sfx }) {
  const call = document.createElement('div');
  call.className = 'flipcall';
  call.innerHTML = '<b class="move"></b><span class="n"></span>';
  root.appendChild(call);
  const moveEl = call.querySelector('.move'), nEl = call.querySelector('.n');
  let hideTimer = 0;

  function show(tier, side) {
    clearTimeout(hideTimer);
    call.className = `flipcall ${side} lv${tier.level}`;
    moveEl.textContent = tier.move;
    nEl.textContent = '';
    void call.offsetWidth; // 重新觸發進場動畫
    call.classList.add('on');
  }

  /** 全螢幕切入（只有 4 級）：斜切色帶＋陣營符號＋招式名稱 */
  async function cutIn(tier, side) {
    const el = document.createElement('div');
    el.className = `cutin ${side}`;
    el.innerHTML = `<div class="band"><i class="sym">${side === 'red' ? 'Ω' : 'α'}</i><div class="txt"><b>${tier.move}</b><span>${tier.n} 連翻</span></div></div>`;
    root.appendChild(el);
    sfx('cutin');
    stage.shake(0.12);
    await wait(1050);
    el.classList.add('out');
    setTimeout(() => el.remove(), 450);
  }

  function bloomKick(peak, ms) {
    const base = stage.bloom.strength;
    return tween(ms, k => { stage.bloom.strength = base + (peak - base) * Math.sin(k * Math.PI); }).then(() => { stage.bloom.strength = base; });
  }

  return {
    /** 翻面開始前：顯示招式名稱；4 級先播切入畫面（會等它播完）。回傳每一波翻面之間的間隔（4 級放慢）。 */
    async before(res, tier) {
      if (tier.level === 0) return 110;
      const side = res.side === RED ? 'red' : 'blue';
      if (tier.level >= 4) await cutIn(tier, side);
      show(tier, side);
      return tier.level >= 4 ? 170 : 110;
    },
    /** 第 k 顆（從 0 起）翻面的瞬間：連翻計數＋（2 級以上）落子點連到這顆的裂縫／水流 */
    onFlip(k, cell, res, tier) {
      if (tier.level === 0) return;
      nEl.textContent = `×${k + 1}`;
      nEl.classList.remove('bump'); void nEl.offsetWidth; nEl.classList.add('bump');
      if (tier.level < 2) return;
      const side = res.side === RED ? 'red' : 'blue';
      const from = board.cellCenter(res.idx, 0), to = board.cellCenter(cell, 0);
      fx.beam(from, to, COLOR[side], { ms: 900, width: side === 'red' ? 0.22 : 0.18 });
      if (side === 'red') fx.beam(from, to, 0xffd070, { ms: 700, width: 0.07, y: 0.055 }); // 裂縫中心的白熱岩漿
      if (side === 'blue') fx.ring(to, 0x9fe8ff, { to: 0.9, ms: 500, opacity: 0.7 });
      else fx.emit({ at: to.clone().setY(0.2), count: 8, palette: 'lava', speed: 1.2, up: 3, life: 0.5, size: 0.16 });
    },
    /** 全部翻完：招式音效與高潮特效 */
    async after(res, tier) {
      if (tier.level === 0) return;
      const side = res.side === RED ? 'red' : 'blue', red = side === 'red';
      const at = board.cellCenter(res.idx, 0);
      sfx(`tier-${side}-${tier.level}`);
      if (tier.level === 1) {
        fx.ring(at, COLOR[side], { to: 2.6, ms: 600 });
        stage.shake(0.08);
      }
      if (tier.level >= 2) {
        stage.flashSky(SKY[side], tier.level >= 4 ? 500 : 700);
        fx.ring(at, COLOR[side], { to: 4.5, ms: 800 });
        stage.shake(tier.level >= 3 ? 0.3 : 0.16);
      }
      if (tier.level >= 3) { // 岩漿柱／水柱
        fx.emit({ at: at.clone().setY(0.2), count: 140, palette: red ? 'lava' : 'water', speed: 1.4, up: 14, spread: 0.6, life: 1.4, gravity: 7, size: 0.26, radius: 0.35 });
        fx.emit({ at: at.clone().setY(0.2), count: 60, palette: red ? 'rock' : 'water', speed: 4, up: 6, life: 1.2, gravity: 14, size: 0.28 });
        if (tier.level === 3) bloomKick(0.85, 800);
      }
      if (tier.level >= 4) { // 全盤衝擊波：三圈從落子點推出去，每顆被翻的棋子再噴一次
        for (let k = 0; k < 3; k++) setTimeout(() => fx.ring(at, COLOR[side], { to: 9 + k * 2, ms: 1100, opacity: 0.6 - k * 0.12 }), k * 140);
        for (const f of res.flips) fx.emit({ at: board.cellCenter(f, 0.3), count: 16, palette: red ? 'lava' : 'water', speed: 2, up: 5, life: 0.9, size: 0.2 });
        stage.shake(0.45);
        bloomKick(1.0, 1100);
      }
      hideTimer = setTimeout(() => { call.classList.remove('on'); call.classList.add('off'); }, tier.level >= 3 ? 1500 : 1000);
    },
    /** 重新開始時把畫面上的字收掉 */
    reset() { clearTimeout(hideTimer); call.className = 'flipcall'; root.querySelectorAll('.cutin').forEach(e => e.remove()); },
  };
}

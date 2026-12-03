// 連翻演出：依這一手翻了幾顆（flipTiers.js 的等級）疊加特效與音效，畫面上不出現任何文字。
//   1 級（2–3 顆）：落子點一圈衝擊環＋輕震
//   2 級（4–5 顆）：＋從落子點裂向每一顆被翻棋子的岩漿裂縫／水流，天空閃一下
//   3 級（6–8 顆）：＋每顆被翻的棋子底下竄出尖岩／水柱、落子點噴出岩漿柱／水柱，鏡頭往前一衝、光暈爆亮
//   4 級（9 顆以上）：翻面前天色先暗下來蓄力、翻面放慢；翻完棋盤四周一整圈尖岩／水柱拔地而起，三圈衝擊波
import * as THREE from 'three';
import { RED } from '../core/rules.js';
import { tween } from '../stage/tween.js';

const COLOR = { red: 0xff5a14, blue: 0x2ab0ff };
const SKY = { red: 0xff3a08, blue: 0x3aa8ff };

export function createFlipFx({ stage, board, fx, sfx }) {
  let charged = false;

  function bloomKick(peak, ms) {
    const base = stage.bloom.strength;
    return tween(ms, k => { stage.bloom.strength = base + (peak - base) * Math.sin(k * Math.PI); }).then(() => { stage.bloom.strength = base; });
  }
  /** 鏡頭往前一衝再回來（只動視角寬度，不搶玩家的鏡頭位置） */
  function punch(amount, ms) {
    return tween(ms, k => { stage.lens.fov = 1 - amount * Math.sin(k * Math.PI) * (1 - k * 0.4); }).then(() => { stage.lens.fov = 1; });
  }
  const skyDark = (from, to, ms) => tween(ms, k => stage.setSkyDark(from + (to - from) * k));

  return {
    /** 翻面開始前；4 級先蓄力（天色變暗、地面一圈往內收的光環）。回傳每一波翻面之間的間隔（4 級放慢）。 */
    async before(res, tier) {
      if (tier.level < 4) return 95;
      const side = res.side === RED ? 'red' : 'blue';
      const at = board.cellCenter(res.idx, 0);
      sfx('cutin');
      charged = true;
      for (let k = 0; k < 3; k++) setTimeout(() => fx.emit({ at: at.clone().setY(0.1), count: 50, palette: side === 'red' ? 'lava' : 'water', speed: 0.4, up: 0.6, life: 0.6, gravity: -2, size: 0.18, radius: 3.2 - k }), k * 120);
      stage.shake(0.1);
      await skyDark(0, 0.55, 420);
      return 150;
    },
    /** 第 k 顆（從 0 起）翻面的瞬間 */
    onFlip(k, cell, res, tier) {
      if (tier.level < 2) return;
      const side = res.side === RED ? 'red' : 'blue';
      const from = board.cellCenter(res.idx, 0), to = board.cellCenter(cell, 0);
      fx.beam(from, to, COLOR[side], { ms: 900, width: side === 'red' ? 0.22 : 0.18 });
      if (side === 'red') fx.beam(from, to, 0xffd070, { ms: 700, width: 0.07, y: 0.055 }); // 裂縫中心的白熱岩漿
      if (side === 'blue') fx.ring(to, 0x9fe8ff, { to: 0.9, ms: 500, opacity: 0.7 });
      else fx.emit({ at: to.clone().setY(0.2), count: 8, palette: 'lava', speed: 1.2, up: 3, life: 0.5, size: 0.16 });
      if (tier.level >= 3) fx.pillar(to, res.side, { h: 0.9 + Math.random() * 0.5, r: 0.22, ms: 900 });
    },
    /** 全部翻完：招式音效與高潮特效 */
    async after(res, tier) {
      if (tier.level === 0) return;
      const side = res.side === RED ? 'red' : 'blue', red = side === 'red';
      const at = board.cellCenter(res.idx, 0);
      sfx(`tier-${side}-${tier.level}`);
      if (charged) { charged = false; skyDark(0.55, 0, 600); }
      if (tier.level === 1) { fx.ring(at, COLOR[side], { to: 2.6, ms: 600 }); stage.shake(0.08); }
      if (tier.level >= 2) {
        stage.flashSky(SKY[side], tier.level >= 4 ? 500 : 700);
        fx.ring(at, COLOR[side], { to: 4.5, ms: 800 });
        stage.shake(tier.level >= 3 ? 0.3 : 0.16);
      }
      if (tier.level >= 3) { // 落子點的岩漿柱／水柱
        fx.pillar(at, res.side, { h: 3.2, r: 0.5, ms: 1300 });
        fx.emit({ at: at.clone().setY(0.2), count: 140, palette: red ? 'lava' : 'water', speed: 1.4, up: 14, spread: 0.6, life: 1.4, gravity: 7, size: 0.26, radius: 0.35 });
        fx.emit({ at: at.clone().setY(0.2), count: 60, palette: red ? 'rock' : 'water', speed: 4, up: 6, life: 1.2, gravity: 14, size: 0.28 });
        if (tier.level === 3) { bloomKick(0.85, 800); punch(0.08, 500); }
      }
      if (tier.level >= 4) { // 棋盤四周一整圈拔地而起，三圈衝擊波
        // 只排在棋盤後方與兩側（不擋住玩家看棋盤），從中間往兩邊依序竄出
        const N = 17, R = 8.6;
        for (let i = 0; i < N; i++) {
          const a = Math.PI * (0.58 + 0.84 * (i / (N - 1))), p = new THREE.Vector3(Math.sin(a) * R, 0, Math.cos(a) * R * 0.85);
          fx.pillar(p, res.side, { h: 3.4 + Math.random() * 2.4, r: 0.6 + Math.random() * 0.35, ms: 1800, delay: Math.abs(i - (N - 1) / 2) * 40 });
        }
        for (let k = 0; k < 3; k++) setTimeout(() => fx.ring(at, COLOR[side], { to: 9 + k * 2, ms: 1100, opacity: 0.6 - k * 0.12 }), k * 140);
        for (const f of res.flips) fx.emit({ at: board.cellCenter(f, 0.3), count: 16, palette: red ? 'lava' : 'water', speed: 2, up: 5, life: 0.9, size: 0.2 });
        stage.shake(0.45);
        bloomKick(1.0, 1100);
        punch(0.14, 700);
      }
    },
    /** 重新開始時把殘留的蓄力收掉 */
    reset() { if (charged) { charged = false; stage.setSkyDark(0); } },
  };
}

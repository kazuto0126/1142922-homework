// 連翻演出：依這一手翻了幾顆（flipTiers.js 的等級）放出該陣營的招牌招式特效，畫面上不出現任何文字。
// 每一級都是「不同的招式」，不只是同一種特效變大：
//          紅（固拉多）                              藍（蓋歐卡）
//   0 級   每顆翻面：地面岩漿裂紋＋火星               每顆翻面：水冠＋水紋
//   1 級   岩崩：岩塊從天而降砸在被翻的棋子上         泡沫光線：一串泡泡飄過去、碰到就破
//   2 級   地震：鋸齒裂縫一節一節裂過去               衝浪：一道捲浪橫掃整個棋盤
//   3 級   大地之力：棋子底下先發光、翻面瞬間噴岩漿   水炮：一道道高壓水柱劃弧線打過去
//   4 級   斷崖之劍：天色變暗蓄力，每顆棋子竄出岩刃， 根源波動：天色變暗蓄力，光球從天而降，
//          棋盤後方一整排尖岩拔地而起                 棋盤後方一整排水柱沖天
// 投射物會算好時間，剛好在那顆棋子開始翻面時打中它。
import * as THREE from 'three';
import { RED } from '../core/rules.js';
import { tween, wait } from '../stage/tween.js';
import { hopPlan, QUAKE_LEVEL } from './quake.js';

const COLOR = { red: 0xff5a14, blue: 0x2ab0ff };
const SKY = { red: 0xff3a08, blue: 0x3aa8ff };
const LEAD = { red: [0, 420, 380, 460, 120], blue: [0, 480, 300, 420, 640] }; // 投射物飛行時間（毫秒）

export function createFlipFx({ stage, board, discs, fx, moveFx, sfx }) {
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
  const sideOf = res => (res.side === RED ? 'red' : 'blue');
  /** 棋盤本體連同棋子一起震（位移＋微微傾斜），越來越小 */
  function quakeBoard(amp, ms) {
    const groups = [board.group, discs.group];
    return tween(ms, k => {
      const a = amp * (1 - k) ** 1.5, w = k * ms * 0.07;
      for (const g of groups) {
        g.position.set(Math.sin(w * 1.7) * a, Math.abs(Math.sin(w * 2.3)) * a * 0.6, Math.cos(w * 1.3) * a);
        g.rotation.set(Math.sin(w * 1.1) * a * 0.05, 0, Math.cos(w * 0.9) * a * 0.05);
      }
    }).then(() => { for (const g of groups) { g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); } });
  }
  /** 一次翻很多顆：棋盤震動、整盤棋子從落子點往外一波波被震飛（3 級以上在空中翻滾） */
  function boardQuake(res, lv) {
    if (lv < QUAKE_LEVEL || !discs) return;
    const cells = [];
    for (let i = 0; i < 64; i++) if (discs.get(i)) cells.push(i);
    discs.hop(hopPlan(cells, i => board.cellCenter(i, 0), board.cellCenter(res.idx, 0), lv));
    quakeBoard([0, 0, 0.1, 0.16, 0.24][Math.min(lv, 4)], lv >= 4 ? 1100 : 800);
  }

  return {
    /** 翻面開始前：放出投射物並等到第一波打中。回傳每一波翻面之間的間隔（毫秒）。 */
    async before(res, tier) {
      const side = sideOf(res), lv = tier.level, step = lv >= 4 ? 150 : 95;
      if (lv === 0) return step;
      const from = board.cellCenter(res.idx, 0);
      if (lv >= 4) { // 蓄力：天色暗下來、地面的光往落子點收
        sfx('cutin'); charged = true; stage.shake(0.1);
        for (let k = 0; k < 3; k++) setTimeout(() => fx.emit({ at: from.clone().setY(0.1), count: 50, palette: side === 'red' ? 'lava' : 'water', speed: 0.4, up: 0.6, life: 0.6, gravity: -2, size: 0.18, radius: 3.2 - k }), k * 120);
        await skyDark(0, 0.6, 420);
      }
      const lead = LEAD[side][lv];
      res.waves.forEach((wave, w) => {
        for (const f of wave) {
          const to = board.cellCenter(f, 0), at = lead + w * step;
          if (side === 'red') {
            if (lv === 1) moveFx.rock(to, at);
            else if (lv === 2) moveFx.fissure(from, to, at);
            else if (lv === 3) moveFx.groundGlow(to, at);
            else moveFx.glow(to, 0xff3010, { size: 1.2, ms: at + 80 });
          } else {
            if (lv === 1) moveFx.bubbles(from, to, at);
            else if (lv === 3) moveFx.jet(from, to, at);
            else if (lv === 4) moveFx.orb(to, at);
          }
        }
      });
      if (side === 'blue' && lv === 2) { // 浪從落子點的反方向捲過來
        const c = new THREE.Vector3(); res.flips.forEach(f => c.add(board.cellCenter(f, 0)));
        const dir = c.divideScalar(res.flips.length).sub(from).setY(0);
        if (dir.lengthSq() < 1e-4) dir.set(0, 0, -1);
        moveFx.wave(dir.normalize(), lead + res.waves.length * step + 500);
      }
      await wait(lead);
      return step;
    },
    /** 第 k 顆（從 0 起）翻面到一半的瞬間 */
    onFlip(k, cell, res, tier) {
      const red = res.side === RED, to = board.cellCenter(cell, 0);
      moveFx.flipMark(to, red);
      if (red && tier.level === 3) moveFx.geyser(to);
      if (red && tier.level >= 4) moveFx.blades(to);
      if (!red && tier.level >= 4) fx.pillar(to, res.side, { h: 1.4, r: 0.24, ms: 900 });
    },
    /** 全部翻完：招式音效與收尾的高潮 */
    async after(res, tier) {
      if (tier.level === 0) return;
      const side = sideOf(res), red = side === 'red', lv = tier.level;
      const at = board.cellCenter(res.idx, 0);
      sfx(`tier-${side}-${lv}`);
      if (charged) { charged = false; skyDark(0.6, 0, 700); }
      fx.shock(at, COLOR[side], { to: 2.4 + lv * 1.3, ms: 420 + lv * 60, ...(red ? { teeth: 13 + lv * 3, jag: 0.09 } : {}) });
      stage.shake([0, 0.08, 0.18, 0.3, 0.45][lv]);
      boardQuake(res, lv);
      if (lv >= 2) stage.flashSky(SKY[side], lv >= 4 ? 500 : 700);
      if (lv === 2 && red) moveFx.decal(at, 'crack', { size: 3.6, ms: 2000 });
      if (lv >= 3) {
        fx.pillar(at, res.side, { h: 3.2, r: 0.5, ms: 1300 });
        fx.emit({ at: at.clone().setY(0.2), count: 120, palette: red ? 'lava' : 'water', speed: 1.4, up: 14, spread: 0.6, life: 1.4, gravity: 7, size: 0.24, radius: 0.35 });
        if (lv === 3) { bloomKick(0.85, 800); punch(0.08, 500); }
      }
      if (lv >= 4) { // 棋盤後方與兩側一整排拔地而起，三圈衝擊波
        const N = 17, R = 8.6;
        for (let i = 0; i < N; i++) {
          const a = Math.PI * (0.58 + 0.84 * (i / (N - 1))), p = new THREE.Vector3(Math.sin(a) * R, 0, Math.cos(a) * R * 0.85);
          fx.pillar(p, res.side, { h: 3.4 + Math.random() * 2.4, r: 0.6 + Math.random() * 0.35, ms: 1800, delay: Math.abs(i - (N - 1) / 2) * 40 });
        }
        for (let k = 0; k < 3; k++) setTimeout(() => fx.shock(at, COLOR[side], { to: 9 + k * 2, ms: 700 + k * 100, opacity: 0.9 - k * 0.2, ...(red ? { teeth: 28, jag: 0.06 } : {}) }), k * 140);
        moveFx.decal(at, red ? 'crack' : 'ripple', { size: red ? 6 : 3, ms: 2200, grow: 3 });
        bloomKick(1.0, 1100);
        punch(0.14, 700);
      }
    },
    /** 重新開始時把殘留的蓄力與特效收掉 */
    reset() { if (charged) { charged = false; stage.setSkyDark(0); } moveFx.clear(); },
  };
}

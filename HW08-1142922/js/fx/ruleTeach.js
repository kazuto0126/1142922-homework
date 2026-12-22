// 規則教學特效：把圍棋規則「看得見」——
//   氣：剛下的那塊棋描出輪廓、所有的氣點冒出玉珠＋「氣 ×N」（見 breath.js）；滑鼠停在任一棋上也會顯示它那塊的氣
//   打吃／提子／禁著點／打劫：在棋盤上方浮出大字標籤
//   眼與活棋：真眼上常駐發光的「眼」記號；一塊棋第一次有兩個真眼時，光環衝擊＋光柱＋「活棋」
import * as THREE from 'three';
import { BOARD_Y } from '../stage/board.js';
import { tween, ease } from '../stage/tween.js';
import { safety } from '../go/links.js';
import { createBreath, SAFETY } from './breath.js';

const COL = { 1: 0xc08cff, 2: 0x6fd0ff };   // 黑＝紫、白＝藍

function textTexture(text, color, sub) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  const hex = '#' + new THREE.Color(color).getHexString();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '900 120px "Noto Serif TC","Microsoft JhengHei",serif';
  g.shadowColor = hex; g.shadowBlur = 20;
  g.lineJoin = 'round'; g.lineWidth = 20; g.strokeStyle = 'rgba(12,6,22,0.96)'; g.strokeText(text, 256, sub ? 108 : 128);   // 深色粗描邊：淺色盤面上也清楚
  g.fillStyle = '#ffffff'; g.fillText(text, 256, sub ? 108 : 128);
  g.shadowBlur = 0; g.lineWidth = 4; g.strokeStyle = hex; g.strokeText(text, 256, sub ? 108 : 128);
  if (sub) {
    g.font = '700 44px "Noto Sans TC","Microsoft JhengHei",sans-serif';
    g.lineWidth = 12; g.strokeStyle = 'rgba(12,6,22,0.96)'; g.strokeText(sub, 256, 210);
    g.fillStyle = hex; g.fillText(sub, 256, 210);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 「氣 N」的小漆牌：黑漆底、鎏金框，字的顏色就是安危 */
function plaqueTexture(n, color) {
  const c = document.createElement('canvas'); c.width = 320; c.height = 144;
  const g = c.getContext('2d'), hex = '#' + new THREE.Color(color).getHexString();
  const lacquer = g.createLinearGradient(0, 8, 0, 136); lacquer.addColorStop(0, '#2a1846'); lacquer.addColorStop(0.45, '#130a24'); lacquer.addColorStop(1, '#0a0514');
  const gold = g.createLinearGradient(0, 8, 320, 136); gold.addColorStop(0, '#f0c050'); gold.addColorStop(0.4, '#a8660a'); gold.addColorStop(0.7, '#e2a636'); gold.addColorStop(1, '#7d4a06');
  g.beginPath(); g.roundRect(12, 12, 296, 120, 34); g.fillStyle = lacquer; g.fill(); g.lineWidth = 8; g.strokeStyle = gold; g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = hex; g.shadowBlur = 14;
  g.font = '900 82px "Noto Serif TC","Microsoft JhengHei",serif'; g.fillStyle = hex; g.fillText('氣', 106, 75);
  g.font = '700 104px "Rajdhani","Noto Sans TC",sans-serif'; g.fillStyle = '#fff'; g.fillText(String(n), 220, 77);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// 浮字貼圖快取（最近用過的 48 張）。畫一次要做大範圍陰影模糊＋上傳 512×256 貼圖，每一手都重做會掉幀。
const textCache = new Map();
const cachedText = (text, color, sub) => cached(`${text}|${color}|${sub}`, () => textTexture(text, color, sub));
const cachedPlaque = (n, color) => cached(`氣牌${n}`, () => plaqueTexture(n, color));
function cached(key, make) {
  let t = textCache.get(key);
  if (t) { textCache.delete(key); textCache.set(key, t); return t; }
  t = make();
  textCache.set(key, t);
  if (textCache.size > 48) { const [k0, t0] = textCache.entries().next().value; textCache.delete(k0); t0.dispose(); }   // 萬一還有字在用，下次畫時會自動重新上傳
  return t;
}

function eyeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.translate(64, 64);
  g.beginPath(); g.arc(0, 0, 60, 0, Math.PI * 2); g.fillStyle = 'rgba(12,8,24,0.55)'; g.fill();   // 深色底，淺色地盤上也看得清
  g.strokeStyle = '#fff'; g.lineWidth = 7; g.shadowColor = '#fff'; g.shadowBlur = 14;
  g.beginPath(); g.moveTo(-50, 0); g.quadraticCurveTo(0, -46, 50, 0); g.quadraticCurveTo(0, 46, -50, 0); g.stroke();
  g.beginPath(); g.arc(0, 0, 15, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
  return new THREE.CanvasTexture(c);
}

export function createRuleTeach({ stage, board, particles }) {
  const group = new THREE.Group(); stage.scene.add(group);

  // ---------- 浮出大字 ----------
  const INK = new THREE.Color().setScalar(1.7);   // 字的亮度：調色後白字才是真的白
  const label = (text, at, { color = 0xffffff, sub = '', size = 1, ms, rise } = {}) => float(cachedText(text, color, sub), at, 2.0 * size * board.cell / 0.92, 0.5, { ms, rise });
  function float(map, at, w, aspect, { ms = 1700, rise = 0.9 } = {}) {
    const mat = new THREE.SpriteMaterial({ map, color: INK, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 });
    const sp = new THREE.Sprite(mat); sp.renderOrder = 20;
    sp.scale.set(w, w * aspect, 1);
    const p0 = at.clone(); sp.position.copy(p0); group.add(sp);
    return tween(ms, (k) => {
      const pop = k < 0.15 ? ease.outBack(k / 0.15) : 1;
      sp.scale.set(w * pop, w * aspect * pop, 1);
      sp.position.y = p0.y + rise * ease.outCubic(k);
      mat.opacity = k < 0.12 ? k / 0.12 : k > 0.75 ? (1 - k) / 0.25 : 1;
    }).then(() => { group.remove(sp); mat.dispose(); });   // 貼圖留在快取裡
  }

  // ---------- 氣 ----------
  const breath = createBreath({ stage, board });
  // 滑鼠停在棋上時，那顆子上方一直掛著「氣 N」的漆牌
  const badge = new THREE.Sprite(new THREE.SpriteMaterial({ color: INK, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 }));
  badge.renderOrder = 19; badge.visible = false; group.add(badge);
  /** 顯示一塊棋的輪廓和所有的氣。steps＝chainSteps() 的結果；at＝標出口數的位置（hold 時一直掛著，否則浮上去就消失） */
  function showLiberties(steps, { hold = false, ms = 1800, at = null } = {}) {
    breath.show(steps, { hold, ms });
    if (!at) return;
    const n = steps.libs.length, map = cachedPlaque(n, SAFETY[safety(n)].css), w = 1.12 * board.cell;
    if (!hold) { float(map, at, w, 0.45, { ms: Math.min(ms, 2000), rise: 0.35 }); return; }
    if (!badge.material.map) badge.material.needsUpdate = true;
    badge.material.map = map; badge.visible = true; badge.position.copy(at); badge.scale.set(w, w * 0.45, 1);
  }
  function hideLiberties(force = false) { breath.hide(force); }   // 只收掉「滑鼠停留」的顯示，不打斷落子後的提示

  // ---------- 真眼 ----------
  const eyeTex = eyeTexture();
  const eyes = new Map();   // i -> {sp, color, k}
  function setEyes(list) {
    const want = new Map(list.map((e) => [e.i, e.color]));
    for (const [i, e] of eyes) if (want.get(i) !== e.color) { e.dying = true; }
    for (const [i, c] of want) {
      const e = eyes.get(i);
      if (e && !e.dying) continue;
      if (e) { group.remove(e.sp); e.sp.material.dispose(); }
      const mat = new THREE.SpriteMaterial({ map: eyeTex, color: new THREE.Color(COL[c]).lerp(new THREE.Color(0xffffff), 0.35), transparent: true, depthWrite: false, toneMapped: false, opacity: 0 });
      const sp = new THREE.Sprite(mat); sp.renderOrder = 15; sp.position.copy(board.pos(i, BOARD_Y + 0.5)); group.add(sp);
      eyes.set(i, { sp, color: c, k: 0, dying: false });
    }
  }

  // ---------- 活棋：光環衝擊＋每顆子一道光柱＋大字 ----------
  const shockGeo = new THREE.RingGeometry(0.85, 1, 64); shockGeo.rotateX(-Math.PI / 2);
  function aliveBurst(block) {
    const col = COL[block.color];
    const c = new THREE.Vector3();
    for (const p of block.stones) c.add(board.pos(p, BOARD_Y));
    c.divideScalar(block.stones.length);
    let r = 0; for (const p of block.stones) r = Math.max(r, board.pos(p, BOARD_Y).distanceTo(c));
    for (let w = 0; w < 2; w++) {
      const m = new THREE.Mesh(shockGeo, new THREE.MeshBasicMaterial({ color: col, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
      m.position.copy(c).setY(BOARD_Y + 0.05); group.add(m);
      setTimeout(() => tween(1100, (k) => { m.scale.setScalar(0.3 + (r + board.cell * 2.5) * ease.outCubic(k)); m.material.opacity = 0.95 * (1 - k); })
        .then(() => { group.remove(m); m.material.dispose(); }), w * 220);
    }
    block.stones.forEach((p, k) => setTimeout(() => particles.burst({ at: board.pos(p, BOARD_Y + 0.3), count: 14, speed: 0.6, up: 3.2, color: 0xffffff, color2: col, size: 0.09, life: 0.9, drag: 0.04, gravity: -1.5 }), k * 25));
    for (const i of block.eyes) { const e = eyes.get(i); if (e) e.flash = 1; }
    label('活棋', c.clone().setY(BOARD_Y + 1.4), { color: col, sub: `${block.eyes.length} 個真眼・不會被吃`, size: 1.5, ms: 2400, rise: 0.6 });
  }

  stage.onFrame((dt, t) => {
    if (badge.visible) {
      badge.material.opacity = Math.max(0, Math.min(1, badge.material.opacity + (breath.holding ? dt * 8 : -dt * 6)));
      if (badge.material.opacity <= 0) badge.visible = false;
    }
    // 真眼：淡入、上下浮動、活棋時閃一下
    for (const [i, e] of eyes) {
      e.k = Math.max(0, Math.min(1, e.k + (e.dying ? -dt * 3 : dt * 2.5)));
      e.flash = Math.max(0, (e.flash || 0) - dt * 1.2);
      const s = board.cell * (0.85 + 0.06 * Math.sin(t * 3 + i) + e.flash * 0.6);
      e.sp.scale.set(s, s, 1);
      e.sp.position.y = BOARD_Y + 0.5 + Math.sin(t * 2 + i) * 0.06;
      e.sp.material.opacity = Math.min(1, e.k * (0.85 + 0.15 * Math.sin(t * 4 + i)) + e.flash);
      if (e.dying && e.k <= 0) { group.remove(e.sp); e.sp.material.dispose(); eyes.delete(i); }
    }
  });

  function clear() { setEyes([]); hideLiberties(true); }
  return { group, breath, label, showLiberties, hideLiberties, setEyes, aliveBurst, clear, COL };
}

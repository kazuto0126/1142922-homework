// 規則教學特效：把圍棋規則「看得見」——
//   氣：剛下的那塊棋描出輪廓、所有的氣點冒出玉珠＋「氣 ×N」（見 breath.js）；滑鼠停在任一棋上也會顯示它那塊的氣
//   打吃／提子／禁著點／打劫：在棋盤上方浮出大字標籤
//   眼與活棋：真眼上常駐發光的「眼」記號；一塊棋第一次有兩個真眼時，光環衝擊＋光柱＋「活棋」
import * as THREE from 'three';
import { BOARD_Y } from '../stage/board.js';
import { ringMaterial } from '../stage/paint.js';
import { tween, ease } from '../stage/tween.js';
import { safety } from '../go/links.js';
import { createBreath, SAFETY } from './breath.js';

const COL = { 1: 0xc08cff, 2: 0x6fd0ff };   // 黑＝紫、白＝藍

/** 浮出的大字：濃墨粗邊 → 一圈彩色 → 白字往下漸染成同一個顏色。底下是淺色玉石、琺瑯或夜空都讀得清楚 */
function textTexture(text, color, sub) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d'), rim = new THREE.Color(color), css = (k) => '#' + rim.clone().lerp(new THREE.Color(0xffffff), k).getHexString();
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const write = (str, y, font, ink, halo, fill) => {
    g.font = font;
    g.shadowColor = 'rgba(10,4,22,0.85)'; g.shadowBlur = ink * 0.7; g.lineWidth = ink; g.strokeStyle = '#150a28'; g.strokeText(str, 256, y);
    g.shadowBlur = 0; if (halo) { g.lineWidth = halo; g.strokeStyle = '#' + rim.getHexString(); g.strokeText(str, 256, y); }
    g.fillStyle = fill; g.fillText(str, 256, y);
  };
  const y = sub ? 100 : 128, body = g.createLinearGradient(0, y - 56, 0, y + 58);
  body.addColorStop(0, '#fff'); body.addColorStop(0.5, '#fff'); body.addColorStop(1, css(0.35));
  write(text, y, '900 120px "Noto Serif TC","Microsoft JhengHei",serif', 34, 12, body);
  if (sub) write(sub, 206, '900 50px "Noto Sans TC","Microsoft JhengHei",sans-serif', 18, 0, css(0.72));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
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

/** 真眼的記號：黑漆圓牌、鎏金邊，眼睛是那一方的顏色 */
function eyeTexture(color) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), hex = '#' + new THREE.Color(color).getHexString();
  g.translate(64, 64);
  const lacquer = g.createRadialGradient(0, -18, 6, 0, 0, 60); lacquer.addColorStop(0, '#34205a'); lacquer.addColorStop(1, '#0c0618');
  g.beginPath(); g.arc(0, 0, 56, 0, Math.PI * 2); g.fillStyle = lacquer; g.fill(); g.lineWidth = 6; g.strokeStyle = '#d99a2c'; g.stroke();
  const lid = () => { g.beginPath(); g.moveTo(-42, 0); g.quadraticCurveTo(0, -42, 42, 0); g.quadraticCurveTo(0, 42, -42, 0); g.closePath(); };
  g.shadowColor = hex; g.shadowBlur = 12; lid(); g.fillStyle = '#fff'; g.fill(); g.shadowBlur = 0; g.lineWidth = 7; g.strokeStyle = hex; g.stroke();
  g.beginPath(); g.arc(0, 0, 14, 0, Math.PI * 2); g.fillStyle = '#12081f'; g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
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
    const p0 = at.clone(); sp.position.copy(p0); group.add(sp); floats.add(sp);
    return tween(ms, (k) => {
      const pop = k < 0.15 ? ease.outBack(k / 0.15) : 1;
      sp.scale.set(w * pop, w * aspect * pop, 1);
      sp.position.y = p0.y + rise * ease.outCubic(k);
      mat.opacity = Math.min(k < 0.12 ? k / 0.12 : k > 0.75 ? (1 - k) / 0.25 : 1, floats.has(sp) ? 1 : Math.max(0, mat.opacity - 0.12));
    }).then(() => { floats.delete(sp); group.remove(sp); mat.dispose(); });   // 貼圖留在快取裡
  }
  const floats = new Set();
  /** 讓還浮在半空的字馬上淡掉（大招的特寫鏡頭要開始了，不要擋在前面） */
  const fadeLabels = () => floats.clear();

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
  const eyeTex = { 1: eyeTexture(0x8a4bff), 2: eyeTexture(0x1f86f2) };
  const eyes = new Map();   // i -> {sp, color, k}
  function setEyes(list) {
    const want = new Map(list.map((e) => [e.i, e.color]));
    for (const [i, e] of eyes) if (want.get(i) !== e.color) { e.dying = true; }
    for (const [i, c] of want) {
      const e = eyes.get(i);
      if (e && !e.dying) continue;
      if (e) { group.remove(e.sp); e.sp.material.dispose(); }
      const mat = new THREE.SpriteMaterial({ map: eyeTex[c], color: INK, transparent: true, depthWrite: false, toneMapped: false, opacity: 0 });
      const sp = new THREE.Sprite(mat); sp.renderOrder = 15; sp.position.copy(board.pos(i, BOARD_Y + 0.5)); group.add(sp);
      eyes.set(i, { sp, color: c, k: 0, dying: false });
    }
  }

  // ---------- 活棋：光環衝擊＋每顆子一道光柱＋大字 ----------
  const shockGeo = new THREE.PlaneGeometry(1, 1); shockGeo.rotateX(-Math.PI / 2);
  function aliveBurst(block) {
    const col = COL[block.color];
    const c = new THREE.Vector3();
    for (const p of block.stones) c.add(board.pos(p, BOARD_Y));
    c.divideScalar(block.stones.length);
    let r = 0; for (const p of block.stones) r = Math.max(r, board.pos(p, BOARD_Y).distanceTo(c));
    const R = r + board.cell * 2.5;
    for (let w = 0; w < 2; w++) setTimeout(() => {
      const m = new THREE.Mesh(shockGeo, ringMaterial(0xffffff, col, R)), u = m.material.uniforms;
      m.position.copy(c).setY(BOARD_Y + 0.05); m.scale.setScalar(R * 2); m.renderOrder = 6; u.uSpin.value = 5; group.add(m);
      tween(1100, (k) => { u.uK.value = ease.outCubic(k); u.uTime.value = k; }).then(() => { group.remove(m); m.material.dispose(); });
    }, w * 220);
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
      const s = board.cell * (0.62 + 0.04 * Math.sin(t * 3 + i) + e.flash * 0.6);
      e.sp.scale.set(s, s, 1);
      e.sp.position.y = BOARD_Y + 0.5 + Math.sin(t * 2 + i) * 0.06;
      e.sp.material.opacity = Math.min(1, e.k * (0.85 + 0.15 * Math.sin(t * 4 + i)) + e.flash);
      if (e.dying && e.k <= 0) { group.remove(e.sp); e.sp.material.dispose(); eyes.delete(i); }
    }
  });

  function clear() { setEyes([]); hideLiberties(true); }
  return { group, breath, label, fadeLabels, showLiberties, hideLiberties, setEyes, aliveBurst, clear, COL };
}

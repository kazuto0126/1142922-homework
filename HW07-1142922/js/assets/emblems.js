// 用程式畫的標誌與紋路（不使用任何官方圖片）。
// 紅面＝固拉多：暗紅岩石、岩漿裂紋、Ω；藍面＝蓋歐卡：深海水晶、發光水紋、α。
import * as THREE from 'three';

export const PALETTE = {
  red: { base: '#2a0905', mid: '#6e1308', glow: '#ff7a1a', hot: '#ffd36b', line: '#ff4a10' },
  blue: { base: '#020c24', mid: '#0a2f6e', glow: '#38d6ff', hot: '#c8f6ff', line: '#1aa3ff' },
};

function prng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** Ω：固拉多的標誌（自繪造型：粗筆畫、底部兩個腳） */
export function drawOmega(ctx, cx, cy, size) {
  const r = size * 0.36, w = size * 0.11;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.lineWidth = w;
  ctx.beginPath();
  // 從左下腳往上繞一大圈到右下腳
  ctx.moveTo(cx - r * 0.55, cy + r * 0.95);
  ctx.bezierCurveTo(cx - r * 1.25, cy + r * 0.35, cx - r * 1.1, cy - r * 1.05, cx, cy - r * 1.05);
  ctx.bezierCurveTo(cx + r * 1.1, cy - r * 1.05, cx + r * 1.25, cy + r * 0.35, cx + r * 0.55, cy + r * 0.95);
  ctx.stroke();
  // 兩隻腳
  ctx.beginPath();
  ctx.moveTo(cx - r * 1.05, cy + r * 1.0); ctx.lineTo(cx - r * 0.35, cy + r * 1.0);
  ctx.moveTo(cx + r * 0.35, cy + r * 1.0); ctx.lineTo(cx + r * 1.05, cy + r * 1.0);
  ctx.stroke();
  ctx.restore();
}

/** α：蓋歐卡的標誌（自繪造型：圓弧加上交叉的尾巴） */
export function drawAlpha(ctx, cx, cy, size) {
  const r = size * 0.34, w = size * 0.11;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(cx + r * 1.15, cy - r * 0.95);
  ctx.bezierCurveTo(cx + r * 0.6, cy - r * 0.2, cx + r * 0.35, cy + r * 0.95, cx - r * 0.35, cy + r * 0.85);
  ctx.bezierCurveTo(cx - r * 1.25, cy + r * 0.7, cx - r * 1.2, cy - r * 0.85, cx - r * 0.3, cy - r * 0.85);
  ctx.bezierCurveTo(cx + r * 0.35, cy - r * 0.85, cx + r * 0.6, cy + r * 0.3, cx + r * 1.2, cy + r * 0.95);
  ctx.stroke();
  ctx.restore();
}

function canvas(S) { const c = document.createElement('canvas'); c.width = c.height = S; return c; }

/** 固拉多的身體紋路：黑色線條＋白邊，末端一個圓點（自繪，參考原作「線段加圓點」的感覺）。 */
function groudonMarks(t, S, mode) {
  // mode: 'map' 黑線白邊；'glow' 岩漿光核心；'bump' 凹槽
  t.save(); t.lineCap = 'round'; t.lineJoin = 'round';
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
    const pts = [[0.2, 0], [0.27, 0.16], [0.335, 0.1]].map(([r, da]) => [S / 2 + Math.cos(a + da) * S * r, S / 2 + Math.sin(a + da) * S * r]);
    const end = pts[2];
    const passes = mode === 'map' ? [['#d9c7ae', S * 0.026], ['#140806', S * 0.019]] : mode === 'glow' ? [['#ff9a2a', S * 0.005]] : [['#3a3a3a', S * 0.026]];
    for (const [col, w] of passes) {
      t.strokeStyle = col; t.fillStyle = col; t.lineWidth = w;
      t.beginPath(); t.moveTo(...pts[0]); t.lineTo(...pts[1]); t.lineTo(...end); t.stroke();
      t.beginPath(); t.arc(end[0], end[1], w * 0.95, 0, Math.PI * 2); t.fill();
    }
  }
  t.restore();
}

/** 蓋歐卡的身體紋路：流線形的紅色條紋＋白邊（自繪）。 */
function kyogreMarks(t, S, mode) {
  t.save(); t.lineCap = 'round';
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    const passes = mode === 'map' ? [['#dbe6f5', S * 0.027], ['#c81e34', S * 0.02]] : mode === 'glow' ? [['#5ad8ff', S * 0.004]] : [['#3a3a3a', S * 0.028]];
    for (const [col, w] of passes) {
      t.strokeStyle = col; t.lineWidth = w;
      t.beginPath(); t.arc(S / 2, S / 2, S * 0.305, a - 0.42, a + 0.42); t.stroke();
      // 尾端往內勾，像鰭的線條
      const ex = S / 2 + Math.cos(a + 0.42) * S * 0.305, ey = S / 2 + Math.sin(a + 0.42) * S * 0.305;
      t.beginPath(); t.moveTo(ex, ey);
      t.quadraticCurveTo(S / 2 + Math.cos(a + 0.55) * S * 0.26, S / 2 + Math.sin(a + 0.55) * S * 0.26, S / 2 + Math.cos(a + 0.4) * S * 0.225, S / 2 + Math.sin(a + 0.4) * S * 0.225);
      t.stroke();
    }
  }
  t.restore();
}

/**
 * 回傳 { map, emissive, bump, orm }：棋子一面的顏色、發光、凹凸、粗糙度(G)/金屬度(B) 貼圖。
 * 紅＝固拉多：朱紅岩石、灰色甲殼外環、黑白紋路、金色 Ω；藍＝蓋歐卡：亮藍水晶、白色腹環、紅白紋路、銀白 α。
 */
export function discFace(side, S = 1024) {
  const isRed = side === 'red';
  const rand = prng(isRed ? 7 : 11);
  const c = canvas(S), ctx = c.getContext('2d');
  const e = canvas(S), ex = e.getContext('2d');
  const b = canvas(S), bx = b.getContext('2d');
  const o = canvas(S), ox = o.getContext('2d');
  const C = S / 2, ring = (r0, r1, fill, t) => { t.fillStyle = fill; t.beginPath(); t.arc(C, C, S * r1, 0, Math.PI * 2); t.arc(C, C, S * r0, 0, Math.PI * 2, true); t.fill(); };

  // ---- 底色 ----
  const g = ctx.createRadialGradient(S * 0.4, S * 0.36, S * 0.04, C, C, S * 0.5);
  if (isRed) { g.addColorStop(0, '#e8452a'); g.addColorStop(0.55, '#b5200f'); g.addColorStop(1, '#5a0c06'); }
  else { g.addColorStop(0, '#3f8ef0'); g.addColorStop(0.55, '#1a4fb8'); g.addColorStop(1, '#08205a'); }
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  ex.fillStyle = '#000'; ex.fillRect(0, 0, S, S);
  bx.fillStyle = '#808080'; bx.fillRect(0, 0, S, S);
  // orm：R 不用、G 粗糙度、B 金屬度
  ox.fillStyle = isRed ? 'rgb(0,150,10)' : 'rgb(0,45,25)'; ox.fillRect(0, 0, S, S);

  // ---- 表面質感 ----
  if (isRed) {
    // 岩石顆粒與岩盤裂縫
    for (let i = 0; i < 5000; i++) {
      const x = rand() * S, y = rand() * S, r = rand() * 2.2 + 0.4, d = rand();
      ctx.fillStyle = d < 0.7 ? `rgba(40,0,0,${0.25 * rand()})` : `rgba(255,170,120,${0.18 * rand()})`;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      bx.fillStyle = d < 0.7 ? `rgba(0,0,0,${0.35 * rand()})` : `rgba(255,255,255,${0.3 * rand()})`;
      bx.beginPath(); bx.arc(x, y, r, 0, Math.PI * 2); bx.fill();
    }
    for (let k = 0; k < 26; k++) {
      let x = rand() * S, y = rand() * S;
      const path = [[x, y]];
      for (let j = 0; j < 5; j++) { x += (rand() - 0.5) * S * 0.12; y += (rand() - 0.5) * S * 0.12; path.push([x, y]); }
      for (const [t, col, w] of [[ctx, 'rgba(50,5,0,0.55)', 2.2], [bx, 'rgba(20,20,20,0.9)', 3], [ex, 'rgba(255,90,20,0.35)', 1.2]]) {
        t.strokeStyle = col; t.lineWidth = w; t.beginPath(); t.moveTo(...path[0]); for (const p of path) t.lineTo(...p); t.stroke();
      }
    }
  } else {
    // 水晶般的光澤斑紋與水波反光
    for (let i = 0; i < 900; i++) {
      const x = rand() * S, y = rand() * S, r = rand() * 14 + 3;
      ctx.fillStyle = `rgba(150,215,255,${0.04 * rand()})`;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(200,240,255,0.16)'; ctx.lineWidth = 3;
    for (let k = 0; k < 14; k++) {
      const y0 = rand() * S; ctx.beginPath();
      for (let x = 0; x <= S; x += 16) ctx.lineTo(x, y0 + Math.sin(x * 0.02 + k) * 14 + Math.sin(x * 0.051 + k * 2) * 6);
      ctx.stroke();
    }
    bx.strokeStyle = 'rgba(255,255,255,0.18)'; bx.lineWidth = 6;
    for (let k = 0; k < 10; k++) { bx.beginPath(); bx.arc(C, C, S * (0.08 + k * 0.03), 0, Math.PI * 2); bx.stroke(); }
  }

  // ---- 外環：紅＝灰色甲殼（固拉多的爪和腹甲），藍＝白色腹環（蓋歐卡的腹部） ----
  const band = ctx.createRadialGradient(C, C, S * 0.4, C, C, S * 0.5);
  if (isRed) { band.addColorStop(0, '#4a4448'); band.addColorStop(0.5, '#2c282b'); band.addColorStop(1, '#141214'); }
  else { band.addColorStop(0, '#d6e0ee'); band.addColorStop(0.5, '#aebdd4'); band.addColorStop(1, '#6f82a3'); }
  ring(0.405, 0.5, band, ctx);
  ring(0.405, 0.5, '#c8c8c8', bx);
  ring(0.405, 0.5, isRed ? 'rgb(0,120,0)' : 'rgb(0,70,0)', ox);
  // 外環上的刻痕：紅＝六道爪痕，藍＝十二道水紋
  const notches = isRed ? 6 : 12;
  for (let k = 0; k < notches; k++) {
    const a = (k / notches) * Math.PI * 2 + (isRed ? 0 : Math.PI / 12);
    const x1 = C + Math.cos(a) * S * 0.415, y1 = C + Math.sin(a) * S * 0.415, x2 = C + Math.cos(a) * S * 0.485, y2 = C + Math.sin(a) * S * 0.485;
    for (const [t, col, w] of [[ctx, isRed ? '#efe6d6' : '#6c86b3', isRed ? 9 : 4], [bx, '#606060', isRed ? 9 : 5]]) {
      t.strokeStyle = col; t.lineWidth = w; t.lineCap = 'round'; t.beginPath(); t.moveTo(x1, y1); t.lineTo(x2, y2); t.stroke();
    }
  }
  // 金色細邊（內、外）
  for (const r of [0.402, 0.494]) {
    for (const [t, col, w] of [[ctx, '#e9c25a', S * 0.007], [bx, '#ffffff', S * 0.008], [ox, 'rgb(0,60,255)', S * 0.009]]) {
      t.strokeStyle = col; t.lineWidth = w; t.beginPath(); t.arc(C, C, S * r, 0, Math.PI * 2); t.stroke();
    }
  }
  // 內圈一道發光細線（始源化的光）
  ex.save(); ex.shadowColor = isRed ? '#ff8a20' : '#40d8ff'; ex.shadowBlur = 16;
  ex.strokeStyle = isRed ? '#ffb040' : '#8ef0ff'; ex.lineWidth = S * 0.005;
  ex.beginPath(); ex.arc(C, C, S * 0.385, 0, Math.PI * 2); ex.stroke(); ex.restore();

  // ---- 身體紋路 ----
  const marks = isRed ? groudonMarks : kyogreMarks;
  marks(ctx, S, 'map'); marks(bx, S, 'bump');
  ex.save(); ex.shadowColor = isRed ? '#ff6a10' : '#30c8ff'; ex.shadowBlur = 14; marks(ex, S, 'glow'); ex.restore();

  // ---- 中央標誌：金色 Ω／銀白 α，浮雕 ----
  const draw = isRed ? drawOmega : drawAlpha, cy = C + (isRed ? -S * 0.012 : 0), size = S * 0.5;
  const lay = (t, col, w, blur = 0, glow = null) => {
    t.save(); t.lineWidth = w; t.strokeStyle = col; if (blur) { t.shadowColor = glow; t.shadowBlur = blur; }
    // drawOmega/drawAlpha 會自己設 lineWidth，所以用縮放後的 size 控制粗細以外，再補一次描邊
    draw(t, C, cy, size); t.restore();
  };
  // 深色外描邊
  ctx.save(); ctx.globalAlpha = 0.85; ctx.filter = `blur(${S * 0.006}px)`; ctx.strokeStyle = isRed ? '#2a0500' : '#031030';
  ctx.translate(C, cy); ctx.scale(1.08, 1.08); ctx.translate(-C, -cy); draw(ctx, C, cy, size); ctx.restore();
  const metal = ctx.createLinearGradient(C - S * 0.2, cy - S * 0.2, C + S * 0.2, cy + S * 0.2);
  if (isRed) { metal.addColorStop(0, '#fff1b0'); metal.addColorStop(0.45, '#f0b432'); metal.addColorStop(1, '#a4600e'); }
  else { metal.addColorStop(0, '#ffffff'); metal.addColorStop(0.5, '#cfe6ff'); metal.addColorStop(1, '#7c9cc8'); }
  lay(ctx, metal, 0);
  lay(bx, '#ffffff', 0);
  bx.save(); bx.filter = `blur(${S * 0.004}px)`; lay(bx, '#ffffff', 0); bx.restore();
  lay(ox, 'rgb(0,50,255)', 0);
  lay(ex, isRed ? '#a8500c' : '#16809e', 0, 30, isRed ? '#ff5a00' : '#00b4ff');

  const tex = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  return { map: tex(c, true), emissive: tex(e, true), bump: tex(b, false), orm: tex(o, false) };
}

/** 2D 介面用的標誌圖（記分板頭像）。 */
export function emblemDataURL(side, S = 160) {
  const P = PALETTE[side];
  const c = canvas(S), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 4, S / 2, S / 2, S / 2);
  g.addColorStop(0, P.mid); g.addColorStop(1, P.base);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2); ctx.fill();
  ctx.shadowColor = P.glow; ctx.shadowBlur = 12; ctx.strokeStyle = P.hot;
  (side === 'red' ? drawOmega : drawAlpha)(ctx, S / 2, S / 2, S * 0.62);
  ctx.lineWidth = 4; ctx.strokeStyle = P.glow;
  ctx.beginPath(); ctx.arc(S / 2, S / 2, S / 2 - 4, 0, Math.PI * 2); ctx.stroke();
  return c.toDataURL();
}

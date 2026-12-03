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

/** 固拉多身上那種「線段＋圓點」的岩漿紋路（自繪） */
function lavaVeins(ctx, S, rand, color, width) {
  ctx.save();
  ctx.strokeStyle = color; ctx.fillStyle = color;
  ctx.lineWidth = width; ctx.lineCap = 'round';
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.3;
    const r1 = S * 0.3, r2 = S * 0.45;
    const x1 = S / 2 + Math.cos(a) * r1, y1 = S / 2 + Math.sin(a) * r1;
    const x2 = S / 2 + Math.cos(a + 0.18) * r2, y2 = S / 2 + Math.sin(a + 0.18) * r2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo((x1 + x2) / 2 + (rand() - 0.5) * 18, (y1 + y2) / 2 + (rand() - 0.5) * 18);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(x2, y2, width * 1.1, 0, Math.PI * 2); ctx.fill();
    // 分岔的小裂紋
    for (let j = 0; j < 2; j++) {
      const b = a + (rand() - 0.5) * 0.7;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 + Math.cos(b) * S * 0.08, y1 + Math.sin(b) * S * 0.08);
      ctx.lineWidth = width * 0.5; ctx.stroke(); ctx.lineWidth = width;
    }
  }
  ctx.restore();
}

/** 蓋歐卡身上那種流動的弧形水紋（自繪） */
function waterLines(ctx, S, color, width) {
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + 0.6;
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, S * 0.39, a, a + 1.05);
    ctx.stroke();
    const ex = S / 2 + Math.cos(a + 1.05) * S * 0.39, ey = S / 2 + Math.sin(a + 1.05) * S * 0.39;
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.quadraticCurveTo(S / 2 + Math.cos(a + 1.25) * S * 0.33, S / 2 + Math.sin(a + 1.25) * S * 0.33,
      S / 2 + Math.cos(a + 1.1) * S * 0.28, S / 2 + Math.sin(a + 1.1) * S * 0.28);
    ctx.stroke();
  }
  ctx.restore();
}

function canvas(S) { const c = document.createElement('canvas'); c.width = c.height = S; return c; }

/** 回傳 { map, emissive }：棋子一面的顏色貼圖和發光貼圖。 */
export function discFace(side, S = 512) {
  const isRed = side === 'red';
  const P = PALETTE[side];
  const rand = prng(isRed ? 7 : 11);

  const c = canvas(S), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(S * 0.42, S * 0.38, S * 0.05, S / 2, S / 2, S * 0.52);
  g.addColorStop(0, P.mid); g.addColorStop(1, P.base);
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  // 表面質感：紅＝岩石顆粒，藍＝水晶斑紋
  for (let i = 0; i < 1400; i++) {
    const x = rand() * S, y = rand() * S, r = isRed ? rand() * 3 + 0.5 : rand() * 9 + 2;
    ctx.fillStyle = isRed ? `rgba(0,0,0,${rand() * 0.35})` : `rgba(120,200,255,${rand() * 0.05})`;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  const e = canvas(S), ex = e.getContext('2d');
  ex.fillStyle = '#000'; ex.fillRect(0, 0, S, S);

  for (const [k, target] of [[0, ctx], [1, ex]]) {
    target.save();
    target.shadowColor = P.glow; target.shadowBlur = k ? 18 : 8;
    // 外圈
    target.strokeStyle = k ? P.glow : P.line; target.lineWidth = S * 0.025;
    target.beginPath(); target.arc(S / 2, S / 2, S * 0.47, 0, Math.PI * 2); target.stroke();
    if (isRed) lavaVeins(target, S, prng(7), k ? P.glow : P.line, S * 0.018);
    else waterLines(target, S, k ? P.glow : P.line, S * 0.02);
    target.strokeStyle = k ? P.hot : P.glow;
    (isRed ? drawOmega : drawAlpha)(target, S / 2, S / 2 + (isRed ? -S * 0.02 : 0), S * 0.6);
    target.restore();
  }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const emissive = new THREE.CanvasTexture(e); emissive.colorSpace = THREE.SRGBColorSpace;
  return { map, emissive };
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

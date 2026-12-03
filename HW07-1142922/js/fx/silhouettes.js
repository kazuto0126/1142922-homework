// 10 個剪影（自繪造型，不使用官方圖片）：深色身體＋陣營色外光＋發光紋路。
// 座標都是 0..1（y 向下），畫在 512×512 的畫布上。
import * as THREE from 'three';

const S = 512;
const P = {
  red: { body: '#120604', rim: '#ff5a14', mark: '#ffb040', hot: '#fff0b0' },
  blue: { body: '#020816', rim: '#1a9cff', mark: '#5ae4ff', hot: '#e0fbff' },
};

/** 用中點二次曲線把多邊形平滑成有機形狀 */
function blob(ctx, pts) {
  const p = pts.map(([x, y]) => [x * S, y * S]);
  const n = p.length;
  ctx.moveTo((p[n - 1][0] + p[0][0]) / 2, (p[n - 1][1] + p[0][1]) / 2);
  for (let i = 0; i < n; i++) {
    const a = p[i], b = p[(i + 1) % n];
    ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  }
  ctx.closePath();
}
function poly(ctx, pts) {
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * S, y * S) : ctx.moveTo(x * S, y * S)));
  ctx.closePath();
}
/** 紋路：折線，末端加一個圓點（固拉多／蓋歐卡身上那種） */
function vein(ctx, pts, dot = true, w = 7) {
  ctx.lineWidth = w;
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * S, y * S) : ctx.moveTo(x * S, y * S)));
  ctx.stroke();
  if (dot) { const [x, y] = pts[pts.length - 1]; ctx.beginPath(); ctx.arc(x * S, y * S, w * 1.3, 0, Math.PI * 2); ctx.fill(); }
}
const curve = (ctx, a, c, b, w = 7) => {
  ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a[0] * S, a[1] * S); ctx.quadraticCurveTo(c[0] * S, c[1] * S, b[0] * S, b[1] * S); ctx.stroke();
};
const dot = (ctx, x, y, r) => { ctx.beginPath(); ctx.arc(x * S, y * S, r, 0, Math.PI * 2); ctx.fill(); };

// 每個剪影：shapes = 身體的形狀；marks = 紋路
const DEFS = {
  groudon: {
    side: 'red',
    shapes: [
      ['b', [[0.32, 0.38], [0.45, 0.3], [0.62, 0.32], [0.72, 0.45], [0.74, 0.62], [0.68, 0.76], [0.52, 0.8], [0.36, 0.76], [0.28, 0.62], [0.27, 0.48]]],
      ['b', [[0.18, 0.22], [0.28, 0.13], [0.42, 0.14], [0.5, 0.23], [0.49, 0.34], [0.38, 0.39], [0.24, 0.38], [0.13, 0.34], [0.11, 0.27]]],
      ['p', [[0.53, 0.31], [0.6, 0.13], [0.65, 0.33]]], ['p', [[0.64, 0.35], [0.77, 0.2], [0.73, 0.41]]], ['p', [[0.7, 0.45], [0.87, 0.35], [0.76, 0.52]]],
      ['p', [[0.4, 0.15], [0.46, 0.04], [0.48, 0.2]]],
      ['b', [[0.27, 0.43], [0.15, 0.49], [0.08, 0.6], [0.11, 0.69], [0.23, 0.67], [0.31, 0.57]]],
      ['p', [[0.08, 0.65], [0.02, 0.76], [0.12, 0.69]]], ['p', [[0.12, 0.68], [0.08, 0.8], [0.16, 0.69]]], ['p', [[0.17, 0.68], [0.16, 0.79], [0.21, 0.67]]],
      ['b', [[0.69, 0.47], [0.82, 0.51], [0.9, 0.61], [0.86, 0.69], [0.76, 0.65], [0.69, 0.58]]],
      ['p', [[0.88, 0.64], [0.97, 0.72], [0.86, 0.69]]], ['p', [[0.84, 0.67], [0.9, 0.78], [0.81, 0.68]]],
      ['b', [[0.33, 0.72], [0.29, 0.88], [0.31, 0.96], [0.45, 0.96], [0.47, 0.79]]],
      ['b', [[0.55, 0.77], [0.55, 0.96], [0.69, 0.96], [0.71, 0.86], [0.67, 0.72]]],
      ['b', [[0.7, 0.68], [0.85, 0.75], [0.99, 0.88], [0.9, 0.9], [0.77, 0.85], [0.64, 0.8]]],
    ],
    marks(ctx) {
      vein(ctx, [[0.36, 0.44], [0.4, 0.52], [0.37, 0.6]]);
      vein(ctx, [[0.56, 0.4], [0.6, 0.5], [0.64, 0.58]]);
      vein(ctx, [[0.46, 0.62], [0.52, 0.7]]);
      vein(ctx, [[0.29, 0.29], [0.36, 0.27], [0.44, 0.29]]);
      vein(ctx, [[0.24, 0.5], [0.16, 0.58]]);
      vein(ctx, [[0.73, 0.52], [0.82, 0.58]]);
      vein(ctx, [[0.78, 0.78], [0.9, 0.85]]);
      ctx.fillStyle = '#fff6c0'; dot(ctx, 0.25, 0.22, 7); // 眼睛
    },
  },
  kyogre: {
    side: 'blue',
    shapes: [
      ['b', [[0.12, 0.47], [0.22, 0.35], [0.45, 0.29], [0.66, 0.32], [0.81, 0.41], [0.9, 0.5], [0.81, 0.59], [0.62, 0.65], [0.38, 0.66], [0.2, 0.6]]],
      ['b', [[0.36, 0.33], [0.4, 0.14], [0.5, 0.03], [0.57, 0.08], [0.56, 0.31]]],
      ['b', [[0.36, 0.6], [0.38, 0.84], [0.48, 0.96], [0.56, 0.9], [0.53, 0.63]]],
      ['b', [[0.84, 0.47], [0.98, 0.33], [0.95, 0.5], [0.98, 0.67], [0.84, 0.55]]],
      ['p', [[0.65, 0.34], [0.75, 0.22], [0.75, 0.38]]],
    ],
    marks(ctx) {
      curve(ctx, [0.28, 0.38], [0.5, 0.32], [0.76, 0.44]);
      curve(ctx, [0.3, 0.56], [0.5, 0.62], [0.74, 0.55]);
      vein(ctx, [[0.43, 0.3], [0.47, 0.17], [0.52, 0.08]]);
      vein(ctx, [[0.43, 0.64], [0.46, 0.8], [0.5, 0.9]]);
      vein(ctx, [[0.86, 0.5], [0.94, 0.42]]);
      ctx.fillStyle = '#fff6c0'; dot(ctx, 0.24, 0.42, 7);
      ctx.strokeStyle = '#000'; ctx.lineWidth = 6; curve(ctx, [0.13, 0.48], [0.22, 0.54], [0.33, 0.51], 6);
    },
  },
  camerupt: {
    side: 'red',
    shapes: [
      ['b', [[0.22, 0.5], [0.3, 0.42], [0.5, 0.4], [0.72, 0.44], [0.8, 0.55], [0.76, 0.7], [0.6, 0.74], [0.35, 0.74], [0.22, 0.66]]],
      ['b', [[0.08, 0.48], [0.13, 0.39], [0.24, 0.4], [0.29, 0.5], [0.25, 0.6], [0.12, 0.61], [0.06, 0.55]]],
      ['p', [[0.31, 0.45], [0.37, 0.2], [0.47, 0.2], [0.53, 0.43]]], ['p', [[0.54, 0.44], [0.6, 0.22], [0.69, 0.22], [0.75, 0.47]]],
      ['p', [[0.3, 0.7], [0.3, 0.88], [0.38, 0.88], [0.4, 0.7]]], ['p', [[0.44, 0.72], [0.45, 0.9], [0.52, 0.9], [0.53, 0.72]]],
      ['p', [[0.6, 0.7], [0.62, 0.88], [0.69, 0.88], [0.69, 0.68]]], ['p', [[0.7, 0.66], [0.74, 0.86], [0.8, 0.86], [0.78, 0.6]]],
    ],
    marks(ctx) {
      ctx.lineWidth = 6;
      for (const [x, y] of [[0.4, 0.58], [0.55, 0.6], [0.68, 0.57]]) { ctx.beginPath(); ctx.arc(x * S, y * S, 16, 0, Math.PI * 2); ctx.stroke(); }
      vein(ctx, [[0.37, 0.21], [0.47, 0.21]], false, 9); vein(ctx, [[0.6, 0.23], [0.69, 0.23]], false, 9);
      ctx.fillStyle = '#fff6c0'; dot(ctx, 0.15, 0.46, 5);
    },
  },
  torkoal: {
    side: 'red',
    shapes: [
      ['b', [[0.24, 0.56], [0.3, 0.36], [0.5, 0.28], [0.7, 0.35], [0.78, 0.56], [0.7, 0.63], [0.3, 0.63]]],
      ['b', [[0.08, 0.52], [0.13, 0.43], [0.24, 0.45], [0.28, 0.56], [0.16, 0.6]]],
      ['p', [[0.3, 0.6], [0.28, 0.76], [0.36, 0.76], [0.4, 0.6]]], ['p', [[0.62, 0.6], [0.64, 0.76], [0.72, 0.76], [0.72, 0.58]]],
      ['p', [[0.76, 0.5], [0.9, 0.56], [0.78, 0.6]]],
    ],
    marks(ctx) {
      ctx.lineWidth = 5;
      for (const [x, y] of [[0.4, 0.42], [0.52, 0.38], [0.64, 0.44], [0.46, 0.52], [0.58, 0.53]]) {
        ctx.beginPath();
        for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; ctx[k ? 'lineTo' : 'moveTo']((x + Math.cos(a) * 0.05) * S, (y + Math.sin(a) * 0.05) * S); }
        ctx.closePath(); ctx.stroke();
      }
      dot(ctx, 0.5, 0.29, 9); dot(ctx, 0.38, 0.33, 7); dot(ctx, 0.62, 0.32, 7);
    },
  },
  blaziken: {
    side: 'red',
    shapes: [
      ['b', [[0.42, 0.1], [0.5, 0.05], [0.57, 0.11], [0.56, 0.2], [0.47, 0.23], [0.4, 0.18]]],
      ['b', [[0.53, 0.09], [0.72, 0.12], [0.82, 0.32], [0.68, 0.22], [0.56, 0.17]]],
      ['p', [[0.41, 0.14], [0.31, 0.18], [0.42, 0.2]]],
      ['b', [[0.4, 0.23], [0.58, 0.23], [0.63, 0.4], [0.57, 0.53], [0.44, 0.53], [0.38, 0.4]]],
      ['b', [[0.41, 0.27], [0.24, 0.31], [0.14, 0.34], [0.12, 0.4], [0.2, 0.41], [0.41, 0.36]]],
      ['b', [[0.58, 0.28], [0.7, 0.38], [0.72, 0.5], [0.66, 0.5], [0.6, 0.38]]],
      ['b', [[0.47, 0.5], [0.38, 0.64], [0.25, 0.74], [0.18, 0.72], [0.33, 0.6], [0.43, 0.48]]],
      ['b', [[0.53, 0.5], [0.6, 0.7], [0.57, 0.95], [0.66, 0.95], [0.68, 0.7], [0.6, 0.5]]],
    ],
    marks(ctx) {
      vein(ctx, [[0.44, 0.3], [0.5, 0.4], [0.56, 0.3]], false, 6);
      ctx.fillStyle = '#fff6c0'; dot(ctx, 0.46, 0.13, 5);
    },
  },
  aggron: {
    side: 'red',
    shapes: [
      ['b', [[0.29, 0.18], [0.41, 0.13], [0.5, 0.19], [0.49, 0.3], [0.35, 0.31], [0.27, 0.25]]],
      ['p', [[0.44, 0.14], [0.65, 0.02], [0.5, 0.2]]], ['p', [[0.46, 0.2], [0.7, 0.12], [0.5, 0.25]]],
      ['b', [[0.33, 0.3], [0.55, 0.27], [0.71, 0.41], [0.72, 0.64], [0.57, 0.75], [0.36, 0.73], [0.29, 0.55]]],
      ['b', [[0.33, 0.38], [0.2, 0.46], [0.16, 0.56], [0.24, 0.58], [0.36, 0.5]]],
      ['b', [[0.66, 0.4], [0.8, 0.48], [0.83, 0.58], [0.75, 0.6], [0.66, 0.52]]],
      ['b', [[0.38, 0.7], [0.36, 0.92], [0.48, 0.93], [0.5, 0.74]]], ['b', [[0.56, 0.72], [0.58, 0.93], [0.7, 0.92], [0.68, 0.68]]],
      ['b', [[0.7, 0.62], [0.88, 0.7], [0.97, 0.8], [0.84, 0.8], [0.68, 0.72]]],
    ],
    marks(ctx) {
      ctx.lineWidth = 6;
      curve(ctx, [0.36, 0.36], [0.5, 0.42], [0.66, 0.38], 6);
      curve(ctx, [0.34, 0.5], [0.5, 0.56], [0.68, 0.5], 6);
      vein(ctx, [[0.3, 0.22], [0.44, 0.22]], false, 5);
      ctx.fillStyle = '#ffffff'; dot(ctx, 0.36, 0.21, 6);
    },
  },
  sharpedo: {
    side: 'blue',
    shapes: [
      ['b', [[0.1, 0.48], [0.22, 0.37], [0.5, 0.33], [0.75, 0.39], [0.9, 0.5], [0.75, 0.58], [0.5, 0.64], [0.22, 0.62]]],
      ['p', [[0.46, 0.35], [0.58, 0.12], [0.63, 0.37]]],
      ['p', [[0.85, 0.48], [0.99, 0.3], [0.95, 0.5], [0.99, 0.68], [0.85, 0.54]]],
      ['p', [[0.4, 0.6], [0.36, 0.78], [0.5, 0.62]]],
    ],
    marks(ctx) {
      ctx.fillStyle = '#ffffff';
      for (let k = 0; k < 6; k++) { const x = 0.14 + k * 0.035; ctx.beginPath(); poly(ctx, [[x, 0.5], [x + 0.017, 0.56], [x + 0.034, 0.5]]); ctx.fill(); }
      ctx.fillStyle = '#ffe14a'; ctx.beginPath();
      for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2 - Math.PI / 2, r = k % 2 ? 0.015 : 0.035; ctx[k ? 'lineTo' : 'moveTo']((0.17 + Math.cos(a) * r) * S, (0.42 + Math.sin(a) * r) * S); }
      ctx.closePath(); ctx.fill();
      curve(ctx, [0.28, 0.58], [0.55, 0.62], [0.82, 0.53], 5);
      ctx.fillStyle = '#ffe14a'; dot(ctx, 0.3, 0.42, 6);
    },
  },
  wailord: {
    side: 'blue',
    shapes: [
      ['b', [[0.05, 0.52], [0.12, 0.35], [0.4, 0.25], [0.75, 0.29], [0.92, 0.44], [0.9, 0.58], [0.7, 0.71], [0.35, 0.73], [0.11, 0.66]]],
      ['p', [[0.86, 0.38], [0.99, 0.18], [0.96, 0.36]]], ['p', [[0.88, 0.42], [0.99, 0.48], [0.9, 0.5]]],
      ['p', [[0.4, 0.68], [0.36, 0.84], [0.5, 0.7]]],
    ],
    marks(ctx) {
      curve(ctx, [0.1, 0.56], [0.45, 0.72], [0.86, 0.52], 6);
      for (let k = 0; k < 7; k++) dot(ctx, 0.22 + k * 0.09, 0.62 + Math.sin(k * 0.5) * 0.02, 5);
      ctx.fillStyle = '#ffffff'; dot(ctx, 0.2, 0.42, 6);
      ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0.42 * S, 0.27 * S, 9, 0, Math.PI * 2); ctx.stroke();
    },
  },
  swampert: {
    side: 'blue',
    shapes: [
      ['b', [[0.25, 0.4], [0.45, 0.32], [0.66, 0.38], [0.74, 0.55], [0.66, 0.72], [0.4, 0.74], [0.24, 0.62]]],
      ['p', [[0.42, 0.34], [0.5, 0.14], [0.6, 0.35]]],
      ['p', [[0.27, 0.42], [0.12, 0.36], [0.2, 0.47], [0.09, 0.52], [0.24, 0.55]]],
      ['b', [[0.3, 0.55], [0.16, 0.66], [0.15, 0.78], [0.26, 0.76], [0.36, 0.64]]],
      ['b', [[0.66, 0.5], [0.82, 0.62], [0.84, 0.74], [0.74, 0.74], [0.64, 0.64]]],
      ['b', [[0.38, 0.7], [0.36, 0.88], [0.48, 0.88], [0.5, 0.72]]], ['b', [[0.56, 0.7], [0.58, 0.88], [0.7, 0.88], [0.68, 0.68]]],
      ['p', [[0.7, 0.5], [0.9, 0.4], [0.86, 0.56]]],
    ],
    marks(ctx) {
      ctx.fillStyle = '#ff9a3a'; ctx.beginPath(); poly(ctx, [[0.25, 0.43], [0.14, 0.38], [0.21, 0.47], [0.11, 0.51], [0.23, 0.53]]); ctx.fill();
      ctx.fillStyle = '#ffffff'; dot(ctx, 0.36, 0.42, 6);
      curve(ctx, [0.3, 0.6], [0.48, 0.68], [0.66, 0.6], 6);
    },
  },
  milotic: {
    side: 'blue',
    draw(ctx, pal) {
      // S 形長身體
      ctx.lineCap = 'round';
      const path = () => { ctx.beginPath(); ctx.moveTo(0.4 * S, 0.24 * S); ctx.bezierCurveTo(0.75 * S, 0.34 * S, 0.2 * S, 0.55 * S, 0.5 * S, 0.68 * S); ctx.bezierCurveTo(0.65 * S, 0.75 * S, 0.7 * S, 0.8 * S, 0.62 * S, 0.86 * S); };
      ctx.strokeStyle = pal.body; ctx.lineWidth = 44; path(); ctx.stroke();
      ctx.fillStyle = pal.body; ctx.beginPath(); blob(ctx, [[0.3, 0.2], [0.38, 0.12], [0.48, 0.15], [0.5, 0.24], [0.42, 0.29], [0.32, 0.27]]); ctx.fill();
      // 尾扇
      ctx.beginPath(); blob(ctx, [[0.6, 0.84], [0.46, 0.92], [0.5, 0.99], [0.66, 0.97], [0.8, 0.99], [0.82, 0.9], [0.66, 0.84]]); ctx.fill();
      return path;
    },
    marks(ctx, path) {
      ctx.lineWidth = 5;
      // 長長的「眉毛」觸鬚
      curve(ctx, [0.36, 0.15], [0.2, 0.06], [0.1, 0.22], 6); curve(ctx, [0.4, 0.13], [0.3, 0.0], [0.16, 0.08], 6);
      for (const [x, y] of [[0.55, 0.92], [0.64, 0.93], [0.73, 0.93]]) { ctx.beginPath(); ctx.arc(x * S, y * S, 10, 0, Math.PI * 2); ctx.stroke(); }
      ctx.fillStyle = '#ffffff'; dot(ctx, 0.37, 0.19, 5);
      ctx.globalAlpha = 0.6; ctx.lineWidth = 4; path(); ctx.stroke(); ctx.globalAlpha = 1;
    },
  },
};

export const SILHOUETTE_IDS = Object.keys(DEFS);

const cache = new Map();
/** 回傳剪影的 CanvasTexture（含外光與紋路）。flip=true 會左右翻轉（面向另一邊）。 */
export function silhouetteTexture(id, flip = false) {
  const key = id + flip;
  if (cache.has(key)) return cache.get(key);
  const def = DEFS[id];
  const pal = P[def.side];
  const c = document.createElement('canvas'); c.width = c.height = S;
  const ctx = c.getContext('2d');
  if (flip) { ctx.translate(S, 0); ctx.scale(-1, 1); }
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // 身體：兩次外光＋本體
  let path = null;
  for (const blur of [40, 14]) {
    ctx.save();
    ctx.shadowColor = pal.rim; ctx.shadowBlur = blur;
    ctx.fillStyle = pal.body;
    if (def.draw) path = def.draw(ctx, pal);
    else for (const [kind, pts] of def.shapes) { ctx.beginPath(); (kind === 'b' ? blob : poly)(ctx, pts); ctx.fill(); }
    ctx.restore();
  }
  // 細細的輪廓光
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  const g = ctx.createLinearGradient(0, 0, S, S);
  g.addColorStop(0, pal.rim + '55'); g.addColorStop(0.5, '#00000000'); g.addColorStop(1, pal.rim + '33');
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  ctx.restore();
  // 紋路
  ctx.save();
  ctx.shadowColor = pal.mark; ctx.shadowBlur = 16;
  ctx.strokeStyle = pal.mark; ctx.fillStyle = pal.mark;
  def.marks(ctx, path);
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, tex);
  return tex;
}

/** 給記分板用的小圖示 */
export function silhouetteDataURL(id) {
  silhouetteTexture(id);
  return cache.get(id + false).image.toDataURL();
}

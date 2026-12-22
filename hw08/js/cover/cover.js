// 封面動態層（Live2D 風格的 2D 分層動畫）。
// 美術交付：assets/cover/layers/（3840×2160 對齊分層原檔）→ tools/cover_build.py 裁切壓成 assets/cover/web/。
// 交付的 Cubism 動作檔只有參數曲線、沒有模型（.moc3），所以這裡用同樣的參數自己驅動分層：
//   idle：呼吸 3.6 秒一循環、身體左右擺 ±2.2（換算成繞髖部的微小旋轉）、拳頭光 0.4～0.95 每 2.4 秒一次
//   physics：繩結、瀏海、護額帶、衣擺各自繞「接點」擺動，有陣風
//   charge（滑到「開始對決」上）：查克拉光暈增強、鳴人眼睛轉仙人模式；clash（按下）：中央對撞閃光
// 分層還沒載完前，先畫原創的抽象光流版本。

const WEB = new URL('../../assets/cover/web/', import.meta.url);

/** 角色群組：整組繞髖部擺動與呼吸（座標都是 3840×2160 畫布） */
const GROUPS = {
  sasuke: { test: (f) => /sasuke|L15b_fist/.test(f), pivot: [1080, 1320], sway: 0.0045, phase: 0 },
  naruto: { test: (f) => /naruto|L34b_fist/.test(f), pivot: [2720, 1320], sway: 0.0045, phase: Math.PI },
};

/** 會被風吹動的部件：pivot 是接點，amp 是最大擺角（弧度），freq 是擺動快慢 */
const PHYSICS = {
  L13a_sasuke_rope: { pivot: [1000, 1065], amp: 0.05, freq: 1.1, phase: 0.0 },
  L13b_sasuke_rope: { pivot: [1003, 1150], amp: 0.042, freq: 0.95, phase: 0.9 },
  L13c_sasuke_rope: { pivot: [1060, 1125], amp: 0.035, freq: 0.8, phase: 1.7 },
  L13d_sasuke_rope: { pivot: [980, 1090], amp: 0.004, freq: 0.5, phase: 0 },
  L19a_sasuke_hair_front: { pivot: [1370, 800], amp: 0.016, freq: 1.3, phase: 0.3 },
  L19b_sasuke_hair_front: { pivot: [1370, 800], amp: 0.013, freq: 1.45, phase: 1.2 },
  L19c_sasuke_hair_front: { pivot: [1370, 800], amp: 0.015, freq: 1.2, phase: 2.0 },
  L18_sasuke_hair_back: { pivot: [1370, 820], amp: 0.008, freq: 1.0, phase: 0.6 },
  L38_naruto_headband_tails: { pivot: [2690, 610], amp: 0.05, freq: 1.25, phase: 0.4 },
  L32_naruto_jacket_tatters: { pivot: [2872, 1005], amp: 0.04, freq: 1.05, phase: 1.1 },
  L37_naruto_hair: { pivot: [2575, 730], amp: 0.008, freq: 1.2, phase: 2.3 },
};
/** 原分層用整張的，改用分件畫（分件疊起來與原圖一致，才能各自擺動） */
const SPLIT = { L13_sasuke_rope: ['L13a_sasuke_rope', 'L13b_sasuke_rope', 'L13c_sasuke_rope', 'L13d_sasuke_rope'],
  L19_sasuke_hair_front: ['L19a_sasuke_hair_front', 'L19b_sasuke_hair_front', 'L19c_sasuke_hair_front'] };
/** 蓄力時換上的眼睛 */
const CHARGE_SWAP = { L36_naruto_eye_L: 'L36_naruto_eye_L_sage', L36_naruto_eye_R: 'L36_naruto_eye_R_sage' };

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/**
 * 角色層取景（畫布座標）：橫式要看到兩人全身含高舉的拳頭（身體約 x 385～3480 → 取 3000 寬、中心 1940），
 * 直式至少看到兩人的臉（頭部約 x 1235～2720 → 取 2050 寬、中心 1980）；中間的長寬比平滑過渡。
 * 螢幕夠寬時（例如 16:9）填滿比例本來就看得到更多，不受影響。
 */
const FOCUS = { wide: { w: 3000, x: 1940 }, tall: { w: 2050, x: 1980 } };
function focusFor(aspect) {
  const k = smooth(0.8, 1.3, aspect);
  return { w: FOCUS.tall.w + (FOCUS.wide.w - FOCUS.tall.w) * k, x: FOCUS.tall.x + (FOCUS.wide.x - FOCUS.tall.x) * k };
}
const stem = (f) => f.replace(/\.(png|webp)$/, '');

export function createCover(canvas) {
  const ctx = canvas.getContext('2d');
  let w = 0, h = 0, dpr = 1, running = true, t0 = performance.now(), lastMove = -1e9;
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  let layers = null, reveal = 0, charge = 0, chargeTarget = 0, flash = 0;
  const readyCbs = [], opaqueCbs = [];

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  }
  window.addEventListener('resize', resize);
  resize();
  window.addEventListener('pointermove', (e) => { mouse.tx = (e.clientX / w) * 2 - 1; mouse.ty = (e.clientY / h) * 2 - 1; lastMove = performance.now(); });

  const loadImg = (src) => new Promise((res) => { const img = new Image(); img.decoding = 'async'; img.fetchPriority = 'high'; img.onload = () => res(img); img.onerror = () => res(null); img.src = new URL(src, WEB).href; });

  // 載入分層：全部解碼完才淡入（避免一層一層跳出來）
  fetch(new URL('manifest.json', WEB)).then((r) => (r.ok ? r.json() : null)).then(async (m) => {
    if (!m || !Array.isArray(m.layers) || !m.layers.length) return;
    const parts = m.parts || {};
    const part = (name) => parts[`${name}.png`] && { file: `${name}.png`, ...parts[`${name}.png`] };
    const list = [];
    for (const L of m.layers) {
      const s = stem(L.file);
      if (SPLIT[s] && SPLIT[s].every(part)) {
        for (const p of SPLIT[s]) list.push({ ...L, ...part(p), file: `${p}.png` });
      } else list.push({ ...L });
      if (CHARGE_SWAP[s] && part(CHARGE_SWAP[s])) list.push({ ...L, ...part(CHARGE_SWAP[s]), file: `${CHARGE_SWAP[s]}.png`, chargeOnly: true });
    }
    const imgs = await Promise.all(list.map((L) => loadImg(L.src)));
    await Promise.all(imgs.filter(Boolean).map((im) => im.decode?.().catch(() => {})));
    layers = list.map((L, i) => {
      const s = stem(L.file);
      const group = Object.entries(GROUPS).find(([, g]) => g.test(s))?.[1] || null;
      return { ...L, img: imgs[i], group, bg: /^L0\d_/.test(s), phys: PHYSICS[s] || null, isEye: /eye/.test(s), swapOut: !!CHARGE_SWAP[s],
        isCore: /clash_core/.test(s), isAura: /aura/.test(s) };
    }).filter((L) => L.img);
    readyCbs.splice(0).forEach((f) => f());
  }).catch(() => {});

  // ---------- 抽象版本（分層載入前） ----------
  const P = 260, parts = Array.from({ length: P }, (_, i) => spawn(i % 2 ? 1 : -1, true));
  function spawn(side, anywhere = false) {
    return { side, x: side * (0.25 + Math.random() * 0.75), y: (Math.random() * 2 - 1) * 0.9,
      v: 0.05 + Math.random() * 0.12, r: 0.6 + Math.random() * 2.2, life: anywhere ? Math.random() : 0, ph: Math.random() * 6.28 };
  }
  function drawAbstract(t, alpha) {
    const cx = w * 0.5 + mouse.x * 14, cy = h * 0.4 + mouse.y * 8;
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.globalCompositeOperation = 'lighter';
    for (const side of [-1, 1]) {
      const col = side < 0 ? [143, 124, 255] : [255, 138, 31];
      const hi = side < 0 ? [190, 225, 255] : [255, 243, 196];
      for (let k = 0; k < 5; k++) {
        const amp = h * (0.05 + k * 0.035), ph = t * (0.9 + k * 0.25) * (side < 0 ? 1.3 : 1) + k * 1.7;
        ctx.beginPath();
        for (let s = 0; s <= 60; s++) {
          const u = s / 60, x = cx + side * (1 - u) * w * 0.62;
          const env = Math.sin(u * Math.PI * 0.5 + 0.2) * (1 - u * 0.85);
          const y = cy + Math.sin(u * 9 + ph) * amp * env;
          if (s === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = `rgba(${(k ? col : hi).join(',')},${0.16 - k * 0.022})`;
        ctx.lineWidth = 2 + (4 - k) * 3; ctx.stroke();
      }
    }
    const pulse = Math.pow(Math.max(0, Math.sin((t / 2.4) * Math.PI * 2)), 6);
    const R = Math.min(w, h) * (0.06 + pulse * 0.05);
    const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 3);
    core.addColorStop(0, 'rgba(255,255,255,0.95)'); core.addColorStop(0.15, 'rgba(230,236,255,0.6)'); core.addColorStop(1, 'rgba(200,200,255,0)');
    ctx.fillStyle = core; ctx.beginPath(); ctx.arc(cx, cy, R * 3, 0, Math.PI * 2); ctx.fill();
    for (const p of parts) {
      p.life += 0.004 + p.v * 0.02; p.x -= p.side * p.v * 0.012; p.y += Math.sin(t * 2 + p.ph) * 0.002;
      if (p.life > 1 || p.side * p.x < 0.02) Object.assign(p, spawn(p.side));
      const a = Math.sin(p.life * Math.PI) * 0.8;
      const px = cx + p.x * w * 0.62, py = cy + p.y * h * 0.32 * (Math.abs(p.x) + 0.1);
      ctx.fillStyle = p.side < 0 ? `rgba(190,200,255,${a})` : `rgba(255,214,150,${a})`;
      ctx.beginPath(); ctx.arc(px, py, p.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // ---------- 分層動畫 ----------
  /** 陣風：平常微風，每隔幾秒一陣較強的風 */
  const gust = (t) => 0.55 + 0.45 * Math.pow(Math.max(0, Math.sin(t * 0.47) * Math.sin(t * 0.21 + 1)), 2) * 2.2;
  const breathAt = (t, phase) => Math.sin(t * (2 * Math.PI / 3.6) + phase);

  function drawLayers(t, c = ctx) {
    // 背景層用「填滿」比例；角色與特效層在直式螢幕改用「兩人的臉都要看得到」的比例（橫式時兩者相同）
    const zoom = (1.03 + 0.015 * charge) * dpr;   // 稍微放大，視差移動時不露邊
    const Sbg = Math.max(w / 3840, h / 2160) * zoom;
    const F = focusFor(w / h);
    const Sfg = Math.min(Math.max(w / 3840, h / 2160), w / F.w) * zoom;
    const frame = (S, cx, cy) => [S, w * dpr / 2 - cx * S, cy - 1080 * S];
    const BG = frame(Sbg, 1920, h * dpr / 2), FG = frame(Sfg, Sfg < Sbg ? F.x : 1920, h * dpr / 2);
    const g = gust(t);
    const fistGlow = 0.675 + 0.275 * Math.sin(t * (2 * Math.PI / 2.4));
    for (const L of layers) {
      let alpha = L.opacity ?? 1;
      if (L.chargeOnly) alpha *= charge; else if (L.swapOut) alpha *= 1 - charge;
      if (L.isAura) alpha *= 0.85 + 0.15 * fistGlow + 0.45 * charge;
      if (L.isCore) alpha *= 0.6 + 0.55 * fistGlow + 0.5 * charge + flash * 2;
      if (alpha <= 0.003) continue;
      const par = L.parallax ?? 0.1;
      const dx = -mouse.x * par * 90 * dpr, dy = -mouse.y * par * 40 * dpr;
      const [S, ox, oy] = L.bg ? BG : FG;
      c.setTransform(S, 0, 0, S, ox + dx, oy + dy);
      const br = (L.breath ?? 0) * breathAt(t, L.phase ?? 0);
      const G = L.group;
      if (G) {
        // 身體左右擺（6 秒一個來回）＋呼吸，都繞髖部
        const ang = G.sway * Math.sin(t * (2 * Math.PI / 6) + G.phase) + (G === GROUPS.sasuke ? -1 : 1) * 0.004 * charge;
        c.translate(G.pivot[0], G.pivot[1]); c.rotate(ang); c.scale(1 + br, 1 + br); c.translate(-G.pivot[0], -G.pivot[1]);
      } else if (br) {
        c.translate(1920, 1080); c.scale(1 + br, 1 + br); c.translate(-1920, -1080);
      }
      const ph = L.phys;
      if (ph) {
        const a = ph.amp * g * (0.65 * Math.sin(t * ph.freq * 2 * Math.PI * 0.5 + ph.phase) + 0.35 * Math.sin(t * ph.freq * 2 * Math.PI * 1.3 + ph.phase * 2));
        c.translate(ph.pivot[0], ph.pivot[1]); c.rotate(a); c.translate(-ph.pivot[0], -ph.pivot[1]);
      }
      c.globalCompositeOperation = L.blend === 'add' ? 'lighter' : 'source-over';
      c.globalAlpha = Math.min(1, alpha);
      c.drawImage(L.img, L.x, L.y, L.w, L.h);
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    // 按下開始時的白閃
    if (flash > 0.01) { c.fillStyle = `rgba(255,255,255,${flash * 0.55})`; c.fillRect(0, 0, w * dpr, h * dpr); }
  }

  let last = performance.now();
  function loop(now) {
    if (!running) return;
    const t = (now - t0) / 1000, dt = Math.min(0.1, (now - last) / 1000); last = now;
    // 沒有滑鼠（手機）時鏡頭自己緩慢飄移
    if (now - lastMove > 4000) { mouse.tx = Math.sin(t * 0.23) * 0.35; mouse.ty = Math.sin(t * 0.17 + 1) * 0.2; }
    mouse.x += (mouse.tx - mouse.x) * Math.min(1, dt * 3.5); mouse.y += (mouse.ty - mouse.y) * Math.min(1, dt * 3.5);
    charge += (chargeTarget - charge) * Math.min(1, dt * 4);
    flash *= Math.pow(0.02, dt);
    if (layers && reveal < 1) { reveal = Math.min(1, reveal + dt / 0.9); if (reveal === 1) opaqueCbs.splice(0).forEach((f) => f()); }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (reveal < 1) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); drawAbstract(t, 1 - reveal); ctx.setTransform(1, 0, 0, 1, 0, 0); }
    if (layers && reveal > 0) drawLayersFaded(t);
    requestAnimationFrame(loop);
  }
  // 淡入時用離屏合成，避免每層各自半透明造成互相穿透
  let off = null, offCtx = null;
  function drawLayersFaded(t) {
    if (reveal >= 1) { drawLayers(t); return; }
    if (!off || off.width !== canvas.width || off.height !== canvas.height) { off = document.createElement('canvas'); off.width = canvas.width; off.height = canvas.height; offCtx = off.getContext('2d'); }
    offCtx.setTransform(1, 0, 0, 1, 0, 0); offCtx.clearRect(0, 0, off.width, off.height);
    drawLayers(t, offCtx);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = reveal; ctx.drawImage(off, 0, 0); ctx.globalAlpha = 1;
  }
  requestAnimationFrame(loop);

  return {
    /** 停在現在這一格（淡出時用：開場動畫已經開始了，不要還在背後畫四十幾層的封面） */
    freeze() { running = false; },
    stop() { running = false; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); },
    start() { if (!running) { running = true; last = performance.now(); requestAnimationFrame(loop); } },
    /** 滑到開始按鈕：蓄力 */
    setCharge(on) { chargeTarget = on ? 1 : 0; },
    /** 按下開始：中央對撞閃光 */
    clash() { flash = 1; chargeTarget = 1; },
    /** 分層美術已就緒，開始淡入 */
    onReady(fn) { if (layers) fn(); else readyCbs.push(fn); },
    /** 淡入完成：整張畫不透明，不再透出後面的 3D 場景 */
    onOpaque(fn) { if (reveal >= 1) fn(); else opaqueCbs.push(fn); },
    get hasArt() { return !!layers; },
  };
}

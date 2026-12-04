// 封面動態層。
// 1) 美術交付分層 PNG（assets/cover/layers/manifest.json）時：依視差係數跟著游標移動、呼吸縮放、光暈層相加混合。
// 2) 尚未交付時：原創的抽象版本——左右兩股對峙的查克拉光流（靛紫雷光／金橘旋風）在畫面中央交會，加上流動光粒。
//    畫面後方是即時渲染的 3D 終結谷。

const LAYERS_URL = new URL('../../assets/cover/layers/', import.meta.url);

export function createCover(canvas) {
  const ctx = canvas.getContext('2d');
  let w = 0, h = 0, dpr = 1, running = true, t0 = performance.now();
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  let layers = null;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();
  window.addEventListener('pointermove', (e) => { mouse.tx = (e.clientX / w) * 2 - 1; mouse.ty = (e.clientY / h) * 2 - 1; });

  // 美術分層（有就用）
  fetch(new URL('manifest.json', LAYERS_URL)).then((r) => (r.ok ? r.json() : null)).then(async (m) => {
    if (!m || !Array.isArray(m.layers)) return;
    const loaded = await Promise.all(m.layers.map((L) => new Promise((res) => {
      const img = new Image(); img.onload = () => res({ ...L, img }); img.onerror = () => res(null); img.src = new URL(L.file, LAYERS_URL).href;
    })));
    layers = loaded.filter(Boolean);
  }).catch(() => {});

  // 光粒
  const P = 260, parts = Array.from({ length: P }, (_, i) => spawn(i % 2 ? 1 : -1, true));
  function spawn(side, anywhere = false) {
    return { side, x: side * (0.25 + Math.random() * 0.75) * (anywhere ? 1 : 1), y: (Math.random() * 2 - 1) * 0.9,
      v: 0.05 + Math.random() * 0.12, r: 0.6 + Math.random() * 2.2, life: anywhere ? Math.random() : 0, ph: Math.random() * 6.28 };
  }

  function drawAbstract(t) {
    const cx = w * 0.5 + mouse.x * 14, cy = h * 0.4 + mouse.y * 8;
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    // 兩股光流：從畫面兩側往中央收束的光帶
    for (const side of [-1, 1]) {
      const col = side < 0 ? [143, 124, 255] : [255, 138, 31];
      const hi = side < 0 ? [190, 225, 255] : [255, 243, 196];
      for (let k = 0; k < 5; k++) {
        const amp = h * (0.05 + k * 0.035), ph = t * (0.9 + k * 0.25) * (side < 0 ? 1.3 : 1) + k * 1.7;
        ctx.beginPath();
        for (let s = 0; s <= 60; s++) {
          const u = s / 60, x = cx + side * (1 - u) * w * 0.62;
          const env = Math.sin(u * Math.PI * 0.5 + 0.2) * (1 - u * 0.85);
          const y = cy + Math.sin(u * 9 + ph) * amp * env * (side < 0 ? (Math.random() * 0.25 + 0.9) : 1);
          if (s === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = `rgba(${(k ? col : hi).join(',')},${0.16 - k * 0.022})`;
        ctx.lineWidth = 2 + (4 - k) * 3; ctx.stroke();
      }
      const g = ctx.createRadialGradient(cx + side * w * 0.3, cy, 0, cx + side * w * 0.3, cy, w * 0.42);
      g.addColorStop(0, `rgba(${col.join(',')},0.22)`); g.addColorStop(1, `rgba(${col.join(',')},0)`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
    // 中央交會點：2.4 秒一次的脈衝
    const pulse = Math.pow(Math.max(0, Math.sin((t / 2.4) * Math.PI * 2)), 6);
    const R = Math.min(w, h) * (0.06 + pulse * 0.05);
    const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 3);
    core.addColorStop(0, 'rgba(255,255,255,0.95)'); core.addColorStop(0.15, 'rgba(230,236,255,0.6)'); core.addColorStop(1, 'rgba(200,200,255,0)');
    ctx.fillStyle = core; ctx.beginPath(); ctx.arc(cx, cy, R * 3, 0, Math.PI * 2); ctx.fill();
    // 十字閃光
    ctx.fillStyle = `rgba(255,255,255,${0.25 + pulse * 0.5})`;
    ctx.fillRect(cx - w * 0.3 * (0.6 + pulse), cy - 1, w * 0.6 * (0.6 + pulse), 2);
    // 光粒往中央流
    for (const p of parts) {
      p.life += 0.004 + p.v * 0.02; p.x -= p.side * p.v * 0.012; p.y += Math.sin(t * 2 + p.ph) * 0.002;
      if (p.life > 1 || p.side * p.x < 0.02) Object.assign(p, spawn(p.side));
      const a = Math.sin(p.life * Math.PI) * 0.8;
      const px = cx + p.x * w * 0.62, py = cy + p.y * h * 0.32 * (Math.abs(p.x) + 0.1);
      ctx.fillStyle = p.side < 0 ? `rgba(190,200,255,${a})` : `rgba(255,214,150,${a})`;
      ctx.beginPath(); ctx.arc(px, py, p.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawLayers(t) {
    ctx.clearRect(0, 0, w, h);
    const scale = Math.max(w / 3840, h / 2160);
    for (const L of layers) {
      const par = L.parallax ?? 0.1, breath = (L.breath ?? 0) * Math.sin(t * (2 * Math.PI / 3.6) + (L.phase ?? 0));
      const dx = -mouse.x * par * 60, dy = -mouse.y * par * 30;
      const s = scale * (1 + breath);
      ctx.globalCompositeOperation = L.blend === 'add' ? 'lighter' : 'source-over';
      ctx.globalAlpha = L.opacity ?? 1;
      const iw = L.img.width * s, ih = L.img.height * s;
      ctx.drawImage(L.img, (w - iw) / 2 + dx, (h - ih) / 2 + dy, iw, ih);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  function loop(now) {
    if (!running) return;
    const t = (now - t0) / 1000;
    mouse.x += (mouse.tx - mouse.x) * 0.06; mouse.y += (mouse.ty - mouse.y) * 0.06;
    if (layers && layers.length) drawLayers(t); else drawAbstract(t);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  return {
    stop() { running = false; ctx.clearRect(0, 0, w, h); },
    start() { if (!running) { running = true; requestAnimationFrame(loop); } },
  };
}

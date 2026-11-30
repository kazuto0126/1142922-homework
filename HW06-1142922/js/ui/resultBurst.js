// 結算面板上評價「蓋章」那一下的爆炸（2D 畫布）：漫畫式的放射尖刺、兩圈衝擊環、四散的碎片（受重力、旋轉、淡出）、
// 一圈速度線。畫在整個畫面上，1.4 秒後自己收掉。
import { makeFrameGate } from './frameGate.js';

/**
 * 在畫面座標 (x, y) 爆開。colors：[主色, 副色]。parent：畫布要加在哪個元素裡。
 */
export function stampBurst(parent, x, y, colors = ['#ffd84a', '#ffffff']) {
  const dpr = Math.min(devicePixelRatio || 1, 1.5);
  const cv = document.createElement('canvas');
  cv.className = 'result-burst';
  const W = (cv.width = Math.round(innerWidth * dpr));
  const H = (cv.height = Math.round(innerHeight * dpr));
  parent.appendChild(cv);
  const g = cv.getContext('2d');
  const cx = x * dpr, cy = y * dpr;
  const R = Math.min(W, H);

  const spikes = Array.from({ length: 26 }, (_, i) => ({
    a: (i / 26) * Math.PI * 2 + (Math.random() - 0.5) * 0.15,
    len: R * (0.22 + Math.random() * 0.32),
    w: 0.04 + Math.random() * 0.05,
    c: i % 3 === 0 ? colors[1] : colors[0],
  }));
  const shards = Array.from({ length: 70 }, () => {
    const a = Math.random() * Math.PI * 2, sp = (0.4 + Math.random()) * R * 1.1;
    return {
      x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - R * 0.3,
      r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 18, s: (4 + Math.random() * 10) * dpr,
      c: Math.random() < 0.4 ? colors[1] : colors[0],
    };
  });
  const lines = Array.from({ length: 40 }, () => ({ a: Math.random() * Math.PI * 2, r0: 0.25 + Math.random() * 0.3, l: 0.1 + Math.random() * 0.25 }));

  const t0 = performance.now();
  let last = t0, raf = 0;
  const gate = makeFrameGate();
  function frame(now) {
    if (gate(now)) { raf = requestAnimationFrame(frame); return; }
    const t = (now - t0) / 1000, dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (t > 1.4) { cv.remove(); return; }
    g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = 'lighter';

    // 放射尖刺：一瞬間暴衝出去，然後變細、淡掉
    const grow = 1 - Math.pow(1 - Math.min(1, t / 0.12), 3);
    const fade = Math.max(0, 1 - t / 0.55);
    if (fade > 0) {
      for (const s of spikes) {
        const L = s.len * grow, half = s.w * fade;
        g.fillStyle = s.c;
        g.globalAlpha = fade;
        g.beginPath();
        g.moveTo(cx + Math.cos(s.a - half) * R * 0.04, cy + Math.sin(s.a - half) * R * 0.04);
        g.lineTo(cx + Math.cos(s.a) * L, cy + Math.sin(s.a) * L);
        g.lineTo(cx + Math.cos(s.a + half) * R * 0.04, cy + Math.sin(s.a + half) * R * 0.04);
        g.closePath();
        g.fill();
      }
    }
    // 白色核心閃光
    if (t < 0.25) {
      const k = 1 - t / 0.25;
      const grd = g.createRadialGradient(cx, cy, 0, cx, cy, R * 0.22);
      grd.addColorStop(0, `rgba(255,255,255,${k})`);
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.globalAlpha = 1;
      g.fillStyle = grd;
      g.fillRect(cx - R * 0.22, cy - R * 0.22, R * 0.44, R * 0.44);
    }
    // 兩圈衝擊環
    for (let i = 0; i < 2; i++) {
      const k = Math.min(1, Math.max(0, (t - i * 0.08) / 0.6));
      if (k <= 0 || k >= 1) continue;
      g.globalAlpha = 1 - k;
      g.strokeStyle = i ? colors[1] : colors[0];
      g.lineWidth = (10 - 8 * k) * dpr;
      g.beginPath();
      g.arc(cx, cy, R * (0.08 + 0.6 * (1 - Math.pow(1 - k, 2))), 0, Math.PI * 2);
      g.stroke();
    }
    // 速度線（往外衝的細線）
    if (t < 0.5) {
      g.globalAlpha = 1 - t / 0.5;
      g.strokeStyle = colors[1];
      g.lineWidth = 2 * dpr;
      g.beginPath();
      for (const l of lines) {
        const r0 = R * (l.r0 + t * 0.9), r1 = r0 + R * l.l;
        g.moveTo(cx + Math.cos(l.a) * r0, cy + Math.sin(l.a) * r0);
        g.lineTo(cx + Math.cos(l.a) * r1, cy + Math.sin(l.a) * r1);
      }
      g.stroke();
    }
    // 碎片
    g.globalCompositeOperation = 'source-over';
    for (const p of shards) {
      p.vy += R * 1.6 * dt;
      p.vx *= 1 - dt * 1.2;
      p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
      g.globalAlpha = Math.max(0, 1 - t / 1.4);
      g.fillStyle = p.c;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.r);
      g.beginPath();
      g.moveTo(0, -p.s); g.lineTo(p.s * 0.6, p.s * 0.5); g.lineTo(-p.s * 0.7, p.s * 0.3);
      g.closePath();
      g.fill();
      g.restore();
    }
    g.globalAlpha = 1;
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  return () => { cancelAnimationFrame(raf); cv.remove(); };
}

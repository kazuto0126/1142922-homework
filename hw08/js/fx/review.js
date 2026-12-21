// 對局回顧卷軸：結算卡片裡的勝率曲線（SVG）＋忍者稱號。
//   曲線＝每一手之後黑方（玩家）勝率；上半紫（你佔上風）、下半橘（電腦佔上風）。
//   金色星＝妙手、紅色叉＝惡手、白圈＝全局轉捩點；滑鼠移到曲線上會顯示那一手的勝率與評價。
import { GRADES, ninjaRank, turningPoint } from '../core/judge.js';

const W = 460, H = 130, PAD = 6;

export function renderReview(host, { history, grades, won, hints, undos, totalMoves }) {
  const rank = ninjaRank({ grades: Object.values(grades), won, hints, undos });
  const pts = history.length ? history : [{ n: 0, b: 0.5 }];
  const maxN = Math.max(2, totalMoves, pts[pts.length - 1].n);
  const X = (n) => PAD + (n / maxN) * (W - PAD * 2);
  const Y = (b) => PAD + (1 - b) * (H - PAD * 2);
  const line = [{ n: 0, b: pts[0].b }, ...pts].map((p, k) => `${k ? 'L' : 'M'}${X(p.n).toFixed(1)},${Y(p.b).toFixed(1)}`).join('');
  const area = `${line}L${X(pts[pts.length - 1].n).toFixed(1)},${Y(0.5)}L${X(0)},${Y(0.5)}Z`;
  const tp = turningPoint(pts);
  const marks = [];
  for (const [n, g] of Object.entries(grades)) {
    if (g !== 'brilliant' && g !== 'blunder') continue;
    const p = pts.find((q) => q.n === Number(n)); if (!p) continue;
    const x = X(p.n), y = Y(p.b);
    marks.push(g === 'brilliant'
      ? `<path class="mk-star" d="M${x},${y - 7}L${x + 2.2},${y - 2.2}L${x + 7},${y - 2}L${x + 3.3},${y + 1.4}L${x + 4.5},${y + 6.5}L${x},${y + 3.6}L${x - 4.5},${y + 6.5}L${x - 3.3},${y + 1.4}L${x - 7},${y - 2}L${x - 2.2},${y - 2.2}Z"/>`
      : `<path class="mk-bad" d="M${x - 4.5},${y - 4.5}L${x + 4.5},${y + 4.5}M${x + 4.5},${y - 4.5}L${x - 4.5},${y + 4.5}"/>`);
  }
  if (tp) marks.push(`<circle class="mk-tp" cx="${X(tp.n)}" cy="${Y(tp.b)}" r="8"/><text class="mk-tp-t" x="${Math.min(W - 60, Math.max(4, X(tp.n) - 30))}" y="${tp.b > 0.5 ? Y(tp.b) + 22 : Y(tp.b) - 14}">轉捩點 · 第 ${tp.n} 手</text>`);

  host.innerHTML = `
    <div class="rv-rank tier${rank.tier}">
      <span class="rv-badge">${rank.title}</span>
      <div><b>忍者評價：${rank.title}</b><small>${rank.sub}　準確率 ${Math.round(rank.accuracy * 100)}%</small></div>
    </div>
    <div class="rv-counts">
      <span class="c-br">妙手 ${rank.brilliant}</span><span class="c-gd">好棋 ${rank.good}</span><span class="c-sl">緩手 ${rank.slack}</span><span class="c-bl">惡手 ${rank.blunder}</span>
      <span class="c-help">寫輪眼 ${hints} · 逆轉 ${undos}</span>
    </div>
    <div class="rv-chart">
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="勝率曲線">
        <defs>
          <linearGradient id="rvFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#8f7cff" stop-opacity=".75"/><stop offset=".5" stop-color="#8f7cff" stop-opacity=".05"/>
            <stop offset=".5" stop-color="#ff8a1f" stop-opacity=".05"/><stop offset="1" stop-color="#ff8a1f" stop-opacity=".75"/>
          </linearGradient>
        </defs>
        <line class="rv-mid" x1="0" x2="${W}" y1="${Y(0.5)}" y2="${Y(0.5)}"/>
        <path class="rv-area" d="${area}"/>
        <path class="rv-line" d="${line}" pathLength="1"/>
        ${marks.join('')}
        <line class="rv-cursor" x1="0" x2="0" y1="0" y2="${H}"/>
      </svg>
      <span class="rv-lab top">你佔上風</span><span class="rv-lab bot">電腦佔上風</span>
    </div>
    <p class="rv-read">滑過曲線看每一手的勝率與評價</p>`;

  const svg = host.querySelector('svg'), cursor = host.querySelector('.rv-cursor'), read = host.querySelector('.rv-read');
  svg.addEventListener('pointermove', (e) => {
    const r = svg.getBoundingClientRect();
    const n = ((e.clientX - r.left) / r.width * W - PAD) / (W - PAD * 2) * maxN;
    let best = pts[0];
    for (const p of pts) if (Math.abs(p.n - n) < Math.abs(best.n - n)) best = p;
    cursor.setAttribute('x1', X(best.n)); cursor.setAttribute('x2', X(best.n)); cursor.style.opacity = 1;
    const g = grades[best.n];
    read.innerHTML = `第 <b>${best.n}</b> 手後　你的勝率 <b>${Math.round(best.b * 100)}%</b>${g ? `　<em style="color:#${GRADES[g].color.toString(16).padStart(6, '0')}">${GRADES[g].text}</em>` : ''}`;
  });
  svg.addEventListener('pointerleave', () => { cursor.style.opacity = 0; });
  return rank;
}

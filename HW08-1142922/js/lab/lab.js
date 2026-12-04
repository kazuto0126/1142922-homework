// AI test bench: 2D board for checking rules and engine strength.
import { Game, PASS, BLACK, WHITE, EMPTY, toGtp, deadFromOwnership } from '../go/board.js';
import { AiClient } from '../ai/client.js';

const $ = (id) => document.getElementById(id);
const canvas = $('board'), ctx = canvas.getContext('2d');
const ai = new AiClient();
let game = new Game(9, 7.5), showOwn = false, ownership = null, token = 0;
let last = { visits: 0, evals: 0, t: performance.now() }, lastSummary = null;

const REASON = { occupied: '這裡已經有子', ko: '打劫：這一手不能立刻回提', superko: '全局同形：不能讓盤面回到之前出現過的樣子', suicide: '此處無氣，不可落子', over: '對局已結束' };

ai.ready.then((r) => {
  $('mode').textContent = r.mode === 'fallback' ? '後備引擎（神經網路未載入）' : `KataGo b10c128 神經網路 · ${r.workers} 個推論 Worker`;
  next();
});

function aiColors() {
  const w = $('who').value;
  return { hvai: [WHITE], aivh: [BLACK], aiai: [BLACK, WHITE], hh: [] }[w];
}

function msg(text, warn = false) { $('msg').textContent = text; $('msg').className = warn ? 'warn' : ''; }

// ---------- drawing ----------
function geom() {
  const n = game.n, W = canvas.width, pad = W * 0.06, cell = (W - 2 * pad) / (n - 1);
  return { n, W, pad, cell, xy: (i) => [pad + (i % n) * cell, pad + Math.floor(i / n) * cell] };
}

function draw() {
  const { n, W, pad, cell, xy } = geom();
  const g = ctx.createLinearGradient(0, 0, W, W);
  g.addColorStop(0, '#1d2234'); g.addColorStop(1, '#141826');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, W);
  if (showOwn && ownership) {
    for (let i = 0; i < n * n; i++) {
      const v = ownership[i], [x, y] = xy(i);
      ctx.fillStyle = v > 0 ? `rgba(143,124,255,${Math.abs(v) * 0.42})` : `rgba(255,138,31,${Math.abs(v) * 0.42})`;
      ctx.fillRect(x - cell / 2, y - cell / 2, cell, cell);
    }
  }
  ctx.strokeStyle = 'rgba(201,214,255,.42)'; ctx.lineWidth = W / 640;
  for (let k = 0; k < n; k++) {
    ctx.beginPath(); ctx.moveTo(pad, pad + k * cell); ctx.lineTo(W - pad, pad + k * cell); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(pad + k * cell, pad); ctx.lineTo(pad + k * cell, W - pad); ctx.stroke();
  }
  const stars = n === 9 ? [20, 24, 40, 56, 60] : [42, 48, 84, 120, 126];
  ctx.fillStyle = 'rgba(201,214,255,.7)';
  for (const s of stars) { const [x, y] = xy(s); ctx.beginPath(); ctx.arc(x, y, W / 220, 0, 7); ctx.fill(); }
  ctx.fillStyle = 'rgba(141,150,173,.9)'; ctx.font = `${W / 48}px Rajdhani, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const COLS = 'ABCDEFGHJKLMN';
  for (let k = 0; k < n; k++) { ctx.fillText(COLS[k], pad + k * cell, pad * 0.42); ctx.fillText(String(n - k), pad * 0.42, pad + k * cell); }
  // candidate markers
  if (lastSummary && lastSummary.toPlay === game.toPlay) {
    for (const c of lastSummary.candidates.slice(0, 5)) {
      if (c.move === PASS) continue;
      const [x, y] = xy(c.move);
      ctx.strokeStyle = 'rgba(233,236,244,.55)'; ctx.lineWidth = W / 500;
      ctx.beginPath(); ctx.arc(x, y, cell * 0.3, 0, 7); ctx.stroke();
    }
  }
  const lastMove = game.moves.length ? game.moves[game.moves.length - 1].move : PASS;
  for (let i = 0; i < n * n; i++) {
    const c = game.board.stones[i];
    if (c === EMPTY) continue;
    const [x, y] = xy(i), r = cell * 0.46;
    const grad = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
    if (c === BLACK) { grad.addColorStop(0, '#4a4f6e'); grad.addColorStop(1, '#0d0f1c'); }
    else { grad.addColorStop(0, '#ffffff'); grad.addColorStop(1, '#c9d2e0'); }
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    ctx.strokeStyle = c === BLACK ? 'rgba(143,124,255,.85)' : 'rgba(255,138,31,.85)'; ctx.lineWidth = W / 420; ctx.stroke();
    if (i === lastMove) {
      ctx.fillStyle = c === BLACK ? '#8f7cff' : '#ff8a1f';
      ctx.beginPath(); ctx.arc(x, y, r * 0.22, 0, 7); ctx.fill();
    }
  }
  if (game.board.ko >= 0 && !game.over) {
    const [x, y] = xy(game.board.ko);
    ctx.strokeStyle = '#c9d6ff'; ctx.lineWidth = W / 500; ctx.strokeRect(x - cell * 0.22, y - cell * 0.22, cell * 0.44, cell * 0.44);
  }
}

// ---------- stats ----------
function showSummary(s) {
  lastSummary = s;
  const blackWin = s.toPlay === BLACK ? s.winrate : 1 - s.winrate;
  const blackLead = s.toPlay === BLACK ? s.lead : -s.lead;
  $('wr').textContent = `${(blackWin * 100).toFixed(1)}%`;
  $('winbar').style.width = `${blackWin * 100}%`;
  $('lead').textContent = `${blackLead >= 0 ? '黑' : '白'} ${Math.abs(blackLead).toFixed(1)} 目`;
  $('visits').textContent = `${s.visits} 次`;
  const now = performance.now();
  if (s.nnEvals > last.evals && now > last.t) $('speed').textContent = `${((s.nnEvals - last.evals) / ((now - last.t) / 1000)).toFixed(0)} 節點／秒`;
  last = { visits: s.visits, evals: s.nnEvals, t: now };
  if (s.ownership) ownership = s.ownership;
  $('cands').innerHTML = s.candidates.slice(0, 6).map((c) =>
    `<tr><td>${toGtp(c.move, game.n)}</td><td>${c.visits}</td><td>${(c.winrate * 100).toFixed(1)}%</td><td>${(c.prior * 100).toFixed(1)}%</td></tr>`).join('');
  draw();
}
ai.onProgress = (s) => showSummary(s);

function refreshInfo() {
  $('caps').textContent = `${game.captures[BLACK]} ／ ${game.captures[WHITE]}`;
  $('movenum').textContent = String(game.moves.length);
}

// ---------- flow ----------
async function finish() {
  const own = await ai.ownership(game);
  ownership = own;
  const s = game.score(deadFromOwnership(game.board, own));
  msg(`終局：黑 ${s.black} 子／白 ${s.white} 子（含貼 ${game.komi}）→ ${s.margin > 0 ? '黑' : '白'}勝 ${Math.abs(s.margin)} 目`);
  draw();
}

async function next() {
  refreshInfo(); draw();
  if (game.over) { await finish(); return; }
  const my = ++token;
  if (aiColors().includes(game.toPlay)) {
    msg('AI 思考中');
    last = { visits: 0, evals: lastSummary?.nnEvals || 0, t: performance.now() };
    const r = await ai.think(game, { timeMs: Number($('time').value) * 1000 });
    if (my !== token) return;
    const before = game.moves.length;
    if (r.move !== PASS && !game.isLegal(r.move)) { msg(`AI 回傳非法著手 ${toGtp(r.move, game.n)}`, true); return; }
    game.play(r.move);
    msg(r.move === PASS ? 'AI 虛手' : `AI 落子 ${toGtp(r.move, game.n)}（搜尋 ${r.summary.visits} 次）`);
    if (game.moves.length > before) next();
  } else {
    msg(game.toPlay === BLACK ? '輪到黑棋' : '輪到白棋');
    ai.ponder(game);
  }
}

function humanPlay(move) {
  if (aiColors().includes(game.toPlay) && $('who').value !== 'hh') return;
  const why = game.whyIllegal(move);
  if (why) { msg(REASON[why] || why, true); return; }
  game.play(move);
  lastSummary = null;
  next();
}

canvas.addEventListener('click', (e) => {
  const r = canvas.getBoundingClientRect(), { n, pad, cell } = geom();
  const sx = (e.clientX - r.left) * canvas.width / r.width, sy = (e.clientY - r.top) * canvas.height / r.height;
  const x = Math.round((sx - pad) / cell), y = Math.round((sy - pad) / cell);
  if (x < 0 || y < 0 || x >= n || y >= n) return;
  humanPlay(y * n + x);
});

$('pass').onclick = () => humanPlay(PASS);
$('new').onclick = () => { token++; ai.stop(); game = new Game(Number($('size').value), 7.5); ownership = null; lastSummary = null; next(); };
$('undo').onclick = () => {
  token++; ai.stop();
  const moves = game.moves.map((m) => m.move);
  const back = aiColors().length === 1 ? 2 : 1;
  const g = new Game(game.n, game.komi);
  for (const m of moves.slice(0, Math.max(0, moves.length - back))) g.play(m);
  game = g; lastSummary = null; next();
};
$('own').onclick = () => { showOwn = !showOwn; $('own').textContent = `歸屬熱圖：${showOwn ? '開' : '關'}`; draw(); };
$('who').onchange = () => { token++; ai.stop(); next(); };
draw();

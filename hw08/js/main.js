// 主程式：封面 → 開場運鏡 → 對局（玩家黑先、AI 白後）→ 終局對波 → 結算。
import * as THREE from 'three';
import { Game, PASS, BLACK, WHITE, toGtp, deadFromOwnership } from './go/board.js';
import { AiClient } from './ai/client.js';
import { createScene } from './stage/scene.js';
import { createValley } from './stage/valley.js';
import { createBeams } from './stage/beams.js';
import { createCamFeel } from './stage/camfeel.js';
import { isSwing } from './core/camfeel.js';
import { createBoard, BOARD_Y } from './stage/board.js';
import { createStones, LAND_MS } from './stage/stones.js';
import { createParticles } from './fx/particles.js';
import { createPlaceFx } from './fx/placeFx.js';
import { createCaptureFx, captureTier } from './fx/captureFx.js';
import { createRuleFx, findAtari } from './fx/ruleFx.js';
import { createRuleTeach } from './fx/ruleTeach.js';
import { createChakraLinks } from './fx/chakraLinks.js';
import { createRainSplash } from './fx/rainSplash.js';
import { createEdgeFire } from './fx/edgeFire.js';
import { createSealArray } from './fx/sealArray.js';
import { createCornerPillars } from './fx/cornerPillars.js';
import { createEssence } from './fx/essence.js';
import { chainSteps, edgeOwners } from './go/links.js';
import { endgameHeat } from './core/staging.js';
import { analyzeLife } from './go/life.js';
import { createClash } from './fx/clash.js';
import { createFinale } from './fx/finale.js';
import { showVerdict } from './fx/verdict.js';
import { playOpening } from './fx/opening.js';
import { warmupEffects } from './fx/warmup.js';
import { createCover } from './cover/cover.js';
import { FLOOR, gpuClass, hardwareTier, tierSettings, bootTier, pixelRatioCap, startPixelRatio, calibrate, nextPixelRatio } from './core/autoQuality.js';
import { tween, ease, tweenCount } from './stage/tween.js';
import { sound } from './audio/sound.js';
import { stormLevel, nightLevel } from './core/staging.js';
import { playMoonrise } from './fx/moonrise.js';
import { createSharingan } from './fx/sharingan.js';
import { createRewind } from './fx/rewind.js';
import { createShowcase } from './fx/showcase.js';
import { renderReview } from './fx/review.js';
import { GRADES, judgeMove, comboOf, isComboMilestone } from './core/judge.js';

const $ = (id) => document.getElementById(id);
const KOMI = 7.5, AI_COLOR = WHITE, HUMAN = BLACK;
const AI_TIME_MS = { 9: 1800, 13: 2600 };   // 思考時間上限；最佳手確定了就提早回答（見 search.js 的 earlyStop）
const AI_TARGET_VISITS = { 9: 250, 13: 320 };   // 搜尋量夠了（含玩家思考時 ponder 累積、可重用的部分）就回答
const AI_GAP_MS = 500;   // 玩家點下去之後，電腦的棋子至少隔這麼久才落下（兩邊的落地衝擊不要疊在一起）

// ---------- 舞台 ----------
const HOW_TO_GPU = '請到瀏覽器的「設定 → 系統」開啟「圖形加速」（也叫硬體加速），重新啟動瀏覽器再試一次';
/** 封面按鈕下面的提醒 */
function coverNote(text) { $('coverNote').textContent = text; $('coverNote').classList.remove('hidden'); }
const stage = (() => {
  try { return createScene($('stage')); } catch (e) {   // 瀏覽器不能用 WebGL：說清楚怎麼辦，不要一直停在「載入中」
    $('startBtn').querySelector('span').textContent = '無法開始';
    coverNote(`瀏覽器目前不能顯示 3D 畫面。${HOW_TO_GPU}，或改用最新版的 Chrome、Edge。`);
    throw e;
  }
})();
// 畫質自動調整（規則在 core/autoQuality.js）：先看硬體 → 封面蓋住 3D 時試畫（tuneQuality）→ 對局中動態解析度
const quality = (() => {
  const gl = stage.renderer.getContext();
  let gpu = gl.getParameter(gl.RENDERER);   // Firefox 直接給型號；Chrome 要透過擴充功能問
  if (/webkit/i.test(gpu)) { const info = gl.getExtension('WEBGL_debug_renderer_info'); if (info) gpu = gl.getParameter(info.UNMASKED_RENDERER_WEBGL); }
  const hw = hardwareTier({ gpu, cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory, mobile: /Mobi|Android/i.test(navigator.userAgent) });
  const asked = new URLSearchParams(location.search).get('q');
  const software = gpuClass(gpu) === 'software';
  if (software) coverNote(`瀏覽器沒有用到顯示卡，3D 畫面會很慢。${HOW_TO_GPU}。`);
  return { tier: bootTier({ hw, override: asked }), pr: 1, ceiling: 1, tuned: !!asked || software, software: software && !asked };
})();
const win = () => ({ dpr: window.devicePixelRatio, width: window.innerWidth, height: window.innerHeight });
const capOf = (tier) => pixelRatioCap(tier, win());
function setTier(tier, pr) {
  const s = tierSettings(tier);
  Object.assign(quality, { tier, pr, ceiling: capOf(tier) });
  stage.setQuality({ pixelRatio: pr, bloom: s.bloom, bloomScale: s.bloomScale, shadows: s.shadows, particles: s.particles, godRays: s.godRays });
}
setTier(quality.tier, quality.software ? FLOOR : startPixelRatio(quality.tier, win()));

// 動態解析度：每 2 秒看一次顯示卡（沒有計時器就看整幀時間），太慢就降；很順、又沒有特效在播時才慢慢升回去
setInterval(() => {
  if (document.hidden || stage.paused || stage.camLock || tuning) return;
  const gpu = stage.gpuStats(), frames = stage.frameStats({ ignoreAbove: 100 });
  const [stats, kind] = gpu && gpu.n >= 20 ? [gpu, 'gpu'] : [frames, 'frame'];
  const calm = tweenCount() === 0 && frames.n >= 20 && frames.median < 20;   // 畫面真的有跑滿才升，不只看顯示卡的計時器
  const next = nextPixelRatio(quality, stats, { cap: capOf(quality.tier), calm }, kind);
  if (next.pr !== quality.pr) { stage.setQuality({ pixelRatio: next.pr }); stage.resetFrameStats(); }
  Object.assign(quality, next);
}, 2000);
window.addEventListener('resize', () => {   // 視窗放大：解析度倍率跟著降，總像素數不超過上限
  const cap = capOf(quality.tier);
  if (quality.pr > cap) { quality.pr = quality.ceiling = cap; stage.setQuality({ pixelRatio: cap }); }
});

/** 封面蓋住 3D 畫面的時候，拿對局的鏡頭試畫幾幀，把解析度（必要時連畫質等級）一次調到這台電腦順的大小 */
let tuning = false;
async function tuneQuality() {
  const stop = () => !coverCam;   // 玩家已經按下開始：不量了，用目前的設定
  if (quality.tuned || stop()) return;
  quality.tuned = tuning = true;
  for (let k = 0; k < 4 && !stop(); k++) {
    await stage.compileAsync();
    const { ms, kind } = await stage.measure({ stop });
    if (stop()) break;
    const next = calibrate({ tier: quality.tier, pr: quality.pr, ms, kind, capOf });
    if (next.tier !== quality.tier || next.pr !== quality.pr) { setTier(next.tier, next.pr); particles.setScale(stage.getQuality().particles); }
    if (kind === 'sync') quality.ceiling = next.pr;   // 沒有計時器的瀏覽器在對局中看不出餘裕，不超過這裡量好的
    if (next.done) break;
  }
  tuning = false; stage.resetFrameStats();
}
const valley = createValley(stage);
const beams = createBeams(stage);
const camFeel = createCamFeel(stage);
const board = createBoard(stage);
const stones = createStones(stage, board);
const particles = createParticles(stage);
particles.setScale(stage.getQuality().particles);
const placeFx = createPlaceFx(stage, board, stones, particles);
const pillars = createCornerPillars({ stage, board, particles });
const essence = createEssence({ stage, board, pillars });
const captureFx = createCaptureFx({ stage, board, stones, particles, placeFx, valley, essence });
const ruleFx = createRuleFx({ stage, board, particles });
const teach = createRuleTeach({ stage, board, particles });
const links = createChakraLinks({ stage, board });
const splash = createRainSplash({ stage, board });
const edgeFire = createEdgeFire({ stage, board });
const seal = createSealArray({ stage, valley });
const clash = createClash({ stage, board, particles, placeFx, ruleFx, valley });
const finale = createFinale({ stage, board, particles, placeFx, valley });
const sharingan = createSharingan({ stage, board, particles });
const rewind = createRewind({ stage, board, stones, particles });

// ---------- 聲音 ----------
sound.prepare();
stage.onLightning((p) => sound.thunder(p));
const panOf = (i) => Math.max(-0.8, Math.min(0.8, board.pos(i).x / (board.half || 1)));
(function audioUi() {
  const ui = $('audioUi'), panel = $('audioPanel');
  const sync = () => {
    const v = sound.getVolumes();
    panel.querySelectorAll('input').forEach((el) => { el.value = v[el.dataset.k]; });
    ui.classList.toggle('muted', !!v.muted); $('muteBtn').textContent = v.muted ? '取消靜音' : '靜音';
  };
  $('audioBtn').onclick = () => { sound.unlock(); panel.classList.toggle('hidden'); $('audioBtn').setAttribute('aria-expanded', !panel.classList.contains('hidden')); };
  panel.querySelectorAll('input').forEach((el) => { el.oninput = () => sound.setVolumes({ [el.dataset.k]: Number(el.value) }); });
  $('muteBtn').onclick = () => { sound.setVolumes({ muted: !sound.getVolumes().muted }); sync(); };
  document.addEventListener('pointerdown', (e) => { if (!ui.contains(e.target)) panel.classList.add('hidden'); });
  sync();
})();

// ---------- AI ----------
// 封面和石像先載完，才輪到神經網路和推論引擎：檔案很大、第一手才用到，不和它們搶網路（最多等 4 秒，網路慢也不會一直拖著）
const cover = createCover($('coverFx'));
const essentials = Promise.race([Promise.all([new Promise((r) => cover.onReady(r)), valley.ready]), new Promise((r) => setTimeout(r, 4000))]);
essentials.then(() => {   // 兩個檔案同時下載，電腦更早拿到完整棋力
  for (const href of ['assets/nn/kata_b10c128.onnx', 'vendor/onnxruntime/ort-wasm-simd-threaded.wasm']) document.head.append(Object.assign(document.createElement('link'), { rel: 'preload', as: 'fetch', crossOrigin: 'anonymous', href }));
});
const ai = new AiClient({ after: essentials });
let aiMode = 'nn';
let aiReady = false;
ai.ready.then((r) => { aiMode = r.mode; aiReady = true; if (r.mode === 'fallback' && game) toast('神經網路無法載入，電腦改用後備引擎', 'warn', 3000); });
// 不用等 AI（27 MB 的神經網路＋WASM）載完才給按：3D 準備好就能開始（見檔案最後的 prepare），AI 在開場動畫和玩家第一手期間於背景載完
function enableStart() { if (game || !$('startBtn').disabled || $('cover').classList.contains('hidden')) return; coverButtons(true); $('startBtn').querySelector('span').textContent = '開始對決'; }
/** 封面的「開始對決」「一鍵展示」：同時開放、同時停用 */
function coverButtons(on) { $('startBtn').disabled = $('demoBtn').disabled = !on; }

// ---------- 封面：鏡頭在峽谷中緩慢環繞 ----------
/** 回到封面：等封面淡入、完全蓋住 3D 畫面以後，暫停 3D 渲染 */
let coverPauseTimer = 0;
function pauseBehindCover() {
  clearTimeout(coverPauseTimer);
  cover.onOpaque(() => { coverPauseTimer = setTimeout(() => { if (coverCam) stage.setPaused(true); }, 1200); });
}
setTimeout(enableStart, 15000);   // 保險：準備工作萬一卡住，還是可以開始
for (const id of ['startBtn', 'demoBtn']) for (const [ev, on] of [['pointerenter', true], ['pointerleave', false], ['focus', true], ['blur', false]]) {
  $(id).addEventListener(ev, () => { if (!$(id).disabled) cover.setCharge(on); });
}
let coverCam = true;
stage.freeCamera(true);
stage.controls.enabled = false;
stage.onFrame((dt, t) => {
  if (!coverCam) return;
  if (tuning) { stage.camera.position.copy(stage.home.pos); stage.controls.target.copy(stage.home.target); stage.camera.lookAt(stage.home.target); return; }   // 試畫：用對局時的鏡頭
  const a = Math.sin(t * 0.08) * 0.35;
  stage.camera.position.set(Math.sin(a) * 10, 5 + Math.sin(t * 0.13) * 1.2, 30 + Math.cos(a) * 2);
  stage.controls.target.set(0, 15, -32);
  stage.camera.lookAt(stage.controls.target);
});

// ---------- 對局狀態 ----------
let game = null, busy = false, aiThinking = false, auraOn = false, lastSummary = null, resignArmed = 0;
let demo = false;   // 一鍵展示中：盤面照腳本走，玩家的操作停用，電腦不思考
// 這次新加的：寫輪眼（提示）／逆轉（悔棋）每局各 3 次；忍者評價（每手的好壞、連擊、勝率曲線）
const HELP_USES = 3;
let hintsLeft = HELP_USES, undosLeft = HELP_USES, hintsUsed = 0, undosUsed = 0;
let winHistory = [], grades = {}, comboShown = 0;
const canAct = () => !!game && !game.over && !busy && !aiThinking && game.toPlay === HUMAN;
function resetNinja() {
  hintsLeft = undosLeft = HELP_USES; hintsUsed = undosUsed = 0;
  winHistory = []; grades = {}; comboShown = 0; updateCombo(true);
  sharingan.hide(true);
}

function toast(text, kind = '', ms = 2200) {
  const el = $('toast');
  el.textContent = text; el.className = `hud-toast show ${kind}`;
  clearTimeout(toast.t); toast.t = setTimeout(() => { el.className = 'hud-toast'; }, ms);
}

function updateHud() {
  $('capB').textContent = game.captures[BLACK];
  $('capW').textContent = game.captures[WHITE];
  const mn = $('moveNum');
  if (mn.textContent !== String(game.moves.length)) { mn.textContent = game.moves.length; mn.classList.remove('pop'); void mn.offsetWidth; mn.classList.add('pop'); }
  const t = $('turnText');
  const hc = document.querySelector('.hud-center');
  hc.classList.toggle('turn-b', !game.over && game.toPlay === HUMAN);
  hc.classList.toggle('turn-w', !game.over && game.toPlay === AI_COLOR);
  const label = demo ? '展示中' : game.over ? '終局' : game.toPlay === HUMAN ? '輪到你' : '電腦思考中';
  if (t.textContent !== label) t.innerHTML = [...label].map((c, i) => `<i data-c="${c}" style="--i:${i}">${c}</i>`).join('');   // 一字一格，流光才能逐字掃過
  t.classList.toggle('thinking', !demo && !game.over && game.toPlay === AI_COLOR);
  $('btnPass').disabled = busy || game.over || game.toPlay !== HUMAN;
  $('btnHint').disabled = !canAct() || hintsLeft <= 0; $('hintUses').textContent = hintsLeft;
  $('btnUndo').disabled = !canAct() || undosLeft <= 0 || game.moves.length < 2; $('undoUses').textContent = undosLeft;
  refreshTip();
}

// ---------- 按鈕說明：滑鼠移到按鈕上，畫面正中央用大字說明按下去會發生什麼事 ----------
// 瀏覽器內建的 title 小提示不能改大小和位置，所以自己畫；文字寫在 index.html 的 data-name／data-tip。
let tipFor = null, tipTimer = 0;
/** 暫時不能按的原因（可以按就是空字串） */
function whyDisabled(btn) {
  if (!btn.disabled) return '';
  if ((btn.id === 'btnHint' && hintsLeft <= 0) || (btn.id === 'btnUndo' && undosLeft <= 0)) return '這一局的次數已經用完了';
  if (btn.id === 'btnUndo' && game.moves.length < 2) return '現在還沒有棋可以收回';
  return '現在不能按，等輪到你的時候再按';
}
function refreshTip() {
  const on = !!tipFor && !!game && !game.over;   // 終局演出時不擋畫面
  $('btnTip').classList.toggle('show', on);
  if (!on) return;
  const btn = tipFor.querySelector('button') || tipFor;
  $('tipName').textContent = tipFor.dataset.name; $('tipDesc').textContent = tipFor.dataset.tip; $('tipNote').textContent = whyDisabled(btn);
  $('btnTip').style.setProperty('--c', getComputedStyle(btn).getPropertyValue('--c') || '143, 124, 255');
}
for (const el of document.querySelectorAll('[data-tip]')) {
  const btn = el.querySelector('button') || el, title = btn.title;   // 只有音量鍵留著 title：封面上沒有大字說明，用瀏覽器的小提示
  btn.setAttribute('aria-description', el.dataset.tip.replace(/\n/g, ''));
  const set = (to, ms) => { clearTimeout(tipTimer); tipTimer = setTimeout(() => { tipFor = to; refreshTip(); }, ms); };
  const open = () => set(el, tipFor ? 0 : 120);   // 稍微停一下才出現；在按鈕之間移動時直接換字
  el.addEventListener('pointerenter', (e) => { if (title) btn.title = game && !game.over ? '' : title; if (e.pointerType !== 'touch') open(); });
  el.addEventListener('pointerleave', () => set(null, 80));
  el.addEventListener('focusin', () => { if (btn.matches(':focus-visible')) open(); });
  el.addEventListener('focusout', () => set(null, 80));
  for (const ev of ['pointerdown', 'click']) el.addEventListener(ev, () => { clearTimeout(tipTimer); tipFor = null; refreshTip(); });   // 按下去就收起來，不擋住接下來的演出
}

// ---------- 忍者評價：每一手的好壞＋查克拉連擊 ----------
function judgeLast(w) {
  const n = game.moves.length;
  if (!w) return;
  winHistory = winHistory.filter((h) => h.n < n); winHistory.push({ n, b: w.next });
  const last = game.moves[n - 1];
  if (!last || last.color !== HUMAN || last.move === PASS) return;
  const g = judgeMove(w.prev, w.next);
  if (!g) return;
  grades[n] = g;
  const G = GRADES[g], at = board.pos(last.move, BOARD_Y + 1.5);
  teach.label(G.text, at, { color: G.color, sub: G.sub, size: g === 'brilliant' || g === 'blunder' ? 1.3 : 0.95, ms: 2000, rise: 0.7 });
  if (g === 'brilliant') {
    particles.burst({ at: board.pos(last.move, BOARD_Y + 0.4), count: 60, speed: 2.2, up: 2.4, color: 0xffd34d, color2: 0xffffff, size: 0.1, life: 1.1, drag: 0.2, gravity: -0.5 });
    pillars.flare(HUMAN, 0.9);
  } else if (g === 'blunder') { board.flashDanger(); stage.shake?.(0.08); }
  updateCombo();
}

function updateCombo(silent = false) {
  const ordered = Object.keys(grades).map(Number).sort((a, b) => a - b).map((k) => grades[k]);
  const n = comboOf(ordered), el = $('combo');
  $('comboNum').textContent = n;
  el.classList.toggle('show', n >= 2);
  if (!silent && n < 2 && comboShown >= 2) { el.classList.remove('broken'); void el.offsetWidth; el.classList.add('broken'); }
  if (!silent && n > comboShown && n >= 2) {
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    if (isComboMilestone(n)) {
      toast(`查克拉連擊 ×${n}！連續 ${n} 手好棋`, '', 2000);
      sound.combo(n); pillars.flare(HUMAN, 1); seal.flash(0.6);
      el.classList.add('hot');
    }
  }
  if (n < 3) el.classList.remove('hot');
  comboShown = n;
}

function setWinrate(summary) {
  if (!summary) return;
  lastSummary = summary;
  const blackWin = summary.toPlay === BLACK ? summary.winrate : 1 - summary.winrate;
  $('hudBar').style.width = `${(blackWin * 100).toFixed(1)}%`;
  if (Math.abs(blackWin - (setWinrate.prev ?? blackWin)) > 0.06) {   // 形勢大幅變動時整條閃一下
    const bar = $('hudBar').parentElement; bar.classList.remove('surge'); void bar.offsetWidth; bar.classList.add('surge');
  }
  const prev = setWinrate.prev;
  setWinrate.prev = blackWin;
  seal.setWin(blackWin);   // 法陣往佔上風那一方的顏色染過去
  board.setBias((0.5 - blackWin) * 2);
  valley.lively.setLead((blackWin - 0.5) * 2);   // 領先的那一岸，天燈放得比較多
  return { prev, next: blackWin };
}

// 形勢大翻盤：慢動作環繞（開局前 6 手勝率還不穩不演；演過之後至少隔 6 手）
let lastSwingMove = -99;
async function maybeSwing(w) {
  if (!w || !isSwing(w.prev, w.next) || game.moves.length < 6 || game.moves.length - lastSwingMove < 6) return;
  lastSwingMove = game.moves.length;
  const blackUp = w.next > w.prev;
  toast(blackUp ? '形勢逆轉！黑方（你）佔上風' : '形勢逆轉！白方（電腦）佔上風', blackUp ? '' : 'warn', 2200);
  pillars.takeover(blackUp ? BLACK : WHITE); seal.flash(1);
  await camFeel.swing(blackUp ? 0x8f7cff : 0x6fd0ff);
}

function updateStorm() {
  const k = stormLevel(game.moves.length, game.n);
  stage.setStorm(k); sound.storm(k);
  stage.setNight(nightLevel(game.moves.length, game.n));   // 每一手天色更暗一點
}

let prevAtariKey = '', prevKo = -1, leanSince = -99, dropAt = -1e9;   // dropAt：最近一顆子開始落下的時刻
/** calm：打吃只畫鎖定環，不跳大字、不壓低鏡頭（展示時同一處已經有別的說明） */
function updateRules({ calm = false } = {}) {
  const at = findAtari(game.board);
  ruleFx.setAtari(at);
  const key = at.map((a) => a.liberty).sort().join(',');
  // 鏡頭壓低、靠近快被吃的那塊棋：新的打吃出現時靠過去，打吃解除或已經過了兩手就退回
  if (demo || !key || (game.moves.length - leanSince > 2)) camFeel.lean(null);
  if (key && key !== prevAtariKey && !calm) {
    const a0 = at.find((a) => !prevAtariKey.split(',').includes(String(a.liberty))) || at[0];
    if (!demo) camFeel.lean(board.pos(a0.liberty, BOARD_Y));   // 展示時鏡頭由腳本走
    leanSince = game.moves.length;
    const mine = at.some((a) => a.color === HUMAN);
    toast(mine ? '打吃：你的棋只剩最後一口氣' : '打吃：對方的棋只剩最後一口氣', 'warn', 1800);
    sound.atari();
    for (const a of at) if (!prevAtariKey.split(',').includes(String(a.liberty)))
      teach.label('打吃', board.pos(a.liberty, BOARD_Y + 1.2), { color: 0xff4d5e, sub: '只剩一口氣', size: 1.2, ms: 1900 });
  }
  prevAtariKey = key;
  const ko = game.over ? -1 : game.board.ko;
  if (ko >= 0 && ko !== prevKo) { sound.ko(); teach.label('打劫', board.pos(ko, BOARD_Y + 1.0), { color: 0xffc35a, sub: '對方不能立刻回提', size: 1.1, ms: 2000 }); }
  prevKo = ko;
  ruleFx.setKo(ko);
  if (auraOn && !demo) ai.ownership(game).then((o) => ruleFx.setAura(true, o));
  links.update(game.over ? null : game.board, Math.max(0, dropAt + LAND_MS + 20 - performance.now()));   // 剛落下的子：等它著地才連上
  updateForbidden();
  updateTerritory();
  updateLife();
}

// 禁著點：輪到玩家時，所有現在不能下的空點（自殺、打劫、全局同形）那一格變紅；可以下了就退掉
function updateForbidden() {
  if (!game || game.over || game.toPlay !== HUMAN) { ruleFx.setForbidden([]); return; }
  const bad = [];
  for (let i = 0; i < game.board.area; i++) {
    if (game.board.stones[i]) continue;
    const why = game.whyIllegal(i);
    if (why === 'suicide' || why === 'ko' || why === 'superko') bad.push(i);
  }
  ruleFx.setForbidden(bad);
}

// 眼與活棋：真眼常駐記號；一塊棋第一次擁有兩個真眼 → 活棋演出
let aliveStones = new Set();
function updateLife() {
  if (!game || game.over) { teach.setEyes([]); aliveStones = new Set(); return; }
  const life = analyzeLife(game.board);
  teach.setEyes(life.eyes);
  const next = new Set();
  for (const bl of life.alive) {
    const isNew = !bl.stones.some((p) => aliveStones.has(p));
    bl.stones.forEach((p) => next.add(p));
    if (isNew) {
      teach.aliveBurst(bl);
      toast(bl.color === HUMAN ? '活棋：你這塊棋有兩個真眼，不會被吃掉' : '活棋：電腦這塊棋有兩個真眼', '', 2400);
    }
  }
  aliveStones = next;
}

// 地盤流光：電腦判斷「確定屬於某方」的空點（|ownership| ≥ 0.6）才亮，開局前幾手不亮
let terrSeq = 0;
function updateTerritory() {
  if (demo) return;   // 展示時由腳本決定什麼時候鑲上琺瑯
  const g = game, seq = ++terrSeq;
  if (!g || g.over || g.moves.length < 6) { ruleFx.setTerritory(null); edgeFire.set(null, 0); return; }
  ai.ownership(g).then((o) => {
    if (seq !== terrSeq || g !== game || g.over || !o) return;
    const st = g.board.stones, v = new Float32Array(o.length);
    for (let i = 0; i < o.length; i++) {
      if (st[i] !== 0) continue;
      const a = Math.abs(o[i]);
      if (a >= 0.6) v[i] = Math.sign(o[i]) * Math.min(1, 0.55 + (a - 0.6) * 1.2);
    }
    ruleFx.setTerritory(v);
    // 終盤：棋盤外框燒起雙色火焰，交界跟著邊上的地盤歸屬推進
    let empties = 0; for (let i = 0; i < st.length; i++) if (st[i] === 0) empties++;
    edgeFire.set(edgeOwners(o, g.n), endgameHeat(empties, st.length));
  }).catch(() => {});
}

/** 收掉盤面上所有的規則提示：打吃、打劫、禁著點、地盤、氣與眼、棋子連線、邊框火焰 */
function clearRules() {
  ruleFx.setAtari([]); ruleFx.setKo(-1); ruleFx.setForbidden([]); terrSeq++; ruleFx.setTerritory(null);
  teach.clear(); aliveStones = new Set(); links.update(null); edgeFire.clear();
}

/** 落一手（含特效）。wave：落地後秀出這塊棋的氣；calm：不跳打吃、提子的大字。回傳提子數 */
async function applyMove(move, color, { wave = true, calm = false } = {}) {
  const captured = game.play(move);
  updateHud();
  if (move === PASS) {
    toast(color === HUMAN ? '你虛手（停一手）' : '電腦虛手（停一手）', '', 1800);
    sound.pass();
    updateRules();
    return 0;
  }
  stones.add(move, color); dropAt = performance.now();
  { const at = board.pos(move, BOARD_Y); setTimeout(() => camFeel.push(at, color === HUMAN ? 0.065 : 0.05), LAND_MS - 140); }   // 推鏡的最高點對齊落地衝擊
  const fx = placeFx.play(move, color);
  // 氣：一道光從剛下的子沿著整塊棋跑過去，描出輪廓、點亮每一口氣
  if (wave && game.board.stones[move]) {
    const b = game.board, steps = chainSteps(b, move);
    setTimeout(() => { teach.showLiberties(steps, { ms: 2600, at: board.pos(move, BOARD_Y + 0.9) }); links.wave(steps); }, LAND_MS + 60);
  }
  sound.place(color, panOf(move));
  let capFx = Promise.resolve();
  if (captured.length) {
    const pts = captured.map((p) => board.pos(p, BOARD_Y));   // 子先留在盤上，大招打到時才消失
    await new Promise((r) => setTimeout(r, LAND_MS + 20));   // 落子的衝擊之後才開始提子演出
    const tier = captureTier(pts.length);
    if (tier >= 2) toast(color === HUMAN ? `提子 ${pts.length} 顆` : `被提 ${pts.length} 顆`, '', 1600);
    const mid = pts.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(pts.length).setY(BOARD_Y + 1.3);
    teach.fadeLabels();
    if (!calm) teach.label(`提子 ×${pts.length}`, mid, { color: color === BLACK ? 0xc08cff : 0x6fd0ff, sub: '氣被全部堵住', size: 1.3, ms: 2000 });
    sound.capture(tier, color, panOf(move));
    capFx = captureFx.play(pts, color, captured, { onAbsorb: () => seal.flash(0.3 + 0.2 * tier) });   // 被提的子化成能量飛進那一方的火炬，全部灌進去時法陣亮一下
  }
  updateStorm();
  updateRules({ calm });
  await Promise.all([fx, capFx]);
  return captured.length;
}

/** 電腦開始思考（玩家一落子就呼叫，和落子動畫同時進行，不用等動畫播完） */
function startThinking() {
  aiThinking = true; updateHud();
  if (!aiReady) toast('電腦正在載入棋力，請稍候…', '', 2500);
  return ai.think(game, { timeMs: AI_TIME_MS[game.n], minVisits: 24, earlyStop: true, targetVisits: AI_TARGET_VISITS[game.n], friendlyPass: true });
}
async function aiTurn(pending = null, since = performance.now()) {
  if (game.over) { aiThinking = false; return endGame(); }
  const g0 = game;
  const stale = () => game !== g0 || game.over;   // 電腦想的時候玩家認輸／回封面／重開了：答案作廢
  const r = await (pending || startThinking());
  if (stale()) { aiThinking = false; return; }
  const w = setWinrate(r.summary);
  judgeLast(w);
  const playerPassed = game.passes === 1;
  if (!(playerPassed && r.move === PASS)) await maybeSwing(w);   // 電腦也虛手就直接進終局，不插播「形勢逆轉」
  const gap = AI_GAP_MS - (performance.now() - since);
  if (gap > 0) await new Promise((res) => setTimeout(res, gap));
  if (stale()) { aiThinking = false; return; }
  aiThinking = false;
  if (r.move !== PASS && !game.isLegal(r.move)) { console.error('AI illegal move', toGtp(r.move, game.n)); r.move = PASS; }
  if (playerPassed && r.move !== PASS) toast('盤面還沒下完，電腦繼續下（想結束可以再按一次虛手）', '', 3600);
  busy = true;
  await applyMove(r.move, AI_COLOR);
  busy = false;
  updateHud();
  if (game.over) return endGame();
  ai.ponder(game);
}

const REASON = { ko: '打劫：對方剛提了一子，這一手不能立刻回提', superko: '全局同形：這一手會讓盤面回到之前的樣子', suicide: '此處無氣，不可落子' };
async function humanMove(i) {
  if (!game || game.over || busy || aiThinking || game.toPlay !== HUMAN) return;
  const why = game.whyIllegal(i);
  if (why === 'occupied') return;
  if (why) {
    ruleFx.hitForbidden(i);
    if (why === 'suicide') { ruleFx.barrier(i); teach.label('禁著點', board.pos(i, BOARD_Y + 1.0), { color: 0xff4d5e, sub: '下了自己沒氣', size: 1.1 }); }
    else if (why === 'ko' || why === 'superko') teach.label('打劫', board.pos(i, BOARD_Y + 1.0), { color: 0xffc35a, sub: '先在別處下一手', size: 1.1 });
    sound.illegal();
    toast(REASON[why] || why, why === 'suicide' ? 'warn' : 'ko');
    return;
  }
  busy = true; board.showGhost(-1); board.setDanger(0); sharingan.hide();
  const t0 = performance.now();
  const fx = applyMove(i, HUMAN);   // 棋局在這一行就已經更新（落子動畫還在播）
  const thinking = game.over ? null : startThinking();   // 電腦馬上開始想，和動畫同時進行
  await fx;
  busy = false;
  if (game.over) return endGame();
  await aiTurn(thinking, t0);
}

// ---------- 指標：拖曳轉視角、點擊落子 ----------
const canvas = $('stage');
let down = null;
canvas.addEventListener('pointerdown', (e) => { down = demo || $('hud').classList.contains('hidden') ? null : { x: e.clientX, y: e.clientY }; });   // 開場時點擊是「略過」，不能放開後變成落子
canvas.addEventListener('pointerup', (e) => {
  if (!down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
  down = null;
  if (moved > 6 || !game) return;
  const i = board.pick(e.clientX, e.clientY);
  if (i >= 0 && game.board.stones[i] && !game.over) showChain(i, { ms: 2600 });   // 點棋子：看它那塊棋有幾口氣（觸控螢幕沒有滑鼠停留）
  else if (i >= 0) humanMove(i);
});
let hoverKey = '', hoverBad = false, libKey = '';
/** 秀出 i 這顆子所在的整塊棋：相連的線亮過一輪，所有的氣冒出來 */
function showChain(i, opts) {
  const steps = chainSteps(game.board, i);
  teach.showLiberties(steps, { at: board.pos(i, BOARD_Y + 0.9), ...opts }); links.wave(steps);
}
canvas.addEventListener('pointermove', (e) => {
  if (demo) return;
  const i = game && !game.over && !e.buttons ? board.pick(e.clientX, e.clientY) : -1;   // 一次事件只算一次落點
  if (game && !game.over && !e.buttons) {   // 滑鼠停在棋上：顯示那塊棋的氣
    const key = i >= 0 && game.board.stones[i] ? `${i}:${game.moves.length}` : '';
    if (key !== libKey) { libKey = key; if (key) showChain(i, { hold: true }); else teach.hideLiberties(); }
  }
  if (!game || game.over || busy || aiThinking || game.toPlay !== HUMAN || e.buttons) { board.showGhost(-1); board.setDanger(0); return; }
  const empty = i >= 0 && game.board.stones[i] === 0;
  const hk = i + ':' + game.moves.length;   // 同一點同一手只判斷一次（全局同形檢查不便宜）
  if (hk !== hoverKey) { hoverKey = hk; hoverBad = empty && !!game.whyIllegal(i); }
  const bad = hoverBad;   // 禁著點／打劫不能下：棋盤先染紅、游標變紅
  board.showGhost(empty ? i : -1, bad ? 0xff3344 : 0x8f7cff);
});

$('btnPass').onclick = async () => {
  if (!game || busy || aiThinking || game.toPlay !== HUMAN || game.over) return;
  busy = true; ai.stop(); sharingan.hide();
  await applyMove(PASS, HUMAN);
  busy = false;
  if (game.over) return endGame();
  await aiTurn();
};
$('btnView').onclick = () => { setOrbit(false); stage.resetView(); };

// ---------- 360° 環視：拖曳自由旋轉、按鈕自動環繞、← → 每次轉 45°；按鈕上的指針永遠指向瀑布（正面） ----------
function setOrbit(on) { stage.controls.autoRotate = on; $('btnOrbit').classList.toggle('on', on); $('btnOrbit').setAttribute('aria-pressed', String(on)); }
$('btnOrbit').onclick = () => {
  sound.ui();
  const on = !stage.controls.autoRotate;
  setOrbit(on);
  toast(on ? '360° 環視：鏡頭繞著棋盤慢慢轉（拖曳或再按一次就停）' : '環視停止', '', 1800);
};
{
  const needle = $('orbitNeedle'); let shown = NaN;
  stage.onFrame(() => { const a = stage.azimuth(); if (!(Math.abs(a - shown) < 0.002)) { shown = a; needle.style.transform = `rotate(${a.toFixed(3)}rad)`; } });
}
addEventListener('keydown', (e) => {
  if (!game || demo || $('hud').classList.contains('hidden') || stage.camLock || e.target.closest?.('input')) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setOrbit(false); stage.orbitBy((e.key === 'ArrowLeft' ? -1 : 1) * Math.PI / 4); }
});
canvas.addEventListener('pointermove', (e) => {   // 玩家自己抓住鏡頭拖曳：自動環視交還控制權
  if (down && e.buttons && stage.controls.autoRotate && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) setOrbit(false);
});

// 寫輪眼・洞悉：世界染紅，電腦推薦的前三手化成影分身棋子＋勝率（每局 3 次）
$('btnHint').onclick = async () => {
  if (!canAct() || hintsLeft <= 0) return;
  busy = true; hintsLeft--; hintsUsed++; updateHud(); board.showGhost(-1);
  const g = game;
  sound.sharingan();
  const eye = sharingan.awaken();
  const r = await ai.think(g, { timeMs: 1500, minVisits: 40 });
  await eye;
  busy = false;
  if (g !== game || game.over) return;
  const cands = (r.summary?.candidates || []).filter((c) => c.move !== PASS && game.isLegal(c.move)).slice(0, 3).map((c) => ({ i: c.move, winrate: c.winrate }));
  sharingan.show(cands);
  toast(cands.length ? `寫輪眼看穿了 ${cands.length} 個好點（剩 ${hintsLeft} 次）` : '寫輪眼：盤上已經沒有好點，可以考慮虛手', '', 2600);
  updateHud(); ai.ponder(game);
};

/** 時光倒流：收回最後兩手，被提的子從天上落回來 */
async function takeBack() {
  const ng = replay(game.moves.slice(0, -2).map((m) => m.move));
  const cur = game.board.stones, nxt = ng.board.stones, order = game.moves.map((m) => m.move).reverse();
  const removed = [], restored = [];
  for (let i = 0; i < cur.length; i++) {
    if (cur[i] && nxt[i] !== cur[i]) removed.push(i);
    if (nxt[i] && cur[i] !== nxt[i]) restored.push([i, nxt[i]]);
  }
  removed.sort((a, b) => order.indexOf(a) - order.indexOf(b));   // 最新的那手先倒飛回去
  ruleFx.setAtari([]); ruleFx.setKo(-1); teach.hideLiberties(true);
  sound.rewind();
  await rewind.play(removed, restored);
  game = ng;
  prevAtariKey = ''; prevKo = -1;
}

// 時空間忍術・逆轉：收回自己和電腦的上一手（每局 3 次）
$('btnUndo').onclick = async () => {
  if (!canAct() || undosLeft <= 0 || game.moves.length < 2) return;
  busy = true; undosLeft--; undosUsed++; updateHud(); ai.stop(); sharingan.hide(true); board.showGhost(-1);
  await takeBack();
  const n = game.moves.length;
  winHistory = winHistory.filter((h) => h.n <= n - 1);
  for (const k of Object.keys(grades)) if (Number(k) > n) delete grades[k];
  updateCombo(true);
  setWinrate.prev = winHistory.at(-1)?.b;
  const b = setWinrate.prev ?? 0.5;
  $('hudBar').style.width = `${(b * 100).toFixed(1)}%`; seal.setWin(b); board.setBias((0.5 - b) * 2); valley.lively.setLead((b - 0.5) * 2);
  busy = false;
  updateHud(); updateStorm(); updateRules();
  ai.ponder(game);
  toast(`時光倒流：回到第 ${n} 手（逆轉剩 ${undosLeft} 次）`, '', 2400);
};
$('btnAura').onclick = () => {
  auraOn = !auraOn; $('btnAura').classList.toggle('on', auraOn);
  if (auraOn && game) ai.ownership(game).then((o) => ruleFx.setAura(true, o)); else ruleFx.setAura(false);
};
$('btnResign').onclick = async () => {
  if (!game || game.over || busy) return;
  if (Date.now() - resignArmed > 3000) { resignArmed = Date.now(); toast('再按一次「認輸」確認', 'warn', 3000); return; }
  game.over = true; ai.stop(); updateHud(); camFeel.setEnabled(false); sharingan.hide(true); $('combo').classList.remove('show', 'hot');
  busy = true;
  clearRules();
  // 認輸也走同一段「螺旋丸 vs 麒麟」對撞（電腦勝），最後畫面中央打出「敗北」
  let s = null;
  try { const own = await ai.ownership(game); s = game.score(deadFromOwnership(game.board, own)); } catch { s = null; }
  const n = game.n, owner = s?.owner ?? new Array(n * n).fill(-1);
  const b = s?.black ?? 0, w = Math.max(s?.white ?? 1, b + 1);
  sound.clash();
  clashResult = await clash.play({ black: b, white: w }, owner);
  await Promise.all([showVerdict(stage, false), fadeLoser(HUMAN)]);
  busy = false;
  showResult({ resigned: true });
};

// ---------- 開始／終局 ----------
async function startGame() {
  const size = 9;
  game = new Game(size, KOMI);
  board.setSize(size); stones.clear(); ruleFx.resize(); ruleFx.setAura(false); clearRules();
  stage.setStorm(0, true); stage.setNight(0, true); stage.setMoon(0, true); stage.setStormSpeed(0.6);
  $('hudBar').style.width = '50%'; board.setBias(0); valley.lively.setLead(0);
  resetNinja(); setOrbit(false);
  prevAtariKey = ''; prevKo = -1; lastSummary = null; setWinrate.prev = undefined; lastSwingMove = -99; seal.reset(); clashResult?.clear(); clashResult = null;
}

let clashResult = null, warming = null;
/** 整個遊戲用到的著色器先編好、先畫一次，第一次出現時才不會卡頓（整頁只做一次） */
const warmUp = () => (warming ??= warmupEffects({ stage, placeFx, ruleFx, teach, n: game?.n ?? 9, extra: [sharingan.warmTarget(), captureFx.warmTarget()], ready: valley.ready }).catch((e) => console.warn('warmup', e)));

/** 離開封面：開新局、播開場動畫（short：一鍵展示用的短版）。回傳 { warm }：特效暖機的 promise */
async function openStage({ short = false } = {}) {
  coverButtons(false);
  clearTimeout(coverPauseTimer); stage.setPaused(false);
  if (!$('cover').classList.contains('hidden')) cover.clash();
  sound.start();
  await startGame();
  $('cover').classList.add('leaving');
  coverCam = false;
  setTimeout(() => { if (!coverCam) cover.freeze(); }, 400);   // 對撞的閃光過了，封面剩下的只是淡出
  stage.flashSky(0xffffff, 700);
  const warm = warmUp();
  await playOpening(stage, { valley, particles, placeFx, short });
  return { warm };
}
/** 開場播完：收起封面，亮出對局畫面 */
function enterBoard() {
  $('cover').classList.add('hidden'); cover.stop();
  $('hud').classList.remove('hidden');
  camFeel.setEnabled(true);
  updateHud();
}

$('startBtn').onclick = async () => {
  $('skipHint').classList.remove('hidden');
  await openStage();
  $('skipHint').classList.add('hidden');
  enterBoard();
  ai.ponder(game);
  toast(aiMode === 'fallback' ? '神經網路無法載入，電腦改用後備引擎。你執黑先下' : '你執黑先下，點擊交叉點落子；拖曳可 360° 環繞棋盤', '', 3200);
};

async function endGame() {
  camFeel.setEnabled(false); sharingan.hide(true); $('combo').classList.remove('show', 'hot');
  updateHud(); clearRules();
  toast('雙方虛手，進入終局結算', '', 2000);
  sound.prepareMoonrise();
  const own = await ai.ownership(game, { final: true });
  const dead = deadFromOwnership(game.board, own);
  for (const p of dead) { const at = stones.remove(p); if (at) particles.burst({ at, count: 20, speed: 1.5, color: 0xffffff, size: 0.06, life: 0.5 }); }
  const s = game.score(dead);
  await playMoonrise(stage, { onReveal: () => sound.moonrise() });
  sound.clash();
  clashResult = await clash.play({ black: s.black, white: s.white }, s.owner);
  await Promise.all([showVerdict(stage, s.margin > 0), fadeLoser(s.margin > 0 ? AI_COLOR : HUMAN)]);   // 畫面中央打出「勝利／敗北」；輸的那方的子逐漸消散
  showResult({ score: s, dead: dead.length });
}

/** 終局：輸的那方的子一顆接一顆化成光點散掉（黑＝紫光、白＝藍光） */
function fadeLoser(color) {
  return stones.dissolve(color, {
    onEach: (at) => particles.burst({ at, count: 22, speed: 0.8, up: 1.2, color: color === BLACK ? 0xb48cff : 0x6fd0ff, color2: 0xffffff, size: 0.07, life: 1.3, drag: 0.3, gravity: -0.8 }),
  });
}

function showResult({ score, resigned, dead = 0 }) {
  const card = $('result');
  if (resigned) {
    $('resultTitle').textContent = '電腦勝'; $('resultKicker').textContent = '玩家認輸';
    $('scoreB').textContent = '—'; $('scoreW').textContent = '—';
    $('resultDetail').textContent = `第 ${game.moves.length} 手認輸`;
  } else {
    const blackWins = score.margin > 0;
    $('resultTitle').textContent = blackWins ? '玩家勝' : '電腦勝';
    $('resultKicker').textContent = '終局結算 · 中國規則數子';
    $('scoreB').textContent = score.black; $('scoreW').textContent = score.white;
    $('resultDetail').textContent = `${blackWins ? '黑' : '白'}勝 ${Math.abs(score.margin)} 目 · 共 ${game.moves.length} 手 · 提子 黑 ${game.captures[BLACK]} ／ 白 ${game.captures[WHITE]}${dead ? ` · 終局判定死子 ${dead} 顆` : ''}`;
  }
  const won = !resigned && score.margin > 0;
  const rank = renderReview($('review'), { history: winHistory, grades, won, hints: hintsUsed, undos: undosUsed, totalMoves: game.moves.length });
  $('resultKicker').textContent += ` · ${rank.title}`;
  card.classList.toggle('win', won); card.classList.toggle('lose', !won);
  card.classList.remove('hidden');
  sound.result(won);
}

/** 不看開場，直接開新的一局 */
async function newRound() {
  finale.clear();
  await startGame();
  stage.resetView();
  camFeel.setEnabled(true);
  updateHud(); ai.ponder(game);
  toast('新的一局：你執黑先下', '', 2400);
}
$('againBtn').onclick = () => { sound.ui(); $('result').classList.add('hidden'); newRound(); };

/** 清場、回到封面 */
function toCover() {
  sound.stopMusic(1.2); sound.storm(0);
  $('result').classList.add('hidden'); $('hud').classList.add('hidden'); finale.clear();
  $('cover').classList.remove('hidden', 'leaving'); cover.start();
  coverCam = true; stage.freeCamera(true); stage.controls.enabled = false; camFeel.setEnabled(false);
  cover.setCharge(false); pauseBehindCover();
  coverButtons(true);
  resetNinja();
  game = null; stones.clear(); ruleFx.setAura(false); clearRules(); clashResult?.clear();
}
$('coverBtn').onclick = () => { sound.ui(); toCover(); };

/** 依序重下一遍（不演特效），回傳那個棋局 */
function replay(list) {
  const g = new Game(game?.n ?? 9, KOMI);
  for (const m of list) g.play(m);
  return g;
}
/** 展示、錄影用：直接擺出某個棋局，天色與規則提示跟著更新 */
function loadMoves(list) {
  sharingan.hide(true); ai.stop();
  const g = game = replay(list);
  stones.sync(g.board);
  prevAtariKey = ''; prevKo = -1;
  stage.setStorm(stormLevel(g.moves.length, g.n), true); stage.setNight(nightLevel(g.moves.length, g.n), true);
  updateHud(); updateRules();
  return g;
}

// ---------- 一鍵展示：封面按一下，約一分鐘看完主要演出（腳本 core/showcase.js、播放 fx/showcase.js） ----------
const showcase = createShowcase({
  stage, ruleFx, edgeFire, sharingan, sound,
  act: {
    open: () => openStage({ short: true }),
    enter() { enterBoard(); sound.prepareMoonrise(); },
    load(list) { captureFx.clear(); return loadMoves(list); },
    /** 快轉到同一盤棋後面的局面：盤上還沒有的子一顆接一顆落下 */
    deal(list, gap = 55) {
      const g = game = replay(list), todo = g.moves.filter((m) => !stones.has(m.move));
      todo.forEach((m, k) => setTimeout(() => {
        if (game !== g) return;
        stones.add(m.move, m.color);
        if (k % 3 === 0) sound.place(m.color, panOf(m.move));
      }, k * gap));
      dropAt = performance.now() + (todo.length - 1) * gap;
      updateHud(); updateStorm(); updateRules();
    },
    place: (i, opt) => applyMove(i, game.toPlay, opt),
    async takeBack() { await takeBack(); updateHud(); updateStorm(); updateRules({ calm: true }); },
    win(p, judge = false) { const w = setWinrate({ toPlay: BLACK, winrate: p }); if (judge) judgeLast(w); },
    chain: (i, ms) => showChain(i, { ms }),
    stones: () => game.board.stones,
    score: () => game.score(),
    async clash(s) {
      camFeel.setEnabled(false); clearRules();
      sound.clash();
      clashResult = await clash.play({ black: s.black, white: s.white }, s.owner);
    },
    verdict(s) { fadeLoser(s.margin > 0 ? AI_COLOR : HUMAN); return showVerdict(stage, s.margin > 0); },
  },
});

async function startDemo() {
  demo = busy = true; ai.stop();
  document.body.classList.add('demoing'); $('demoEnd').classList.add('hidden'); $('hud').classList.add('hidden');
  let done = false;
  try { done = await showcase.play(); } catch (e) { console.error('showcase', e); }
  if (done) { $('demoEnd').classList.remove('hidden'); sound.result(true); return; }   // 播完：小卡問要不要換自己下
  leaveDemo(); toCover();
}
/** 展示結束，把操作還給玩家 */
function leaveDemo() {
  demo = busy = false;
  document.body.classList.remove('demoing', 'demo-leaving'); $('demoEnd').classList.add('hidden');
  unhush?.(); unhush = null;
}
let unhush = null;
/** 中途結束：封面先蓋上來，還在播的演出在後面快轉收尾，收乾淨才開放按鈕 */
function stopDemo() {
  if (!showcase.playing || document.body.classList.contains('demo-leaving')) return;
  document.body.classList.add('demo-leaving');
  for (const el of document.querySelectorAll('.op-layer, .sharingan-eye, .rewind-fx, .verdict')) el.remove();   // 還掛在畫面上的演出圖層
  coverButtons(false); $('hud').classList.add('hidden');
  $('cover').classList.remove('hidden'); void $('cover').offsetWidth; $('cover').classList.remove('leaving'); cover.start(); cover.setCharge(false);
  stage.setPaused(true);   // 畫面停在這一格，讓封面淡進來蓋住
  unhush = sound.hush(); sound.stopMusic(1);
  showcase.stop();
}
$('demoBtn').onclick = startDemo;
$('demoExit').onclick = stopDemo;
addEventListener('keydown', (e) => { if (e.key === 'Escape') stopDemo(); });
$('demoPlay').onclick = () => { sound.ui(); leaveDemo(); $('hud').classList.remove('hidden'); newRound(); };
$('demoAgain').onclick = startDemo;
$('demoCover').onclick = () => { sound.ui(); leaveDemo(); toCover(); };

// ---------- 準備工作：全部在封面後面做完，才亮起「開始對決」 ----------
// 第一次開網頁時，瀏覽器要把幾十個著色器編譯給這台電腦的顯示卡用，可能要好幾秒；沒準備好就開場，動畫會一頓一頓的。
stage.setPaused(true);   // 還沒編好就畫，整個網頁會停住（封面的動畫也跟著停）
(async function prepare() {
  const opaque = new Promise((r) => cover.onOpaque(() => r(true)));
  sound.warm(() => coverCam);   // 雨聲、殘響也趁現在合成（切成小段，和編譯同時進行）
  await warmUp();
  const covered = await Promise.race([opaque, new Promise((r) => setTimeout(r, 3000))]);   // 3D 還停著：封面淡入時不和它搶顯示卡
  stage.setPaused(false);
  if (!covered) { enableStart(); await opaque; }   // 封面美術還沒載到：3D 畫面先當背景、先讓人開始；載到以後再試畫
  const { tier } = quality;
  await tuneQuality();   // 要把鏡頭搬到棋盤前，所以封面一定要先蓋住
  if (quality.tier !== tier) { warming = null; await warmUp(); }   // 換了等級（影子開關），著色器要重編
  if (coverCam) stage.setPaused(true);
  enableStart();
})();

// 開發用
window.__hw08 = { quality, showcase, loadMoves, toast, updateHud, humanMove, setOrbit, sharingan, rewind, judgeLast, get grades() { return grades; }, get winHistory() { return winHistory; }, teach, playMoonrise, stage, board, stones, placeFx, captureFx, ruleFx, clash, finale, valley, beams, camFeel, maybeSwing, links, splash, edgeFire, updateRules, seal, pillars, essence, setWinrate, ai, get game() { return game; }, applyMove, endGame, sound, THREE, tween, ease };

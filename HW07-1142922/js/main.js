// 進入點：把場景、棋盤、棋子、提示、特效、對局和 AI 串起來。
import { createScene } from './stage/scene.js';
import { createBoard } from './stage/board.js';
import { createDiscs } from './stage/discs.js';
import { createHints } from './stage/hints.js';
import { createBackdrop } from './stage/backdrop.js';
import { createParticles, setParticleScale } from './fx/particles.js';
import { tierSettings, hardwareTier, bootTier, settleTier, nextPixelRatio } from './core/autoQuality.js';
import { wait } from './stage/tween.js';
import { lookAroundPose, LOOK_AROUND_MS } from './fx/lookAround.js';
import { Game } from './core/game.js';
import { RED, BLUE, other, flipsFor, count } from './core/rules.js';
import { createAiClient } from './core/aiClient.js';
import { createSequencer } from './core/sequencer.js';
import { unlock, prepare as prepareAudio, duck, setMuted, getMuted, getCtx, getMusicBus } from './audio/engine.js';
import { createPickTheme } from './audio/pickTheme.js';
import { startBattleAudio } from './audio/battleMusic.js';
import { preloadCries } from './audio/cries.js';
import { createHud } from './ui/hud.js';
import { showBoot, showTitle, showResult } from './ui/screens.js';
import { createOpening } from './fx/opening.js';
import { createEnding } from './fx/ending.js';
import { createFinisher } from './fx/finisher.js';
import { prewarmEffects } from './fx/prewarm.js';
import { setWarmGate } from './stage/warmup.js';
import { isFinalMove } from './fx/endingPlan.js';
import { createSummons } from './fx/summon.js';
import { summonPlan, ALLY_NAMES } from './core/allies.js';
const ALLY_IDS = Object.keys(ALLY_NAMES);
import { flipTier } from './core/flipTiers.js';
import { createFlipFx } from './fx/flipFx.js';
import { createCornerStrike } from './fx/cornerStrike.js';
import { createSummonCam } from './fx/summonCam.js';
import { createMoveFx } from './fx/moveFx.js';
import { play as sfx } from './audio/sfx.js';

let PLAYER = RED, CPU = BLUE; // 玩家在進入畫面選的陣營（玩家一律先手）
const AI_GAP_MS = 250; // 上一手演完到電腦落子之間至少停這麼久，節奏比較自然（電腦在演出期間就已經在算了）

const canvas = document.getElementById('stage');
const stage = createScene(canvas);
const board = createBoard(stage.scene);
const discs = createDiscs(stage.scene, board);
const hints = createHints(stage.scene, board, discs);
const fx = createParticles(stage.scene);
const backdrop = createBackdrop(stage);
const summons = createSummons({ stage, board, fx, sfx, duck });
const moveFx = createMoveFx(stage.scene, fx);
stage.onFrame((dt, t) => { backdrop.update(dt, t, stage.sky.material.uniforms.uBias.value); board.update(t); discs.update(dt, t); hints.update(dt, t); fx.update(dt); moveFx.update(dt); summons.update(dt); });

const game = new Game();
discs.syncAll(game.board);
let ai = createAiClient();
const seq = createSequencer();
let gen = 0; // 每次重新開始 +1，舊的演出和 AI 結果就作廢
let recent = []; // 最近幾手的召喚原因（決定要不要用短版演出）
const hooks = { onAllyDocked: () => {} }; // 給記分板用

/** 一手的演出：落下 → 衝擊 → 一圈一圈翻面。 */
async function playMoveFx(res) {
  hints.clear();
  const name = res.side === RED ? 'red' : 'blue';
  const at = board.cellCenter(res.idx, 0);
  if (isFinalMove(game)) { await finisher.drop(res); sfx(`place-${name}`); } // 決定勝負的一手：慢動作＋定格衝擊
  else { await discs.drop(res.idx, res.side, 200); sfx(`place-${name}`); fx.impact(at, res.side); }
  stage.shake(res.side === RED ? 0.06 : 0.04);
  // 翻幾顆決定演出等級（特效與招式音效，不出現文字），4 級會先蓄力、翻面放慢
  const tier = flipTier(res.flips.length, res.side);
  const step = await flipFx.before(res, tier);
  const jobs = [];
  let n = 0;
  res.waves.forEach((wave, w) => {
    for (const f of wave) {
      const delay = w * step, i = n++;
      jobs.push(discs.flip(f, res.side, { from: res.idx, delay }));
      setTimeout(() => { fx.flipBurst(board.cellCenter(f, 0), res.side); sfx(`flip-${name}`, { i }); flipFx.onFlip(i, f, res, tier); }, delay + 150);
    }
  });
  await Promise.all(jobs);
  if (tier.level) await wait(200); // 最後一顆翻完的音落下後，才接招式音效
  await flipFx.after(res, tier);

  // 召喚：佔角 → 角落光柱 → 主角登場 → 同陣營寶可夢放招
  const plan = summonPlan(res, recent);
  recent = [...recent, plan.reason].slice(-6);
  if (!plan.legend) return;
  // 寶可夢登場時鏡頭滑過去框住牠，演完再滑回玩家原本的視角
  if (res.corner) await summons.cornerFlare(res.idx, res.side);
  if (res.side === BLUE) backdrop.strike(); // 蓋歐卡登場時落一道雷
  const legSide = res.side === RED ? 'red' : 'blue';
  await summonCam.legend(legSide, summons.legendPos(legSide), () => summons.summonLegend(res.side, { short: plan.short }), plan.short);
  // 佔角：固拉多讓火山噴出火球砸向角落／蓋歐卡掀起巨浪衝上角落，鏡頭跟著飛過去，演完還給玩家
  if (res.corner) await cornerStrike.play(res.idx, res.side);
  if (plan.ally) { await summonCam.ally(board.cellCenter(res.idx, 0).toArray(), () => summons.summonAlly(plan.ally, res.idx, res.side)); hooks.onAllyDocked(plan.ally, res.idx, res.side); }
}

function refreshHints() {
  if (!game.over && game.turn === PLAYER && !seq.busy) hints.showLegal(game.legal(PLAYER));
  else hints.clear();
}

/** 每一手演完之後：記分板、天空偏向、跳過回合提示、終局。 */
async function afterMove(res, myGen) {
  const c = count(game.board);
  hud.setScore(c.red, c.blue);
  hud.addLog(res);
  stage.setBias((c.blue - c.red) / (c.blue + c.red));
  if (res.passed) {
    hud.addPass(res.passed);
    const nm = s => (s === RED ? '固拉多' : '蓋歐卡') + (s === PLAYER ? '（你）' : '');
    hud.toast(`${nm(res.passed)}無處可下，換${nm(other(res.passed))}再下一手`, 2200);
    sfx('pass');
    await wait(900);
  }
  hud.setTurn(game.turn, game.moveNo, game.over);
  if (game.over && myGen === gen) await finish();
}

async function finish() {
  hints.clear();
  const c = count(game.board);
  sfx(game.winner === BLUE ? 'win' : game.winner === RED ? 'lose' : 'pass');
  finisher.close();
  await ending.play(game.winner);
  await showResult(ui, { winner: game.winner, red: c.red, blue: c.blue });
  restart();
}

/** 輪到電腦時立刻開始算（棋盤在送出時就複製了），讓思考時間和上一手的演出重疊。 */
const askAi = () => (!game.over && game.turn === CPU ? ai.request(game.board, CPU) : null);

async function aiTurn(myGen, pending = askAi()) {
  while (pending && myGen === gen) {
    hud.setThinking(true);
    const t0 = performance.now();
    const r = await pending;
    if (!r || myGen !== gen) return;
    const left = AI_GAP_MS - (performance.now() - t0);
    if (left > 0) await wait(left);
    hud.setThinking(false);
    if (myGen !== gen) return;
    const res = game.play(r.idx, CPU);
    if (!res) return;
    pending = askAi(); // 玩家無處可下、電腦連下時，下一手也邊演邊算
    await playMoveFx(res);
    await afterMove(res, myGen);
  }
  hud.setThinking(false);
}

function playerMove(idx) {
  if (!started || seq.busy || game.over || game.turn !== PLAYER) return;
  const res = game.play(idx, PLAYER);
  if (!res) return;
  const myGen = gen, pending = askAi(); // 玩家的棋子還在翻，電腦就先開始想
  hints.clear();
  hud.setTurn(game.turn, game.moveNo);
  seq.run(async () => {
    await playMoveFx(res);
    await afterMove(res, myGen);
    await aiTurn(myGen, pending);
  }).finally(refreshHints);
}

/** 重新開始：先作廢 AI 的計算，等目前的演出播完再清盤（不會把舊局的動畫疊到新局上）。 */
function restart() {
  gen++;
  ai.cancel();
  hud.setThinking(false);
  return seq.run(async () => {
    game.restart();
    recent = [];
    finisher.reset();
    ending.reset();
    flipFx.reset();
    discs.syncAll(game.board);
    hud.reset();
    hud.setTurn(PLAYER, 0);
  }).finally(refreshHints);
}

// ---------- 介面 ----------
const ui = document.getElementById('ui');
const hud = createHud(ui);
// 暖機只在安靜時段做：標題畫面（還沒開始、也不在環顧鏡頭），或輪到玩家且沒有任何演出進行中
let inCinematic = false;
setWarmGate(() => !inCinematic && (!started || (!seq.busy && !game.over && game.turn === PLAYER)));
stage.onFrame(dt => hud.update(dt));
const flipFx = createFlipFx({ stage, board, discs, fx, moveFx, sfx });
const cornerStrike = createCornerStrike({ stage, board, fx, moveFx, sfx });
const summonCam = createSummonCam(stage);
const ending = createEnding({ stage, fx, discs, board, summons, backdrop, sfx, root: ui });
const finisher = createFinisher({ stage, board, discs, fx, sfx, root: ui });
hooks.onAllyDocked = (id, corner, side) => hud.setCorner(corner, side, id);
hud.on('restart', () => restart());
hud.on('view', () => stage.resetView());
hud.on('music', b => { const m = !getMuted().music; setMuted({ music: m }); b.classList.toggle('off', m); b.textContent = m ? '🔇 音樂' : '🎵 音樂'; });
hud.on('sfx', b => { const m = !getMuted().sfx; setMuted({ sfx: m }); b.classList.toggle('off', m); b.textContent = m ? '🔇 音效' : '🔊 音效'; });
hud.setScore(2, 2);
hud.setTurn(RED, 0);
let started = false;
// ── 畫質自動調整（規則在 core/autoQuality.js）──────────────────────────────
// 1) 第一幀之前：看顯示晶片／核心數／記憶體，筆電內顯這類就直接用「流暢模式」（連開場都順）
// 2) 開場動畫量完：比預期慢就再降（這時還沒暖機，換陰影設定不會在對局中卡）
// 3) 之後持續量：太慢就降解析度、順了再慢慢升回來（動態解析度，不重編著色器）
// 網址加 ?q=full／?q=smooth 可以強制指定。
const QKEY = 'hw07-quality';
const gpuName = (() => {
  try {
    const gl = stage.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
  } catch { return ''; }
})();
const qOverride = new URLSearchParams(location.search).get('q');
const hwTier = hardwareTier({ gpu: gpuName, cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory, mobile: !!navigator.userAgentData?.mobile || /Android|iPhone|iPad/i.test(navigator.userAgent) });
let savedTier = null; try { savedTier = localStorage.getItem(QKEY); } catch { /* 無痕模式 */ }
let tier = null, gov = null, prLimits = null;
function applyTier(next) {
  tier = next;
  const q = tierSettings(tier), dpr = window.devicePixelRatio || 1;
  prLimits = { cap: Math.min(dpr, q.pixelRatioCap), min: Math.min(dpr, q.minPixelRatio) };
  gov = { pr: prLimits.cap, ceiling: prLimits.cap };
  stage.setQuality({ pixelRatio: gov.pr, bloom: q.bloom, bloomScale: q.bloomScale, shadows: q.shadows });
  stage.resetFrameStats();
  setParticleScale(q.particles);
  backdrop.setDetail(q.particles);
  hud.setPerf({ fps: q.cornerFps, dpr: tier === 'smooth' ? 1 : 2 });
  Object.assign(window.__hw07 || {}, { tier, gpu: gpuName, hwTier });
}
applyTier(bootTier({ hw: hwTier, saved: savedTier, override: qOverride }));
/** 開場動畫期間量到的幀時間決定最終等級（暖機之前呼叫） */
function applyAutoQuality() {
  const next = settleTier({ hw: hwTier, current: tier, stats: stage.frameStats({ ignoreAbove: 100 }), gpu: stage.gpuStats(), override: qOverride }); // 開場時模型還在載入，被卡住的幀不算
  if (next !== tier) applyTier(next);
  if (!qOverride) try { localStorage.setItem(QKEY, tier); } catch { /* 無痕模式 */ }
  // 動態解析度：每 1.5 秒（真實時間）看一次最近的幀時間。超過 100ms 的幀是主執行緒被卡住（載入、暖機），不是顯示卡慢，不算
  let lastCheck = performance.now();
  stage.onFrame(() => {
    const now = performance.now();
    if (now - lastCheck < 1500 || document.hidden) return;
    lastCheck = now;
    // 有顯示卡計時就看顯示卡實際花的時間（不會被鎖 30fps、CPU 忙騙到）；沒有才看幀間隔
    const gpu = stage.gpuStats();
    const g = gpu ? nextPixelRatio(gov, gpu, prLimits, 'gpu') : nextPixelRatio(gov, stage.frameStats({ ignoreAbove: 100 }), prLimits);
    if (g === gov) return;
    const changed = g.pr !== gov.pr; gov = g;
    if (changed) { stage.setQuality({ pixelRatio: gov.pr }); stage.resetFrameStats(); window.__hw07.pixelRatio = gov.pr; }
  });
}
// 開場流程：點擊進入（解鎖聲音）→ 開場動畫（可跳過）→ 標題畫面（鏡頭低角度環繞）→ 開始對戰
const opening = createOpening({ stage, fx, backdrop, sfx, root: ui });
const titleCam = (dt, t) => {
  const a = Math.sin(t * 0.08) * 0.35;
  stage.camera.position.set(Math.sin(a) * 15, 4.2 + Math.sin(t * 0.13) * 0.4, Math.cos(a) * 15);
  stage.controls.target.set(0, 3.2, -6);
};
stage.controls.enabled = false;
stage.freeCamera(true);
let stopTitleCam = stage.onFrame(titleCam);
(async () => {
  stage.setPaused(true); // 選陣營畫面整個蓋住 3D 場景，背後不用畫
  // 第一次繪製（後製著色器、渲染目標、陰影貼圖）約 0.3 秒：趁模型還在下載、瀏覽器空檔時先做掉，不要和神獸暖機疊在一起
  (globalThis.requestIdleCallback || setTimeout)(() => stage.renderOnce());
  // 音訊引擎與寶可夢叫聲也趁空檔先準備（建立 AudioContext 約 0.5 秒，不要等到點擊那一下才做）
  // 選陣營配樂：音訊引擎一建好就開始排（瀏覽器允許自動播放就直接出聲，否則等第一次點擊／按鍵）
  let pickTheme = null;
  (globalThis.requestIdleCallback || setTimeout)(() => {
    prepareAudio(); preloadCries();
    const ctx = getCtx();
    if (ctx && !pickTheme) { pickTheme = createPickTheme(ctx, getMusicBus()); pickTheme.start();
      ctx.resume().then(() => { const b = document.querySelector('.pick .snd'); if (b && !getMuted().music) { b.classList.add('on'); b.textContent = '🎵 音樂'; } }).catch(() => {}); }
  }, { timeout: 2000 });
  const firstGesture = () => { unlock(); window.removeEventListener('keydown', firstGesture); };
  window.addEventListener('keydown', firstGesture);
  const picked = await showBoot(ui, {
    onLean: v => pickTheme?.setLean(v),
    onSound: on => {
      unlock();
      if (!pickTheme) { pickTheme = createPickTheme(getCtx(), getMusicBus()); pickTheme.start(); }
      setMuted({ music: !on });
      return on;
    },
  });
  window.removeEventListener('keydown', firstGesture);
  pickTheme?.stop(1.5); // 選定後淡出，開場動畫的音效接手
  { const m = getMuted().music, b = hud.el.querySelector('[data-a="music"]'); b.classList.toggle('off', m); b.textContent = m ? '🔇 音樂' : '🎵 音樂'; }
  stage.setPaused(false);
  unlock(); preloadCries(); // 叫聲先解碼好，召喚時才不會慢半拍
  PLAYER = picked === 'blue' ? BLUE : RED; CPU = other(PLAYER);
  game.setFirst(PLAYER); discs.syncAll(game.board);
  hud.setPlayer(PLAYER); hud.setTurn(PLAYER, 0); hints.setSide(picked === 'blue' ? 'blue' : 'red');
  window.__hw07.player = PLAYER;
  stopTitleCam();
  await opening.play();
  stopTitleCam = stage.onFrame(titleCam);
  // 先決定畫質（開場時已經量到幀率）再暖機：畫質會開關陰影／光暈，著色器跟著不同，暖機要照最後的設定來編
  applyAutoQuality();
  // 標題畫面停著的時候，把所有寶可夢的著色器、貼圖先準備好（對局中第一次登場就不會卡）
  const warming = (async () => { await prewarmEffects({ stage, fx, moveFx }); await summons.warm(); await hud.warm(ALLY_IDS); })().catch(() => {}); // 依序做，避免互相搶主執行緒
  await showTitle(ui, PLAYER === RED ? 'red' : 'blue');
  warming.then(() => { window.__hw07.warmDone = true; }); // 不等暖機做完：按下開始對戰就立刻開始；暖機在背景、只在安靜時段繼續
  stopTitleCam();
  startBattleAudio(); // 這時才喊「ポケモン、ゲットだぜー！」，接著循環配樂
  inCinematic = true; await lookAround(); inCinematic = false;
  stage.freeCamera(false);
  stage.controls.enabled = true;
  started = true; refreshHints();
})();

/** 開始對戰後環顧背景一圈再落到對局視角；點一下、拖曳或按 Esc 可以跳過。 */
async function lookAround() {
  const start = { pos: stage.camera.position.toArray(), target: stage.controls.target.toArray() };
  let skip = false;
  const onSkip = e => { if (e.type !== 'keydown' || e.key === 'Escape' || e.key === ' ') skip = true; };
  canvas.addEventListener('pointerdown', onSkip); window.addEventListener('keydown', onSkip);
  await new Promise(done => {
    let ms = 0;
    const stop = stage.onFrame(dt => {
      ms += dt * 1000;
      const k = skip ? 1 : Math.min(1, ms / LOOK_AROUND_MS);
      const p = lookAroundPose(k, start, stage.home);
      stage.camera.position.fromArray(p.pos); stage.controls.target.fromArray(p.target);
      if (k >= 1) { stop(); done(); }
    });
  });
  canvas.removeEventListener('pointerdown', onSkip); window.removeEventListener('keydown', onSkip);
}

// ---------- 滑鼠／觸控 ----------
function pickCell(e) {
  const r = canvas.getBoundingClientRect();
  return board.cellFromPointer(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1, stage.camera);
}
let down = null, lastHover = -1;
canvas.addEventListener('pointerdown', e => { unlock(); down = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener('pointermove', e => {
  if (!started || e.buttons || seq.busy || game.over || game.turn !== PLAYER) { hints.hover(-1, null); lastHover = -1; return; }
  const idx = pickCell(e);
  const flips = idx >= 0 ? flipsFor(game.board, idx, PLAYER) : [];
  hints.hover(flips.length ? idx : -1, flips);
  if (flips.length && idx !== lastHover) sfx('hover');
  lastHover = flips.length ? idx : -1;
});
canvas.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) { down = null; return; }
  down = null;
  const idx = pickCell(e);
  if (idx >= 0) playerMove(idx);
});

window.__hw07 = { finisher, flipFx, cornerStrike, summonCam, stage, backdrop, opening, board, discs, hints, fx, summons, game, seq, hud, playerMove, restart, sfx, playMoveFx, ending };
Object.assign(window.__hw07, { tier, gpu: gpuName, hwTier });

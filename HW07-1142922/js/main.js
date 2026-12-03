// 進入點：把場景、棋盤、棋子、提示、特效、對局和 AI 串起來。
import { createScene } from './stage/scene.js';
import { createBoard } from './stage/board.js';
import { createDiscs } from './stage/discs.js';
import { createHints } from './stage/hints.js';
import { createParticles } from './fx/particles.js';
import { wait } from './stage/tween.js';
import { Game } from './core/game.js';
import { RED, BLUE, flipsFor } from './core/rules.js';
import { createAiClient } from './core/aiClient.js';
import { createSequencer } from './core/sequencer.js';
import { unlock, duck } from './audio/engine.js';
import { createSummons } from './fx/summon.js';
import { summonPlan } from './core/allies.js';
import { play as sfx } from './audio/sfx.js';

const SUMMON_VIEW = { pos: [0, 7.2, 15.5], target: [0, 2.2, -2] }; // 召喚時的運鏡
const AI_MIN_MS = 650; // 蓋歐卡至少「想」這麼久，節奏比較自然

const canvas = document.getElementById('stage');
const stage = createScene(canvas);
const board = createBoard(stage.scene);
const discs = createDiscs(stage.scene, board);
const hints = createHints(stage.scene, board, discs);
const fx = createParticles(stage.scene);
const summons = createSummons({ stage, board, fx, sfx, duck });
stage.onFrame((dt, t) => { discs.update(dt, t); hints.update(dt, t); fx.update(dt); summons.update(dt); });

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
  await discs.drop(res.idx, res.side);
  sfx(`place-${name}`);
  const at = board.cellCenter(res.idx, 0);
  fx.impact(at, res.side);
  stage.shake(res.side === RED ? 0.06 : 0.04);
  const jobs = [];
  let n = 0;
  res.waves.forEach((wave, w) => {
    for (const f of wave) {
      const delay = w * 110, i = n++;
      jobs.push(discs.flip(f, res.side, { from: res.idx, delay }));
      setTimeout(() => { fx.flipBurst(board.cellCenter(f, 0), res.side); sfx(`flip-${name}`, { i }); }, delay + 190);
    }
  });
  await Promise.all(jobs);
  if (res.bigFlip) stage.shake(0.18);

  // 召喚：佔角 → 角落光柱 → 主角登場 → 同陣營寶可夢放招
  const plan = summonPlan(res, recent);
  recent = [...recent, plan.reason].slice(-6);
  if (!plan.legend) return;
  if (res.corner) await summons.cornerFlare(res.idx, res.side);
  const restore = await stage.cinematic(SUMMON_VIEW, plan.short ? 350 : 600);
  try {
    await summons.summonLegend(res.side, { short: plan.short });
    if (plan.ally) { await summons.summonAlly(plan.ally, res.idx, res.side); hooks.onAllyDocked(plan.ally, res.idx, res.side); }
  } finally { await restore(plan.short ? 350 : 600); }
}

function refreshHints() {
  if (!game.over && game.turn === RED && !seq.busy) hints.showLegal(game.legal(RED));
  else hints.clear();
}

async function aiTurn(myGen) {
  while (!game.over && game.turn === BLUE && myGen === gen) {
    const t0 = performance.now();
    const r = await ai.request(game.board, BLUE);
    if (!r || myGen !== gen) return;
    const left = AI_MIN_MS - (performance.now() - t0);
    if (left > 0) await wait(left);
    if (myGen !== gen) return;
    const res = game.play(r.idx, BLUE);
    if (res) await playMoveFx(res);
  }
}

function playerMove(idx) {
  if (seq.busy || game.over || game.turn !== RED) return;
  const res = game.play(idx, RED);
  if (!res) return;
  const myGen = gen;
  seq.run(async () => {
    await playMoveFx(res);
    await aiTurn(myGen);
  }).finally(refreshHints);
  hints.clear();
}

function restart() {
  gen++;
  ai.cancel();
  game.restart();
  recent = [];
  discs.syncAll(game.board);
  refreshHints();
}

// ---------- 滑鼠／觸控 ----------
function pickCell(e) {
  const r = canvas.getBoundingClientRect();
  return board.cellFromPointer(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1, stage.camera);
}
let down = null;
canvas.addEventListener('pointerdown', e => { unlock(); down = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener('pointermove', e => {
  if (e.buttons || seq.busy || game.over || game.turn !== RED) { hints.hover(-1, null); return; }
  const idx = pickCell(e);
  hints.hover(idx, idx >= 0 ? flipsFor(game.board, idx, RED) : null);
});
canvas.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) { down = null; return; }
  down = null;
  const idx = pickCell(e);
  if (idx >= 0) playerMove(idx);
});

refreshHints();
import * as audioEngine from "./audio/engine.js";
import { SFX_NAMES } from "./audio/sfx.js";
window.__hw07 = { stage, board, discs, hints, fx, summons, game, seq, playerMove, restart, sfx, audioEngine, SFX_NAMES, playMoveFx };

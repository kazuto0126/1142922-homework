// 進入點：把場景、棋盤、棋子、對局和 AI 串起來。
import { createScene } from './stage/scene.js';
import { createBoard } from './stage/board.js';
import { createDiscs } from './stage/discs.js';
import { Game } from './core/game.js';
import { RED, BLUE } from './core/rules.js';
import { createAiClient } from './core/aiClient.js';

const canvas = document.getElementById('stage');
const stage = createScene(canvas);
const board = createBoard(stage.scene);
const discs = createDiscs(stage.scene, board);
stage.onFrame((dt, t) => discs.update(dt, t));

const game = new Game();
discs.syncAll(game.board);
const ai = createAiClient();
let busy = false;

function pickCell(e) {
  const r = canvas.getBoundingClientRect();
  return board.cellFromPointer(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1, stage.camera);
}

async function afterMove(res) {
  if (!res) return;
  await discs.drop(res.idx, res.side);
  await Promise.all(res.flips.map((f, i) => discs.flip(f, res.side, { from: res.idx, delay: i * 80 })));
}

async function aiTurn() {
  while (!game.over && game.turn === BLUE) {
    const r = await ai.request(game.board, BLUE);
    if (!r) return;
    await afterMove(game.play(r.idx, BLUE));
  }
}

let down = null;
canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener('pointerup', async e => {
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
  down = null;
  if (busy || game.turn !== RED) return;
  const idx = pickCell(e);
  if (idx < 0) return;
  const res = game.play(idx, RED);
  if (!res) return;
  busy = true;
  try { await afterMove(res); await aiTurn(); } finally { busy = false; }
});

window.__hw07 = { stage, board, discs, game };

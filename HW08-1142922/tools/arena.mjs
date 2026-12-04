// AI arena. Usage:
//   node tools/arena.mjs <playerA> <playerB> [games=10] [size=9]
// Players: engine:<visits>  fallback:<visits>  katago:<visits>  (katago needs KATAGO_EXE and KATAGO_MODEL env)
// Colours alternate; A plays black in even games. Final score: area, dead stones from network ownership.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { Game, PASS, BLACK, WHITE, toGtp, fromGtp, deadFromOwnership } from '../js/go/board.js';
import { KataNet } from '../js/ai/nn.js';
import { Engine } from '../js/ai/engine.js';

const [specA, specB, gamesArg, sizeArg] = process.argv.slice(2);
const GAMES = Number(gamesArg || 10), N = Number(sizeArg || 9);
const net = await KataNet.create();
const run = (s, g, B, n) => net.runRaw(s, g, B, n);
const judge = new Engine(run);

function katagoPlayer(visits) {
  const exe = process.env.KATAGO_EXE, model = process.env.KATAGO_MODEL;
  const p = spawn(exe, ['gtp', '-model', model, '-config', path.join(path.dirname(exe), 'default_gtp.cfg'), '-override-config',
    `numSearchThreads=1,logToStderr=false,rules=chinese,maxVisits=${visits},maxTime=60,allowResignation=false,ponderingEnabled=false`],
    { stdio: ['pipe', 'pipe', 'ignore'] });
  let buf = ''; const waiters = [];
  p.stdout.on('data', (d) => {
    buf += d.toString().split(String.fromCharCode(13)).join('');
    let k; while ((k = buf.indexOf('\n\n')) >= 0) { const m = buf.slice(0, k); buf = buf.slice(k + 2); waiters.shift()?.(m); }
  });
  const send = (c) => new Promise((r) => { waiters.push(r); p.stdin.write(c + '\n'); });
  return {
    name: `katago:${visits}`,
    async newGame(n) { await send(`boardsize ${n}`); await send('clear_board'); await send('komi 7.5'); },
    async play(g, m) { await send(`play ${m.color === BLACK ? 'b' : 'w'} ${toGtp(m.move, g.n)}`); },
    async genmove(g) { const r = await send(`genmove ${g.toPlay === BLACK ? 'b' : 'w'}`); return fromGtp(r.replace('=', '').trim(), g.n); },
    close() { p.kill(); },
  };
}

function enginePlayer(kind, visits) {
  const e = new Engine(kind === 'engine' ? run : null);
  return {
    name: `${kind}:${visits}`,
    async newGame() { e.search.root = null; },
    async play() {},
    async genmove(g) { return (await e.think(g, { timeMs: 1e9, maxVisits: visits })).move; },
    close() {},
  };
}

const make = (spec) => { const [k, v] = spec.split(':'); return k === 'katago' ? katagoPlayer(Number(v)) : enginePlayer(k, Number(v)); };
const A = make(specA), B = make(specB);
let winsA = 0;
for (let gi = 0; gi < GAMES; gi++) {
  const black = gi % 2 === 0 ? A : B, white = gi % 2 === 0 ? B : A;
  const g = new Game(N, 7.5);
  await A.newGame(N); await B.newGame(N);
  while (!g.over && g.moves.length < N * N * 3) {
    const p = g.toPlay === BLACK ? black : white, q = g.toPlay === BLACK ? white : black;
    let mv = await p.genmove(g);
    if (mv !== PASS && !g.isLegal(mv)) { console.log('illegal from', p.name, toGtp(mv, N)); mv = PASS; }
    g.play(mv);
    await q.play(g, g.moves[g.moves.length - 1]);
  }
  const own = await judge.ownership(g);
  const s = g.score(deadFromOwnership(g.board, own));
  const winner = s.margin > 0 ? black : white;
  if (winner === A) winsA++;
  console.log(`game ${gi + 1}: black=${black.name} white=${white.name} moves=${g.moves.length} B+${s.margin.toFixed(1)} -> ${winner.name}`);
}
console.log(`${A.name} won ${winsA}/${GAMES} vs ${B.name}`);
A.close(); B.close();

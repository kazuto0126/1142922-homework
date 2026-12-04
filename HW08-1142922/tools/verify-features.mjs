// Compare our feature encoding + ONNX net against the official KataGo engine (kata-raw-nn).
// Usage: node tools/verify-features.mjs <katago.exe> <model.txt.gz> [positions=12]
// Env: PASSP (random pass probability, default 0.02), SHOW=<k> prints the diff map of position k.
// Known residuals: KataGo infers handicap when white passes early (komi shifts), rare ladder edge cases.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { Game, PASS, toGtp, BLACK } from '../js/go/board.js';
import { KataNet, evaluateGames } from '../js/ai/nn.js';

const [exe, model, countArg] = process.argv.slice(2);
const COUNT = Number(countArg || 12);

function gtpSession() {
  const p = spawn(exe, ['gtp', '-model', model, '-config', path.join(path.dirname(exe), 'default_gtp.cfg'),
    '-override-config', 'numSearchThreads=1,logToStderr=false,rules=chinese'], { stdio: ['pipe', 'pipe', 'ignore'] });
  let buf = '', waiters = [];
  p.stdout.on('data', (d) => {
    buf += d.toString().split(String.fromCharCode(13)).join('');
    let k;
    while ((k = buf.indexOf('\n\n')) >= 0) { const msg = buf.slice(0, k); buf = buf.slice(k + 2); waiters.shift()?.(msg); }
  });
  return {
    send: (cmd) => new Promise((res) => { waiters.push(res); p.stdin.write(cmd + '\n'); }),
    close: () => p.kill(),
  };
}

function randomGame(n, len, seed) {
  let s = seed;
  const r = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  const g = new Game(n, 7.5);
  for (let t = 0; t < len; t++) {
    const legal = g.legalMoves().filter((i) => {
      // avoid filling own single-point eyes
      const b = g.board; let own = 0, tot = 0;
      for (let k = 0; k < 4; k++) { const q = b.nbr[i * 4 + k]; if (q < 0) continue; tot++; if (b.stones[q] === g.toPlay) own++; }
      return own < tot;
    });
    if (!legal.length || r() < Number(process.env.PASSP ?? 0.02)) g.play(PASS); else g.play(legal[Math.floor(r() * legal.length)]);
    if (g.over) break;
  }
  return g;
}

function parseRaw(txt, A) {
  const lines = txt.split('\n').map((l) => l.trim());
  const get = (k) => Number(lines.find((l) => l.startsWith(k + ' ')).split(' ')[1]);
  const pi = lines.indexOf('policy');
  const pol = lines.slice(pi + 1).join(' ').split(/\s+/).filter((x) => x && !isNaN(Number(x)) || x === 'NAN').slice(0, A).map(Number);
  return { whiteWin: get('whiteWin'), whiteLead: get('whiteLead'), policy: pol, policyPass: get('policyPass') };
}

const net = await KataNet.create();
const run = (s, g, B, n) => net.runRaw(s, g, B, n);
const kata = gtpSession();
let worstP = 0, worstV = 0;
for (let k = 0; k < COUNT; k++) {
  const n = k % 2 ? 13 : 9, len = n === 9 ? 20 + 3 * k : 40 + 4 * k;
  const g = randomGame(n, len, 1000 + k * 77);
  if (g.over) continue;
  await kata.send(`boardsize ${n}`); await kata.send('clear_board'); await kata.send('komi 7.5');
  for (const m of g.moves) { const r = await kata.send(`play ${m.color === BLACK ? 'b' : 'w'} ${toGtp(m.move, n)}`); if (r.startsWith('?')) console.log('KATAGO REJECTED', toGtp(m.move, n), r); }
  const raw = parseRaw(await kata.send('kata-raw-nn 0'), n * n);
  const [ours] = await evaluateGames(run, [g], [0]);
  let dp = Math.abs(ours.policy[n * n] - raw.policyPass);
  for (let i = 0; i < n * n; i++) if (!isNaN(raw.policy[i])) dp = Math.max(dp, Math.abs(ours.policy[i] - raw.policy[i]));
  const ourWhite = g.toPlay === BLACK ? 1 - ours.winrate : ours.winrate;
  // KataGo's whiteWin excludes no-result; our winrate counts half of it — negligible
  const dv = Math.abs(ourWhite - raw.whiteWin);
  if (process.env.SHOW == k) {
    const ch = (i) => '.XO'[g.board.stones[i]];
    for (let y = 0; y < n; y++) { let row = ''; for (let x = 0; x < n; x++) { const i = y * n + x; const d = ours.policy[i] - (raw.policy[i] || 0); row += Math.abs(d) > 0.003 ? (d > 0 ? '+' : '-') : ch(i); row += ' '; } console.log(row); }
    console.log('MOVES', g.moves.map((m) => toGtp(m.move, n)).join(',')); console.log('last moves', g.moves.slice(-5).map((m) => toGtp(m.move, n)).join(' '), 'toPlay', g.toPlay);
  }
  worstP = Math.max(worstP, dp); worstV = Math.max(worstV, dv);
  console.log(`${n}x${n} moves=${g.moves.length} maxPolicyDiff=${dp.toFixed(5)} winDiff=${dv.toFixed(5)} kataWhite=${raw.whiteWin} oursWhite=${ourWhite.toFixed(5)} kataLead=${raw.whiteLead} oursLeadPla=${ours.lead.toFixed(2)}`);
}
kata.close();
console.log(`WORST policy ${worstP.toFixed(5)} value ${worstV.toFixed(5)}`);

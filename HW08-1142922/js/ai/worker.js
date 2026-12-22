// AI search worker. Owns the search tree; network inference runs in a pool of sub-workers
// (one WASM thread each), or in this worker if nested workers are unavailable, or falls back
// to the heuristic evaluator if the network cannot load.
import { Game } from '../go/board.js';
import { KataNet, MODEL_URL } from './nn.js';
import { NUM_SPATIAL, NUM_GLOBAL } from './features.js';
import { Engine } from './engine.js';

let engine = null, mode = 'loading', poolSize = 0;
let stopFlag = false, busy = null, initPromise = null;

function makePool(workers) {
  let nextId = 1;
  const pending = new Map();
  for (const w of workers) {
    w.onmessage = (e) => {
      const m = e.data, p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      if (m.type === 'error') p.reject(new Error(m.message)); else p.resolve(m);
    };
  }
  const call = (w, payload, transfer) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    w.postMessage({ ...payload, id }, transfer);
  });
  return async function run(spatial, glob, B, n) {
    const A = n * n, k = Math.min(workers.length, B), per = Math.ceil(B / k), jobs = [];
    for (let j = 0, start = 0; start < B; j++, start += per) {
      const cnt = Math.min(per, B - start);
      const s = spatial.slice(start * NUM_SPATIAL * A, (start + cnt) * NUM_SPATIAL * A);
      const g = glob.slice(start * NUM_GLOBAL, (start + cnt) * NUM_GLOBAL);
      jobs.push(call(workers[j], { type: 'run', spatial: s, glob: g, B: cnt, n }, [s.buffer, g.buffer]));
    }
    const parts = await Promise.all(jobs);
    const cat = (key, size) => { const out = new Float32Array(B * size); let o = 0; for (const p of parts) { out.set(p[key], o); o += p[key].length; } return out; };
    return { policy: cat('policy', A + 1), value: cat('value', 3), score: cat('score', 4), ownership: cat('ownership', A) };
  };
}

async function init(requested) {
  const want = Math.max(1, Math.min(4, requested || ((self.navigator?.hardwareConcurrency || 4) - 2)));
  try {
    const bytes = new Uint8Array(await (await fetch(MODEL_URL)).arrayBuffer());
    let run = null;
    if (typeof Worker !== 'undefined') {
      try {
        const workers = [];
        for (let i = 0; i < want; i++) workers.push(new Worker(new URL('./evalWorker.js', import.meta.url), { type: 'module' }));
        await Promise.all(workers.map((w) => new Promise((res, rej) => {
          w.onmessage = (e) => (e.data.type === 'ready' ? res() : rej(new Error(e.data.message)));
          w.onerror = (e) => rej(e);
          w.postMessage({ type: 'init', modelBytes: bytes.slice() });
        })));
        run = makePool(workers);
        poolSize = workers.length; mode = 'net';
      } catch { run = null; }
    }
    if (!run) {
      const net = await KataNet.create(bytes);
      run = (s, g, B, n) => net.runRaw(s, g, B, n);
      poolSize = 1; mode = 'net-inline';
    }
    engine = new Engine(run, { batch: Math.max(2, poolSize) });
  } catch (err) {
    engine = new Engine(null, { batch: 1 });
    mode = 'fallback'; poolSize = 0;
    self.postMessage({ type: 'warn', message: `network unavailable, using fallback: ${err.message || err}` });
  }
  self.postMessage({ type: 'ready', mode, workers: poolSize });
}

function rebuild(msg) {
  const g = new Game(msg.size, msg.komi);
  for (const m of msg.moves) g.play(m);
  return g;
}

async function stopCurrent() {
  stopFlag = true;
  if (busy) await busy.catch(() => {});
  stopFlag = false;
}

self.onmessage = async (e) => {
  const msg = e.data;
  if (msg.type === 'init') { initPromise = initPromise || init(msg.evalWorkers); return; }
  await initPromise;
  if (msg.type === 'stop') { await stopCurrent(); self.postMessage({ type: 'stopped' }); return; }
  if (msg.type === 'think' || msg.type === 'ponder' || msg.type === 'ownership') {
    await stopCurrent();
    const game = rebuild(msg);
    if (msg.type === 'ownership') {
      self.postMessage({ type: 'ownership', id: msg.id, ownership: await (msg.final ? engine.finalOwnership(game) : engine.ownership(game)) });
      return;
    }
    const thinking = msg.type === 'think';
    busy = engine.think(game, {
      timeMs: thinking ? msg.timeMs : 1e9,
      maxVisits: msg.maxVisits || (thinking ? 1e9 : 20000),
      minVisits: thinking ? (msg.minVisits || 0) : 0,
      batch: thinking ? undefined : Math.max(1, poolSize >> 1),   // 玩家在想的時候只用一半的 Worker
      earlyStop: thinking && !!msg.earlyStop,
      targetVisits: msg.targetVisits,
      friendlyPass: thinking && !!msg.friendlyPass,
      shouldStop: () => stopFlag,
      onProgress: (s) => self.postMessage({ type: 'progress', id: msg.id, pondering: !thinking, summary: s }),
    });
    const r = await busy;
    busy = null;
    if (thinking) self.postMessage({ type: 'move', id: msg.id, move: r.move, summary: r.summary, mode });
  }
};

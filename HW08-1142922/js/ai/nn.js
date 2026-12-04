// KataGo network evaluator on onnxruntime-web (WASM). Works in a browser worker and in Node.

import { fillFeatures, decodeOutputs, NUM_SPATIAL, NUM_GLOBAL } from './features.js';

const ORT_URL = new URL('../../vendor/onnxruntime/ort.wasm.min.mjs', import.meta.url);
export const MODEL_URL = new URL('../../assets/nn/kata_b10c128.onnx', import.meta.url);

let ortPromise = null;
async function loadOrt() {
  if (!ortPromise) ortPromise = import(ORT_URL.href).then((ort) => {
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = new URL('../../vendor/onnxruntime/', import.meta.url).href;
    return ort;
  });
  return ortPromise;
}

async function fetchBytes(url) {
  if (typeof process !== 'undefined' && process.versions?.node && url.protocol === 'file:') {
    const fs = await import('node:fs');
    return new Uint8Array(fs.readFileSync(url));
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`model fetch ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

/** Raw network: run already-encoded batches. */
export class KataNet {
  static async create(modelBytes = null) {
    const ort = await loadOrt();
    const bytes = modelBytes || await fetchBytes(MODEL_URL);
    const session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    const net = new KataNet(); net.ort = ort; net.session = session;
    return net;
  }

  /** spatial Float32Array(B*22*n*n), glob Float32Array(B*19) → raw output arrays. */
  async runRaw(spatial, glob, B, n) {
    const ort = this.ort;
    const out = await this.session.run({
      spatial: new ort.Tensor('float32', spatial, [B, NUM_SPATIAL, n, n]),
      global: new ort.Tensor('float32', glob, [B, NUM_GLOBAL]),
    });
    return { policy: out.policy.data, value: out.value.data, score: out.score.data, ownership: out.ownership.data };
  }
}

/** Encode positions, evaluate (local net or a remote runner), decode. */
export async function evaluateGames(run, games, syms) {
  const B = games.length, n = games[0].n, A = n * n;
  const spatial = new Float32Array(B * NUM_SPATIAL * A), glob = new Float32Array(B * NUM_GLOBAL);
  const perms = [], masks = [];
  for (let b = 0; b < B; b++) {
    perms.push(fillFeatures(games[b], spatial, b * NUM_SPATIAL * A, glob, b * NUM_GLOBAL, syms[b]));
    const mask = new Uint8Array(A);
    for (let i = 0; i < A; i++) mask[i] = games[b].isLegal(i) ? 1 : 0;
    masks.push(mask);
  }
  const raw = await run(spatial, glob, B, n);
  const res = [];
  for (let b = 0; b < B; b++) {
    res.push(decodeOutputs(games[b], perms[b], raw.policy, b * (A + 1), raw.value, b * 3, raw.score, b * 4, raw.ownership, b * A, masks[b]));
  }
  return res;
}

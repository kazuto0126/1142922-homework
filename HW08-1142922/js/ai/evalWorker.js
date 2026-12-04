// Network runner sub-worker: receives encoded batches, returns raw outputs.
import { KataNet } from './nn.js';

let netPromise = null;

self.onmessage = async (e) => {
  const msg = e.data;
  try {
    if (msg.type === 'init') {
      netPromise = netPromise || KataNet.create(msg.modelBytes || null);
      await netPromise;
      self.postMessage({ type: 'ready' });
      return;
    }
    if (msg.type === 'run') {
      const net = await netPromise;
      const r = await net.runRaw(msg.spatial, msg.glob, msg.B, msg.n);
      const out = {
        type: 'result', id: msg.id,
        policy: Float32Array.from(r.policy), value: Float32Array.from(r.value),
        score: Float32Array.from(r.score), ownership: Float32Array.from(r.ownership),
      };
      self.postMessage(out, [out.policy.buffer, out.value.buffer, out.score.buffer, out.ownership.buffer]);
    }
  } catch (err) {
    self.postMessage({ type: 'error', id: msg.id, message: String(err && err.message || err) });
  }
};

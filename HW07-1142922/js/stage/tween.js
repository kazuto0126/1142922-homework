// 簡單的補間動畫：每一幀由 updateTweens(now) 推進，回傳 Promise 方便用 await 串演出。
const active = new Set();
let speed = 1; // 開發頁可以調慢觀察

export const ease = {
  linear: t => t,
  inCubic: t => t * t * t,
  outCubic: t => 1 - (1 - t) ** 3,
  inOutCubic: t => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  outBack: t => { const c = 1.70158; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; },
  outQuad: t => 1 - (1 - t) * (1 - t),
};

let clock = 0;
export function tween(ms, fn, { delay = 0, ease: e = ease.linear } = {}) {
  return new Promise(resolve => active.add({ start: clock + delay, ms: Math.max(1, ms), fn, e, resolve }));
}
export const wait = ms => tween(ms, () => {});

export function updateTweens(dtMs) {
  clock += dtMs * speed;
  for (const tw of active) {
    if (clock < tw.start) continue;
    const raw = Math.min(1, (clock - tw.start) / tw.ms);
    tw.fn(tw.e(raw), raw);
    if (raw >= 1) { active.delete(tw); tw.resolve(); }
  }
}
export const setTweenSpeed = s => { speed = s; };
export const tweenCount = () => active.size;

// 演出佇列：每一手的演出依序播完才換下一個；busy 時棋盤不接受點擊。
export function createSequencer() {
  let tail = Promise.resolve();
  let pending = 0;
  return {
    get busy() { return pending > 0; },
    run(fn) {
      pending++;
      const job = tail.then(() => fn()).finally(() => { pending--; });
      tail = job.catch(() => {});
      return job;
    },
  };
}

// 翻面順序：依照和落點的距離（切比雪夫距離）分組，由近到遠，做出骨牌式的翻面。
export function flipWaves(idx, flips) {
  const r0 = idx >> 3, c0 = idx & 7;
  const groups = new Map();
  for (const f of flips) {
    const d = Math.max(Math.abs((f >> 3) - r0), Math.abs((f & 7) - c0));
    if (!groups.has(d)) groups.set(d, []);
    groups.get(d).push(f);
  }
  return [...groups.keys()].sort((a, b) => a - b).map(d => groups.get(d).sort((a, b) => a - b));
}

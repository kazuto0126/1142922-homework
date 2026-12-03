// 掃描 js/main.js 的整個 import 圖（含 three 與 addons），把每個模組寫成 <link rel="modulepreload"> 放進 index.html。
// 沒有這些標籤時，瀏覽器要一層一層讀到 import 才知道下一個檔案，60 個模組在 GitHub Pages 上會排成好幾輪往返。
// 用法：node tools/modulepreload.mjs（改了 import 之後重跑；tests/modulepreload.test.js 會檢查有沒有漏）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IMPORTS = { three: 'vendor/three/three.module.min.js', 'three/addons/': 'vendor/three/addons/' };

function resolve(spec, fromFile) {
  if (spec === 'three') return IMPORTS.three;
  if (spec.startsWith('three/addons/')) return IMPORTS['three/addons/'] + spec.slice('three/addons/'.length);
  if (spec.startsWith('.')) return path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), spec));
  return null; // 其他（例如 Worker 自己載入的）不處理
}

/** 從入口出發，回傳所有會被靜態 import 的模組（相對 ROOT 的路徑） */
export function moduleGraph(entry = 'js/main.js') {
  const seen = new Set(), stack = [entry];
  const re = /\b(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]/g;
  while (stack.length) {
    const f = stack.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of src.matchAll(re)) {
      const r = resolve(m[1] || m[2], f);
      if (r && !seen.has(r)) stack.push(r);
    }
  }
  return [...seen].sort();
}

const START = '<!-- modulepreload:start -->', END = '<!-- modulepreload:end -->';
export function preloadBlock(mods) {
  return [START, ...mods.map(m => `  <link rel="modulepreload" href="${m}">`), `  ${END}`].join('\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const file = path.join(ROOT, 'index.html');
  let html = fs.readFileSync(file, 'utf8');
  const block = preloadBlock(moduleGraph());
  if (html.includes(START)) html = html.replace(new RegExp(`${START}[\\s\\S]*?${END}`), block.trimStart());
  else html = html.replace('</head>', `  ${block}\n</head>`);
  fs.writeFileSync(file, html);
  console.log(`寫入 ${moduleGraph().length} 個 modulepreload`);
}

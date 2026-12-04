// 掃描 assets/audio/ 下的 .mp3，寫出 assets/audio/manifest.json。
// 用法：node tools/audio-manifest.mjs
// 檔名（不含副檔名、用 / 分隔）就是程式裡的名稱，例如 sfx/place_chidori、voice/battle_start、bgm/silhouette_inst。
// 原有的 loops（循環區段，秒）會保留：{ "bgm/silhouette_inst": { "start": 12.3, "end": 98.7 } }
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../assets/audio/', import.meta.url));
const out = join(root, 'manifest.json');
let loops = {};
try { loops = JSON.parse(readFileSync(out, 'utf8')).loops || {}; } catch { /* 第一次 */ }

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : f.toLowerCase().endsWith('.mp3') ? [p] : [];
  });
}
const files = walk(root).map((p) => relative(root, p).split(sep).join('/').replace(/\.mp3$/i, '')).sort();
writeFileSync(out, JSON.stringify({ files, loops }, null, 2) + '\n');
console.log(`${files.length} 個音檔 → assets/audio/manifest.json`);
for (const f of files) console.log('  ' + f);

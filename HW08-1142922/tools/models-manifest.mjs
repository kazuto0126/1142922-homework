// 掃描 assets/models/*.glb，產生 models.json（遊戲只會載入列在裡面的模型，避免 404）。
// 用法：node tools/models-manifest.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'models');
fs.mkdirSync(dir, { recursive: true });
const ids = fs.readdirSync(dir).filter(f => f.endsWith('.glb')).map(f => f.slice(0, -4)).sort();
fs.writeFileSync(path.join(dir, 'models.json'), JSON.stringify(ids, null, 2) + '\n');
console.log(`models.json：${ids.length ? ids.join(', ') : '（目前沒有模型，全部使用程序化替代品）'}`);

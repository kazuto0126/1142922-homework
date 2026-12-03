import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { moduleGraph } from '../tools/modulepreload.mjs';

test('index.html 預先載入了 import 圖裡的每一個模組（改了 import 要重跑 tools/modulepreload.mjs）', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const listed = new Set([...html.matchAll(/rel="modulepreload" href="([^"]+)"/g)].map(m => m[1]));
  const missing = moduleGraph().filter(m => !listed.has(m));
  assert.deepEqual(missing, []);
  assert.ok(listed.size > 30);
});

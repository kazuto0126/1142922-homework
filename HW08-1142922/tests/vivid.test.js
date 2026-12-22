import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { vivid, agx, EXPOSURE } from '../js/core/vivid.js';

const rgb = (hex) => [16, 8, 0].map((s) => ((hex >> s) & 255) / 255);
const near = (a, b, tol) => a.every((v, i) => Math.abs(v - b[i]) <= tol);

test('vivid() 指定的顏色，經過 AgX 之後真的就是那個顏色', () => {
  for (const hex of [0x10c26e, 0x064e36, 0xf6b11f, 0x7a2bff, 0xff7a1a, 0x2f9bff, 0xff3355, 0x808080, 0xf2fff6, 0x101010]) {
    const got = agx(vivid(hex));
    assert.ok(near(got, rgb(hex), 0.012), `${hex.toString(16)} → ${got.map((v) => Math.round(v * 255))}`);
  }
});

test('鮮豔的顏色需要負的分量；灰色三個分量都是正的而且差不多', () => {
  assert.ok(Math.min(...vivid(0x10c26e)) < 0);
  const g = vivid(0x808080);
  assert.ok(Math.min(...g) > 0 && Math.max(...g) / Math.min(...g) < 1.2);
});

test('同樣是綠光：vivid 出來的比直接給線性數值鮮豔很多', () => {
  const sat = (c) => (Math.max(...c) - Math.min(...c)) / Math.max(...c);
  assert.ok(sat(agx(vivid(0x10c26e))) > sat(agx([0, 0.46, 0.2])) + 0.3);
});

test('boost 越大越亮；所有輸出都是有限數值', () => {
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  assert.ok(lum(agx(vivid(0x10c26e, 3))) > lum(agx(vivid(0x10c26e))));
  for (const hex of [0x000000, 0xffffff, 0x00ff00, 0xff0000, 0x0000ff, 0xffff00]) for (const v of vivid(hex)) assert.ok(Number.isFinite(v));
});

test('曝光只有一個來源：scene.js 用的就是 EXPOSURE', () => {
  const src = readFileSync(new URL('../js/stage/scene.js', import.meta.url), 'utf8');
  assert.match(src, /toneMappingExposure = EXPOSURE/);
  assert.ok(EXPOSURE > 0.8 && EXPOSURE < 1.6);
});

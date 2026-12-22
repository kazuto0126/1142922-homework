// 指定「螢幕上要看到什麼顏色」，反推該餵給 HDR 管線的線性數值。
//
// 最後成像用的 AgX 色調映射會把通道互相混合：直接給鮮豔的光（例如純綠）出來會是灰灰的粉綠。
// 反過來解就知道該給多少：越鮮豔的顏色，另外兩個通道要給「負值」去抵銷混合（畫面緩衝是半精度浮點，存得下）。
// 特效的顏色一律用 vivid(0x……) 指定，不要手調線性數值；曝光改了也只要改 EXPOSURE 一個地方。
// 純數值、不碰 three.js，可以在 node 測試。公式和常數照 three.js r170 的 AgXToneMapping。

/** 色調映射的曝光（stage/scene.js 的 toneMappingExposure 用同一個值） */
export const EXPOSURE = 1.12;

// 3×3 矩陣一律「列優先」
const mul = (m, v) => [0, 1, 2].map((r) => m[r][0] * v[0] + m[r][1] * v[1] + m[r][2] * v[2]);
function inverse(m) {
  const [[a, b, c], [d, e, f], [g, h, i]] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C;
  return [[A, c * h - b * i, b * f - c * e], [B, a * i - c * g, c * d - a * f], [C, b * g - a * h, a * e - b * d]].map((r) => r.map((v) => v / det));
}
const TO_2020 = [[0.6274, 0.3293, 0.0433], [0.0691, 0.9195, 0.0113], [0.0164, 0.0880, 0.8956]];
const TO_SRGB = [[1.6605, -0.5876, -0.0728], [-0.1246, 1.1329, -0.0083], [-0.0182, -0.1006, 1.1187]];
const INSET = [[0.856627153315983, 0.0951212405381588, 0.0482516061458583], [0.137318972929847, 0.761241990602591, 0.101439036467562], [0.11189821299995, 0.0767994186031903, 0.811302368396859]];
const OUTSET = [[1.1271005818144368, -0.11060664309660323, -0.016493938717834573], [-0.1413297634984383, 1.157823702216272, -0.016493938717834257], [-0.14132976349843826, -0.11060664309660294, 1.2519364065950405]];
const MIN_EV = -12.47393, MAX_EV = 4.026069;
const curve = (x) => { const x2 = x * x, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232; };
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** 正向：線性 HDR → 螢幕上的 sRGB（0..1）。只給測試和工具用，畫面上是 GPU 在算 */
export function agx(rgb, exposure = EXPOSURE) {
  const v = mul(INSET, mul(TO_2020, rgb.map((c) => c * exposure)));
  const d = mul(OUTSET, v.map((c) => curve(clamp01((Math.log2(Math.max(c, 1e-10)) - MIN_EV) / (MAX_EV - MIN_EV)))));
  return mul(TO_SRGB, d.map((c) => Math.max(0, c) ** 2.2)).map((c) => toSrgb(clamp01(c)));
}

/**
 * 反向：要在螢幕上看到 hex 這個顏色，線性 HDR 該是多少。回傳 [r, g, b]（可能有負值）。
 * boost：再乘上幾倍（大於 1 會往白偏並帶出光暈，給光的核心用）。
 */
export function vivid(hex, boost = 1, exposure = EXPOSURE) {
  const srgb = [16, 8, 0].map((s) => toLinear(((hex >> s) & 255) / 255));
  const d = mul(inverse(OUTSET), mul(inverse(TO_SRGB), srgb).map((c) => Math.max(0, c) ** (1 / 2.2)));
  const v = d.map((y) => {   // 曲線是單調的：二分法解回去
    let lo = 0, hi = 1;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (curve(m) < y) lo = m; else hi = m; }
    return 2 ** (lo * (MAX_EV - MIN_EV) + MIN_EV);
  });
  return mul(inverse(TO_2020), mul(inverse(INSET), v)).map((c) => (c / exposure) * boost);
}

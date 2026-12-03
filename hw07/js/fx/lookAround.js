// 開始對戰時的環顧運鏡：從標題鏡頭拉高拉遠，繞場地一整圈（火山、海、天柱都會經過），最後落在對局預設視角。
export const LOOK_AROUND_MS = 6200;

const lerp = (a, b, k) => a + (b - a) * k;
const inOutSine = k => 0.5 - 0.5 * Math.cos(Math.PI * k);

/** k：0～1；start／home：{ pos:[x,y,z], target:[x,y,z] }。回傳這一刻的 { pos, target }。 */
export function lookAroundPose(k, start, home) {
  const [sx, sy, sz] = start.pos, [hx, hy, hz] = home.pos;
  const a0 = Math.atan2(sx, sz), ah = Math.atan2(hx, hz);
  let d = ah - a0; while (d <= -Math.PI) d += 2 * Math.PI; while (d > Math.PI) d -= 2 * Math.PI;
  const sweep = 2 * Math.PI + d;                       // 多繞一整圈再對到終點方位
  const e = inOutSine(k), bulge = Math.sin(Math.PI * k);
  const a = a0 + sweep * e;
  const r = lerp(Math.hypot(sx, sz), Math.hypot(hx, hz), e) + 10 * bulge;  // 中途拉遠，背景才看得全
  const y = lerp(sy, hy, e) + 2 * bulge;
  const t = start.target.map((v, i) => lerp(v, home.target[i], e));
  t[1] += 2.6 * bulge;                                 // 中途視線抬高一點，地平線入鏡
  return { pos: [Math.sin(a) * r, y, Math.cos(a) * r], target: t };
}

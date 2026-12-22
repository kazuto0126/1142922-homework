// 氣：一塊棋和它的氣畫成同一個圖形——沿著整塊棋描一圈輪廓，從輪廓伸出小臂連到每一口氣，氣點上浮著一顆玉珠。
//   顏色就是安危：三口以上＝翡翠綠、剩兩口＝琥珀、最後一口＝緋紅。全部有深色描邊，在玉石、紫琺瑯、橘琺瑯上都看得清楚。
//   光從指定的那顆子沿著整塊棋往外跑，跑到哪裡，哪裡的氣就冒出來（節拍和 chakraLinks 的光一致）。
import * as THREE from 'three';
import { BOARD_Y } from '../stage/board.js';
import { fieldTexture } from '../stage/textures.js';
import { vivid } from '../core/vivid.js';
import { safety } from '../go/links.js';
import { STEP } from './chakraLinks.js';

const MAX = 64;
const tone = (hex, k = 1) => new THREE.Color().setRGB(...vivid(hex, k), THREE.LinearSRGBColorSpace);
/** 安危三色：body 主色、deep 描邊與暗部、hot 亮部、css 漆牌上的字 */
export const SAFETY = {
  safe: { body: tone(0x0fb873), deep: tone(0x033a28), hot: tone(0x7df2b8), css: 0x14b06c },
  warn: { body: tone(0xf2a516), deep: tone(0x4a2300), hot: tone(0xffe08a), css: 0xe09612 },
  danger: { body: tone(0xf02038), deep: tone(0x47000c), hot: tone(0xff9a9a), css: 0xe02238 },
};

const FIELD_FRAG = `uniform sampler2D uField; uniform float uN, uTime, uAge, uOut; uniform vec3 uBody, uDeep, uHot; varying vec2 vG;
  vec2 at(vec2 c){ return any(lessThan(c, vec2(-0.5))) || any(greaterThan(c, vec2(uN - 0.5))) ? vec2(0.0) : texelFetch(uField, ivec2(c), 0).rg; }
  float grown(float s, float d){ return s < 0.5 ? 0.0 : smoothstep(0.0, 1.0, (uAge - (s - 1.0) * ${STEP.toFixed(3)} - d) / 0.2); }   // 貼圖存「步數＋1」，0＝不是
  /** 從棋串伸到氣點的小臂：d 離中線多遠、s 沿線 0（棋子）→1（氣點）。x＝本體、y＝含描邊、z＝流光 */
  vec3 arm(float d, float s, vec2 P, vec2 Q, float aa){
    float on = 0.0;
    if (P.x > 0.5 && Q.y > 0.5) on = grown(Q.y, 0.0); else if (Q.x > 0.5 && P.y > 0.5) { on = grown(P.y, 0.0); s = 1.0 - s; } else return vec3(0.0);
    float reach = step(0.42, s) * (1.0 - smoothstep(0.42 + 0.58 * on - 0.04, 0.42 + 0.58 * on, s)), w = mix(0.062, 0.03, smoothstep(0.45, 0.85, s));
    float flow = smoothstep(0.55, 1.0, sin((s * 2.0 - uTime * 1.7) * 6.2832));
    return vec3((1.0 - smoothstep(w - aa, w + aa, d)) * reach, (1.0 - smoothstep(w + 0.028 - aa, w + 0.028 + aa, d)) * reach, flow);
  }
  void main(){
    vec2 i = floor(vG), fr = vG - i, f = smoothstep(0.1, 0.9, fr);
    vec2 a = at(i), b = at(i + vec2(1, 0)), c = at(i + vec2(0, 1)), d = at(i + vec2(1, 1));
    float cov = dot(vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y), vec4(grown(a.x, 0.0), grown(b.x, 0.0), grown(c.x, 0.0), grown(d.x, 0.0)));
    float aa = fwidth(cov) + 1e-4, e = abs(cov - 0.5), px = fwidth(vG.x) + 1e-4;
    float body = 1.0 - smoothstep(0.045, 0.045 + aa, e), edge = 1.0 - smoothstep(0.085, 0.085 + aa, e), halo = smoothstep(0.5, 0.54, cov) * (1.0 - smoothstep(0.54, 0.95, cov));   // halo：從輪廓往內暈開的光
    vec3 A = arm(fr.y, fr.x, a, b, px); A = max(A, arm(1.0 - fr.y, fr.x, c, d, px)); A = max(A, arm(fr.x, fr.y, a, c, px)); A = max(A, arm(1.0 - fr.x, fr.y, b, d, px));
    body = max(body, A.x); edge = max(edge, A.y);
    // 氣點底座：一圈環＋一圈往外擴散的波
    vec2 k = floor(vG + 0.5); float lib = grown(at(k).y, 0.08), r = length(vG - k), ph = fract(uTime * 0.85 + dot(k, vec2(0.13, 0.21)));
    float base = 1.0 - smoothstep(0.03, 0.03 + px, abs(r - 0.27 * lib)), wave = (1.0 - smoothstep(0.02, 0.02 + px, abs(r - mix(0.27, 0.49, ph)))) * (1.0 - ph), pad = 1.0 - smoothstep(0.27 * lib - px, 0.27 * lib + px, r);
    body = max(body, max(base, wave * 0.9) * lib); edge = max(edge, pad * lib * 0.85);
    // 光沿著輪廓繞圈跑
    float run = pow(0.5 + 0.5 * sin((vG.x + vG.y) * 2.2 - uTime * 5.0), 6.0);
    vec3 col = mix(uDeep, mix(uBody, uHot, max(run * 0.75, A.z * A.x)), body);
    float al = max(max(edge * 0.9, body), halo * 0.42);
    if (edge < 0.01 && body < 0.01) col = uBody;
    al *= uOut; if (al < 0.004) discard;
    gl_FragColor = vec4(col * al, al);
  }`;

const BEAD_VERT = `attribute vec3 aPos; attribute float aStep; uniform float uTime, uAge, uOut, uCell; varying vec2 vP; varying float vPop;
  void main(){
    float k = clamp((uAge - aStep * ${STEP.toFixed(3)} - 0.1) / 0.32, 0.0, 1.0), b = k - 1.0; vPop = k;
    float s = uCell * 0.27 * (1.0 + 2.9 * b * b * b + 1.9 * b * b) * uOut * (1.0 + 0.05 * sin(uTime * 4.0 + aStep));
    vec4 mv = viewMatrix * vec4(aPos + vec3(0.0, uCell * (0.21 + 0.035 * sin(uTime * 2.6 + aPos.x * 3.0 + aPos.z * 2.0)), 0.0), 1.0);
    mv.xy += position.xy * s; vP = position.xy;
    gl_Position = projectionMatrix * mv; }`;
const BEAD_FRAG = `uniform float uOut; uniform vec3 uBody, uDeep, uHot, uGold; varying vec2 vP; varying float vPop;
  void main(){
    float r = length(vP), aa = fwidth(r) + 1e-4, ball = 1.0 - smoothstep(0.8 - aa, 0.8, r);
    vec2 q = vP / 0.72; float nz = sqrt(max(0.0, 1.0 - dot(q, q)));
    vec3 col = mix(uDeep, uBody, smoothstep(-0.75, 0.35, q.y * 0.6 + nz * 0.55));                          // 上亮下暗的球
    col = mix(col, uHot, smoothstep(0.35, 1.0, nz) * 0.35 + pow(max(0.0, 1.0 - length(q - vec2(0.15, -0.55)) * 1.3), 2.0) * 0.85);   // 光從另一側透出來：玉的質感
    col = mix(col, vec3(1.9, 2.0, 1.9), 1.0 - smoothstep(0.1, 0.2, length((q - vec2(-0.28, 0.42)) * vec2(1.0, 1.4))));              // 高光
    col = mix(col, vec3(2.0), (1.0 - vPop) * 0.8);
    col = mix(col, uDeep, smoothstep(0.7, 0.75, r));                                                         // 深色描邊
    // 金環：前半圈繞過珠子前面，後半圈被珠子擋住
    vec2 o = mat2(0.966, -0.259, 0.259, 0.966) * vP; float e = abs(length(o * vec2(1.0, 2.9)) - 0.9), ae = fwidth(length(o * vec2(1.0, 2.9))) + 1e-4, front = max(step(o.y, 0.0), 1.0 - ball);
    float ring = (1.0 - smoothstep(0.075, 0.075 + ae, e)) * front, line = (1.0 - smoothstep(0.15, 0.15 + ae, e)) * front;
    col = mix(col, uDeep, line); col = mix(col, uGold * (0.75 + 0.7 * smoothstep(-0.4, 0.9, o.x)), ring);
    float a = max(ball, max(line * 0.85, ring)); if (a < 0.004) discard;
    gl_FragColor = vec4(col * a, a); }`;

export function createBreath({ stage, board }) {
  const group = new THREE.Group(); stage.scene.add(group);
  const U = { uTime: { value: 0 }, uAge: { value: 0 }, uOut: { value: 0 }, uN: { value: 9 }, uCell: { value: 1 }, uField: { value: null }, uBody: { value: SAFETY.safe.body }, uDeep: { value: SAFETY.safe.deep }, uHot: { value: SAFETY.safe.hot }, uGold: { value: tone(0xf0b040) } };
  const opts = { uniforms: U, transparent: true, premultipliedAlpha: true, depthWrite: false, toneMapped: false };
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ ...opts, fragmentShader: FIELD_FRAG,
    vertexShader: 'uniform float uN, uCell; varying vec2 vG; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vG = wp.xz / uCell + (uN - 1.0) * 0.5; gl_Position = projectionMatrix * viewMatrix * wp; }' }));
  plane.position.y = BOARD_Y + 0.009; plane.renderOrder = 3;
  const quad = new THREE.PlaneGeometry(2, 2), geo = new THREE.InstancedBufferGeometry(); geo.index = quad.index; geo.setAttribute('position', quad.attributes.position);
  const aPos = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3), aStep = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
  geo.setAttribute('aPos', aPos); geo.setAttribute('aStep', aStep); geo.instanceCount = 0;
  const beads = new THREE.Mesh(geo, new THREE.ShaderMaterial({ ...opts, vertexShader: BEAD_VERT, fragmentShader: BEAD_FRAG }));
  beads.renderOrder = 7;
  for (const m of [plane, beads]) { m.frustumCulled = false; m.visible = false; group.add(m); }

  let key = '', hold = false, left = 0, on = false;
  stage.onFrame((dt, t) => {
    if (!on) return;
    U.uTime.value = t; U.uAge.value += dt; left -= dt;
    const want = hold || left > 0 ? 1 : 0;
    U.uOut.value = Math.max(0, Math.min(1, U.uOut.value + (want ? dt * 12 : -dt * 3.4)));
    if (!want && U.uOut.value <= 0) { on = plane.visible = beads.visible = false; key = ''; }
  });

  return {
    group,
    /** 顯示一塊棋的氣。steps＝chainSteps() 的結果；ms＝顯示多久，hold＝一直顯示到 hide()；delay 秒後開始 */
    show({ chain, libs }, { ms = 1800, hold: h = false, delay = 0 } = {}) {
      const k = `${chain.map((c) => c.i).sort((p, q) => p - q)}|${libs.map((l) => l.i).sort((p, q) => p - q)}`;
      hold = h; left = Math.max(h ? 0 : ms / 1000 + delay, 0);
      if (on && k === key) return;   // 同一塊棋：只延長，不重播
      key = k; on = plane.visible = beads.visible = true;
      const n = board.n, tint = SAFETY[safety(libs.length)];
      if (!U.uField.value || U.uN.value !== n) { U.uField.value?.dispose(); U.uField.value = fieldTexture(n); U.uN.value = n; }
      const d = U.uField.value.image.data; d.fill(0);
      for (const { i, step } of chain) d[i * 2] = step + 1;
      for (const { i, step } of libs) d[i * 2 + 1] = step + 1;
      U.uField.value.needsUpdate = true;
      libs.slice(0, MAX).forEach(({ i, step }, m) => { const p = board.pos(i, BOARD_Y); aPos.setXYZ(m, p.x, p.y, p.z); aStep.setX(m, step); });
      geo.instanceCount = Math.min(MAX, libs.length); aPos.needsUpdate = aStep.needsUpdate = true;
      U.uCell.value = board.cell; plane.scale.set(board.half * 2, 1, board.half * 2);
      U.uBody.value = tint.body; U.uDeep.value = tint.deep; U.uHot.value = tint.hot;
      U.uAge.value = -delay; U.uOut.value = 1;
    },
    /** 收掉「滑鼠停留」的顯示；force＝連落子後的提示一起收 */
    hide(force = false) { if (hold || force) { hold = false; left = 0; } },
    get holding() { return hold; },
  };
}

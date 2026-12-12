// 旋轉封印法陣：取代石台上原本的符文圈。
//  - 兩層反向旋轉的環（外環刻原創符紋、內環是刻度與幾何紋），中間一個八角星紋
//  - 顏色依形勢分配：玩家（紫）從左側、電腦（橘）從右側往中間染，佔上風的一方染得多；交界有一道亮縫
//  - 優勢越大轉得越快；提子、形勢逆轉時整圈亮一下
import * as THREE from 'three';

const FRAG = `uniform float uTime, uRotA, uRotB, uWin, uFlash, uNight;
  varying vec2 vUv;
  float h1(float x){ return fract(sin(x * 91.7) * 43758.5453); }
  float ring(float r, float c, float w){ return smoothstep(w, 0.0, abs(r - c)); }
  // 原創符紋：每一格由幾條隨機的直線、短弧、點組成（不是任何既有文字）
  float glyph(vec2 p, float id){
    float g = 0.0;
    for (int k = 0; k < 4; k++) {
      float fk = float(k), s = h1(id * 7.0 + fk * 3.1);
      if (s < 0.33) g += smoothstep(0.06, 0.0, abs(p.x - (h1(id + fk) - 0.5) * 0.7)) * step(abs(p.y), 0.42);   // 直筆
      else if (s < 0.66) g += smoothstep(0.06, 0.0, abs(p.y - (h1(id - fk) - 0.5) * 0.7)) * step(abs(p.x), 0.38); // 橫筆
      else g += smoothstep(0.07, 0.0, abs(length(p - vec2(h1(id + fk * 5.0) - 0.5, 0.0) * 0.6) - 0.22));        // 弧
    }
    return clamp(g, 0.0, 1.0);
  }
  void main(){
    vec2 q = (vUv - 0.5) * 2.0;           // -1..1，半徑 1 = 6.8 m
    float r = length(q), a = atan(q.y, q.x);
    if (r > 1.0) discard;
    // ---- 外環：符紋帶（逆時針轉）
    float aA = a + uRotA;
    float N = 28.0, cell = (aA / 6.28318 + 0.5) * N, id = floor(cell);
    vec2 gp = vec2((fract(cell) - 0.5) * 1.15, (r - 0.885) / 0.075);
    float glyphs = glyph(gp, mod(id, N)) * step(0.81, r) * step(r, 0.96);
    float outer = ring(r, 0.985, 0.006) + ring(r, 0.965, 0.004) + ring(r, 0.80, 0.005);
    // ---- 內環：刻度（順時針轉）
    float aB = a - uRotB;
    float tick = smoothstep(0.38, 0.46, abs(fract(aB / 6.28318 * 72.0) - 0.5)) * step(0.71, r) * step(r, 0.77);
    float tickL = smoothstep(0.47, 0.49, abs(fract(aB / 6.28318 * 8.0) - 0.5)) * step(0.62, r) * step(r, 0.78);
    float inner = ring(r, 0.78, 0.004) + ring(r, 0.70, 0.003) + ring(r, 0.62, 0.005);
    // ---- 八角星紋：兩個交錯的正方形（跟著內環轉）
    float star = 0.0;
    for (int k = 0; k < 2; k++) {
      float ang = aB * -0.5 + float(k) * 0.7854;
      vec2 p = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * q;
      float sq = max(abs(p.x), abs(p.y));
      star += smoothstep(0.006, 0.0, abs(sq - 0.6 * 0.7071 * 1.414 * 0.5 - 0.12));
    }
    star *= step(r, 0.62);
    float lines = clamp(glyphs * 0.9 + outer + inner * 0.8 + tick * 0.7 + tickL + star * 0.7, 0.0, 1.5);
    // ---- 顏色：左邊紫、右邊橘，交界位置由勝率決定，交界帶一道白亮縫
    float u = 0.5 - 0.5 * cos(a);                // 右 0 → 左 1
    float edge = 1.0 - uWin;                     // 黑方勝率越高，紫色越往右推
    float wob = sin(a * 9.0 + uTime * 1.5) * 0.015;
    float side = smoothstep(edge - 0.03, edge + 0.03, u + wob);
    vec3 purple = vec3(0.42, 0.1, 1.0), orange = vec3(1.0, 0.36, 0.02);
    vec3 col = mix(orange, purple, side);
    float seam = smoothstep(0.045, 0.0, abs(u + wob - edge)) * step(0.6, r);
    float breathe = 0.8 + 0.2 * sin(uTime * 1.8 - r * 6.0);
    float k = (0.55 + 0.45 * uNight) * breathe + uFlash * 1.4;
    vec3 c = col * lines * k + vec3(1.0, 0.92, 0.85) * seam * (0.8 + uFlash) * lines;
    // 地面淡淡的陣營色光暈（讓整個法陣像在發光，不只是線）
    c += col * smoothstep(1.0, 0.55, r) * 0.05 * (1.0 + uFlash * 3.0);
    gl_FragColor = vec4(c, 1.0);
  }`;

export function createSealArray({ stage, valley }) {
  const runes = valley.platform.userData.runes;
  if (runes) runes.visible = false;           // 舊的符文圈退場
  const mat = new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: FRAG,
    uniforms: { uTime: { value: 0 }, uRotA: { value: 0 }, uRotB: { value: 0 }, uWin: { value: 0.5 }, uFlash: { value: 0 }, uNight: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(13.6, 13.6).rotateX(-Math.PI / 2), mat);
  mesh.position.copy(valley.platform.position); mesh.position.y += -0.025;
  mesh.renderOrder = 0;
  stage.scene.add(mesh);
  let win = 0.5, winTarget = 0.5, flash = 0;
  stage.onFrame((dt, t, storm, w) => {
    win += (winTarget - win) * Math.min(1, dt * 1.2);
    flash = Math.max(0, flash - dt * 1.2);
    const adv = Math.abs(win - 0.5) * 2;      // 0..1
    const u = mat.uniforms;
    u.uTime.value = t; u.uWin.value = win; u.uFlash.value = flash; u.uNight.value = w?.night ?? 0;
    u.uRotA.value += dt * (0.05 + adv * 0.3 + flash * 0.8);
    u.uRotB.value += dt * (0.08 + adv * 0.45 + flash * 1.2);
  });
  return {
    mesh,
    /** 黑方（玩家）勝率 0..1 */
    setWin(p) { winTarget = Math.max(0.05, Math.min(0.95, p)); },
    flash(k = 1) { flash = Math.max(flash, k); },
    reset() { winTarget = 0.5; },
  };
}

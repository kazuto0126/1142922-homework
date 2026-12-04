// 粒子與衝擊波：一個共用的粒子池（加法混色的發光點），加上會擴散的環。
import * as THREE from 'three';
import { RED } from '../core/rules.js';

const MAX = 2400;
let scale = 1; // 畫質倍率
export const setParticleScale = s => { scale = s; };

const COLORS = {
  lava: [new THREE.Color(0xff6a10), new THREE.Color(0xffc040), new THREE.Color(0xff3a08)],
  rock: [new THREE.Color(0x5a2a18), new THREE.Color(0x3a1a10)],
  water: [new THREE.Color(0x40d8ff), new THREE.Color(0xbff4ff), new THREE.Color(0x1a8cff)],
  gold: [new THREE.Color(0xffe08a), new THREE.Color(0xffb030)],
  smoke: [new THREE.Color(0x4a3a34), new THREE.Color(0x6a4a3a), new THREE.Color(0x3a2a24)],
  mud: [new THREE.Color(0x8a5a2a), new THREE.Color(0x3a8ac8), new THREE.Color(0x5a4020)],
  rainbow: [0xff6a8a, 0xffd36a, 0x8aff8a, 0x6ad8ff, 0xb08aff].map(c => new THREE.Color(c)),
};

export function createParticles(scene) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(MAX * 3), col = new Float32Array(MAX * 3), size = new Float32Array(MAX), alpha = new Float32Array(MAX);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { uScale: { value: 300 } },
    vertexShader: `
      attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA;
      uniform float uScale;
      void main(){ vC = color; vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0);
        gl_PointSize = size * uScale / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `
      varying vec3 vC; varying float vA;
      void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d); if (r > 0.5) discard;
        float a = smoothstep(0.5, 0.0, r); gl_FragColor = vec4(vC * (1.0 + a), a * vA); }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);

  // 每顆粒子的狀態
  const vel = new Float32Array(MAX * 3), life = new Float32Array(MAX), maxLife = new Float32Array(MAX), grav = new Float32Array(MAX), drag = new Float32Array(MAX), size0 = new Float32Array(MAX);
  let cursor = 0;

  function emit({ at, count, palette, speed = 3, up = 2, spread = 1, life: L = 0.9, gravity = 6, size: S = 0.25, dragK = 1.5, radius = 0.1, vx = 0, vz = 0 }) {
    const n = Math.max(1, Math.round(count * scale));
    const pal = COLORS[palette] || palette;
    for (let k = 0; k < n; k++) {
      const i = cursor; cursor = (cursor + 1) % MAX;
      const a = Math.random() * Math.PI * 2, r = Math.random() * radius;
      pos[i * 3] = at.x + Math.cos(a) * r; pos[i * 3 + 1] = at.y; pos[i * 3 + 2] = at.z + Math.sin(a) * r;
      const sp = speed * (0.4 + Math.random() * 0.6);
      vel[i * 3] = Math.cos(a) * sp * spread + vx; vel[i * 3 + 1] = up * (0.5 + Math.random()); vel[i * 3 + 2] = Math.sin(a) * sp * spread + vz;
      const c = pal[Math.floor(Math.random() * pal.length)];
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      maxLife[i] = life[i] = L * (0.6 + Math.random() * 0.4);
      grav[i] = gravity; drag[i] = dragK;
      size0[i] = S * (0.6 + Math.random() * 0.8);
    }
  }

  // 擴散環
  const rings = [];
  const ringGeo = new THREE.RingGeometry(0.85, 1, 64);
  ringGeo.rotateX(-Math.PI / 2);
  function ring(at, color, { to = 2.5, ms = 600, y = 0.03, opacity = 0.9 } = {}) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, forceSinglePass: true }));
    m.position.set(at.x, y, at.z);
    m.scale.setScalar(0.1);
    scene.add(m);
    rings.push({ m, t: 0, dur: ms / 1000, to, opacity });
  }

  // 銳利的衝擊波：外緣一條極細的白熱刀鋒，後面拖一段很短的陣營色殘光；
  // 紅（固拉多）的刀鋒是一顆顆碎岩般的鋸齒，藍（蓋歐卡）是乾淨的剃刀邊。擴散先快後停、隨後變細消失。
  const shockGeo = new THREE.CircleGeometry(1, 96);
  shockGeo.rotateX(-Math.PI / 2);
  const SHOCK_VS = `varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const SHOCK_FS = `
    uniform vec3 uColor; uniform float uK, uTeeth, uJag, uSeed, uOpacity;
    varying vec2 vP;
    void main(){
      float r = length(vP), a = atan(vP.y, vP.x) / 6.2831853 + 0.5;
      float tooth = abs(fract(a * uTeeth + uSeed) * 2.0 - 1.0);        // 0 = 齒尖、1 = 齒縫
      tooth = mix(tooth, abs(fract(a * uTeeth * 2.3 + uSeed * 3.1) * 2.0 - 1.0), 0.35);
      float edge = 1.0 - uJag * tooth;
      float d = (edge - r) * (1.0 + uK * 4.0);                           // 越往後越細
      if (d < 0.0) discard;
      float core = exp(-d * 55.0);                                      // 白熱刀鋒
      float trail = exp(-d * 14.0);                                // 陣營色殘光
      vec3 col = uColor * trail * 1.6 + mix(uColor, vec3(1.0, 0.98, 0.92), 0.8) * core * 4.0;
      float fade = (1.0 - smoothstep(0.35, 1.0, uK)) * uOpacity;
      gl_FragColor = vec4(col * fade, 1.0);
    }`;
  function shock(at, color, { to = 2.4, ms = 400, y = 0.04, teeth = 0, jag = 0, opacity = 1 } = {}) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uK: { value: 0 }, uTeeth: { value: teeth }, uJag: { value: jag }, uSeed: { value: Math.random() }, uOpacity: { value: opacity } },
      vertexShader: SHOCK_VS, fragmentShader: SHOCK_FS,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, forceSinglePass: true,
    });
    const m = new THREE.Mesh(shockGeo, mat);
    m.position.set(at.x, y, at.z);
    m.rotation.y = Math.random() * 6.28;
    m.scale.setScalar(0.05);
    scene.add(m);
    rings.push({ m, t: 0, dur: ms / 1000, to, opacity, shock: true });
  }

  // 貼著棋盤的光束（連翻時從落子點裂向被翻的棋子：紅＝岩漿裂縫，藍＝水流）
  const beams = [];
  const beamGeo = new THREE.PlaneGeometry(1, 1);
  beamGeo.rotateX(-Math.PI / 2);
  function beam(a, b, color, { ms = 700, width = 0.14, y = 0.05, opacity = 0.95 } = {}) {
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
    if (len < 1e-3) return;
    const m = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, forceSinglePass: true }));
    m.position.set((a.x + b.x) / 2, y, (a.z + b.z) / 2);
    m.rotation.y = -Math.atan2(dz, dx);
    m.scale.set(0.001, 1, width);
    scene.add(m);
    beams.push({ m, t: 0, dur: ms / 1000, len, opacity });
  }

  // 從地面竄出的柱子：紅＝發著岩漿光的尖岩（斷崖之劍），藍＝半透明的水柱（根源波動）
  const pillars = [];
  const spikeGeo = new THREE.ConeGeometry(0.5, 1, 6, 1); spikeGeo.translate(0, 0.5, 0);
  const colGeo = new THREE.CylinderGeometry(0.36, 0.5, 1, 20, 1, true); colGeo.translate(0, 0.5, 0);
  function pillar(at, side, { h = 2.4, r = 0.45, ms = 1200, delay = 0 } = {}) {
    const red = side === RED;
    const mat = red
      ? new THREE.MeshStandardMaterial({ color: 0x4a2618, emissive: 0xff3a0a, emissiveIntensity: 0.9, roughness: 0.75, flatShading: true })
      : new THREE.MeshBasicMaterial({ color: 0x58d0ff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false });
    const m = new THREE.Mesh(red ? spikeGeo : colGeo, mat);
    m.position.set(at.x, 0, at.z);
    m.rotation.set((Math.random() - 0.5) * (red ? 0.5 : 0.08), Math.random() * 6, (Math.random() - 0.5) * (red ? 0.5 : 0.08));
    m.scale.set(r, 0.001, r);
    m.visible = false;
    scene.add(m);
    pillars.push({ m, t: -delay / 1000, dur: ms / 1000, h, red });
  }

  return {
    emit, ring, shock, beam, pillar,
    /** 落子衝擊：紅＝裂地噴岩漿碎石；藍＝水花與漣漪 */
    impact(at, side) {
      if (side === RED) {
        emit({ at, count: 40, palette: 'lava', speed: 3.5, up: 3, life: 0.8, size: 0.22 });
        emit({ at, count: 18, palette: 'rock', speed: 2.5, up: 4, life: 1.0, gravity: 12, size: 0.3, dragK: 0.5 });
        shock(at, 0xff7a10, { to: 2.5, ms: 380, teeth: 13, jag: 0.09 });
        setTimeout(() => shock(at, 0xffb040, { to: 1.5, ms: 320, teeth: 9, jag: 0.12, opacity: 0.7 }), 70);
      } else {
        emit({ at, count: 45, palette: 'water', speed: 1.6, up: 5, life: 0.9, gravity: 11, size: 0.2, dragK: 0.6, radius: 0.3 });
        shock(at, 0x2ac0ff, { to: 2.4, ms: 420 });
        setTimeout(() => shock(at, 0x8fe6ff, { to: 1.5, ms: 360, opacity: 0.75 }), 110);
      }
    },
    /** 翻面中途：顏色交換的爆發（水變岩漿、岩漿變水） */
    flipBurst(at, toSide) {
      const p = at.clone(); p.y += 0.35;
      emit({ at: p, count: 14, palette: toSide === RED ? 'lava' : 'water', speed: 2.2, up: 2.2, life: 0.6, size: 0.18 });
      emit({ at: p, count: 6, palette: toSide === RED ? 'water' : 'lava', speed: 1.2, up: 0.5, life: 0.4, size: 0.12, gravity: 2 });
    },
    update(dt) {
      for (let i = 0; i < MAX; i++) {
        if (life[i] <= 0) { if (alpha[i]) alpha[i] = 0; continue; }
        life[i] -= dt;
        const d = Math.exp(-drag[i] * dt);
        vel[i * 3] *= d; vel[i * 3 + 2] *= d;
        vel[i * 3 + 1] = vel[i * 3 + 1] * d - grav[i] * dt;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        if (pos[i * 3 + 1] < 0.02 && vel[i * 3 + 1] < 0) { pos[i * 3 + 1] = 0.02; vel[i * 3 + 1] *= -0.3; }
        const k = Math.max(0, life[i] / maxLife[i]);
        alpha[i] = k;
        size[i] = size0[i] * (0.4 + 0.6 * k);
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.alpha.needsUpdate = true;
      geo.attributes.size.needsUpdate = true; geo.attributes.color.needsUpdate = true;
      for (let j = rings.length - 1; j >= 0; j--) {
        const r = rings[j];
        r.t += dt;
        const k = Math.min(1, r.t / r.dur);
        if (r.shock) { r.m.scale.setScalar(0.05 + r.to * (1 - (1 - k) ** 4)); r.m.material.uniforms.uK.value = k; }
        else { r.m.scale.setScalar(0.1 + r.to * (1 - (1 - k) ** 3)); r.m.material.opacity = r.opacity * (1 - k); }
        // 不 dispose 材質：three.js 在最後一個材質被 dispose 時會連著色器一起刪掉，下一次特效就得重新編譯而卡一下。
        // 這些材質沒有貼圖、幾何共用，移出場景後交給垃圾回收即可。
        if (k >= 1) { r.m.removeFromParent(); rings.splice(j, 1); }
      }
      for (let j = pillars.length - 1; j >= 0; j--) {
        const p = pillars[j];
        p.t += dt;
        if (p.t < 0) continue;
        const k = Math.min(1, p.t / p.dur);
        p.m.visible = true;
        const up = k < 0.16 ? 1 - (1 - k / 0.16) ** 3 * (1 - 0.25 * Math.sin(k / 0.16 * Math.PI)) : 1; // 猛竄出來
        const down = k > 0.65 ? 1 - (k - 0.65) / 0.35 : 1;                                             // 再縮回地裡
        p.m.scale.y = p.h * up * down;
        if (p.red) p.m.material.emissiveIntensity = 0.12 + 0.9 * Math.max(0, 1 - k * 3); // 竄出時熾熱，很快冷卻成岩石
        else p.m.material.opacity = 0.4 * down;
        if (k >= 1) { p.m.removeFromParent(); pillars.splice(j, 1); }
      }
      for (let j = beams.length - 1; j >= 0; j--) {
        const b = beams[j];
        b.t += dt;
        const k = Math.min(1, b.t / b.dur), grow = Math.min(1, k / 0.25);
        b.m.scale.x = b.len * (1 - (1 - grow) ** 3);           // 先快速裂開到全長
        b.m.material.opacity = b.opacity * (k < 0.25 ? 1 : 1 - (k - 0.25) / 0.75);
        if (k >= 1) { b.m.removeFromParent(); beams.splice(j, 1); }
      }
    },
  };
}

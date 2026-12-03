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
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    m.position.set(at.x, y, at.z);
    m.scale.setScalar(0.1);
    scene.add(m);
    rings.push({ m, t: 0, dur: ms / 1000, to, opacity });
  }

  // 貼著棋盤的光束（連翻時從落子點裂向被翻的棋子：紅＝岩漿裂縫，藍＝水流）
  const beams = [];
  const beamGeo = new THREE.PlaneGeometry(1, 1);
  beamGeo.rotateX(-Math.PI / 2);
  function beam(a, b, color, { ms = 700, width = 0.14, y = 0.05, opacity = 0.95 } = {}) {
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
    if (len < 1e-3) return;
    const m = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    m.position.set((a.x + b.x) / 2, y, (a.z + b.z) / 2);
    m.rotation.y = -Math.atan2(dz, dx);
    m.scale.set(0.001, 1, width);
    scene.add(m);
    beams.push({ m, t: 0, dur: ms / 1000, len, opacity });
  }

  return {
    emit, ring, beam,
    /** 落子衝擊：紅＝裂地噴岩漿碎石；藍＝水花與漣漪 */
    impact(at, side) {
      if (side === RED) {
        emit({ at, count: 40, palette: 'lava', speed: 3.5, up: 3, life: 0.8, size: 0.22 });
        emit({ at, count: 18, palette: 'rock', speed: 2.5, up: 4, life: 1.0, gravity: 12, size: 0.3, dragK: 0.5 });
        ring(at, 0xff5a10, { to: 2.2, ms: 500 });
      } else {
        emit({ at, count: 45, palette: 'water', speed: 1.6, up: 5, life: 0.9, gravity: 11, size: 0.2, dragK: 0.6, radius: 0.3 });
        ring(at, 0x40c8ff, { to: 2.0, ms: 650 });
        setTimeout(() => ring(at, 0x9fe8ff, { to: 1.4, ms: 600, opacity: 0.6 }), 140);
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
        r.m.scale.setScalar(0.1 + r.to * (1 - (1 - k) ** 3));
        r.m.material.opacity = r.opacity * (1 - k);
        if (k >= 1) { r.m.removeFromParent(); r.m.material.dispose(); rings.splice(j, 1); }
      }
      for (let j = beams.length - 1; j >= 0; j--) {
        const b = beams[j];
        b.t += dt;
        const k = Math.min(1, b.t / b.dur), grow = Math.min(1, k / 0.25);
        b.m.scale.x = b.len * (1 - (1 - grow) ** 3);           // 先快速裂開到全長
        b.m.material.opacity = b.opacity * (k < 0.25 ? 1 : 1 - (k - 0.25) / 0.75);
        if (k >= 1) { b.m.removeFromParent(); b.m.material.dispose(); beams.splice(j, 1); }
      }
    },
  };
}

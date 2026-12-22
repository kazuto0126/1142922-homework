// 粒子系統：一個大的 Points 緩衝區，CPU 更新位置（數量上限 6000，足夠所有特效同時使用）。
import * as THREE from 'three';
import { softDot } from '../stage/textures.js';
import { PAINT, spark } from '../stage/paint.js';

const MAX = 6000;

export function createParticles(stage) {
  const pos = new Float32Array(MAX * 3), col = new Float32Array(MAX * 3), size = new Float32Array(MAX), alpha = new Float32Array(MAX);
  const vel = new Float32Array(MAX * 3), life = new Float32Array(MAX), maxLife = new Float32Array(MAX), drag = new Float32Array(MAX), grav = new Float32Array(MAX), swirl = new Float32Array(MAX * 4);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  const mat = new THREE.ShaderMaterial({
    ...PAINT, vertexColors: true,   // 顏料式混色：亮的盤面、夕陽的天空前面也看得到粒子的顏色
    uniforms: { uMap: { value: softDot() } },
    vertexShader: `attribute float aSize; attribute float aAlpha; varying vec3 vC; varying float vA;
      void main(){ vC = color; vA = aAlpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = aSize * 300.0 / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D uMap; varying vec3 vC; varying float vA;
      void main(){ float a = texture2D(uMap, gl_PointCoord).a * vA; a *= a; if (a < 0.003) discard; gl_FragColor = vec4(vC * a, a * 0.8); }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false; points.renderOrder = 9;
  stage.scene.add(points);
  let cursor = 0, scale = 1;
  const free = [];

  stage.onFrame((dt) => {
    let any = false;
    for (let i = 0; i < MAX; i++) {
      if (life[i] <= 0) continue;
      any = true;
      life[i] -= dt;
      if (life[i] <= 0) { alpha[i] = 0; continue; }
      const k = life[i] / maxLife[i];
      const d = Math.pow(drag[i], dt);
      vel[i * 3] *= d; vel[i * 3 + 1] = vel[i * 3 + 1] * d - grav[i] * dt; vel[i * 3 + 2] *= d;
      // 繞中心旋轉（旋風）：swirl = [cx, cz, 角速度, 向心]
      if (swirl[i * 4 + 2]) {
        const cx = swirl[i * 4], cz = swirl[i * 4 + 1], w = swirl[i * 4 + 2] * dt, inward = swirl[i * 4 + 3];
        const x = pos[i * 3] - cx, z = pos[i * 3 + 2] - cz, c = Math.cos(w), s = Math.sin(w);
        pos[i * 3] = cx + (x * c - z * s) * (1 - inward * dt); pos[i * 3 + 2] = cz + (x * s + z * c) * (1 - inward * dt);
      }
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      alpha[i] = Math.min(1, k * 2.2) * Math.min(1, (1 - k) * 12);
    }
    if (any) for (const a of ['position', 'aAlpha']) geo.attributes[a].needsUpdate = true;
  });

  return {
    setScale(k) { scale = k; },
    /**
     * 發射 count 顆粒子。o: { at Vector3, spread, speed, up, color, color2, size, life, drag, gravity, swirl:{w,inward} }
     */
    burst(o) {
      const n = Math.max(1, Math.round((o.count || 40) * scale));
      const c1 = spark(o.color ?? 0xffffff), c2 = spark(o.color2 ?? o.color ?? 0xffffff), tmp = new THREE.Color();
      for (let j = 0; j < n; j++) {
        const i = cursor; cursor = (cursor + 1) % MAX;
        const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
        const sp = (o.speed ?? 3) * (0.4 + Math.random() * 0.8);
        const dir = o.dirFn ? o.dirFn() : [Math.sin(ph) * Math.cos(th), Math.abs(Math.cos(ph)) * (o.up ?? 0.6) + (o.lift ?? 0), Math.sin(ph) * Math.sin(th)];
        const sr = o.spread ?? 0.1;
        pos[i * 3] = o.at.x + (Math.random() - 0.5) * sr; pos[i * 3 + 1] = o.at.y + (Math.random() - 0.5) * sr * (o.flat ? 0.1 : 1); pos[i * 3 + 2] = o.at.z + (Math.random() - 0.5) * sr;
        vel[i * 3] = dir[0] * sp; vel[i * 3 + 1] = dir[1] * sp; vel[i * 3 + 2] = dir[2] * sp;
        tmp.copy(c1).lerp(c2, Math.random());
        col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
        size[i] = (o.size ?? 0.12) * (0.5 + Math.random());
        maxLife[i] = life[i] = (o.life ?? 0.9) * (0.6 + Math.random() * 0.6);
        drag[i] = o.drag ?? 0.2; grav[i] = o.gravity ?? 2;
        swirl[i * 4] = o.at.x; swirl[i * 4 + 1] = o.at.z; swirl[i * 4 + 2] = o.swirl?.w ?? 0; swirl[i * 4 + 3] = o.swirl?.inward ?? 0;
        alpha[i] = 0;
      }
      geo.attributes.color.needsUpdate = true; geo.attributes.aSize.needsUpdate = true;
    },
  };
}

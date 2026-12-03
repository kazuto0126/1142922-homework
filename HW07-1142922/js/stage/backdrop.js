// 遠景與天氣：兩隻傳說寶可夢的天氣在棋盤兩邊對撞。
// 固拉多那邊是「終結之地」：烈日、火山冒煙、地上飄起火星；
// 蓋歐卡那邊是「始源之海」：暴雨、雷雲、偶爾落雷照亮海面；
// 遠方正中間立著天空之柱（傳說中讓兩者停戰的地方），塔頂一點翠綠的光。
import * as THREE from 'three';
import { loadModel } from '../fx/models.js';

function prng(seed) { let x = seed >>> 0; return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; }; }

function glowTexture(inner, outer) {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d'), g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, inner); g.addColorStop(0.35, outer); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 天空之柱：一層層往上收的八角石塔，帶著崩落的缺口與塔頂的尖角。 */
function skyPillar() {
  const g = new THREE.Group();
  // 遠景用「空氣透視」：不吃霧、不吃光，下面偏霧藍、上面偏暗，看起來在很遠的雨霧裡
  const stone = new THREE.ShaderMaterial({
    fog: false,
    uniforms: { uLow: { value: new THREE.Color(0x3c5268) }, uHigh: { value: new THREE.Color(0x1a2430) } },
    vertexShader: `varying float vY; varying vec3 vN; void main(){ vY = position.y; vN = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 uLow; uniform vec3 uHigh; varying float vY; varying vec3 vN;
      void main(){ float k = clamp(vY / 55.0, 0.0, 1.0); vec3 c = mix(uLow, uHigh, k);
        c *= 0.85 + 0.25 * clamp(dot(normalize(vN), normalize(vec3(-0.6,0.3,0.5))), 0.0, 1.0);
        gl_FragColor = vec4(c, 1.0); }`,
  });
  let y = 0, r = 7;
  const rand = prng(5);
  for (let i = 0; i < 9; i++) {
    const h = 6.5 - i * 0.25;
    const tier = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r, h, 8), stone);
    tier.position.y = y + h / 2;
    tier.rotation.y = (i % 2) * Math.PI / 8;
    g.add(tier);
    // 每層頂上一圈突出的簷
    const ledge = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.02, r * 0.95, 0.7, 8), stone);
    ledge.position.y = y + h; ledge.rotation.y = tier.rotation.y;
    g.add(ledge);
    // 崩落的缺口（幾塊斜斜的石塊）
    if (rand() < 0.6) {
      const chunk = new THREE.Mesh(new THREE.BoxGeometry(r * 0.5, 1.2, r * 0.4), stone);
      chunk.position.set((rand() - 0.5) * r, y + h * 0.6, (rand() - 0.5) * r);
      chunk.rotation.set(rand(), rand(), rand());
      g.add(chunk);
    }
    y += h; r *= 0.88;
  }
  // 塔頂四根尖角
  for (let k = 0; k < 4; k++) {
    const sp = new THREE.Mesh(new THREE.ConeGeometry(0.9, 6, 6), stone);
    const a = k * Math.PI / 2 + Math.PI / 4;
    sp.position.set(Math.cos(a) * r * 0.7, y + 3, Math.sin(a) * r * 0.7);
    sp.rotation.z = Math.cos(a) * 0.15; sp.rotation.x = -Math.sin(a) * 0.15;
    g.add(sp);
  }
  // 塔頂的翠綠微光（烈空坐的暗示）
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture('rgba(190,255,210,1)', 'rgba(40,200,120,0.45)'), blending: THREE.AdditiveBlending,
    depthWrite: false, fog: false, transparent: true, opacity: 0.8,
  }));
  glow.position.y = y + 4; glow.scale.setScalar(26);
  g.add(glow);
  g.userData.glow = glow;
  return g;
}

/** 暴雨：一大片落下的雨絲（頂點著色器自己算位置，不佔 CPU）。 */
function rain(count) {
  const rand = prng(9);
  const pos = new Float32Array(count * 2 * 3), seed = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const x = 5 + rand() * 70, z = -70 + rand() * 90, y = rand() * 40, s = rand();
    pos.set([x, y, z, x, y, z], i * 6);
    seed[i * 2] = s; seed[i * 2 + 1] = s;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  // 第二個頂點是雨絲的尾巴
  const tail = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) tail[i * 2 + 1] = 1;
  geo.setAttribute('aTail', new THREE.BufferAttribute(tail, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uAmount: { value: 1 }, uBolt: { value: 0 } },
    vertexShader: `
      attribute float aSeed; attribute float aTail; uniform float uTime; varying float vA;
      void main(){
        vec3 p = position;
        float speed = 26.0 + aSeed * 14.0;
        p.y = mod(p.y - uTime * speed, 40.0) - 2.0;
        p.x -= (40.0 - p.y) * 0.08;          // 被風吹斜
        p.y += aTail * 1.4; p.x += aTail * 0.11;
        vA = (1.0 - aTail) * smoothstep(-2.0, 2.0, p.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      uniform float uAmount; uniform float uBolt; varying float vA;
      void main(){ gl_FragColor = vec4(vec3(0.55,0.7,0.9) * (0.5 + uBolt * 0.6), vA * 0.35 * uAmount); }`,
  });
  return new THREE.LineSegments(geo, mat);
}

/** 火星：從大地裂縫和火山往上飄的發光碎屑。 */
function embers(count, sprite) {
  const rand = prng(13);
  const pos = new Float32Array(count * 3), seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos.set([-55 + rand() * 48, 0, -45 + rand() * 55], i * 3);
    seed[i] = rand();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uMap: { value: sprite }, uAmount: { value: 1 } },
    vertexShader: `
      attribute float aSeed; uniform float uTime; varying float vA; varying float vS;
      void main(){
        vec3 p = position;
        float life = mod(uTime * (0.08 + aSeed * 0.06) + aSeed, 1.0);
        p.y = -1.0 + life * 14.0;
        p.x += sin(uTime * 0.7 + aSeed * 30.0) * 1.5 + life * 4.0;
        p.z += cos(uTime * 0.5 + aSeed * 17.0) * 1.2;
        vA = sin(life * 3.14159) * (0.6 + 0.4 * sin(uTime * 9.0 + aSeed * 50.0));
        vS = aSeed;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (1.2 + aSeed * 2.2) * 220.0 / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform sampler2D uMap; uniform float uAmount; varying float vA; varying float vS;
      void main(){
        vec4 t = texture2D(uMap, gl_PointCoord);
        vec3 c = mix(vec3(1.0,0.35,0.05), vec3(1.0,0.8,0.3), vS);
        gl_FragColor = vec4(c * t.rgb, t.a * vA * uAmount);
      }`,
  });
  return new THREE.Points(geo, mat);
}

/** 一道閃電：從雲裡劈到海面的鋸齒線（主幹＋分岔）。 */
function boltGeometry(rand, from, to) {
  const pts = [];
  const seg = 18;
  const branch = (a, b, n, jitter, out) => {
    let prev = a.clone();
    for (let i = 1; i <= n; i++) {
      const p = a.clone().lerp(b, i / n);
      if (i < n) p.add(new THREE.Vector3((rand() - 0.5) * jitter, 0, (rand() - 0.5) * jitter * 0.5));
      out.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
      prev = p;
    }
  };
  branch(from, to, seg, 9, pts);
  for (let k = 0; k < 3; k++) {
    const s = from.clone().lerp(to, 0.25 + rand() * 0.4);
    const e = s.clone().add(new THREE.Vector3((rand() - 0.5) * 24, -12 - rand() * 12, (rand() - 0.5) * 8));
    branch(s, e, 7, 5, pts);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return g;
}

export function createBackdrop({ scene, sky, ocean, land }) {
  const group = new THREE.Group();
  scene.add(group);
  const rand = prng(77);

  // 天空之柱：遠方正中偏右，被霧吞成剪影
  const pillar = skyPillar();
  pillar.position.set(34, -3, -185);
  pillar.scale.setScalar(0.75);
  group.add(pillar);
  // 使用者做了天空之柱的模型（建模需求.md 4.3）就換上，高度縮到和程式版一樣（約 37 公尺）
  loadModel('sky_pillar').then(gltf => {
    if (!gltf) return;
    const m = gltf.scene;
    const box = new THREE.Box3().setFromObject(m), size = box.getSize(new THREE.Vector3());
    const k = 50 / Math.max(size.y, 1e-3);
    m.scale.setScalar(k); m.position.y = -box.min.y * k;
    // 場景霧在 140 外就全黑，塔在 185 外會變成黑剪影；改用和程式塔一樣的空氣透視：
    // 依視距往霧藍漸層混（近看保留貼圖細節，從棋盤看就融進雨霧裡）
    m.traverse(o => {
      if (!o.isMesh) return;
      const mat = o.material = o.material.clone();
      mat.fog = false;
      mat.onBeforeCompile = sh => {
        sh.uniforms.uTop = { value: size.y };
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vHY;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHY = position.y;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHY; uniform float uTop;')
          .replace('#include <dithering_fragment>', `#include <dithering_fragment>
            float hk = clamp(vHY / uTop, 0.0, 1.0);
            vec3 haze = mix(vec3(0.235, 0.322, 0.408), vec3(0.102, 0.141, 0.188), hk);
            float dk = smoothstep(40.0, 170.0, length(vViewPosition)) * 0.72;
            gl_FragColor.rgb = mix(gl_FragColor.rgb, haze, dk);`);
      };
    });
    const glow = pillar.userData.glow;
    pillar.clear(); pillar.add(m, glow); glow.position.y = size.y * k + 4;
  });

  // 遠山：固拉多那邊一排鋸齒火山稜線
  // 一條連續的稜線（環形帶子，上緣用雜訊做出山峰），也用空氣透視上色
  const ridgeMat = new THREE.ShaderMaterial({
    fog: false, side: THREE.DoubleSide,
    vertexShader: `varying float vY; varying float vA; void main(){ vY = position.y; vA = atan(position.z, position.x); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying float vY; varying float vA;
      void main(){ float k = clamp(vY / 26.0, 0.0, 1.0);
        vec3 c = mix(vec3(0.42,0.15,0.08), vec3(0.16,0.05,0.04), k);
        c += vec3(0.6,0.12,0.0) * smoothstep(0.75, 1.0, k) * 0.0;
        gl_FragColor = vec4(c, 1.0); }`,
  });
  {
    const seg = 160, R = 170, pos = [], idx = [];
    for (let i = 0; i <= seg; i++) {
      const a = Math.PI * (0.55 + (i / seg) * 0.55); // 只鋪在固拉多那一側（左後方）
      const n = Math.abs(Math.sin(i * 0.37)) * 10 + Math.abs(Math.sin(i * 0.11 + 1)) * 14 + rand() * 4;
      const fade = Math.sin((i / seg) * Math.PI);
      const x = Math.cos(a) * R, z = -Math.sin(a) * R;
      pos.push(x, -3, z, x, -3 + (6 + n) * fade, z);
      if (i < seg) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    group.add(new THREE.Mesh(g, ridgeMat));
  }

  // 火山煙：近處兩座火山口上升的煙柱（被岩漿從下面照亮）
  const smokeTex = glowTexture('rgba(120,60,40,0.9)', 'rgba(60,30,25,0.45)');
  const smokes = [];
  for (const [x, z, top] of [[-34, -26, 11.8], [-48, -6, 7.8]]) {
    for (let k = 0; k < 7; k++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0.6 }));
      sp.userData = { x, z, top, phase: k / 7, drift: 0.5 + rand() };
      group.add(sp); smokes.push(sp);
    }
  }
  const lavaGlowTex = glowTexture('rgba(255,200,120,1)', 'rgba(255,80,10,0.5)');
  for (const [x, z, top] of [[-34, -26, 11.8], [-48, -6, 7.8]]) {
    const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: lavaGlowTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
    g.position.set(x, top + 0.5, z); g.scale.setScalar(9);
    group.add(g);
  }

  // 天氣粒子
  const dot = glowTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0.4)');
  const rainLines = rain(1800); group.add(rainLines);
  const emberPts = embers(500, dot); group.add(emberPts);

  // 烈日的暖色輪廓光（從太陽那邊打過來，棋子和寶可夢左側會亮一條橘邊）
  const sunLight = new THREE.DirectionalLight(0xffa040, 0.9);
  sunLight.position.copy(sky.material.uniforms.uSun.value).multiplyScalar(50);
  scene.add(sunLight);

  // 落雷
  const boltMat = new THREE.LineBasicMaterial({ color: 0xd8ecff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, fog: false, toneMapped: false });
  const bolt = new THREE.LineSegments(new THREE.BufferGeometry(), boltMat);
  group.add(bolt);
  const boltLight = new THREE.DirectionalLight(0xb8d4ff, 0);
  boltLight.position.set(30, 40, -20);
  scene.add(boltLight);
  let nextBolt = 3, boltT = -1;

  function strike(t, at = null) {
    const z = at ? at.z : -60 - rand() * 80, x = at ? at.x : 14 + rand() * (-z * 0.45); // 落在畫面右半邊看得到的範圍
    bolt.geometry.dispose();
    bolt.geometry = boltGeometry(rand, new THREE.Vector3(x, 60, z), new THREE.Vector3(x + (rand() - 0.5) * 16, -1.5, z + (rand() - 0.5) * 10));
    sky.material.uniforms.uBoltDir.value.set(x, 35, z).normalize();
    boltT = t;
  }

  let amount = 1, pending = false, pendingAt = null;
  return {
    pillar, rain: rainLines, embers: emberPts, sunLight,
    /** 依畫質等級調整天氣粒子（0～1） */
    setDetail(k) {
      amount = k;
      rainLines.geometry.setDrawRange(0, Math.floor(1800 * 2 * k));
      emberPts.geometry.setDrawRange(0, Math.floor(500 * k));
    },
    /** 手動打一道雷（召喚蓋歐卡時用） */
    /** 打一道雷；at = {x, z} 指定位置（開場用），不給就隨機 */
    strike(at = null) { pending = true; pendingAt = at; },
    update(dt, t, bias) {
      rainLines.material.uniforms.uTime.value = t;
      emberPts.material.uniforms.uTime.value = t;
      // 優勢方的天氣會變強：藍領先雨更大，紅領先火星更多
      rainLines.material.uniforms.uAmount.value = amount * (0.7 + 0.5 * Math.max(0, bias) + 0.3 * (1 + Math.min(0, bias)));
      emberPts.material.uniforms.uAmount.value = amount * (0.7 + 0.5 * Math.max(0, -bias) + 0.3 * (1 - Math.max(0, bias)));
      for (const sp of smokes) {
        const u = sp.userData, k = (t * 0.06 * u.drift + u.phase) % 1;
        sp.position.set(u.x + k * 9, u.top + 1 + k * 16, u.z + Math.sin(t * 0.3 + u.phase * 6) * 1.5);
        sp.scale.setScalar(4 + k * 14);
        sp.material.opacity = 0.55 * Math.sin(k * Math.PI);
        sp.material.color.setRGB(1, 0.75 - k * 0.3, 0.65 - k * 0.35);
      }
      pillar.userData.glow.material.opacity = 0.55 + Math.sin(t * 0.8) * 0.2;
      // 落雷：每 4～10 秒一次，亮兩三下
      if (pending || t > nextBolt) { strike(t, pending ? pendingAt : null); pending = false; pendingAt = null; nextBolt = t + 4 + rand() * 6; }
      const e = boltT < 0 ? 99 : t - boltT;
      const flash = e < 0.55 ? Math.max(0, Math.sin(e * 38) * (1 - e / 0.55)) : 0;
      boltMat.opacity = flash;
      sky.material.uniforms.uBolt.value = flash;
      boltLight.intensity = flash * 1.0;
      rainLines.material.uniforms.uBolt.value = flash;
    },
  };
}

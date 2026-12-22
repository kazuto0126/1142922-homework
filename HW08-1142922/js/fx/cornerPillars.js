// 四角陣營火焰燈柱：棋盤四個角外側，各有一根微微上下浮動的石燈柱，頂上的火盆燒著陣營火。
// 左側兩根（玩家）紫火、右側兩根（電腦）橘火。提子時被提的子化成玉色能量（essence.js）灌進那一方的火盆，
// 玉光從火底一路竄到火尖、火勢暴漲；形勢逆轉時四根火一起換成佔上風那一方的顏色一陣子。
import * as THREE from 'three';
import { BOARD_Y } from '../stage/board.js';
import { graniteTextures } from '../stage/textures.js';
import { softDot } from '../stage/textures.js';
import { vivid } from '../core/vivid.js';
import { QI } from './essence.js';

// 陣營火：外焰、內焰用 vivid 指定螢幕上看到的顏色，才不會被 AgX 洗淡；
// 光暈是疊加上去的弱光，直接給線性數值（挑過：從中心到邊緣都維持同一個色相，不會往藍或往紅偏）
const tone = (hex) => new THREE.Color().setRGB(...vivid(hex), THREE.LinearSRGBColorSpace), light = (...rgb) => new THREE.Color().setRGB(...rgb, THREE.LinearSRGBColorSpace);
const FIRE = { 1: { out: tone(0x7a1fd2), mid: tone(0xb873ff), glow: light(0.62, 0, 1) }, 2: { out: tone(0xe2560c), mid: tone(0xffa838), glow: light(1.1, 0.36, -0.08) } };
const MOUTH_Y = 1.72;   // 火盆口在燈柱座標裡的高度

const FLAME_FRAG = `uniform float uTime, uK, uSeed, uFeed; uniform vec3 uOut, uMid, uCore, uJade, uJadeHot, uGold; varying vec2 vUv;
  float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += n2(p) * a; p *= 2.1; a *= 0.5; } return s; }
  void main(){
    vec2 p = vUv; p.x -= 0.5;
    float y = p.y / uK;
    // 火舌：雜訊往上捲、越高擺得越兇；寬度由下往上收，邊緣被雜訊撕開
    float n = fbm(vec2(p.x * 4.0 + uSeed, p.y * 3.2 - uTime * 3.2));
    float n2 = fbm(vec2(p.x * 7.0 - uSeed, p.y * 5.0 - uTime * 4.5));
    float x = p.x + (n - 0.5) * 0.45 * y + (n2 - 0.5) * 0.12;
    float width = mix(0.3, 0.02, pow(clamp(y, 0.0, 1.0), 0.75));
    float shape = smoothstep(width, width * 0.2, abs(x));
    float top = smoothstep(1.0, 0.25, y + (n - 0.5) * 0.6) * smoothstep(1.0, 0.78, p.y);   // 火勢再大也在面板裡收尖，不會被切平
    float body = shape * top * smoothstep(0.0, 0.07, p.y);
    float heat = body * smoothstep(1.0, 0.0, y);
    vec3 c = mix(uOut, uMid, smoothstep(0.08, 0.45, heat));
    // 吸進能量：玉色的火舌一股一股從火盆底往上竄、交界鑲一道金，燒完就回到陣營的顏色
    float tongue = fbm(vec2(p.x * 6.0 - uSeed * 3.0, p.y * 2.6 - uTime * 5.0)) + (1.0 - y) * 0.35;
    float q = smoothstep(0.98 - uFeed * 0.75, 1.1 - uFeed * 0.75, tongue) * step(0.001, uFeed);
    c = mix(c, mix(uJade, uJadeHot, smoothstep(0.15, 0.6, heat)), q);
    c = mix(c, uGold, q * (1.0 - q) * 4.0 * 0.9);
    c = mix(c, uCore, smoothstep(0.55, 0.95, heat));
    float a = smoothstep(0.02, 0.4, body);
    gl_FragColor = vec4(c * a, a * 0.92);
  }`;

function pillarGeometry() {
  // 旋轉體輪廓：底座、柱身（中段略收）、柱頭、火盆
  const prof = [[0, 0], [0.42, 0], [0.46, 0.08], [0.34, 0.16], [0.26, 0.3], [0.22, 0.9], [0.25, 1.35], [0.34, 1.42], [0.36, 1.5], [0.24, 1.53], [0.42, 1.62], [0.48, 1.78], [0.4, 1.8], [0.3, 1.66], [0, 1.66]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(prof, 8);   // 八角柱，看起來是鑿出來的石頭
  g.computeVertexNormals();
  return g;
}

export function createCornerPillars({ stage, board, particles }) {
  const group = new THREE.Group(); stage.scene.add(group);
  const t = graniteTextures({ seed: 61, tint: 0x4a4650, repeat: 1, moss: 0.15 });
  const stone = new THREE.MeshStandardMaterial({ map: t.map, bumpMap: t.bump, bumpScale: 0.8, roughnessMap: t.rough, roughness: 0.8, metalness: 0.0, color: 0x8a8690 });
  const bronze = new THREE.MeshStandardMaterial({ color: 0xb08a55, metalness: 1, roughness: 0.35 });
  const geo = pillarGeometry();
  const bandGeo = new THREE.TorusGeometry(0.235, 0.025, 6, 24).rotateX(Math.PI / 2);
  const flameGeo = new THREE.PlaneGeometry(0.9, 1.5); flameGeo.translate(0, 0.75, 0);
  const pillars = [];
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const side = sx < 0 ? 1 : 2;                 // 左＝玩家（黑・紫），右＝電腦（白・橘）
    const root = new THREE.Group();
    const body = new THREE.Mesh(geo, stone); body.castShadow = true; body.receiveShadow = true;
    const b1 = new THREE.Mesh(bandGeo, bronze); b1.position.y = 0.42;
    const b2 = new THREE.Mesh(bandGeo, bronze); b2.position.y = 1.28;
    root.add(body, b1, b2);
    const mat = new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: FLAME_FRAG,
      uniforms: { uTime: { value: 0 }, uK: { value: 1 }, uSeed: { value: Math.random() * 10 }, uOut: { value: FIRE[side].out.clone() }, uMid: { value: FIRE[side].mid.clone() }, uCore: { value: new THREE.Color(2.4, 2.1, 1.9) },
        uFeed: { value: 0 }, uJade: { value: QI.body }, uJadeHot: { value: QI.hot }, uGold: { value: QI.shine } },
      transparent: true, premultipliedAlpha: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    });
    const flame = new THREE.Mesh(flameGeo, mat); flame.position.y = 1.64;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(128), color: FIRE[side].glow, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    glow.position.y = 1.9; glow.scale.setScalar(1.8);
    root.add(flame, glow);
    group.add(root);
    pillars.push({ root, flame, mat, glow, side, sx, sz, phase: Math.random() * 6, flare: 0, surge: 0, feed: 0, out: mat.uniforms.uOut.value, col: mat.uniforms.uMid.value, aura: FIRE[side].glow.clone() });
  }
  let override = 0, overrideT = 0, builtHalf = -1;

  function place() {
    const d = board.half + 1.15;
    for (const p of pillars) p.root.userData.base = new THREE.Vector3(p.sx * d, BOARD_Y - 0.4, p.sz * d);
    builtHalf = board.half;
  }

  stage.onFrame((dt, time) => {
    if (board.half !== builtHalf) place();
    overrideT = Math.max(0, overrideT - dt);
    for (const p of pillars) {
      const base = p.root.userData.base;
      p.root.position.set(base.x, base.y + Math.sin(time * 0.8 + p.phase) * 0.08, base.z);
      p.flare = Math.max(0, p.flare - dt * 0.9);
      p.surge += (p.flare - p.surge) * Math.min(1, dt * 16);   // 實際的火勢追著 flare 跑：竄起來有一點加速，不會一格就變大
      p.feed = Math.max(0, p.feed - dt * 1.1);
      // 火焰面板永遠轉向鏡頭（只繞垂直軸）
      p.flame.rotation.y = Math.atan2(stage.camera.position.x - p.root.position.x, stage.camera.position.z - p.root.position.z);
      const k = 1 + Math.min(0.25, p.surge * 0.3) + Math.sin(time * 7 + p.phase) * 0.05;
      p.mat.uniforms.uTime.value = time; p.mat.uniforms.uK.value = k; p.mat.uniforms.uFeed.value = p.feed;
      p.flame.scale.set(1 + p.surge * 0.45, 1 + p.surge * 1.15, 1);
      const fire = FIRE[overrideT > 0 && override ? override : p.side], turn = Math.min(1, dt * 3);
      p.out.lerp(fire.out, turn); p.col.lerp(fire.mid, turn); p.aura.lerp(fire.glow, turn);
      p.glow.material.color.copy(p.aura).lerp(QI.body, Math.min(1, p.feed * 1.5));   // 吸收能量時連光暈都轉成玉色
      p.glow.material.opacity = 0.35 + 0.2 * Math.sin(time * 5 + p.phase) * 0.3 + p.surge * 0.5;
      p.glow.scale.setScalar(1.6 + p.surge * 1.4);
    }
  });

  /** 一縷能量灌進火盆：火勢暴漲、玉光往上竄，濺出玉色和金色的火星 */
  function feed(p, k) {
    p.flare = Math.max(p.flare, k); p.feed = Math.min(1, Math.max(p.feed, 0.55) + 0.3 * k);
    const at = p.root.position.clone().setY(p.root.position.y + MOUTH_Y + 0.15);
    particles?.burst({ at, count: 12, speed: 1.5, up: 2.4, color: 0x2fe08a, color2: 0xc8ffe0, size: 0.06, life: 0.9, drag: 0.3, gravity: -1.4 });
    particles?.burst({ at, count: 9, speed: 2.1, up: 1.7, color: 0xffcf6a, color2: 0xfff0c0, size: 0.045, life: 1.1, drag: 0.35, gravity: 0.9 });
  }

  return {
    group,
    /** 那一方的兩個火盆口（世界座標）＋灌進能量的函式，給提子能量（essence.js）當終點 */
    mouths(side) {
      if (board.half !== builtHalf) place();
      return pillars.filter((p) => p.side === side).map((p) => ({ at: p.root.userData.base.clone().setY(p.root.userData.base.y + MOUTH_Y), feed: (k) => feed(p, k) }));
    },
    /** 妙手、連擊：那一方的兩根火竄高，噴出火星 */
    flare(side, k = 1) {
      for (const p of pillars) if (p.side === side) {
        p.flare = Math.max(p.flare, k);
        particles?.burst({ at: p.root.position.clone().setY(p.root.position.y + 2.0), count: 26, speed: 1.6, up: 2.2, color: p.side === 1 ? 0xa765ff : 0xffa838, color2: 0xffffff, size: 0.06, life: 0.9, drag: 0.3, gravity: -1.5 });
      }
    },
    /** 形勢逆轉：四根火一起換成佔上風那一方的顏色 seconds 秒 */
    takeover(side, seconds = 4) {
      override = side; overrideT = seconds;
      for (const p of pillars) p.flare = Math.max(p.flare, 0.8);
    },
  };
}

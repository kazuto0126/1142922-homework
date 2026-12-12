// 四角陣營火焰燈柱：棋盤四個角外側，各有一根微微上下浮動的石燈柱，頂上的火盆燒著陣營火。
// 左側兩根（玩家）紫火、右側兩根（電腦）橘火。提子時那一方的火竄高；形勢逆轉時四根火一起換成佔上風那一方的顏色一陣子。
import * as THREE from 'three';
import { BOARD_Y } from '../stage/board.js';
import { graniteTextures } from '../stage/textures.js';
import { softDot } from '../stage/textures.js';

const PURPLE = new THREE.Color(0.45, 0.12, 1.0), ORANGE = new THREE.Color(1.0, 0.38, 0.03);

const FLAME_FRAG = `uniform float uTime, uK, uSeed; uniform vec3 uCol; varying vec2 vUv;
  float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += n2(p) * a; p *= 2.1; a *= 0.5; } return s; }
  void main(){
    vec2 p = vUv; p.x -= 0.5;
    float y = p.y / max(uK, 0.2);
    // 火舌：雜訊往上捲、越高擺得越兇；寬度由下往上收，邊緣被雜訊撕開
    float n = fbm(vec2(p.x * 4.0 + uSeed, p.y * 3.2 - uTime * 3.2));
    float n2 = fbm(vec2(p.x * 7.0 - uSeed, p.y * 5.0 - uTime * 4.5));
    float x = p.x + (n - 0.5) * 0.45 * y + (n2 - 0.5) * 0.12;
    float width = mix(0.3, 0.02, pow(clamp(y, 0.0, 1.0), 0.75));
    float shape = smoothstep(width, width * 0.2, abs(x));
    float top = smoothstep(1.0, 0.25, y + (n - 0.5) * 0.6);
    float body = shape * top * smoothstep(0.0, 0.07, p.y);
    float core = pow(body, 3.0) * smoothstep(0.6, 0.0, y);
    vec3 c = uCol * body * 0.95 + mix(uCol, vec3(1.0, 0.92, 0.82), 0.6) * core * 1.1;
    gl_FragColor = vec4(c, 1.0);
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
      uniforms: { uTime: { value: 0 }, uK: { value: 1 }, uSeed: { value: Math.random() * 10 }, uCol: { value: (side === 1 ? PURPLE : ORANGE).clone() } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
    });
    const flame = new THREE.Mesh(flameGeo, mat); flame.position.y = 1.64;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(128), color: side === 1 ? PURPLE : ORANGE, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    glow.position.y = 1.9; glow.scale.setScalar(1.8);
    root.add(flame, glow);
    group.add(root);
    pillars.push({ root, flame, mat, glow, side, sx, sz, phase: Math.random() * 6, flare: 0, col: mat.uniforms.uCol.value });
  }
  let override = null, overrideT = 0, builtHalf = -1;
  const target = new THREE.Color();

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
      // 火焰面板永遠轉向鏡頭（只繞垂直軸）
      p.flame.rotation.y = Math.atan2(stage.camera.position.x - p.root.position.x, stage.camera.position.z - p.root.position.z);
      const k = 1 + p.flare * 1.3 + Math.sin(time * 7 + p.phase) * 0.05;
      p.mat.uniforms.uTime.value = time; p.mat.uniforms.uK.value = k;
      p.flame.scale.set(1 + p.flare * 0.4, 1 + p.flare * 0.9, 1);
      target.copy(overrideT > 0 && override ? override : (p.side === 1 ? PURPLE : ORANGE));
      p.col.lerp(target, Math.min(1, dt * 3));
      p.glow.material.color.copy(p.col);
      p.glow.material.opacity = 0.35 + 0.2 * Math.sin(time * 5 + p.phase) * 0.3 + p.flare * 0.5;
      p.glow.scale.setScalar(1.6 + p.flare * 1.4);
    }
  });

  return {
    group,
    /** 提子：那一方的兩根火竄高，噴出火星 */
    flare(side, k = 1) {
      for (const p of pillars) if (p.side === side) {
        p.flare = Math.max(p.flare, k);
        particles?.burst({ at: p.root.position.clone().setY(p.root.position.y + 2.0), count: 26, speed: 1.6, up: 2.2, color: p.col.getHex(), color2: 0xffffff, size: 0.06, life: 0.9, drag: 0.3, gravity: -1.5 });
      }
    },
    /** 形勢逆轉：四根火一起換成佔上風那一方的顏色 seconds 秒 */
    takeover(side, seconds = 4) {
      override = side === 1 ? PURPLE : ORANGE; overrideT = seconds;
      for (const p of pillars) p.flare = Math.max(p.flare, 0.8);
    },
  };
}

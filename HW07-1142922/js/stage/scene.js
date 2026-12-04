// 3D 場景：天空（紅藍兩半，跟著優勢方偏移）、左邊火山大地、右邊海洋、燈光、光暈、可旋轉鏡頭。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { updateTweens, tween, ease } from './tween.js';

// 下棋時的預設視角：從棋盤斜上方看，棋盤置中；寶可夢登場時再由運鏡（summonCam.js）轉過去框住牠
const HOME = new THREE.Vector3(0, 11, 15);
const HOME_TARGET = new THREE.Vector3(0, 0, 0.5);

export const SUN_DIR = new THREE.Vector3(-0.5, 0.2, -0.84).normalize(); // 固拉多那邊的烈日方向

function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: false, fog: false,
    uniforms: {
      uBias: { value: 0 }, uTime: { value: 0 }, uFlash: { value: new THREE.Vector3() },
      uSun: { value: SUN_DIR.clone() }, uBolt: { value: 0 }, uDark: { value: 0 }, uBoltDir: { value: new THREE.Vector3(0.8, 0.3, -0.5).normalize() },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vDir; uniform float uBias; uniform float uTime; uniform vec3 uFlash; uniform vec3 uSun; uniform float uBolt; uniform vec3 uBoltDir; uniform float uDark;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*noise(p); p*=2.03; a*=.5; } return v; }
      void main(){
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.2, 1.0);
        // t：0＝固拉多（紅）那半邊，1＝蓋歐卡（藍）那半邊；優勢方會把分界推過去
        float t = smoothstep(-0.45, 0.35, d.x * 0.85 + uBias * 0.95);
        // 紅：終結之地的烈日天空；藍：始源之海的暴風雨天空
        vec3 redTop = vec3(0.11,0.022,0.018), redHor = vec3(0.74,0.22,0.06);
        vec3 blueTop = vec3(0.004,0.01,0.03), blueHor = vec3(0.03,0.11,0.21);
        vec3 top = mix(redTop, blueTop, t), hor = mix(redHor, blueHor, t);
        vec3 col = mix(hor, top, pow(max(h, 0.0), 0.5));
        // 地平線上一條熱霧／海霧
        col += mix(vec3(0.95,0.4,0.12), vec3(0.1,0.3,0.48), t) * exp(-abs(d.y) * 22.0) * 0.24;
        // 兩種天氣交界：一道暗紫紅的暮光帶，紅藍之間不再是生硬的漸層
        col += vec3(0.22,0.04,0.16) * exp(-pow((t - 0.5) * 4.5, 2.0)) * (1.0 - pow(max(h, 0.0), 0.6)) * 0.5;

        // 烈日：日輪＋光暈＋緩慢旋轉的光芒
        float sd = max(dot(d, uSun), 0.0);
        vec3 sunCol = vec3(1.0, 0.62, 0.22);
        float rays = 0.0;
        { vec3 up = normalize(cross(uSun, vec3(0,1,0))); vec3 vv = cross(up, uSun);
          float ang = atan(dot(d, vv), dot(d, up));
          rays = pow(0.5 + 0.5 * sin(ang * 18.0 + uTime * 0.15) * sin(ang * 7.0 - uTime * 0.1), 3.0); }
        float sunK = (1.0 - t);
        col += sunCol * (smoothstep(0.9993, 0.9997, sd) * 6.0 + pow(sd, 120.0) * 1.0 + pow(sd, 24.0) * 0.22 + rays * pow(sd, 9.0) * 0.28) * sunK;

        // 雲：紅邊是被陽光照亮的火山灰，藍邊是低垂的厚重雨雲
        vec2 uv = d.xz / max(d.y + 0.22, 0.06) * 1.3 + vec2(uTime * 0.012, uTime * 0.004);
        float n = fbm(uv);
        float cover = mix(0.55, 0.38, t);
        float cloud = smoothstep(cover, cover + 0.28, n) * smoothstep(-0.02, 0.3, d.y);
        vec3 ash = mix(vec3(0.24,0.065,0.035), vec3(0.8,0.36,0.13), pow(sd, 5.0) * 0.8);
        vec3 storm = vec3(0.035,0.05,0.08) + vec3(0.25,0.35,0.5) * (1.0 - n) * 0.25;
        col = mix(col, mix(ash, storm, t), cloud * mix(0.6, 0.92, t));
        // 雨幕：藍邊靠近地平線的垂直灰紗
        col = mix(col, vec3(0.08,0.13,0.2), t * smoothstep(0.35, 0.0, d.y) * (0.35 + 0.25 * noise(vec2(d.x * 40.0, uTime * 3.0))));
        // 閃電：照亮附近的雲
        float bd = max(dot(d, uBoltDir), 0.0);
        col += vec3(0.55,0.7,1.0) * uBolt * t * (pow(bd, 40.0) * 0.9 + cloud * pow(bd, 6.0) * 0.45 + 0.04);

        col *= 1.0 - uDark * 0.7; // 開場時把天空壓暗（濃煙、暴風雨）
        col += uFlash * smoothstep(0.0, 0.6, d.y + 0.2);
        if (d.y < 0.0) col *= 0.6;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(200, 64, 32), mat);
}

function makeOcean() {
  const geo = new THREE.PlaneGeometry(260, 260, 200, 200);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uBias: { value: 0 }, uSurge: { value: 0 }, uSun: { value: SUN_DIR.clone() }, uBolt: { value: 0 } },
    vertexShader: `
      uniform float uTime; uniform float uSurge; varying vec3 vPos; varying float vH; varying vec3 vN;
      float wave(vec2 p){
        return sin(p.x*0.35 + uTime*1.3)*0.18 + sin(p.y*0.5 + uTime*1.7)*0.12 + sin((p.x+p.y)*0.9 + uTime*2.3)*0.05
             + sin((p.x*0.7 - p.y*1.1) + uTime*2.9)*0.03;
      }
      void main(){
        vec3 p = position;
        vec2 xz = (modelMatrix * vec4(p,1.0)).xz;
        float k = 1.0 + uSurge * 1.3;
        float h = wave(xz) * k;
        // 用有限差分算法線，反光才會跟著浪走
        float hx = wave(xz + vec2(0.15, 0.0)) * k, hz = wave(xz + vec2(0.0, 0.15)) * k;
        vN = normalize(vec3(h - hx, 0.15, h - hz));
        p.y += h; vH = h; vPos = (modelMatrix * vec4(p,1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vPos,1.0);
      }`,
    fragmentShader: `
      uniform float uBias; uniform float uTime; uniform vec3 uSun; uniform float uBolt; varying vec3 vPos; varying float vH; varying vec3 vN;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
      void main(){
        vec3 V = normalize(cameraPosition - vPos);
        // 細浪：讓法線多一層高頻擾動
        // 兩層互相旋轉的雜訊，打散格子感
        mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
        vec2 q = vPos.xz * 0.9 + vec2(uTime * 0.5, uTime * 0.3), q2 = rot * vPos.xz * 1.7 - vec2(uTime * 0.4, 0.0);
        vec2 ripple = vec2(noise(q) + noise(q2) - 1.0, noise(q + 7.3) + noise(q2 + 3.1) - 1.0);
        vec3 N = normalize(vN + vec3(ripple.x, 0.0, ripple.y) * 0.12);
        float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
        vec3 deep = vec3(0.0, 0.04, 0.13), shallow = vec3(0.02, 0.3, 0.5);
        vec3 col = mix(deep, shallow, smoothstep(-0.25, 0.3, vH) * 0.45);
        // 反射天空：靠固拉多那邊映出橘紅、靠蓋歐卡那邊映出暴風灰藍
        float side = smoothstep(-30.0, 30.0, vPos.x + uBias * 25.0);
        vec3 skyRef = mix(vec3(0.9, 0.35, 0.1), vec3(0.08, 0.16, 0.26), side);
        col = mix(col, skyRef, fres * 0.6);
        // 烈日在海面上的反光帶
        vec3 R = reflect(-V, N);
        float spec = pow(max(dot(R, uSun), 0.0), 220.0) * 3.0 + pow(max(dot(R, uSun), 0.0), 18.0) * 0.25;
        col += vec3(1.0, 0.6, 0.25) * spec * (1.0 - side * 0.8);
        // 浪尖白沫（細碎，不要大塊）
        float fn = noise(rot * vPos.xz * 2.2 + uTime * 0.4) * 0.6 + noise(vPos.xz * 4.7 - uTime * 0.3) * 0.4;
        float foam = smoothstep(0.26, 0.36, vH) * smoothstep(0.5, 0.8, fn);
        col += foam * vec3(0.7, 0.85, 1.0) * 0.35;
        // 靠近大地那一側有岩漿反光
        col += vec3(0.6, 0.15, 0.02) * smoothstep(0.0, -14.0, vPos.x) * (0.5 - uBias * 0.3) * 0.4;
        // 閃電照亮海面
        col += vec3(0.3, 0.42, 0.6) * uBolt * side * 0.18;
        float dist = length(vPos.xz);
        col = mix(col, col * 0.4, smoothstep(40.0, 120.0, dist));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.y = -1.6;
  return m;
}

/**
 * 火山大地的貼圖（寫實版）：冷卻的玄武岩板塊（Voronoi 分格），板塊之間的接縫透出岩漿光。
 * 回傳 { map 顏色, glow 發光, bump 凹凸 }，三張圖對齊、可以無縫重複。
 */
function lavaRockTextures() {
  const S = 256, C = 7, CW = S / C; // 抖動格點 Voronoi：每格一個點，每個像素只要檢查周圍 3×3 格（比暴力法快約 40 倍）
  let sd = 3; const rand = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const pts = Array.from({ length: C * C }, (_, k) => [((k % C) + 0.15 + rand() * 0.7) * CW, (Math.floor(k / C) + 0.15 + rand() * 0.7) * CW, rand()]);
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c; };
  const cm = mk(), cg = mk(), cb = mk();
  const im = cm.getContext('2d').createImageData(S, S), ig = cg.getContext('2d').createImageData(S, S), ib = cb.getContext('2d').createImageData(S, S);
  // 簡單的值雜訊（可重複）
  const G = 32, grid = Array.from({ length: G * G }, () => rand());
  const vn = (x, y) => {
    const fx = (x / S) * G, fy = (y / S) * G, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const g = (a, b) => grid[((b % G) + G) % G * G + ((a % G) + G) % G];
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    return (g(x0, y0) * (1 - sx) + g(x0 + 1, y0) * sx) * (1 - sy) + (g(x0, y0 + 1) * (1 - sx) + g(x0 + 1, y0 + 1) * sx) * sy;
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let d1 = 1e9, d2 = 1e9, cell = 0;
    const gx = Math.floor(x / CW), gy = Math.floor(y / CW);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = gx + i, cy = gy + j, wx = ((cx % C) + C) % C, wy = ((cy % C) + C) % C; // 邊界繞回去（貼圖可無縫重複）
      const [px, py, pr] = pts[wy * C + wx];
      const dx = x - (px + (cx - wx) * CW), dy = y - (py + (cy - wy) * CW), d = dx * dx + dy * dy;
      if (d < d1) { d2 = d1; d1 = d; cell = pr; } else if (d < d2) d2 = d;
    }
    const edge = Math.sqrt(d2) - Math.sqrt(d1); // 離接縫的距離（像素）
    const n = vn(x, y) * 0.6 + vn(x * 3.1, y * 3.1) * 0.4;
    const crack = Math.max(0, 1 - edge / 2.2), seam = Math.max(0, 1 - edge / 7);
    const k = (y * S + x) * 4;
    // 顏色：深灰黑玄武岩，每塊色調略有不同，接縫旁邊燒成暗紅
    const base = 18 + cell * 16 + n * 22;
    im.data[k] = base + seam * 38; im.data[k + 1] = base * 0.86 + seam * 6; im.data[k + 2] = base * 0.8; im.data[k + 3] = 255;
    // 發光：只有接縫最細的地方亮，亮度沿接縫起伏（有的地方已經冷掉）
    const hot = crack ** 1.6 * (0.35 + 0.65 * vn(x * 0.7 + 50, y * 0.7)) + seam ** 3 * 0.12;
    ig.data[k] = Math.min(255, hot * 255); ig.data[k + 1] = Math.min(255, hot * hot * 120); ig.data[k + 2] = hot * hot * 20; ig.data[k + 3] = 255;
    // 凹凸：板塊中間鼓起、接縫凹下去，表面有細碎顆粒
    const h = Math.min(1, edge / 10) * 0.7 + n * 0.3;
    ib.data[k] = ib.data[k + 1] = ib.data[k + 2] = h * 255; ib.data[k + 3] = 255;
  }
  cm.getContext('2d').putImageData(im, 0, 0); cg.getContext('2d').putImageData(ig, 0, 0); cb.getContext('2d').putImageData(ib, 0, 0);
  const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(7, 7); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  return { map: tex(cm, true), glow: tex(cg, true), bump: tex(cb, false) };
}

/** 火山的貼圖：u 沿著山繞一圈、v 從山腳到山頂。顏色是暗褐火山岩與灰燼，發光圖是從火山口往下流的岩漿河。 */
function volcanoTextures() {
  const W = 1024, H = 1024;
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const c = mk(), x = c.getContext('2d'), e = mk(), ex = e.getContext('2d');
  let sd = 11; const rand = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const g = x.createLinearGradient(0, 0, 0, H); // 圓錐的 v=1 在山頂（畫布上方）
  g.addColorStop(0, '#2a1d1a'); g.addColorStop(0.5, '#3a2620'); g.addColorStop(1, '#4a3428');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 16000; i++) { // 岩塊與灰燼顆粒
    const px = rand() * W, py = rand() * H, r = rand() * 4 + 0.6;
    x.fillStyle = rand() < 0.55 ? `rgba(0,0,0,${rand() * 0.45})` : `rgba(150,120,100,${rand() * 0.18})`;
    x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
  }
  x.strokeStyle = 'rgba(0,0,0,0.5)'; // 溝壑：往下的深色紋
  for (let k = 0; k < 60; k++) { let px = rand() * W, py = rand() * H * 0.3; x.lineWidth = 1 + rand() * 4; x.beginPath(); x.moveTo(px, py); for (let j = 0; j < 12; j++) { px += (rand() - 0.5) * 24; py += 40 + rand() * 40; x.lineTo(px, py); } x.stroke(); }
  ex.fillStyle = '#000'; ex.fillRect(0, 0, W, H);
  // 岩漿河：從山頂往下流，越往下越細越暗；兩邊加一圈冷卻的暗紅
  for (let k = 0; k < 9; k++) {
    let px = (k / 9 + rand() * 0.05) * W, py = 0;
    const len = H * (0.45 + rand() * 0.45), pts = [[px, py]];
    while (py < len) { px += (rand() - 0.5) * 30; py += 18 + rand() * 20; pts.push([px, py]); }
    for (const [col, w, blur] of [['rgba(120,20,0,0.7)', 16, 0], ['#ff5a10', 7, 14], ['#ffd070', 2.5, 6]]) {
      ex.save(); ex.strokeStyle = col; ex.lineCap = 'round'; ex.lineJoin = 'round'; if (blur) { ex.shadowColor = '#ff3a00'; ex.shadowBlur = blur; }
      for (let i = 1; i < pts.length; i++) {
        ex.lineWidth = w * (1 - i / pts.length * 0.75);
        ex.beginPath(); ex.moveTo(...pts[i - 1]); ex.lineTo(...pts[i]); ex.stroke();
      }
      ex.restore();
    }
  }
  const rim = ex.createLinearGradient(0, 0, 0, H * 0.12); // 火山口邊緣被岩漿照亮
  rim.addColorStop(0, 'rgba(255,110,30,0.9)'); rim.addColorStop(1, 'rgba(255,60,0,0)');
  ex.fillStyle = rim; ex.fillRect(0, 0, W, H * 0.12);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const glow = new THREE.CanvasTexture(e); glow.colorSpace = THREE.SRGBColorSpace;
  return { map, glow };
}

function makeLand() {
  // 左半邊的火山大地：凹凸不平的岩盤，裂縫透出岩漿光
  const geo = new THREE.CylinderGeometry(26, 30, 3, 96, 6, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), y = pos.getY(i);
    const n = Math.sin(x * 0.7) * Math.cos(z * 0.6) * 0.35 + Math.sin(x * 2.1 + z * 1.3) * 0.12;
    if (y > 1) pos.setY(i, y + n);
  }
  geo.computeVertexNormals();
  const lava = lavaRockTextures();
  const mat = new THREE.MeshStandardMaterial({
    map: lava.map, roughness: 0.88, metalness: 0.04, bumpMap: lava.bump, bumpScale: 2.2,
    emissive: 0xffffff, emissiveMap: lava.glow, emissiveIntensity: 1.6,
  });
  const land = new THREE.Group();
  const plate = new THREE.Mesh(geo, mat);
  plate.position.set(-36, -2.0, -4);
  plate.receiveShadow = true;
  land.add(plate);
  // 兩座火山：不規則的山脊和溝壑，山坡上有往下流的岩漿河，火山口發光
  const { map: volMap, glow: volGlow } = volcanoTextures();
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, map: volMap, roughness: 0.95, metalness: 0.02,
    emissive: 0xffffff, emissiveMap: volGlow, emissiveIntensity: 1.4, bumpMap: volMap, bumpScale: 3,
    side: THREE.DoubleSide, // 火口內壁
  });
  for (const [x, z, r, h, seed] of [[-34, -26, 11, 13, 1], [-48, -6, 8, 9, 2]]) {
    const cg = new THREE.CylinderGeometry(r * 0.36, r, h, 72, 28, true); // 截頂：山頂是一圈寬 8m 的火口（固拉多從裡面升起）
    const p = cg.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), px = p.getX(i), pz = p.getZ(i);
      const a = Math.atan2(pz, px), k = (y + h / 2) / h; // k：0 山腳 → 1 山頂
      // 山脊與溝壑：沿著角度的多層雜訊，越往山腳越明顯；山腰略微凹，輪廓才不會像金字塔
      const ridge = Math.sin(a * 9 + seed) * 0.07 + Math.sin(a * 23 + seed * 3) * 0.035 + Math.sin(a * 5 + seed * 7) * 0.06;
      const bulge = 1 - 0.12 * Math.sin(k * Math.PI);
      const m = (1 + ridge * (1 - k * 0.6)) * bulge;
      p.setX(i, px * m); p.setZ(i, pz * m);
      p.setY(i, y + Math.sin(a * 13 + seed) * 0.12 * (1 - k));
    }
    cg.computeVertexNormals();
    const cone = new THREE.Mesh(cg, rockMat);
    cone.position.set(x, h / 2 - 1.2, z);
    cone.castShadow = true; cone.receiveShadow = true;
    land.add(cone);
    // 火山口：一圈岩漿池
    const crater = new THREE.Mesh(new THREE.CircleGeometry(r * 0.36, 48),
      new THREE.MeshBasicMaterial({ color: 0xff8a2a, toneMapped: false }));
    crater.rotation.x = -Math.PI / 2;
    crater.position.set(x, h - 2.4, z); // 岩漿面在火口邊緣下面一點
    land.add(crater);
    const glow = new THREE.PointLight(0xff5010, 40, 25, 1.5);
    glow.position.set(x, h + 1, z);
    land.add(glow);
  }
  return land;
}

/**
 * 反射用的環境光：用同一個紅藍天空，再加幾塊「燈箱」——左上暖橘（固拉多的烈日）、右上冷藍（蓋歐卡的海光）、
 * 正上方柔白主光。金屬和清漆會反射出左紅右藍的光，看起來像真的站在兩個陣營之間。
 */
/**
 * 調色（接在 OutputPass 之後，處理的是螢幕色）：輕微 S 曲線、暗部偏冷青、亮部偏暖金、
 * 高光降飽和（不會螢光刺眼）、黑位微微抬起、暗角、細顆粒——電影感的「高級」色調。
 */
const GRADE = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVignette: { value: 0.38 }, uGrain: { value: 0.03 }, uImpact: { value: 0 }, uImpactTint: { value: new THREE.Color(1, 0.3, 0.1) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform float uVignette; uniform float uGrain; uniform float uImpact; uniform vec3 uImpactTint; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec4 src = texture2D(tDiffuse, vUv); vec3 c = src.rgb;
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.42); // 底片 S 曲線：暗部更沉、亮部更亮
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c *= mix(vec3(0.9, 0.97, 1.07), vec3(1.05, 1.0, 0.92), smoothstep(0.12, 0.7, l));
      float l2 = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l2), c, 1.18 - 0.25 * smoothstep(0.7, 1.0, l2)); // AgX 偏灰，中間調補回飽和度；最亮處仍略收，像底片
      c = c * 0.965 + vec3(0.008, 0.012, 0.02);
      vec2 q = vUv - 0.5;
      c *= 1.0 - uVignette * smoothstep(0.32, 0.85, length(q * vec2(1.0, 0.85)) * 1.15);
      c += (hash(vUv * 913.0 + fract(uTime) * 61.0) - 0.5) * uGrain;
      // 最後一擊的「衝擊幀」（格鬥遊戲 KO 那一下）：反相＋高對比的陣營色剪影
      if (uImpact > 0.0) {
        float li = dot(c, vec3(0.2126, 0.7152, 0.0722));
        vec3 inv = mix(vec3(1.0), uImpactTint, smoothstep(0.15, 0.55, li)) * (1.0 - smoothstep(0.35, 0.6, li)) + uImpactTint * 0.08;
        c = mix(c, inv, uImpact);
      }
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), src.a);
    }`,
};

function makeEnvironment(renderer, skyMat) {
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat));
  const box = (w, h, color, k, pos) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(0, 0, 0); env.add(m);
  };
  box(18, 10, 0xff8a3a, 3.2, [-26, 22, 6]);   // 固拉多：烈日
  box(18, 10, 0x4ab8ff, 3.0, [26, 20, 4]);    // 蓋歐卡：海光
  box(24, 24, 0xfff4e8, 1.6, [0, 40, 0]);     // 頂光
  box(30, 6, 0xffe0b0, 0.9, [0, 10, 30]);     // 前方補光（給清漆一條亮邊）
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.03).texture;
  pmrem.dispose();
  return tex;
}

export function createScene(canvas) {
  // 不開畫布的 MSAA：畫面一律先畫進後製的渲染目標再貼到畫布，畫布上的多重取樣沒有作用，只是多吃顯示卡頻寬
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping; // 比 ACES 更接近底片／寫實的高光過渡與色彩
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const sky = makeSky();
  scene.environment = makeEnvironment(renderer, sky.material);
  scene.fog = new THREE.Fog(0x0a0810, 40, 140);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 500);
  camera.position.copy(HOME);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 9; controls.maxDistance = 26;
  controls.minPolarAngle = Math.PI * 0.08; controls.maxPolarAngle = Math.PI * 0.44;
  controls.target.copy(HOME_TARGET);
  controls.update();

  scene.add(sky);
  const ocean = makeOcean(); scene.add(ocean);
  const land = makeLand(); scene.add(land);

  // 燈光：主光＋紅藍兩盞陣營光
  scene.add(new THREE.HemisphereLight(0x9fb4ff, 0x301008, 0.35));
  const key = new THREE.DirectionalLight(0xfff1e0, 1.6);
  key.position.set(4, 14, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.normalBias = 0.02; key.shadow.radius = 3;
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 2, far: 40 });
  key.shadow.bias = -0.0005;
  scene.add(key);
  const redLight = new THREE.PointLight(0xff5a1a, 60, 30, 1.6); redLight.position.set(-9, 4, 0); scene.add(redLight);
  const blueLight = new THREE.PointLight(0x2aa8ff, 60, 30, 1.6); blueLight.position.set(9, 4, 0); scene.add(blueLight);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.38, 0.42, 0.88); // 光暈收斂一點，畫面才不會霧濛濛的
  // 光暈可以用較低解析度算（流暢模式 0.5 倍）：光暈本來就是糊的，看不太出差別，但省很多
  let bloomScale = 1;
  const bloomSetSize = bloom.setSize.bind(bloom);
  bloom.setSize = (w, h) => bloomSetSize(Math.max(2, Math.round(w * bloomScale)), Math.max(2, Math.round(h * bloomScale)));
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(GRADE);
  composer.addPass(grade);

  let quality = { pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5), bloom: true, bloomScale: 1, shadows: true };
  function resize() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    renderer.setPixelRatio(quality.pixelRatio);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(quality.pixelRatio);
    composer.setSize(w, h);
    camera.aspect = w / h;
    // 直式螢幕：依寬度反推垂直視角，讓水平視角至少 44°，整個棋盤左右都看得到
    const a = w / h;
    baseFov = a < 0.9 ? Math.min(85, Math.max(40, 2 * Math.atan(Math.tan(22 * Math.PI / 180) / a) * 180 / Math.PI)) : 40;
    camera.fov = baseFov * lens.fov;
    camera.updateProjectionMatrix();
  }
  let baseFov = 40;
  const lens = { fov: 1, roll: 0 }; // 開場運鏡用：視角倍率（推拉變焦）與鏡頭側傾（荷蘭角）
  window.addEventListener('resize', resize);
  resize();

  const frameFns = new Set();
  const shake = { amount: 0 };
  let bias = 0, last = performance.now(), frameTimes = [];
  function frame(now) {
    const raw = now - last, dt = Math.min(100, raw); last = now;
    frameTimes.push(raw); // 記原始值：背景分頁被節流時要看得出來
    if (frameTimes.length > 120) frameTimes.shift();
    tick(dt, now);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // 顯示卡計時：每兩幀量一次「顯示卡實際畫這一幀花多久」（Chrome 有；沒有就回傳 null，改用幀間隔判斷）。
  // 只看幀間隔會被「省電模式鎖 30fps」騙成顯示卡很慢而白白降解析度。
  const gl = renderer.getContext();
  const timerExt = gl.getExtension?.('EXT_disjoint_timer_query_webgl2') || null;
  const pendingQ = [], gpuTimes = [];
  let gpuTick = 0;
  function timedRender() {
    if (!timerExt || pendingQ.length > 3 || (gpuTick++ & 1)) { composer.render(); return; }
    const q = gl.createQuery();
    gl.beginQuery(timerExt.TIME_ELAPSED_EXT, q);
    composer.render();
    gl.endQuery(timerExt.TIME_ELAPSED_EXT);
    pendingQ.push(q);
  }
  function collectGpu() {
    if (!pendingQ.length) return;
    if (gl.getParameter(timerExt.GPU_DISJOINT_EXT)) { pendingQ.splice(0).forEach(q => gl.deleteQuery(q)); return; } // 這段時間的計時不可靠，整批丟掉
    while (pendingQ.length && gl.getQueryParameter(pendingQ[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = pendingQ.shift();
      gpuTimes.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(q);
      if (gpuTimes.length > 60) gpuTimes.shift();
    }
  }

  let paused = false;
  let timeScale = 1; // 慢動作／定格（最後一擊）
  function tick(dt0, now) {
    const dt = dt0 * timeScale;
    updateTweens(dt);
    const t = now / 1000;
    sky.material.uniforms.uTime.value = t;
    sky.material.uniforms.uBias.value += (bias - sky.material.uniforms.uBias.value) * 0.03;
    ocean.material.uniforms.uTime.value = t;
    ocean.material.uniforms.uBias.value = sky.material.uniforms.uBias.value;
    ocean.material.uniforms.uBolt.value = sky.material.uniforms.uBolt.value;
    const b = sky.material.uniforms.uBias.value;
    redLight.intensity = 60 * (1 - b * 0.6);
    blueLight.intensity = 60 * (1 + b * 0.6);
    for (const fn of frameFns) fn(dt / 1000, t);
    controls.update();
    grade.uniforms.uTime.value = t;
    const fov = baseFov * lens.fov;
    if (Math.abs(camera.fov - fov) > 1e-4) { camera.fov = fov; camera.updateProjectionMatrix(); }
    if (lens.roll) camera.rotateZ(lens.roll);
    // 震動只加在這一幀，畫完就移掉，不會讓視角越來越偏
    let ox = 0, oy = 0;
    if (shake.amount > 0.001) {
      ox = (Math.random() - 0.5) * shake.amount; oy = (Math.random() - 0.5) * shake.amount;
      camera.position.x += ox; camera.position.y += oy;
      shake.amount *= Math.pow(0.9, dt / 16.7);
    }
    if (timerExt) collectGpu();
    if (!paused) timedRender(); // 一律走後製（關光暈只是停用那一關），調色與最後一擊的衝擊幀在每個畫質都看得到
    camera.position.x -= ox; camera.position.y -= oy;
    if (lens.roll) camera.rotateZ(-lens.roll);
  }

  let virtualNow = 0;
  return {
    /** 開發用：視窗不在畫面上時（瀏覽器暫停動畫），手動推進 n 幀。 */
    /** 不推進時間、照正常流程（含光暈後製）畫一幀：開場前預先編譯著色器、上傳貼圖用。 */
    /** 整個畫面被不透明的介面蓋住時（選陣營）暫停繪製，把顯示卡讓給介面動畫。 */
    setPaused(v) { paused = v; },
    /** 時間倍率：0.2＝慢動作、0＝定格、1＝正常（補間、粒子、模型動畫一起變慢） */
    setTimeScale(k) { timeScale = k; },
    renderOnce() { composer.render(); },
    /**
     * 預先非同步編譯著色器。一定要用這個，不要直接呼叫 renderer.compileAsync：
     * 開著光暈後製時，場景是畫進後製的渲染目標（線性色彩、不在著色器裡做色調映射），
     * three.js 會為它產生和「直接畫到螢幕」不同的著色器；在螢幕狀態下預先編譯等於白編，真正畫的時候還是會同步編譯而卡住。
     */
    compileAsync(obj = scene, target = scene) {
      if (!renderer.compileAsync) return Promise.resolve();
      // 兩種都編：自動畫質可能在暖機之後才把光暈關掉（改成直接畫到螢幕），兩組著色器都要準備好
      const prev = renderer.getRenderTarget(), jobs = [];
      for (const rt of [composer.readBuffer, null]) {
        renderer.setRenderTarget(rt);
        try { jobs.push(renderer.compileAsync(obj, camera, target)); } finally { renderer.setRenderTarget(prev); }
      }
      return Promise.all(jobs);
    },
    debugStep(n = 1, ms = 16.7) { for (let i = 0; i < n; i++) { virtualNow += ms; tick(ms, performance.now() + virtualNow); } },
    home: { pos: HOME.toArray(), target: HOME_TARGET.toArray() },
    renderer, scene, camera, controls, sky, ocean, land, lights: { key, redLight, blueLight }, bloom, grade, lens,
    onFrame(fn) { frameFns.add(fn); return () => frameFns.delete(fn); },
    resetView() {
      const from = camera.position.clone(), tgt = controls.target.clone();
      return tween(700, k => {
        camera.position.lerpVectors(from, HOME, k);
        controls.target.lerpVectors(tgt, HOME_TARGET, k);
      }, { ease: ease.inOutCubic });
    },
    /** 開場／標題時解除鏡頭的距離與角度限制（電影鏡頭會仰拍、貼近）；false 恢復對局時的限制。 */
    /** 天空壓暗 0～1（開場用） */
    setSkyDark(k) { sky.material.uniforms.uDark.value = k; },
    freeCamera(on) {
      Object.assign(controls, on
        ? { minDistance: 0, maxDistance: Infinity, minPolarAngle: 0, maxPolarAngle: Math.PI }
        : { minDistance: 9, maxDistance: 26, minPolarAngle: Math.PI * 0.08, maxPolarAngle: Math.PI * 0.44 });
      controls.enableDamping = !on;
    },
    /** -1 全紅 … +1 全藍 */
    setBias(t) { bias = Math.max(-1, Math.min(1, t)); },
    shake(amount) { shake.amount = Math.max(shake.amount, amount); },
    flashSky(color, ms = 600) {
      const u = sky.material.uniforms.uFlash.value, c = new THREE.Color(color);
      return tween(ms, k => u.set(c.r, c.g, c.b).multiplyScalar(Math.sin(k * Math.PI) * 0.8));
    },
    /** 電影運鏡：鏡頭移到 view（{pos, target}），回傳一個把鏡頭移回原位的函式。 */
    async cinematic(view, ms = 600) {
      const fromP = camera.position.clone(), fromT = controls.target.clone();
      const toP = new THREE.Vector3(...view.pos), toT = new THREE.Vector3(...view.target);
      controls.enabled = false;
      await tween(ms, k => { camera.position.lerpVectors(fromP, toP, k); controls.target.lerpVectors(fromT, toT, k); }, { ease: ease.inOutCubic });
      return async (back = 600) => {
        const p = camera.position.clone(), t = controls.target.clone();
        await tween(back, k => { camera.position.lerpVectors(p, fromP, k); controls.target.lerpVectors(t, fromT, k); }, { ease: ease.inOutCubic });
        controls.enabled = true;
      };
    },
    /** 海面湧浪（蓋歐卡、吼鯨王） */
    surge(amount, ms = 1500) {
      const u = ocean.material.uniforms.uSurge;
      return tween(ms, k => { u.value = amount * Math.sin(k * Math.PI); });
    },
    setQuality(q) {
      quality = { ...quality, ...q };
      renderer.shadowMap.enabled = quality.shadows; key.castShadow = quality.shadows;
      bloom.enabled = quality.bloom; bloomScale = quality.bloomScale ?? 1;
      resize();
    },
    /** 最近 120 幀的幀時間統計。ignoreAbove：把超過這個毫秒數的幀拿掉（那是主執行緒被卡住，例如載入、暖機，不是顯示卡慢） */
    frameStats({ ignoreAbove = Infinity } = {}) {
      const s = frameTimes.filter(x => x <= ignoreAbove).sort((a, b) => a - b);
      return { median: s[s.length >> 1] || 0, p90: s[Math.floor(s.length * 0.9)] || 0, n: s.length };
    },
    /** 顯示卡實際畫一幀的時間統計（毫秒）；瀏覽器不支援就回傳 null */
    gpuStats() {
      if (!timerExt) return null;
      const s = [...gpuTimes].sort((a, b) => a - b);
      return { median: s[s.length >> 1] || 0, p90: s[Math.floor(s.length * 0.9)] || 0, n: s.length };
    },
    /** 換畫質之後清掉舊的幀時間，下次量的是新設定 */
    resetFrameStats() { frameTimes.length = 0; gpuTimes.length = 0; },
    getQuality() { return { ...quality }; },
  };
}

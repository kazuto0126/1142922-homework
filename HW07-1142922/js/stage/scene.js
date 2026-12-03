// 3D 場景：天空（紅藍兩半，跟著優勢方偏移）、左邊火山大地、右邊海洋、燈光、光暈、可旋轉鏡頭。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { updateTweens, tween, ease } from './tween.js';

const HOME = new THREE.Vector3(0, 11.5, 10.5);

function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: false,
    uniforms: { uBias: { value: 0 }, uTime: { value: 0 }, uFlash: { value: new THREE.Vector3() } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vDir; uniform float uBias; uniform float uTime; uniform vec3 uFlash;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
      void main(){
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.2, 1.0);
        float t = smoothstep(-0.55, 0.55, d.x * 0.85 + uBias * 0.95);
        vec3 redTop = vec3(0.10,0.015,0.01), redHor = vec3(0.85,0.22,0.05);
        vec3 blueTop = vec3(0.005,0.02,0.08), blueHor = vec3(0.06,0.35,0.62);
        vec3 top = mix(redTop, blueTop, t), hor = mix(redHor, blueHor, t);
        vec3 col = mix(hor, top, pow(max(h, 0.0), 0.55));
        // 雲：紅邊是火山灰，藍邊是雨雲
        vec2 uv = d.xz / max(d.y + 0.25, 0.08) * 1.6 + vec2(uTime * 0.01, 0.0);
        float n = noise(uv) * 0.6 + noise(uv * 2.3) * 0.3 + noise(uv * 5.1) * 0.1;
        float cloud = smoothstep(0.45, 0.85, n) * smoothstep(0.0, 0.35, d.y);
        col = mix(col, mix(vec3(0.18,0.05,0.03), vec3(0.06,0.1,0.16), t), cloud * 0.65);
        col += uFlash * smoothstep(0.0, 0.6, d.y + 0.2);
        if (d.y < 0.0) col *= 0.6;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(200, 48, 24), mat);
}

function makeOcean() {
  const geo = new THREE.PlaneGeometry(260, 260, 160, 160);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: false,
    uniforms: { uTime: { value: 0 }, uBias: { value: 0 }, uSurge: { value: 0 } },
    vertexShader: `
      uniform float uTime; uniform float uSurge; varying vec3 vPos; varying float vH;
      void main(){
        vec3 p = position;
        float h = sin(p.x*0.35 + uTime*1.3)*0.18 + sin(p.z*0.5 + uTime*1.7)*0.12 + sin((p.x+p.z)*0.9 + uTime*2.3)*0.05;
        h *= 1.0 + uSurge * 1.3;
        p.y += h; vH = h; vPos = (modelMatrix * vec4(p,1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vPos,1.0);
      }`,
    fragmentShader: `
      uniform float uBias; varying vec3 vPos; varying float vH;
      void main(){
        vec3 deep = vec3(0.0, 0.05, 0.16), shallow = vec3(0.02, 0.35, 0.55);
        vec3 col = mix(deep, shallow, smoothstep(-0.2, 0.3, vH));
        float foam = smoothstep(0.2, 0.32, vH);
        col += foam * vec3(0.5, 0.8, 1.0) * 0.6;
        // 靠近大地那一側有岩漿反光
        col += vec3(0.6, 0.15, 0.02) * smoothstep(0.0, -14.0, vPos.x) * (0.5 - uBias * 0.3) * 0.5;
        float dist = length(vPos.xz);
        col = mix(col, col * 0.35, smoothstep(30.0, 110.0, dist));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.y = -1.6;
  return m;
}

function lavaRockTexture() {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, S, S);
  let s = 3;
  const rand = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  ctx.strokeStyle = '#ff5a10'; ctx.lineCap = 'round';
  for (let k = 0; k < 40; k++) {
    let x = rand() * S, y = rand() * S;
    ctx.lineWidth = 1 + rand() * 3;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let j = 0; j < 6; j++) { x += (rand() - 0.5) * 60; y += (rand() - 0.5) * 60; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); t.colorSpace = THREE.SRGBColorSpace;
  return t;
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
  const mat = new THREE.MeshStandardMaterial({
    color: 0x1e1210, roughness: 0.92, metalness: 0.05,
    emissive: 0xffffff, emissiveMap: lavaRockTexture(), emissiveIntensity: 1.2,
  });
  const land = new THREE.Group();
  const plate = new THREE.Mesh(geo, mat);
  plate.position.set(-36, -2.0, -4);
  plate.receiveShadow = true;
  land.add(plate);
  // 兩座火山，火山口發光
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x241612, roughness: 0.95, flatShading: true });
  for (const [x, z, r, h] of [[-34, -26, 11, 13], [-48, -6, 8, 9]]) {
    const cg = new THREE.ConeGeometry(r, h, 18, 6, true);
    const p = cg.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y > h / 2 - 0.01) { p.setX(i, p.getX(i) * 0.18 + 0.01); p.setZ(i, p.getZ(i) * 0.18); } // 削平山頂
      else { const n = 1 + Math.sin(i * 12.9898) * 0.08; p.setX(i, p.getX(i) * n); p.setZ(i, p.getZ(i) * n); }
    }
    cg.computeVertexNormals();
    const cone = new THREE.Mesh(cg, rockMat);
    cone.position.set(x, h / 2 - 1.2, z);
    land.add(cone);
    const crater = new THREE.Mesh(new THREE.CircleGeometry(r * 0.17, 20),
      new THREE.MeshBasicMaterial({ color: 0xff7a20, toneMapped: false }));
    crater.rotation.x = -Math.PI / 2;
    crater.position.set(x, h - 1.25, z);
    land.add(crater);
    const glow = new THREE.PointLight(0xff5010, 40, 25, 1.5);
    glow.position.set(x, h + 1, z);
    land.add(glow);
  }
  return land;
}

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.fog = new THREE.Fog(0x0a0810, 40, 140);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 500);
  camera.position.copy(HOME);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 9; controls.maxDistance = 26;
  controls.minPolarAngle = Math.PI * 0.08; controls.maxPolarAngle = Math.PI * 0.44;
  controls.target.set(0, 0, 0.3);
  controls.update();

  const sky = makeSky(); scene.add(sky);
  const ocean = makeOcean(); scene.add(ocean);
  const land = makeLand(); scene.add(land);

  // 燈光：主光＋紅藍兩盞陣營光
  scene.add(new THREE.HemisphereLight(0x9fb4ff, 0x301008, 0.35));
  const key = new THREE.DirectionalLight(0xfff1e0, 1.6);
  key.position.set(4, 14, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 2, far: 40 });
  key.shadow.bias = -0.0005;
  scene.add(key);
  const redLight = new THREE.PointLight(0xff5a1a, 60, 30, 1.6); redLight.position.set(-9, 4, 0); scene.add(redLight);
  const blueLight = new THREE.PointLight(0x2aa8ff, 60, 30, 1.6); blueLight.position.set(9, 4, 0); scene.add(blueLight);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.5, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let quality = { pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5), bloom: true, shadows: true };
  function resize() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    renderer.setPixelRatio(quality.pixelRatio);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(quality.pixelRatio);
    composer.setSize(w, h);
    camera.aspect = w / h;
    // 直式螢幕：依寬度反推垂直視角，讓水平視角至少 44°，整個棋盤左右都看得到
    const a = w / h;
    camera.fov = a < 0.9 ? Math.min(85, Math.max(40, 2 * Math.atan(Math.tan(22 * Math.PI / 180) / a) * 180 / Math.PI)) : 40;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  const frameFns = new Set();
  const shake = { amount: 0 };
  let bias = 0, last = performance.now(), frameTimes = [];
  function frame(now) {
    const raw = now - last, dt = Math.min(100, raw); last = now;
    frameTimes.push(raw); // 記原始值：背景分頁被節流時要看得出來 if (frameTimes.length > 120) frameTimes.shift();
    tick(dt, now);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  function tick(dt, now) {
    updateTweens(dt);
    const t = now / 1000;
    sky.material.uniforms.uTime.value = t;
    sky.material.uniforms.uBias.value += (bias - sky.material.uniforms.uBias.value) * 0.03;
    ocean.material.uniforms.uTime.value = t;
    ocean.material.uniforms.uBias.value = sky.material.uniforms.uBias.value;
    const b = sky.material.uniforms.uBias.value;
    redLight.intensity = 60 * (1 - b * 0.6);
    blueLight.intensity = 60 * (1 + b * 0.6);
    for (const fn of frameFns) fn(dt / 1000, t);
    controls.update();
    // 震動只加在這一幀，畫完就移掉，不會讓視角越來越偏
    let ox = 0, oy = 0;
    if (shake.amount > 0.001) {
      ox = (Math.random() - 0.5) * shake.amount; oy = (Math.random() - 0.5) * shake.amount;
      camera.position.x += ox; camera.position.y += oy;
      shake.amount *= Math.pow(0.9, dt / 16.7);
    }
    if (quality.bloom) composer.render(); else renderer.render(scene, camera);
    camera.position.x -= ox; camera.position.y -= oy;
  }

  let virtualNow = 0;
  return {
    /** 開發用：視窗不在畫面上時（瀏覽器暫停動畫），手動推進 n 幀。 */
    debugStep(n = 1, ms = 16.7) { for (let i = 0; i < n; i++) { virtualNow += ms; tick(ms, performance.now() + virtualNow); } },
    renderer, scene, camera, controls, sky, ocean, land, lights: { key, redLight, blueLight }, bloom,
    onFrame(fn) { frameFns.add(fn); return () => frameFns.delete(fn); },
    resetView() {
      const from = camera.position.clone(), tgt = controls.target.clone();
      return tween(700, k => {
        camera.position.lerpVectors(from, HOME, k);
        controls.target.lerpVectors(tgt, new THREE.Vector3(0, 0, 0.3), k);
      }, { ease: ease.inOutCubic });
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
      resize();
    },
    frameStats() { const s = [...frameTimes].sort((a, b) => a - b); return { median: s[s.length >> 1] || 0, n: s.length }; },
  };
}

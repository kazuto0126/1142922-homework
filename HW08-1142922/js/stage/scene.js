// 3D 舞台：渲染器、後製（光暈＋調色）、天空（黃昏逆光 → 雷雲暴雨）、燈光、雨、閃電、鏡頭控制、自動畫質。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { updateTweens, tween, ease } from './tween.js';

export const HOME = new THREE.Vector3(0, 11.5, 12.5);
export const HOME_TARGET = new THREE.Vector3(0, 0, -0.6);
export const SUN_DIR = new THREE.Vector3(0.18, 0.07, -1).normalize(); // 夕陽在瀑布正後方偏右、貼近地平線（逆光）

function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: false, fog: false,
    uniforms: { uTime: { value: 0 }, uStorm: { value: 0 }, uSun: { value: SUN_DIR.clone() }, uBolt: { value: 0 },
      uBoltDir: { value: new THREE.Vector3(-0.4, 0.5, -0.8).normalize() }, uFlash: { value: new THREE.Vector3() }, uDark: { value: 0 } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      varying vec3 vDir; uniform float uTime, uStorm, uBolt, uDark; uniform vec3 uSun, uBoltDir, uFlash;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*noise(p); p*=2.03; a*=.5; } return v; }
      void main(){
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.2, 1.0), s = uStorm;
        // 黃昏：地平線金橘 → 玫瑰紫 → 高空深靛；暴雨：灰藍 → 深藍黑
        vec3 duskHor = vec3(1.0, 0.52, 0.2), duskMid = vec3(0.56, 0.22, 0.32), duskTop = vec3(0.1, 0.07, 0.2);
        vec3 stormHor = vec3(0.16, 0.19, 0.25), stormMid = vec3(0.08, 0.1, 0.15), stormTop = vec3(0.02, 0.025, 0.04);
        vec3 hor = mix(duskHor, stormHor, s), mid = mix(duskMid, stormMid, s), top = mix(duskTop, stormTop, s);
        vec3 col = mix(hor, mid, smoothstep(0.0, 0.22, h));
        col = mix(col, top, smoothstep(0.18, 0.75, h));
        // 夕陽與逆光光暈（暴雨時被雲吃掉）
        float sd = max(dot(d, uSun), 0.0), sunK = 1.0 - smoothstep(0.2, 0.75, s);
        col += vec3(1.0, 0.68, 0.32) * (smoothstep(0.9994, 0.9997, sd) * 7.0 + pow(sd, 90.0) * 1.3 + pow(sd, 14.0) * 0.32 + pow(sd, 3.0) * 0.12) * sunK;
        // 雲：黃昏是被夕陽鑲金邊的層雲，暴雨是壓低的厚雷雲
        vec2 uv = d.xz / max(d.y + 0.25, 0.07) * 1.25 + vec2(uTime * 0.01, uTime * 0.004 + uTime * 0.02 * s);
        float n = fbm(uv), n2 = fbm(uv * 2.3 + 4.0);
        float cover = mix(0.6, 0.3, s);
        float cloud = smoothstep(cover, cover + 0.3, n) * smoothstep(-0.03, 0.28, d.y);
        vec3 cDusk = mix(vec3(0.32, 0.14, 0.2), vec3(1.0, 0.55, 0.26), pow(sd, 4.0) * (1.0 - n2 * 0.6));
        vec3 cStorm = vec3(0.05, 0.06, 0.09) + vec3(0.12, 0.14, 0.2) * n2;
        col = mix(col, mix(cDusk, cStorm, s), cloud * mix(0.75, 0.96, s));
        // 閃電照亮雲層
        float bd = max(dot(d, uBoltDir), 0.0);
        col += vec3(0.62, 0.72, 1.0) * uBolt * (pow(bd, 30.0) * 1.2 + cloud * pow(bd, 4.0) * 0.6 + 0.08);
        // 雨幕：靠近地平線的灰紗
        col = mix(col, vec3(0.12, 0.15, 0.2), s * smoothstep(0.3, 0.0, d.y) * 0.5);
        col *= 1.0 - uDark * 0.75;
        col += uFlash * smoothstep(0.0, 0.6, d.y + 0.2);
        if (d.y < 0.0) col *= 0.55;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(300, 64, 32), mat);
}

function makeEnvironment(renderer) {
  const env = new THREE.Scene();
  const sky = makeSky(); sky.scale.setScalar(0.2); env.add(sky);
  const box = (w, h, color, k, pos) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(0, 0, 0); env.add(m);
  };
  box(30, 8, 0xffa860, 3.0, [6, 6, -40]);    // 夕陽
  box(16, 12, 0x8f7cff, 1.6, [-30, 18, 0]);  // 佐助側：靛紫
  box(16, 12, 0xff8a1f, 1.6, [30, 18, 0]);   // 鳴人側：金橘
  box(24, 24, 0xdde4ff, 1.0, [0, 40, 10]);   // 頂光
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
  return tex;
}

const GRADE = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVignette: { value: 0.42 }, uGrain: { value: 0.028 }, uChroma: { value: 0 }, uImpact: { value: 0 }, uImpactTint: { value: new THREE.Color(1, 1, 1) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uVignette, uGrain, uChroma, uImpact; uniform vec3 uImpactTint; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 q = vUv - 0.5;
      vec3 c;
      if (uChroma > 0.0) { vec2 o = q * uChroma * 0.012; c = vec3(texture2D(tDiffuse, vUv + o).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - o).b); }
      else c = texture2D(tDiffuse, vUv).rgb;
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.38);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c *= mix(vec3(0.9, 0.96, 1.08), vec3(1.06, 1.0, 0.92), smoothstep(0.12, 0.7, l));
      float l2 = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l2), c, 1.14 - 0.22 * smoothstep(0.7, 1.0, l2));
      c = c * 0.965 + vec3(0.008, 0.01, 0.02);
      c *= 1.0 - uVignette * smoothstep(0.32, 0.85, length(q * vec2(1.0, 0.85)) * 1.15);
      c += (hash(vUv * 913.0 + fract(uTime) * 61.0) - 0.5) * uGrain;
      if (uImpact > 0.0) {
        float li = dot(c, vec3(0.2126, 0.7152, 0.0722));
        vec3 inv = mix(vec3(1.0), uImpactTint, smoothstep(0.15, 0.55, li)) * (1.0 - smoothstep(0.35, 0.6, li)) + uImpactTint * 0.08;
        c = mix(c, inv, uImpact);
      }
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
};

function makeRain() {
  const N = 9000, pos = new Float32Array(N * 6), seed = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const x = (Math.random() - 0.5) * 60, y = Math.random() * 30, z = (Math.random() - 0.5) * 60;
    pos.set([x, y, z, x, y, z], i * 6);
    seed[i * 2] = seed[i * 2 + 1] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const end = new Float32Array(N * 2); for (let i = 0; i < N; i++) end[i * 2 + 1] = 1;
  geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uAmount: { value: 0 }, uCam: { value: new THREE.Vector3() } },
    vertexShader: `attribute float aSeed; attribute float aEnd; uniform float uTime, uAmount; uniform vec3 uCam; varying float vA;
      void main(){
        vec3 p = position;
        float fall = mod(p.y - uTime * (22.0 + aSeed * 8.0), 30.0) - 6.0;
        p.y = fall + aEnd * 0.9;
        p.x += aEnd * 0.18;
        p.xz += floor((uCam.xz - p.xz) / 60.0 + 0.5) * 60.0;
        vA = step(aSeed, uAmount) * (0.25 + aEnd * 0.35);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: 'varying float vA; void main(){ if (vA <= 0.0) discard; gl_FragColor = vec4(vec3(0.62, 0.7, 0.85) * vA, 1.0); }',
  });
  const rain = new THREE.LineSegments(geo, mat);
  rain.frustumCulled = false;
  return rain;
}

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const sky = makeSky();
  scene.add(sky);
  scene.environment = makeEnvironment(renderer);
  scene.environmentIntensity = 0.7;
  const fogDusk = new THREE.Color(0x5a3446), fogStorm = new THREE.Color(0x141a24);
  scene.fog = new THREE.FogExp2(fogDusk.clone(), 0.011);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 800);
  camera.position.copy(HOME);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enablePan = false;
  controls.target.copy(HOME_TARGET);
  const LIMITS = { minDistance: 8, maxDistance: 24, minPolarAngle: Math.PI * 0.06, maxPolarAngle: Math.PI * 0.43, minAzimuthAngle: -Math.PI * 0.42, maxAzimuthAngle: Math.PI * 0.42 };
  Object.assign(controls, LIMITS);
  controls.update();

  // 燈光：夕陽主光（逆光，從瀑布方向打來）、天光、雙方陣營邊緣光、閃電光
  const hemi = new THREE.HemisphereLight(0xb0a8ff, 0x2a1a14, 0.55); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffb070, 2.6);
  sun.position.copy(SUN_DIR).multiplyScalar(40).add(new THREE.Vector3(0, 14, 0));
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 5, far: 90 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  scene.add(sun); scene.add(sun.target);
  const fill = new THREE.DirectionalLight(0xc8d4ff, 0.55); fill.position.set(-3, 12, 14); scene.add(fill);
  const rimL = new THREE.PointLight(0x8f7cff, 55, 26, 1.6); rimL.position.set(-9, 4, -2); scene.add(rimL);
  const rimR = new THREE.PointLight(0xff8a1f, 55, 26, 1.6); rimR.position.set(9, 4, -2); scene.add(rimR);
  const boltLight = new THREE.DirectionalLight(0xbcd0ff, 0); boltLight.position.set(-10, 30, -20); scene.add(boltLight);

  const rain = makeRain(); scene.add(rain);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.5, 0.82);
  let bloomScale = 1;
  const bloomSetSize = bloom.setSize.bind(bloom);
  bloom.setSize = (w, h) => bloomSetSize(Math.max(2, Math.round(w * bloomScale)), Math.max(2, Math.round(h * bloomScale)));
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(GRADE); composer.addPass(grade);

  let quality = { pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5), bloom: true, bloomScale: 1, shadows: true, particles: 1 };
  let baseFov = 40;
  const lens = { fov: 1, roll: 0 };
  function resize() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    renderer.setPixelRatio(quality.pixelRatio); renderer.setSize(w, h, false);
    composer.setPixelRatio(quality.pixelRatio); composer.setSize(w, h);
    camera.aspect = w / h;
    const a = w / h;
    baseFov = a < 0.9 ? Math.min(85, Math.max(40, 2 * Math.atan(Math.tan(22 * Math.PI / 180) / a) * 180 / Math.PI)) : 40;
    camera.fov = baseFov * lens.fov; camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  // 天氣狀態
  const weather = { storm: 0, target: 0, boltTimer: 4 + Math.random() * 4, bolt: 0 };
  const frameFns = new Set();
  const shake = { amount: 0 };
  let paused = false, timeScale = 1, last = performance.now(), frameTimes = [];
  const gl = renderer.getContext();
  const timerExt = gl.getExtension?.('EXT_disjoint_timer_query_webgl2') || null;
  const pendingQ = [], gpuTimes = [];
  let gpuTick = 0;
  function timedRender() {
    if (!timerExt || pendingQ.length > 3 || (gpuTick++ & 1)) { composer.render(); return; }
    const q = gl.createQuery(); gl.beginQuery(timerExt.TIME_ELAPSED_EXT, q); composer.render(); gl.endQuery(timerExt.TIME_ELAPSED_EXT); pendingQ.push(q);
  }
  function collectGpu() {
    if (!pendingQ.length) return;
    if (gl.getParameter(timerExt.GPU_DISJOINT_EXT)) { pendingQ.splice(0).forEach((q) => gl.deleteQuery(q)); return; }
    while (pendingQ.length && gl.getQueryParameter(pendingQ[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = pendingQ.shift(); gpuTimes.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q);
      if (gpuTimes.length > 60) gpuTimes.shift();
    }
  }

  let simTime = 0;
  function tick(dt0) {
    const dt = dt0 * timeScale;
    simTime += dt / 1000;
    updateTweens(dt);
    const t = simTime;
    // 天氣平滑過渡
    weather.storm += (weather.target - weather.storm) * Math.min(1, dt / 1000 * 0.6);
    const s = weather.storm;
    // 閃電：暴雨越強越頻繁
    if (s > 0.35) {
      weather.boltTimer -= dt / 1000;
      if (weather.boltTimer <= 0) { api.lightning(); weather.boltTimer = 9 - 5 * s + Math.random() * 5; }
    }
    weather.bolt *= Math.pow(0.0015, dt / 1000);
    const flick = weather.bolt > 0.05 ? weather.bolt * (0.6 + 0.4 * Math.sin(t * 90)) : 0;
    const u = sky.material.uniforms;
    u.uTime.value = t; u.uStorm.value = s; u.uBolt.value = flick;
    sun.intensity = 2.6 * (1 - s * 0.85);
    sun.color.setRGB(1, 0.69 - s * 0.1, 0.44 + s * 0.3);
    hemi.intensity = 0.55 - s * 0.2;
    boltLight.intensity = flick * 3.2;
    scene.fog.color.copy(fogDusk).lerp(fogStorm, s);
    scene.fog.density = 0.011 + s * 0.008;
    rain.material.uniforms.uTime.value = t;
    rain.material.uniforms.uAmount.value = Math.max(0, (s - 0.25) / 0.75) * quality.particles;
    rain.material.uniforms.uCam.value.copy(camera.position);
    for (const fn of frameFns) fn(dt / 1000, t, s);
    if (controls.enabled) controls.update();
    grade.uniforms.uTime.value = t;
    const fov = baseFov * lens.fov;
    if (Math.abs(camera.fov - fov) > 1e-4) { camera.fov = fov; camera.updateProjectionMatrix(); }
    if (lens.roll) camera.rotateZ(lens.roll);
    let ox = 0, oy = 0;
    if (shake.amount > 0.001) {
      ox = (Math.random() - 0.5) * shake.amount; oy = (Math.random() - 0.5) * shake.amount;
      camera.position.x += ox; camera.position.y += oy;
      shake.amount *= Math.pow(0.9, dt0 / 16.7);
    }
    if (timerExt) collectGpu();
    if (!paused) timedRender();
    camera.position.x -= ox; camera.position.y -= oy;
    if (lens.roll) camera.rotateZ(-lens.roll);
  }
  function frame(now) {
    const raw = now - last, dt = Math.min(100, raw); last = now;
    frameTimes.push(raw); if (frameTimes.length > 120) frameTimes.shift();
    tick(dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  const api = {
    renderer, scene, camera, controls, sky, bloom, grade, lens, rain,
    lights: { sun, hemi, rimL, rimR, boltLight },
    home: { pos: HOME, target: HOME_TARGET },
    onFrame(fn) { frameFns.add(fn); return () => frameFns.delete(fn); },
    /** 0 黃昏 → 1 暴雨 */
    setStorm(k, instant = false) { weather.target = Math.max(0, Math.min(1, k)); if (instant) weather.storm = weather.target; },
    get storm() { return weather.storm; },
    lightning(power = 1) {
      weather.bolt = Math.max(weather.bolt, power);
      const a = Math.random() * Math.PI * 1.2 - Math.PI * 0.6;
      sky.material.uniforms.uBoltDir.value.set(Math.sin(a), 0.35 + Math.random() * 0.3, -Math.cos(a)).normalize();
      for (const fn of api._boltListeners) fn(power);
    },
    _boltListeners: new Set(),
    onLightning(fn) { api._boltListeners.add(fn); return () => api._boltListeners.delete(fn); },
    shake(amount) { shake.amount = Math.max(shake.amount, amount); },
    flashSky(color, ms = 600) {
      const u = sky.material.uniforms.uFlash.value, c = new THREE.Color(color);
      return tween(ms, (k) => u.set(c.r, c.g, c.b).multiplyScalar(Math.sin(k * Math.PI) * 0.8));
    },
    setSkyDark(k) { sky.material.uniforms.uDark.value = k; },
    setPaused(v) { paused = v; },
    setTimeScale(k) { timeScale = k; },
    renderOnce() { composer.render(); },
    compileAsync(obj = scene) {
      if (!renderer.compileAsync) return Promise.resolve();
      const prev = renderer.getRenderTarget(), jobs = [];
      for (const rt of [composer.readBuffer, null]) {
        renderer.setRenderTarget(rt);
        try { jobs.push(renderer.compileAsync(obj, camera, scene)); } finally { renderer.setRenderTarget(prev); }
      }
      return Promise.all(jobs);
    },
    debugStep(n = 1, ms = 16.7) { for (let i = 0; i < n; i++) tick(ms); },
    freeCamera(on) {
      Object.assign(controls, on ? { minDistance: 0, maxDistance: Infinity, minPolarAngle: 0, maxPolarAngle: Math.PI, minAzimuthAngle: -Infinity, maxAzimuthAngle: Infinity } : LIMITS);
      controls.enableDamping = !on;
    },
    resetView(ms = 700) {
      const from = camera.position.clone(), tgt = controls.target.clone();
      return tween(ms, (k) => { camera.position.lerpVectors(from, HOME, k); controls.target.lerpVectors(tgt, HOME_TARGET, k); }, { ease: ease.inOutCubic });
    },
    /** 運鏡到 view（{pos, target} Vector3），回傳把鏡頭送回原位的函式 */
    async cinematic(view, ms = 600) {
      const fromP = camera.position.clone(), fromT = controls.target.clone();
      controls.enabled = false;
      await tween(ms, (k) => { camera.position.lerpVectors(fromP, view.pos, k); controls.target.lerpVectors(fromT, view.target, k); camera.lookAt(controls.target); }, { ease: ease.inOutCubic });
      return async (back = 600) => {
        const p = camera.position.clone(), tt = controls.target.clone();
        await tween(back, (k) => { camera.position.lerpVectors(p, fromP, k); controls.target.lerpVectors(tt, fromT, k); camera.lookAt(controls.target); }, { ease: ease.inOutCubic });
        controls.enabled = true;
      };
    },
    setQuality(q) {
      quality = { ...quality, ...q };
      renderer.shadowMap.enabled = quality.shadows; sun.castShadow = quality.shadows;
      bloom.enabled = quality.bloom; bloomScale = quality.bloomScale ?? 1;
      resize();
    },
    getQuality() { return { ...quality }; },
    frameStats({ ignoreAbove = Infinity } = {}) {
      const s = frameTimes.filter((x) => x <= ignoreAbove).sort((a, b) => a - b);
      return { median: s[s.length >> 1] || 0, p90: s[Math.floor(s.length * 0.9)] || 0, n: s.length };
    },
    gpuStats() {
      if (!timerExt) return null;
      const s = [...gpuTimes].sort((a, b) => a - b);
      return { median: s[s.length >> 1] || 0, p90: s[Math.floor(s.length * 0.9)] || 0, n: s.length };
    },
    resetFrameStats() { frameTimes.length = 0; gpuTimes.length = 0; },
  };
  return api;
}

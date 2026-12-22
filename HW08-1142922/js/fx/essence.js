// 提子能量：被提的子化成一條「金鑲玉」的絲帶——正面祖母綠、背面鎏金、兩側滾金邊，前端一顆玉珠，沿路灑金粉——
// 原地升起、一分為二，沿弧線灌進提子那一方的兩根火炬。
//
// 為什麼是祖母綠：場上已經有紫（玩家）、橘（電腦）、藍（白子）、紅（警示），綠色系是唯一空著的色相，
// 也和「氣」同一個色系：氣被堵死的子，氣化成能量被火炬吸走。金色只當滾邊和粉末，負責質感、不負責辨識。
// 為什麼不用加亮混色：夕陽低角度的背景接近奶油白，只加亮會整條消失；這裡用預乘透明度，先蓋住背景再上色。
// 顏色用 vivid() 指定「螢幕上看到的樣子」，不會被 AgX 洗成粉綠。
//
// 整個特效是一個 InstancedMesh（一縷一個實例），路徑在頂點著色器裡算，常駐不釋放：不佔 CPU、不會重編著色器。
import * as THREE from 'three';
import { BOARD_Y } from '../stage/board.js';
import { wait } from '../stage/tween.js';
import { MAX_STRANDS, planEssence } from '../core/essence.js';
import { vivid } from '../core/vivid.js';

/** 能量的顏色（火炬吸收時的火焰也用這一組） */
const tone = (hex, boost) => new THREE.Color().setRGB(...vivid(hex, boost), THREE.LinearSRGBColorSpace);
export const QI = {
  deep: tone(0x05402c),        // 暗部：深祖母綠
  body: tone(0x0fae6e),        // 主體
  hot: tone(0x62e8a6),         // 亮部：透光的玉
  gold: tone(0xe9a322),        // 鎏金
  shine: tone(0xffd873),       // 金屬反光
  white: new THREE.Color(1.5, 2.0, 1.7),   // 珠心、星芒
};
const TRAIL = 0.46;                            // 拖尾留多久（秒）
const SEG = 44, MOTES = 22;                    // 絲帶分段數、每縷的金粉數

const VERT = `attribute vec4 aMote;
  attribute vec3 iFrom, iLift, iC1, iC2, iTo; attribute vec4 iTime, iShape;   // iTime：出生、升起秒數、飛行秒數、亂數；iShape：半寬、相位、光珠半徑、棋子半徑
  uniform float uTime, uCoil;
  varying vec2 vUv; varying float vKind, vA, vSeed, vMix, vTurn;
  // t：這一縷出生後幾秒。先繞著中軸螺旋升起（同一顆子的兩縷纏成雙螺旋），再沿三次貝茲曲線越飛越快，最後打著旋被吸進火盆
  vec3 path(float t){
    float a = clamp(t / iTime.y, 0.0, 1.0), b = clamp((t - iTime.y) / iTime.z, 0.0, 1.0);
    float up = 1.0 - pow(1.0 - a, 2.4), ang = iShape.y + max(t, 0.0) * 6.5;
    vec3 p = mix(iFrom, iLift, up) + vec3(cos(ang), 0.0, sin(ang)) * uCoil * smoothstep(0.05, 0.6, a);
    if (b > 0.0) {
      float s = b * b * (0.62 + 0.38 * b), r = 1.0 - s;
      p = p * r * r * r + iC1 * 3.0 * r * r * s + iC2 * 3.0 * r * s * s + iTo * s * s * s;
      float w = smoothstep(0.55, 1.0, s), tw = iShape.y + s * 15.0;
      p += vec3(cos(tw), 0.0, sin(tw)) * 0.3 * sin(3.14159 * w);
    }
    return p;
  }
  void main(){
    float kind = position.z, now = uTime - iTime.x, end = iTime.y + iTime.z;
    vec3 R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), U = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 P = iTo; float size = 0.0;
    vKind = kind; vSeed = iTime.w; vUv = position.xy; vA = 0.0; vMix = 0.0; vTurn = 1.0;
    if (now > 0.0 && now < end + 1.0) {
      if (kind < 0.5) {                                    // 絲帶：u＝0 是頭、1 是尾（尾巴＝${TRAIL} 秒前的位置，和幀率無關）
        float u = position.x, t = now - u * ${TRAIL.toFixed(2)};
        P = path(t);
        vec3 T = path(t + 0.014) - path(t - 0.014) + vec3(0.0, 1e-4, 0.0);
        vec3 S = normalize(cross(T, cameraPosition - P) + vec3(1e-5, 0.0, 0.0));
        float w = iShape.x * pow(1.0 - u, 0.6) * smoothstep(0.0, 0.05, u) * (0.5 + 0.5 * smoothstep(iTime.y * 0.6, iTime.y + 0.3, t));
        // 翻面：角度跟著「經過這一點的時刻」走，所以絲帶像畫在空中的筆畫，扭轉的位置不會跟著跑
        vTurn = 0.42 + 0.78 * cos(iShape.y * 1.7 + t * 9.0 - now * 1.6);   // 偏向玉面：約七成是正面
        vMix = iShape.z > 0.0 ? 0.0 : (iShape.z < 0.0 ? 2.0 : 1.0);      // 0＝主絲帶、1＝玉色細絲、2＝金色細絲
        if (vMix < 0.5) w *= 0.4 + 0.6 * min(1.0, abs(vTurn) * 1.3);
        P += S * position.y * w * step(0.0, t) * step(t, end);
        vA = smoothstep(0.0, 0.12, now) * step(0.0, t);
      } else if (kind < 1.5) {                             // 光珠：一開始和棋子一樣大，升起時凝聚變小
        P = path(min(now, end));
        float a = clamp(now / iTime.y, 0.0, 1.0);
        size = mix(iShape.w * 2.9, iShape.z, smoothstep(0.0, 0.75, a)) * smoothstep(0.0, 0.07, now) * step(1e-4, iShape.z);
        size *= 1.0 + 0.7 * smoothstep(end - 0.16, end, now); size *= 1.0 - smoothstep(end, end + 0.1, now);
        P += (R * position.x + U * position.y) * size;
        vA = 1.0; vMix = 1.0 - smoothstep(0.0, 0.6, a);
      } else if (kind < 2.5) {                             // 金粉：沿路灑下，慢慢飄落、閃爍
        float te = mix(iTime.y * 0.35, end - 0.05, aMote.x), age = now - te, life = 0.7 + aMote.w * 0.7;
        if (age > 0.0 && age < life && iShape.z > 0.0) {
          float k = age / life, an = aMote.y * 6.28318;
          P = path(te) + vec3(cos(an), aMote.z * 1.4 - 0.5, sin(an)) * (0.05 + 0.3 * sqrt(k)) - vec3(0.0, 0.32 * k * k, 0.0);
          size = (0.08 + 0.12 * aMote.w * aMote.w) * (1.0 - k * 0.5);
          P += (R * position.x + U * position.y) * size;
          vA = (1.0 - k) * (0.45 + 0.55 * sin(uTime * (16.0 + aMote.z * 14.0) + aMote.y * 40.0)); vMix = step(0.4, aMote.z);
        }
      } else {                                             // 漣漪：灌進火盆的那一刻，沿火盆口盪開一圈光
        float q = (now - end) / 0.62;
        if (q > 0.0 && q < 1.0 && iShape.z > 0.0) {
          size = 0.35 + 1.25 * (1.0 - pow(1.0 - q, 3.0));
          P = iTo + vec3(position.x, 0.0, position.y) * size + vec3(0.0, 0.1, 0.0);
          vA = (1.0 - q) * (1.0 - q); vMix = q;
        }
      }
    }
    gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);
  }`;

const FRAG = `uniform float uTime; uniform vec3 uDeep, uBody, uHot, uGold, uShine, uWhite;
  varying vec2 vUv; varying float vKind, vA, vSeed, vMix, vTurn;
  float h1(float x){ return fract(sin(x * 127.1) * 43758.5453); }
  float n1(float x){ float i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f); return mix(h1(i), h1(i + 1.0), f); }
  void main(){
    if (vA <= 0.002) discard;
    vec3 c = vec3(0.0); float a = 0.0;                     // c 是已經乘過透明度的光，a 是遮住背景的程度
    if (vKind < 0.5) {
      float u = clamp(vUv.x, 0.0, 1.0), v = vUv.y, fade = pow(1.0 - u, 0.8);
      if (vMix < 0.5) {
        float lit = 0.3 + 0.7 * min(1.0, abs(vTurn)), front = smoothstep(-0.12, 0.12, vTurn);          // 轉到側面時暗下來，看得出是一條布
        float n = n1(u * 6.0 - uTime * 4.0 + vSeed * 31.0) - 0.5;
        float silk = pow(0.5 + 0.5 * sin(v * 6.5 + n * 5.0 + vTurn * 2.2 + vSeed * 9.0), 4.0) * lit;   // 絲的反光：順著流向滑動
        vec3 jade = mix(mix(uDeep, uBody, lit), uHot, silk * 0.75);
        vec3 gilt = mix(uGold * (0.25 + 0.75 * lit), uShine, silk * 0.8);
        c = mix(gilt, jade, front);
        float hem = smoothstep(0.6, 0.72, abs(v)) * smoothstep(1.0, 0.86, abs(v));           // 滾金邊
        c = mix(c, uShine * (0.45 + 0.55 * lit), hem * (0.35 + 0.65 * front));
        c = mix(c, uHot * 1.5, exp(-v * v * 12.0) * pow(1.0 - u, 6.0) * 0.8);                     // 靠近珠子的地方燒到發白
        a = smoothstep(1.0, 0.88, abs(v)) * smoothstep(0.0, 0.14, fade);
      } else {
        c = vMix < 1.5 ? mix(uBody, uHot, pow(1.0 - u, 2.0)) : mix(uGold, uShine, pow(1.0 - u, 2.0));
        a = smoothstep(1.0, 0.3, abs(v)) * fade;
      }
      c *= a;
    } else if (vKind < 1.5) {
      float r = length(vUv);
      float ball = smoothstep(0.36, 0.33, r), z = sqrt(max(0.0, 1.0 - r * r / 0.1296));       // z：1＝球心、0＝球緣
      float cloud = n1(vUv.x * 9.0 + vSeed * 20.0 + uTime) * n1(vUv.y * 11.0 - uTime * 1.3 + vSeed * 7.0);   // 玉裡面的棉絮紋
      vec3 pearl = mix(uDeep, uBody, smoothstep(0.0, 0.55, z)); pearl = mix(pearl, uHot, smoothstep(0.35, 1.0, z) * (0.6 + 0.4 * cloud));
      pearl = mix(pearl, uWhite, max(smoothstep(0.55, 1.0, z) * 0.55, vMix * exp(-r * r * 16.0)));      // 從裡面透出來的光；剛從棋子化出來時整顆是亮的
      // 金環：斜斜地繞著珠子轉，後半圈被珠子擋住
      float tilt = 0.5 + vSeed * 2.4 + uTime * 0.9; vec2 e = mat2(cos(tilt), sin(tilt), -sin(tilt), cos(tilt)) * vUv;
      float er = length(vec2(e.x, e.y / 0.32)), gild = smoothstep(0.055, 0.02, abs(er - 0.56)) * (e.y > 0.0 ? 1.0 - ball : 1.0) * (1.0 - vMix);
      gild *= 0.55 + 0.45 * sin(atan(e.y / 0.32, e.x) + uTime * 5.0);
      float halo = pow(max(0.0, 1.0 - r), 2.4) * (1.0 - ball);
      float ray = smoothstep(0.028, 0.0, abs(vUv.x)) * pow(max(0.0, 1.0 - abs(vUv.y)), 2.5) + smoothstep(0.028, 0.0, abs(vUv.y)) * pow(max(0.0, 1.0 - abs(vUv.x)), 2.5);
      ray *= (1.0 - ball) * (0.7 + 0.3 * sin(uTime * 21.0 + vSeed * 30.0));
      c = pearl * ball + uBody * halo * 1.5 + uHot * ray * 0.8; a = max(ball, max(halo * 0.8, ray * 0.6));
      c = mix(c, uShine * 1.2, gild); a = max(a, gild);
    } else if (vKind < 2.5) {
      float r = length(vUv), d = smoothstep(0.55, 0.0, r);
      float star = smoothstep(0.22, 0.0, abs(vUv.x)) * pow(max(0.0, 1.0 - abs(vUv.y)), 2.0) + smoothstep(0.22, 0.0, abs(vUv.y)) * pow(max(0.0, 1.0 - abs(vUv.x)), 2.0);
      a = clamp(d * d + star, 0.0, 1.0); c = mix(mix(uGold, uShine, a), uHot, 1.0 - vMix) * a; a *= 0.8;
    } else {
      float r = length(vUv);
      float ring = smoothstep(0.93, 0.965, r) * smoothstep(1.0, 0.975, r), echo = smoothstep(0.05, 0.0, abs(r - 0.78)) * 0.55;
      c = uShine * ring + uBody * echo; a = ring * 0.8 + echo * 0.6;
    }
    gl_FragColor = vec4(c, clamp(a, 0.0, 1.0)) * vA;
  }`;

/** 一縷能量的共用形狀：絲帶＋光珠＋金粉＋漣漪，全部塞在同一個幾何裡（position.z 是種類） */
function kitGeometry() {
  const pos = [], mote = [], idx = [];
  const quad = (kind, m) => {
    const k = pos.length / 3;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x, y, kind); mote.push(...m); }
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  };
  for (let s = 0; s <= SEG; s++) {
    for (const v of [-1, 1]) { pos.push(s / SEG, v, 0); mote.push(0, 0, 0, 0); }
    if (s < SEG) { const k = s * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  for (let m = 0; m < MOTES; m++) quad(2, [(m + Math.random()) / MOTES, Math.random(), Math.random(), Math.random()]);
  quad(3, [0, 0, 0, 0]); quad(1, [0, 0, 0, 0]);
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aMote', new THREE.Float32BufferAttribute(mote, 4));
  geo.setIndex(idx);
  return geo;
}

export function createEssence({ stage, board, pillars }) {
  const geo = kitGeometry(), attrs = {};
  for (const [name, size] of [['iFrom', 3], ['iLift', 3], ['iC1', 3], ['iC2', 3], ['iTo', 3], ['iTime', 4], ['iShape', 4]]) {
    attrs[name] = new THREE.InstancedBufferAttribute(new Float32Array(MAX_STRANDS * size), size).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute(name, attrs[name]);
  }
  geo.instanceCount = 1;                        // 暖機時至少畫一個實例，著色器才會真的編譯
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: { uTime: { value: 0 }, uCoil: { value: 0.2 }, uDeep: { value: QI.deep }, uBody: { value: QI.body }, uHot: { value: QI.hot }, uGold: { value: QI.gold }, uShine: { value: QI.shine }, uWhite: { value: QI.white } },
    transparent: true, premultipliedAlpha: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.renderOrder = 8; mesh.visible = false;
  stage.scene.add(mesh);

  let now = 0, until = 0;
  const due = [];                               // 還沒抵達的：{ at, mouth, k }
  stage.onFrame((dt, t) => {
    now = t;
    if (!mesh.visible) return;
    mat.uniforms.uTime.value = t;
    while (due.length && t >= due[0].at) { const d = due.shift(); d.mouth.feed(d.k); }
    if (t > until) mesh.visible = false;
  });

  return {
    mesh,
    /**
     * 放出能量。from：[Vector3]（從哪裡冒出來，一顆子一個點）；side：提子的一方；
     * rise：升起花幾秒；hover：升多高；spread：升起時往外散開多少；pace：飛行時間的倍率。
     * 回傳 Promise：全部灌進火炬後 resolve。
     */
    async release(from, side, { rise = 0.8, hover = 1, spread = 0.2, pace = 1 } = {}) {
      const mouths = pillars.mouths(side), rich = stage.getQuality().particles >= 0.7;
      const plan = planEssence({ stones: from.map((p) => p.toArray()), mouths: mouths.map((m) => m.at.toArray()), rise, hover, spread, pace, threads: rich ? 3 : 1 });
      if (!plan.strands.length) return;
      const thick = board.cell * (from.length > 8 ? 0.16 : 0.23), r = board.cell * 0.36;
      plan.strands.forEach((s, i) => {
        attrs.iFrom.setXYZ(i, ...s.from); attrs.iLift.setXYZ(i, ...s.lift); attrs.iC1.setXYZ(i, ...s.c1); attrs.iC2.setXYZ(i, ...s.c2); attrs.iTo.setXYZ(i, ...s.to);
        attrs.iTime.setXYZW(i, now + s.delay, s.rise, s.fly, Math.random());
        attrs.iShape.setXYZW(i, s.thread ? thick * 0.17 : thick, s.phase, s.thread ? (s.thread === 2 ? -1 : 0) : board.cell * 0.56, r);   // 細絲：兩條玉色、一條金色
      });
      for (const k in attrs) attrs[k].needsUpdate = true;
      geo.instanceCount = plan.strands.length;
      due.length = 0;
      for (const a of plan.arrivals) due.push({ at: now + a.t, mouth: mouths[a.mouth], k: a.k });
      until = now + plan.end + 1.1; mat.uniforms.uTime.value = now; mat.uniforms.uCoil.value = board.cell * 0.22; mesh.visible = true;

      // 玉光照在盤面上：跟著能量從原地升起，飛走之後退掉
      const holder = new THREE.Object3D(), mid = new THREE.Vector3();
      for (const p of from) mid.add(p); mid.multiplyScalar(1 / from.length);
      const light = stage.borrowLight(holder, { color: 0x18e08a, distance: 8, decay: 1.8 }), t0 = now, power = 9 + 3 * Math.min(6, from.length), span = rise + (plan.end - rise) * 0.6;
      const off = stage.onFrame((dt, t) => {
        const k = Math.min(1, (t - t0) / span);
        holder.position.copy(mid).setY(BOARD_Y + 0.5 + hover * Math.min(1, k * 1.6));
        light.intensity = power * Math.sin(Math.PI * Math.min(1, 0.1 + 0.9 * k));
      });
      try { await wait(plan.end * 1000); } finally { off(); light.release(); }
    },
  };
}

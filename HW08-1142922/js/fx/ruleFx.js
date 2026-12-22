// 規則視覺化：叫吃鎖定環、打劫封印、禁著點結界彈開、勢力光暈（地氣）。
import * as THREE from 'three';
import { EMPTY } from '../go/board.js';
import { BOARD_Y } from '../stage/board.js';
import { fieldTexture } from '../stage/textures.js';
import { tone } from '../stage/paint.js';
import { tween, ease } from '../stage/tween.js';


export function createRuleFx({ stage, board, particles }) {
  const group = new THREE.Group(); stage.addTop(group);
  const flat = new THREE.PlaneGeometry(1, 1); flat.rotateX(-Math.PI / 2);

  const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }';
  const paint = { transparent: true, depthWrite: false, toneMapped: false, premultipliedAlpha: true };   // 顏料式混色＋深色描邊：淺色玉石、紫、橘琺瑯上都看得清楚

  // ---------- 叫吃：緋紅鎖定環（每顆子一環）＋唯一氣點的準星與紅水晶 ----------
  const RED = { body: tone(0xff1f38), deep: tone(0x47000c), hot: tone(0xffb0a8) };
  const lockMat = new THREE.ShaderMaterial({
    ...paint, uniforms: { uTime: { value: 0 }, uBody: { value: RED.body }, uDeep: { value: RED.deep }, uHot: { value: RED.hot } }, vertexShader: VERT,
    fragmentShader: `uniform float uTime; uniform vec3 uBody, uDeep, uHot; varying vec2 vUv;
      void main(){ vec2 q = vUv - 0.5; float r = length(q) * 2.0, a = atan(q.y, q.x), aa = fwidth(r) + 1e-4;
        float pulse = 0.5 + 0.5 * sin(uTime * 5.65);
        float seg = smoothstep(0.0, 0.03, abs(fract(a / 6.2832 * 4.0 + uTime * 0.22) - 0.5) - 0.12);                  // 外圈四段弧，慢慢轉：像鎖定的準星
        float e1 = abs(r - 0.76), e2 = abs(r - 0.92 - 0.03 * pulse);
        float body = max(1.0 - smoothstep(0.045, 0.045 + aa, e1), (1.0 - smoothstep(0.032, 0.032 + aa, e2)) * seg);
        float edge = max(1.0 - smoothstep(0.08, 0.08 + aa, e1), (1.0 - smoothstep(0.062, 0.062 + aa, e2)) * seg);
        vec3 col = mix(uDeep, mix(uBody, uHot, pulse * 0.45), body); float al = max(edge * 0.9, body);
        if (al < 0.004) discard; gl_FragColor = vec4(col * al, al); }`,
  });
  const markGeo = new THREE.OctahedronGeometry(0.13); markGeo.scale(1, 1.75, 1);
  const markMat = new THREE.ShaderMaterial({
    toneMapped: false, uniforms: { uTime: { value: 0 }, uBody: { value: RED.body }, uDeep: { value: tone(0x8a0418) }, uHot: { value: RED.hot } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float uTime; uniform vec3 uBody, uDeep, uHot; varying vec3 vW;
      void main(){ vec3 N = cross(dFdx(vW), dFdy(vW)), V = normalize(cameraPosition - vW); N *= inversesqrt(max(dot(N, N), 1e-30));   // 切面：每一面一個亮度（小到算不出方向時不能變成 NaN）
        float l = dot(N, normalize(vec3(-0.45, 0.75, 0.5))) * 0.5 + 0.5, sp = pow(max(dot(reflect(-V, N), normalize(vec3(-0.3, 1.0, 0.2))), 0.0), 12.0);
        vec3 col = mix(uDeep, uBody, smoothstep(0.15, 0.75, l)); col = mix(col, uHot, clamp(smoothstep(0.7, 1.0, l) * 0.6 + sp, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0); }`,
  });
  let locks = [];

  // ---------- 打劫：旋轉封印陣 ----------
  const sealMat = new THREE.ShaderMaterial({
    ...paint, uniforms: { uTime: { value: 0 }, uK: { value: 0 }, uInk: { value: tone(0x17105e) }, uLight: { value: tone(0x9fc4ff) } }, vertexShader: VERT,
    fragmentShader: `uniform float uTime, uK; uniform vec3 uInk, uLight; varying vec2 vUv;
      float stroke(float d, float w, float aa){ return 1.0 - smoothstep(w, w + aa, d); }
      float shape(vec2 q, float r, float a, float w, float aa){
        float s = max(stroke(abs(r - 0.88), w, aa), stroke(abs(r - 0.6), w * 0.8, aa));
        s = max(s, stroke(abs(fract((a + uTime * 0.8) / 6.2832 * 12.0) - 0.5) / 12.0 * 6.2832 * r, w * 0.8, aa) * step(0.6, r) * step(r, 0.88));
        for (int k = 0; k < 3; k++) { float g = uTime * -1.2 + float(k) * 2.0944; s = max(s, stroke(abs(dot(q, vec2(cos(g), sin(g))) - 0.3), w * 0.8, aa) * step(r, 0.6)); }   // 內圈一個倒轉的三角
        return s; }
      void main(){ vec2 q = (vUv - 0.5) * 2.0; float r = length(q), a = atan(q.y, q.x), aa = fwidth(r) + 1e-4;
        float body = shape(q, r, a, 0.022, aa), edge = shape(q, r, a, 0.062, aa), al = max(max(body, edge * 0.92), step(r, 0.9) * 0.28) * uK;
        if (al < 0.004) discard; gl_FragColor = vec4(mix(uInk, uLight, body) * al, al); }`,
  });
  const seal = new THREE.Mesh(flat, sealMat); seal.visible = false; seal.renderOrder = 4; group.add(seal);
  let sealAt = -1;

  // ---------- 勢力圖：整盤的形勢畫成地形圖（越濃＝越確定，等高線把強弱分層） ----------
  const auraMat = new THREE.ShaderMaterial({
    ...paint, uniforms: { uOn: { value: 0 }, uTime: { value: 0 }, uField: { value: null }, uN: { value: 9 }, uCell: { value: 1 }, uCol: { value: [tone(0x5a22d0), tone(0xf26a08)] }, uHi: { value: [tone(0xb48cff), tone(0xffc05a)] } },
    vertexShader: 'uniform float uN, uCell; varying vec2 vG; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vG = wp.xz / uCell + (uN - 1.0) * 0.5; gl_Position = projectionMatrix * viewMatrix * wp; }',
    fragmentShader: `uniform sampler2D uField; uniform float uOn, uTime, uN; uniform vec3 uCol[2], uHi[2]; varying vec2 vG;
      float at(vec2 c){ return texelFetch(uField, ivec2(clamp(c, vec2(0.0), vec2(uN - 1.0))), 0).r; }
      void main(){ vec2 i = floor(vG), f = vG - i; f = f * f * (3.0 - 2.0 * f);
        float v = mix(mix(at(i), at(i + vec2(1, 0)), f.x), mix(at(i + vec2(0, 1)), at(i + vec2(1, 1)), f.x), f.y), k = abs(v);
        float lv = k * 5.0 - uTime * 0.12, iso = 1.0 - smoothstep(0.0, fwidth(k * 5.0) * 1.6 + 0.02, abs(fract(lv) - 0.5));
        vec3 col = mix(v > 0.0 ? uCol[0] : uCol[1], v > 0.0 ? uHi[0] : uHi[1], iso * 0.8);
        float al = (smoothstep(0.04, 0.85, k) * 0.6 + iso * 0.3 * smoothstep(0.06, 0.2, k)) * uOn;
        if (al < 0.004) discard; gl_FragColor = vec4(col * al, al); }`,
  });
  let aura = null, auraOn = false, auraTarget = null, auraCur = null;
  function buildAura(n) {
    if (aura) { group.remove(aura); aura.geometry.dispose(); auraMat.uniforms.uField.value.dispose(); }
    auraCur = new Float32Array(n * n); auraTarget = new Float32Array(n * n);
    auraMat.uniforms.uField.value = fieldTexture(n); auraMat.uniforms.uN.value = n; auraMat.uniforms.uCell.value = board.cell;
    aura = new THREE.Mesh(new THREE.PlaneGeometry(board.half * 2, board.half * 2).rotateX(-Math.PI / 2), auraMat);
    aura.position.y = BOARD_Y + 0.006; aura.renderOrder = 2; aura.visible = false;
    group.add(aura);
  }

  // ---------- 地盤：確定被某方圍住的空點，鑲成一整片掐絲琺瑯（黑＝紫、白＝橘），新佔領時從那一點漫開來 ----------
  // 每個交叉點的歸屬放在 n×n 的貼圖裡，Shader 在相鄰四點之間內插：同色的點自然連成一片、轉角是圓的，外圍收一道金線。
  const terrMat = new THREE.ShaderMaterial({
    ...paint,
    uniforms: { uTime: { value: 0 }, uOn: { value: 1 }, uField: { value: null }, uN: { value: 9 }, uCell: { value: 1 },
      uDeep: { value: [tone(0x35108c), tone(0xd84a06)] }, uBody: { value: [tone(0x5f27cc), tone(0xf57a12)] }, uHi: { value: [tone(0xa06cff), tone(0xffae3c)] }, uGold: { value: tone(0xecb649) }, uLine: { value: [tone(0x1d0850), tone(0x8a2a04)] } },
    vertexShader: `uniform float uN, uCell; varying vec2 vG, vW;
      void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xz; vG = wp.xz / uCell + (uN - 1.0) * 0.5; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform float uTime, uOn, uN; uniform sampler2D uField; uniform vec3 uDeep[2], uBody[2], uHi[2], uLine[2], uGold; uniform float uCell; varying vec2 vG, vW;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      vec2 at(vec2 c){ return texelFetch(uField, ivec2(clamp(c, vec2(0.0), vec2(uN - 1.0))), 0).rg; }
      void main(){
        vec2 i = floor(vG), f = smoothstep(0.12, 0.88, vG - i);
        vec2 a = at(i), b = at(i + vec2(1, 0)), c = at(i + vec2(0, 1)), d = at(i + vec2(1, 1));
        vec4 w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y), own = vec4(a.x, b.x, c.x, d.x);
        float cb = dot(w, clamp(own * 2.0, 0.0, 1.0)), cw = dot(w, clamp(-own * 2.0, 0.0, 1.0)), cov = max(cb, cw), flash = dot(w, vec4(a.y, b.y, c.y, d.y));
        float aa = fwidth(cov) * 0.8 + 1e-4, inside = smoothstep(0.5 - aa, 0.5 + aa, cov);
        if (inside * uOn < 0.004) discard;
        vec3 deep = cb > cw ? uDeep[0] : uDeep[1], body = cb > cw ? uBody[0] : uBody[1], hi = cb > cw ? uHi[0] : uHi[1];
        float sgn = cb > cw ? 1.0 : -1.0, sure = clamp(dot(w, abs(own)) / max(cov, 0.3), 0.0, 1.0);
        float wire = 1.0 - smoothstep(0.05, 0.05 + aa * 1.6, abs(cov - 0.56)), depth = smoothstep(0.55, 0.98, cov);
        // 流光：一道寬寬的亮帶斜斜掃過整片，黑白兩方方向相反
        float ph = (vW.x * 0.8 + vW.y * 0.55) * 0.9 - uTime * 1.3 * sgn, band = pow(0.5 + 0.5 * sin(ph), 7.0);
        float sh = n(vW * 1.7 + vec2(uTime * 0.35 * sgn, uTime * 0.16));
        vec3 col = mix(deep, body, depth * (0.55 + 0.45 * sh));
        col = mix(col, hi, band * 0.42 + (1.0 - depth) * 0.1);
        float al = mix(0.95, 0.86, depth) * mix(0.8, 1.0, sure);
        // 格線畫在琺瑯上：顏色再濃也數得清楚
        vec2 ld = abs(vG - clamp(floor(vG + 0.5), 0.0, uN - 1.0)) * uCell, lp = max(fwidth(vG) * uCell, vec2(1e-5)), hw = max(vec2(0.0125), lp * 0.5);
        vec2 on = step(abs(vG.yx - (uN - 1.0) * 0.5), vec2((uN - 1.0) * 0.5 + 0.015)), ln = clamp(0.5 + (hw - ld) / lp, 0.0, 1.0) * min(vec2(1.0), 0.0125 / hw) * on;
        col = mix(col, cb > cw ? uLine[0] : uLine[1], max(ln.x, ln.y) * 0.85);
        // 香檳金的星屑：每一小格隨機亮起又熄滅
        vec2 sg = vW * 2.6, si = floor(sg), sf = fract(sg) - 0.5; float sr = h(si), tw = 0.5 + 0.5 * sin(uTime * (2.4 + sr * 4.0) + sr * 40.0);
        vec2 sp = sf + (vec2(h(si + 3.1), h(si + 7.7)) - 0.5) * 0.5, q = abs(sp);
        float star = (smoothstep(0.1, 0.0, length(sp)) + smoothstep(0.022, 0.0, q.x) * smoothstep(0.34, 0.0, q.y) + smoothstep(0.022, 0.0, q.y) * smoothstep(0.34, 0.0, q.x)) * step(0.62, sr) * pow(tw, 6.0) * depth;
        col = mix(col, uGold * (0.85 + 0.9 * band), wire); al = max(al, wire * 0.95);
        col = mix(col, vec3(1.9, 1.55, 0.95), min(star, 1.0)); al = max(al, min(star, 1.0));
        col = mix(col, hi * 1.5 + 0.25, clamp(flash, 0.0, 1.0) * 0.85); al = max(al, flash * 0.9);
        al *= inside * uOn; gl_FragColor = vec4(col * al, al); }`,
  });
  let terr = null, terrCur = null, terrTarget = null, terrFlash = null;

  // ---------- 禁著點：現在不能下的那一格整格變紅（斜紋警示＋脈動外框），變成可以下就退掉 ----------
  const forbidMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `attribute float aOn, aHit; varying float vOn, vHit; varying vec2 vUv, vW;
      void main(){ vUv = uv; vOn = aOn; vHit = aHit; vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = wp.xz;
        gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform float uTime; varying float vOn, vHit; varying vec2 vUv, vW;
      void main(){
        if (vOn < 0.01) discard;
        vec2 q = abs(vUv - 0.5); float m = max(q.x, q.y);
        float fill = 1.0 - smoothstep(0.44, 0.5, m);
        float border = smoothstep(0.36, 0.44, m) * fill;
        float stripe = step(0.5, fract((vW.x + vW.y) * 3.2 - uTime * 0.6));
        float pulse = 0.75 + 0.25 * sin(uTime * 5.0);
        vec3 deep = vec3(0.7, 0.0, 0.0), hot = vec3(1.0, 0.02, 0.04);
        vec3 c = mix(deep, hot, stripe * 0.35 + border * pulse) + vec3(1.0, 0.55, 0.55) * vHit * 0.8;
        float a = fill * (0.88 + 0.06 * stripe + border * 0.1 * pulse + vHit * 0.1) * vOn;
        gl_FragColor = vec4(c, min(a, 0.95)); }`,
  });
  let forbid = null, forbidCur = null, forbidTarget = null, forbidHit = null;
  function buildForbid(n) {
    if (forbid) { group.remove(forbid); forbid.geometry.dispose(); }
    const geo = flat.clone();
    forbidCur = new Float32Array(n * n); forbidTarget = new Float32Array(n * n); forbidHit = new Float32Array(n * n);
    geo.setAttribute('aOn', new THREE.InstancedBufferAttribute(forbidCur, 1));
    geo.setAttribute('aHit', new THREE.InstancedBufferAttribute(forbidHit, 1));
    forbid = new THREE.InstancedMesh(geo, forbidMat, n * n);
    const m = new THREE.Matrix4();
    for (let i = 0; i < n * n; i++) { const p = board.pos(i, BOARD_Y + 0.008); m.makeScale(board.cell * 0.96, 1, board.cell * 0.96).setPosition(p); forbid.setMatrixAt(i, m); }
    forbid.frustumCulled = false; forbid.renderOrder = 2;
    group.add(forbid);
  }
  function buildTerr(n) {
    if (terr) { group.remove(terr); terr.geometry.dispose(); terrMat.uniforms.uField.value.dispose(); }
    terrCur = new Float32Array(n * n); terrTarget = new Float32Array(n * n); terrFlash = new Float32Array(n * n);
    terrMat.uniforms.uField.value = fieldTexture(n); terrMat.uniforms.uN.value = n; terrMat.uniforms.uCell.value = board.cell;
    terr = new THREE.Mesh(new THREE.PlaneGeometry(board.half * 2, board.half * 2).rotateX(-Math.PI / 2), terrMat);
    terr.position.y = BOARD_Y + 0.0035; terr.renderOrder = 1; terr.visible = false;
    group.add(terr);
  }
  function drawTerr() {
    const tex = terrMat.uniforms.uField.value, d = tex.image.data; let any = false;
    for (let i = 0; i < terrCur.length; i++) { d[i * 2] = terrCur[i]; d[i * 2 + 1] = terrFlash[i]; if (terrCur[i] !== 0) any = true; }
    tex.needsUpdate = true; terr.visible = any;
  }

  stage.onFrame((dt, t) => {
    lockMat.uniforms.uTime.value = t; sealMat.uniforms.uTime.value = t; auraMat.uniforms.uTime.value = t;
    for (const l of locks) if (l.mark) { l.mark.position.y = BOARD_Y + 0.6 + Math.sin(t * 4) * 0.06; l.mark.rotation.y = t * 1.8; }
    auraMat.uniforms.uOn.value += ((auraOn ? 1 : 0) - auraMat.uniforms.uOn.value) * Math.min(1, dt * 4);
    terrMat.uniforms.uTime.value = t; forbidMat.uniforms.uTime.value = t;
    if (forbid) {
      let changed = false, any = false;
      for (let i = 0; i < forbidCur.length; i++) {
        const d = forbidTarget[i] - forbidCur[i]; if (Math.abs(d) > 0.002) { forbidCur[i] += d * Math.min(1, dt * 9); changed = true; } else if (d !== 0) { forbidCur[i] = forbidTarget[i]; changed = true; }
        if (forbidHit[i] > 0) { forbidHit[i] = Math.max(0, forbidHit[i] - dt * 1.8); changed = true; }
        if (forbidCur[i] > 0 || forbidTarget[i] > 0) any = true;
      }
      forbid.visible = any;   // 沒有禁著點時整層不畫
      if (changed) { forbid.geometry.attributes.aOn.needsUpdate = true; forbid.geometry.attributes.aHit.needsUpdate = true; }
    }
    if (terr) {
      let changed = false;
      for (let i = 0; i < terrCur.length; i++) {
        const d = terrTarget[i] - terrCur[i]; if (Math.abs(d) > 0.002) { terrCur[i] += d * Math.min(1, dt * 2.5); changed = true; } else if (d !== 0) { terrCur[i] = terrTarget[i]; changed = true; }
        if (terrFlash[i] > 0) { terrFlash[i] = Math.max(0, terrFlash[i] - dt * 1.6); changed = true; }
      }
      if (changed) drawTerr();
    }
    if (aura && auraTarget) {
      let changed = false;
      for (let i = 0; i < auraCur.length; i++) { const d = auraTarget[i] - auraCur[i]; if (Math.abs(d) > 0.002) { auraCur[i] += d * Math.min(1, dt * 3); changed = true; } }
      if (changed) { const tex = auraMat.uniforms.uField.value, d = tex.image.data; for (let i = 0; i < auraCur.length; i++) d[i * 2] = auraCur[i]; tex.needsUpdate = true; }
      aura.visible = auraMat.uniforms.uOn.value > 0.004;
    }
  });

  return {
    group,
    /** 更新叫吃標記。groups: [{ stones:[i...], liberty:i }]。回傳是否有新的叫吃（給鏡頭／音效用） */
    setAtari(groups) {
      for (const l of locks) { group.remove(l.ring); if (l.mark) group.remove(l.mark); }
      locks = [];
      for (const gp of groups) {
        for (const i of gp.stones) {
          const ring = new THREE.Mesh(flat, lockMat);
          ring.position.copy(board.pos(i, BOARD_Y + 0.012)); ring.scale.setScalar(board.cell * 1.15); ring.renderOrder = 4;
          group.add(ring); locks.push({ ring });
        }
        const mark = new THREE.Mesh(markGeo, markMat), ring = new THREE.Mesh(flat, lockMat);
        mark.position.copy(board.pos(gp.liberty, BOARD_Y + 0.6)); mark.scale.setScalar(board.cell / 0.74);
        ring.position.copy(board.pos(gp.liberty, BOARD_Y + 0.012)); ring.scale.setScalar(board.cell * 0.72); ring.renderOrder = 4;
        group.add(ring, mark); locks.push({ ring, mark });
      }
    },
    /** 劫的禁著點：-1 收起 */
    setKo(i) {
      if (i === sealAt) return;
      sealAt = i;
      if (i < 0) { tween(250, (k) => { sealMat.uniforms.uK.value = 1 - k; }).then(() => { if (sealAt < 0) seal.visible = false; }); return; }
      seal.visible = true;
      seal.position.copy(board.pos(i, BOARD_Y + 0.02)); seal.scale.setScalar(board.cell * 1.1);
      tween(450, (k) => { sealMat.uniforms.uK.value = k; seal.position.y = BOARD_Y + 0.02 + Math.sin(k * Math.PI) * 0.25; }, { ease: ease.outCubic });
    },
    /** 禁著點：半球結界彈開＋火花 */
    barrier(i) {
      const at = board.pos(i, BOARD_Y);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(board.cell * 0.55, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: tone(0xff1f38), transparent: true, opacity: 0.8, depthWrite: false, wireframe: true, toneMapped: false }));
      dome.position.copy(at); group.add(dome);
      particles.burst({ at: at.clone().setY(BOARD_Y + 0.3), count: 60, speed: 3, up: 0.9, color: 0xffd0d4, color2: 0xff3b4a, size: 0.06, life: 0.4, drag: 0.05, gravity: 5 });
      tween(380, (k) => { dome.scale.setScalar(1 + k * 0.5); dome.material.opacity = 0.8 * (1 - k); }, { ease: ease.outCubic })
        .then(() => { group.remove(dome); dome.geometry.dispose(); dome.material.dispose(); });
    },
    /** 勢力光暈：ownership（黑方視角 -1..1） */
    setAura(on, ownership) {
      auraOn = on;
      if (!aura || auraCur.length !== board.n * board.n) buildAura(board.n);
      if (ownership) auraTarget.set(ownership);
    },
    /** 地盤流光：terr 為每個點的值（黑方 >0、白方 <0、非地盤 0）。新佔領（或易主）的點會閃一下並回傳數量 */
    setTerritory(values) {
      if (!terr || terrCur.length !== board.n * board.n) buildTerr(board.n);
      let fresh = 0;
      for (let i = 0; i < terrTarget.length; i++) {
        const v = values ? values[i] || 0 : 0;
        if (v !== 0 && (terrTarget[i] === 0 || Math.sign(v) !== Math.sign(terrTarget[i]))) { terrFlash[i] = 1; fresh++; }
        terrTarget[i] = v;
      }
      return fresh;
    },
    resize() { buildAura(board.n); buildTerr(board.n); buildForbid(board.n); this.setAtari([]); this.setKo(-1); },
    /** 禁著點：list＝現在不能下的點（空陣列＝全部退掉） */
    setForbidden(list) {
      if (!forbid || forbid.count !== board.n * board.n) buildForbid(board.n);
      forbidTarget.fill(0); for (const i of list) forbidTarget[i] = 1;
    },
    /** 點了禁著點：那一格閃亮一下 */
    hitForbidden(i) { if (forbidHit && i >= 0 && i < forbidHit.length) { forbidHit[i] = 1; forbidTarget[i] = 1; } },
  };
}

/** 從棋盤找出所有叫吃中的棋串 */
export function findAtari(b) {
  const out = [], seen = new Uint8Array(b.area);
  for (let i = 0; i < b.area; i++) {
    if (b.stones[i] === EMPTY || seen[i]) continue;
    const grp = [], libs = []; b.chain(i, grp, libs);
    for (const p of grp) seen[p] = 1;
    if (libs.length === 1) out.push({ stones: grp, liberty: libs[0], color: b.stones[i] });
  }
  return out;
}

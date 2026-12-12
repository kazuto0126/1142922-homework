// 規則視覺化：叫吃鎖定環、打劫封印、禁著點結界彈開、勢力光暈（地氣）。
import * as THREE from 'three';
import { EMPTY } from '../go/board.js';
import { BOARD_Y } from '../stage/board.js';
import { tween, ease } from '../stage/tween.js';

export function createRuleFx({ stage, board, particles }) {
  const group = new THREE.Group(); stage.scene.add(group);
  const flat = new THREE.PlaneGeometry(1, 1); flat.rotateX(-Math.PI / 2);

  // ---------- 叫吃：緋紅鎖定環（每顆子一環）＋唯一氣點的倒三角 ----------
  const lockMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uTime; varying vec2 vUv;
      void main(){ vec2 q = vUv - 0.5; float r = length(q) * 2.0, a = atan(q.y, q.x);
        float ring = smoothstep(0.78, 0.86, r) * smoothstep(1.0, 0.92, r);
        float ticks = step(0.55, fract(a / 6.2832 * 8.0 + uTime * 0.25)) * smoothstep(0.62, 0.7, r) * smoothstep(0.8, 0.72, r);
        float pulse = 0.65 + 0.35 * sin(uTime * 5.65);
        float alpha = (ring + ticks * 0.8) * pulse;
        gl_FragColor = vec4(vec3(1.0, 0.23, 0.29) * alpha * 1.8, alpha); }`,
  });
  const markGeo = new THREE.ConeGeometry(0.12, 0.22, 3); markGeo.rotateX(Math.PI);
  const markMat = new THREE.MeshBasicMaterial({ color: 0xff3b4a, transparent: true, opacity: 0.9, toneMapped: false });
  let locks = [];

  // ---------- 打劫：旋轉封印陣 ----------
  const sealMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uK: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uTime, uK; varying vec2 vUv;
      void main(){ vec2 q = vUv - 0.5; float r = length(q) * 2.0, a = atan(q.y, q.x);
        float c1 = smoothstep(0.02, 0.0, abs(r - 0.92)), c2 = smoothstep(0.015, 0.0, abs(r - 0.62));
        float spokes = smoothstep(0.03, 0.0, abs(fract((a + uTime * 0.8) / 6.2832 * 12.0) - 0.5) * 0.4) * step(0.62, r) * step(r, 0.92);
        float tri = 0.0; for (int k = 0; k < 3; k++) { float ang = uTime * -1.2 + float(k) * 2.0944; vec2 d = vec2(cos(ang), sin(ang));
          tri += smoothstep(0.02, 0.0, abs(dot(q * 2.0, vec2(-d.y, d.x)) )) * step(r, 0.62) * 0.5; }
        float alpha = (c1 + c2 + spokes * 0.7 + tri) * uK;
        gl_FragColor = vec4(vec3(0.79, 0.84, 1.0) * alpha * 1.6, alpha); }`,
  });
  const seal = new THREE.Mesh(flat, sealMat); seal.visible = false; group.add(seal);
  let sealAt = -1;

  // ---------- 勢力光暈：每個交叉點一塊地氣 ----------
  const auraMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uOn: { value: 0 }, uTime: { value: 0 } },
    vertexShader: 'attribute float aOwn; varying float vOwn; varying vec2 vUv; void main(){ vUv = uv; vOwn = aOwn; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uOn, uTime; varying float vOwn; varying vec2 vUv;
      void main(){ vec2 q = vUv - 0.5; float d = 1.0 - smoothstep(0.1, 0.5, length(q));
        vec3 col = vOwn > 0.0 ? vec3(0.42, 0.12, 0.9) : vec3(1.0, 0.48, 0.05);
        float a = d * min(abs(vOwn), 1.0) * 0.28 * uOn * (0.85 + 0.15 * sin(uTime * 1.5 + vUv.x * 6.0));
        gl_FragColor = vec4(col * a * 2.0, a); }`,
  });
  let aura = null, auraOn = false, auraTarget = null, auraCur = null;
  function buildAura(n) {
    if (aura) { group.remove(aura); aura.geometry.dispose(); }
    const geo = flat.clone();
    const own = new Float32Array(n * n);
    geo.setAttribute('aOwn', new THREE.InstancedBufferAttribute(own, 1));
    aura = new THREE.InstancedMesh(geo, auraMat, n * n);
    const m = new THREE.Matrix4();
    for (let i = 0; i < n * n; i++) { const p = board.pos(i, BOARD_Y + 0.006); m.makeScale(board.cell * 1.05, 1, board.cell * 1.05).setPosition(p); aura.setMatrixAt(i, m); }
    aura.frustumCulled = false;
    group.add(aura);
    auraCur = own; auraTarget = new Float32Array(n * n);
  }

  // ---------- 地盤流光：確定被某方圍住的空點，鋪上會流動的光（黑＝紫、白＝橘），新佔領時閃一下 ----------
  const terrMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.NormalBlending, toneMapped: false,   // 一般混色：淺色木盤上也看得出顏色（加法混色只會變白）
    uniforms: { uTime: { value: 0 }, uOn: { value: 1 } },
    vertexShader: `attribute float aOwn, aFlash; varying float vOwn, vFlash; varying vec2 vUv, vW;
      void main(){ vUv = uv; vOwn = aOwn; vFlash = aFlash; vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = wp.xz;
        gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform float uTime, uOn; varying float vOwn, vFlash; varying vec2 vUv, vW;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main(){
        float o = abs(vOwn); if (o < 0.01) discard;
        float sgn = vOwn > 0.0 ? 1.0 : -1.0;
        bool mine = vOwn > 0.0;
        // 玩家（黑）＝高級紫：深紫水晶底、流光是亮紫，星芒帶一點香檳金；電腦（白）＝亮橘：飽和的橘底、流光偏金黃
        vec3 col = mine ? vec3(0.26, 0.02, 0.6) : vec3(1.0, 0.27, 0.0);
        vec3 hi = mine ? vec3(0.6, 0.22, 1.0) : vec3(1.0, 0.5, 0.02);
        vec3 sparkCol = mine ? vec3(1.0, 0.88, 0.62) : vec3(1.0, 0.95, 0.75);
        // 世界座標上的斜向流光帶：相鄰格子接得起來，整片地盤像一條光河；黑白兩方流向相反
        float ph = (vW.x * 0.8 + vW.y * 0.55) * 1.6 - uTime * 2.2 * sgn;
        float band = pow(0.5 + 0.5 * sin(ph), 10.0);
        float band2 = pow(0.5 + 0.5 * sin(ph * 0.47 + 1.7 + uTime * 0.6), 6.0) * 0.5;
        float sh = n(vW * 3.0 + vec2(uTime * 0.9 * sgn, uTime * 0.4));
        vec2 q = abs(vUv - 0.5); float edge = 1.0 - smoothstep(0.36, 0.5, max(q.x, q.y));   // 格子邊緣稍微收一點，不會糊成一片
        float pulse = 1.0 - smoothstep(0.0, 0.5, length(vUv - 0.5)) ;
        float a = o * edge * (0.74 + 0.06 * sh + band * 0.18 + band2 * 0.06) + vFlash * (0.2 + pulse * 0.6);
        a = min(a, 0.9);
        a *= uOn;
        // 閃爍的光點：每一小格隨機亮起又熄滅，像星屑在地盤上跳
        vec2 sg = vW * 3.2, si = floor(sg), sf = fract(sg) - 0.5;
        float sr = h(si), tw = 0.5 + 0.5 * sin(uTime * (3.0 + sr * 5.0) + sr * 40.0);
        vec2 sp = sf + (vec2(h(si + 3.1), h(si + 7.7)) - 0.5) * 0.5;
        float star = smoothstep(0.22, 0.0, length(sp)) + smoothstep(0.03, 0.0, abs(sp.x)) * smoothstep(0.42, 0.0, abs(sp.y)) + smoothstep(0.03, 0.0, abs(sp.y)) * smoothstep(0.42, 0.0, abs(sp.x));   // 圓點＋十字星芒
        float spark = star * step(0.5, sr) * pow(tw, 5.0);
        float breathe = 0.85 + 0.15 * sin(uTime * 2.4 + (vW.x - vW.y) * 0.8);
        vec3 c = mix(col, hi, clamp(band * 0.9 + band2 * 0.4 + sh * 0.15, 0.0, 1.0)) * breathe + sparkCol * spark * 1.6 * o + hi * vFlash * pulse * 0.9;
        a = max(a, spark * o * 0.95 * uOn);
        gl_FragColor = vec4(c, a); }`,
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
    if (terr) { group.remove(terr); terr.geometry.dispose(); }
    const geo = flat.clone();
    terrCur = new Float32Array(n * n); terrTarget = new Float32Array(n * n); terrFlash = new Float32Array(n * n);
    geo.setAttribute('aOwn', new THREE.InstancedBufferAttribute(terrCur, 1));
    geo.setAttribute('aFlash', new THREE.InstancedBufferAttribute(terrFlash, 1));
    terr = new THREE.InstancedMesh(geo, terrMat, n * n);
    const m = new THREE.Matrix4();
    for (let i = 0; i < n * n; i++) { const p = board.pos(i, BOARD_Y + 0.004); m.makeScale(board.cell, 1, board.cell).setPosition(p); terr.setMatrixAt(i, m); }
    terr.frustumCulled = false; terr.renderOrder = 1;
    group.add(terr);
  }

  stage.onFrame((dt, t) => {
    lockMat.uniforms.uTime.value = t; sealMat.uniforms.uTime.value = t; auraMat.uniforms.uTime.value = t;
    for (const l of locks) if (l.mark) l.mark.position.y = BOARD_Y + 0.55 + Math.sin(t * 4) * 0.06;
    auraMat.uniforms.uOn.value += ((auraOn ? 1 : 0) - auraMat.uniforms.uOn.value) * Math.min(1, dt * 4);
    terrMat.uniforms.uTime.value = t; forbidMat.uniforms.uTime.value = t;
    if (forbid) {
      let changed = false;
      for (let i = 0; i < forbidCur.length; i++) {
        const d = forbidTarget[i] - forbidCur[i]; if (Math.abs(d) > 0.002) { forbidCur[i] += d * Math.min(1, dt * 9); changed = true; } else if (d !== 0) { forbidCur[i] = forbidTarget[i]; changed = true; }
        if (forbidHit[i] > 0) { forbidHit[i] = Math.max(0, forbidHit[i] - dt * 1.8); changed = true; }
      }
      if (changed) { forbid.geometry.attributes.aOn.needsUpdate = true; forbid.geometry.attributes.aHit.needsUpdate = true; }
    }
    if (terr) {
      let changed = false;
      for (let i = 0; i < terrCur.length; i++) {
        const d = terrTarget[i] - terrCur[i]; if (Math.abs(d) > 0.002) { terrCur[i] += d * Math.min(1, dt * 2.5); changed = true; } else if (d !== 0) { terrCur[i] = terrTarget[i]; changed = true; }
        if (terrFlash[i] > 0) { terrFlash[i] = Math.max(0, terrFlash[i] - dt * 1.6); changed = true; }
      }
      if (changed) { terr.geometry.attributes.aOwn.needsUpdate = true; terr.geometry.attributes.aFlash.needsUpdate = true; }
    }
    if (aura && auraTarget) {
      let changed = false;
      for (let i = 0; i < auraCur.length; i++) { const d = auraTarget[i] - auraCur[i]; if (Math.abs(d) > 0.002) { auraCur[i] += d * Math.min(1, dt * 3); changed = true; } }
      if (changed) aura.geometry.attributes.aOwn.needsUpdate = true;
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
          ring.position.copy(board.pos(i, BOARD_Y + 0.012)); ring.scale.setScalar(board.cell * 1.15);
          group.add(ring); locks.push({ ring });
        }
        const mark = new THREE.Mesh(markGeo, markMat);
        mark.position.copy(board.pos(gp.liberty, BOARD_Y + 0.55)); mark.scale.setScalar(board.cell / 0.74);
        group.add(mark); locks.push({ ring: new THREE.Object3D(), mark });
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
        new THREE.MeshBasicMaterial({ color: 0xff6b78, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, wireframe: true, toneMapped: false }));
      dome.position.copy(at); group.add(dome);
      particles.burst({ at: at.clone().setY(BOARD_Y + 0.3), count: 60, speed: 3, up: 0.9, color: 0xffd0d4, color2: 0xff3b4a, size: 0.06, life: 0.4, drag: 0.05, gravity: 5 });
      tween(380, (k) => { dome.scale.setScalar(1 + k * 0.5); dome.material.opacity = 0.6 * (1 - k); }, { ease: ease.outCubic })
        .then(() => { group.remove(dome); dome.geometry.dispose(); dome.material.dispose(); });
    },
    /** 勢力光暈：ownership（黑方視角 -1..1） */
    setAura(on, ownership) {
      auraOn = on;
      if (!aura || aura.count !== board.n * board.n) buildAura(board.n);
      if (ownership) auraTarget.set(ownership);
    },
    /** 地盤流光：terr 為每個點的值（黑方 >0、白方 <0、非地盤 0）。新佔領（或易主）的點會閃一下並回傳數量 */
    setTerritory(values) {
      if (!terr || terr.count !== board.n * board.n) buildTerr(board.n);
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

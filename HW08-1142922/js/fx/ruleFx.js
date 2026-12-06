// 規則視覺化：叫吃鎖定環、打劫封印、禁著點結界彈開；勢力交給棋盤的查克拉地脈（board.setFlow）。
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

  stage.onFrame((dt, t) => {
    lockMat.uniforms.uTime.value = t; sealMat.uniforms.uTime.value = t;
    for (const l of locks) if (l.mark) l.mark.position.y = BOARD_Y + 0.55 + Math.sin(t * 4) * 0.06;
  });

  return {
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
    /** 勢力：改由棋盤刻線裡的查克拉地脈顯示（ownership 黑方視角 -1..1） */
    setAura(on, ownership) { board.setFlow(on, ownership); },
    resize() { this.setAtari([]); this.setKo(-1); },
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

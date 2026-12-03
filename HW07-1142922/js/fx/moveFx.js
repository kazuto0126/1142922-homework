// 招式特效零件：每顆棋子翻面時的地面印記，以及各等級的招牌「投射物」（落石、泡泡、裂縫、浪、水炮、光球、岩刃）。
// 投射物都會算好抵達時間，剛好在那顆棋子開始翻面的瞬間打中它。
import * as THREE from 'three';

const rand = (a, b) => a + Math.random() * (b - a);

// ---------- 地面印記貼圖（程式畫的，不用圖片檔） ----------
function canvasTex(draw, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const TEX = {};
function tex(kind) {
  if (TEX[kind]) return TEX[kind];
  if (kind === 'crack') TEX[kind] = canvasTex((g, s) => { // 放射狀的岩漿裂紋
    g.translate(s / 2, s / 2); g.lineCap = 'round';
    for (let k = 0; k < 9; k++) {
      let a = (k / 9) * Math.PI * 2 + rand(-0.2, 0.2), x = 0, y = 0, w = 9;
      g.beginPath(); g.moveTo(0, 0);
      for (let j = 0; j < 6; j++) {
        a += rand(-0.5, 0.5); const len = rand(12, 22); x += Math.cos(a) * len; y += Math.sin(a) * len;
        g.lineTo(x, y);
        if (j === 2 && Math.random() < 0.7) { const b = a + rand(-1, 1); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * 26, y + Math.sin(b) * 26); g.moveTo(x, y); }
      }
      g.strokeStyle = 'rgba(255,170,60,1)'; g.lineWidth = w; g.shadowColor = '#ff5a10'; g.shadowBlur = 14; g.stroke();
      g.strokeStyle = 'rgba(255,245,200,1)'; g.lineWidth = 3; g.shadowBlur = 0; g.stroke();
    }
    const r = g.createRadialGradient(0, 0, 0, 0, 0, 40); r.addColorStop(0, 'rgba(255,230,150,1)'); r.addColorStop(1, 'rgba(255,90,20,0)');
    g.fillStyle = r; g.beginPath(); g.arc(0, 0, 40, 0, 7); g.fill();
  });
  if (kind === 'ripple') TEX[kind] = canvasTex((g, s) => { // 同心水紋
    g.translate(s / 2, s / 2);
    for (let k = 0; k < 4; k++) {
      const r = 30 + k * 26; g.beginPath(); g.arc(0, 0, r, 0, 7);
      g.strokeStyle = `rgba(190,245,255,${1 - k * 0.22})`; g.lineWidth = 7 - k; g.shadowColor = '#2ab0ff'; g.shadowBlur = 12; g.stroke();
    }
  });
  if (kind === 'glow') TEX[kind] = canvasTex((g, s) => {
    const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, s, s);
  }, 128);
  return TEX[kind];
}

export function createMoveFx(scene, fx) {
  const live = []; // { obj, t, dur, update(k, dt), done() }
  const add = (obj, dur, update, done) => { scene.add(obj); live.push({ obj, t: 0, dur, update, done }); };
  // 材質不 dispose（避免著色器被刪掉、下次重新編譯卡頓），只釋放這個特效自己建的幾何
  const kill = o => { o.removeFromParent(); o.traverse(n => { if (n.geometry?.userData.own) n.geometry.dispose(); }); };

  const planeGeo = new THREE.PlaneGeometry(1, 1); planeGeo.rotateX(-Math.PI / 2);
  const rockGeo = new THREE.DodecahedronGeometry(0.4, 0);
  const bubbleGeo = new THREE.SphereGeometry(0.22, 18, 12);
  const orbGeo = new THREE.SphereGeometry(0.28, 20, 14);
  const bladeGeo = new THREE.ConeGeometry(0.22, 1, 4, 1); bladeGeo.translate(0, 0.5, 0);

  const additive = (color, opacity = 1, extra = {}) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, forceSinglePass: true, ...extra });
  const fresnel = color => new THREE.ShaderMaterial({ // 泡泡：邊緣亮、中間透明
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uC: { value: new THREE.Color(color) }, uA: { value: 1 } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
    fragmentShader: 'uniform vec3 uC; uniform float uA; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.-abs(dot(vN,vV)),2.2); float h = pow(max(dot(vN, normalize(vec3(-.4,.7,.5))),0.),24.); gl_FragColor = vec4(uC*(f*2.8+.15)+vec3(h*1.5), (f+.12+h)*uA); }',
  });

  /** 地面印記：紅＝岩漿裂紋（亮→冷卻成暗紅），藍＝擴散的水紋 */
  function decal(at, kind, { size = 1.6, ms = 1400, grow = 1 } = {}) {
    const mat = additive(kind === 'crack' ? 0xffffff : 0xffffff, 1, { map: tex(kind), side: THREE.FrontSide });
    const m = new THREE.Mesh(planeGeo, mat);
    m.position.set(at.x, 0.062 + Math.random() * 0.004, at.z); m.rotation.y = rand(0, 6.3);
    add(m, ms / 1000, k => {
      const s = kind === 'ripple' ? size * (0.4 + grow * k) : size * (0.6 + 0.4 * Math.min(1, k * 6));
      m.scale.set(s, 1, s);
      if (kind === 'crack') mat.color.setRGB(1, 0.55 + 0.45 * (1 - k), 0.35 * (1 - k)); // 由白熱冷卻成紅
      mat.opacity = kind === 'ripple' ? 1 - k : (k < 0.5 ? 1 : 1 - (k - 0.5) * 2);
    });
  }
  function glow(at, color, { size = 1.4, ms = 500, y = 0.07 } = {}) {
    const mat = additive(color, 0, { map: tex('glow'), side: THREE.FrontSide });
    const m = new THREE.Mesh(planeGeo, mat); m.position.set(at.x, y, at.z);
    add(m, ms / 1000, k => { m.scale.setScalar(size * (0.3 + 0.7 * k)); mat.opacity = Math.min(1, k * 1.4); });
  }

  return {
    decal, glow,

    /** 每一顆翻面都有：紅＝裂紋＋往上噴的火星；藍＝水冠＋水紋 */
    flipMark(at, red) {
      if (red) {
        decal(at, 'crack', { size: 1.25, ms: 1500 });
        fx.emit({ at: at.clone().setY(0.15), count: 10, palette: 'gold', speed: 0.8, up: 5, life: 0.7, gravity: 5, size: 0.1, radius: 0.25 });
      } else {
        decal(at, 'ripple', { size: 0.9, ms: 900, grow: 1.4 });
        for (let k = 0; k < 14; k++) { // 一圈往外往上噴的水冠
          const a = (k / 14) * Math.PI * 2;
          fx.emit({ at: new THREE.Vector3(at.x + Math.cos(a) * 0.38, 0.12, at.z + Math.sin(a) * 0.38), count: 1, palette: 'water', speed: 0.01, up: 3.2, life: 0.55, gravity: 10, size: 0.12, vx: Math.cos(a) * 1.3, vz: Math.sin(a) * 1.3, radius: 0 });
        }
      }
    },

    /** 紅 1 級「岩崩」：岩塊從天而降，砸在被翻的棋子上 */
    rock(to, arriveMs) {
      const m = new THREE.Mesh(rockGeo, new THREE.MeshStandardMaterial({ color: 0x5a3a2a, emissive: 0xff3a0a, emissiveIntensity: 0.12, roughness: 0.95, flatShading: true }));
      const from = new THREE.Vector3(to.x + rand(-1.2, 1.2), rand(6, 7.5), to.z + rand(-1.5, -0.5)), spin = new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9));
      m.scale.setScalar(rand(0.8, 1.25)); m.position.copy(from);
      add(m, arriveMs / 1000 + 0.18, (k, dt, t) => {
        const kk = Math.min(1, t / (arriveMs / 1000));
        m.position.lerpVectors(from, to.clone().setY(0.42), kk * kk);
        m.rotation.x += spin.x * dt; m.rotation.y += spin.y * dt; m.rotation.z += spin.z * dt;
        if (kk < 1) fx.emit({ at: m.position.clone(), count: 1, palette: Math.random() < 0.5 ? 'smoke' : 'lava', speed: 0.2, up: 0.3, life: 0.5, gravity: -1, size: 0.26, radius: 0.15 }); // 拖著煙和火星
        if (kk >= 1) m.scale.multiplyScalar(0.7); // 砸碎
      });
      setTimeout(() => {
        fx.emit({ at: to.clone().setY(0.3), count: 14, palette: 'rock', speed: 3, up: 3.5, life: 0.8, gravity: 14, size: 0.2, dragK: 0.4 });
        fx.emit({ at: to.clone().setY(0.3), count: 10, palette: 'lava', speed: 2, up: 2, life: 0.5, size: 0.14 });
      }, arriveMs);
    },

    /** 藍 1 級「泡沫光線」：一串泡泡從落子點飄向被翻的棋子，碰到就破 */
    bubbles(from, to, arriveMs) {
      for (let j = 0; j < 4; j++) {
        const m = new THREE.Mesh(bubbleGeo, fresnel(0x6ad8ff));
        const lag = j * 0.06, side = rand(-0.6, 0.6), s = rand(0.7, 1.2);
        m.scale.setScalar(s);
        add(m, arriveMs / 1000 + 0.1, (k, dt, t) => {
          const kk = Math.min(1, Math.max(0, (t - lag) / (arriveMs / 1000 - lag)));
          const p = new THREE.Vector3().lerpVectors(from, to, kk);
          const perp = new THREE.Vector3(-(to.z - from.z), 0, to.x - from.x).normalize();
          p.addScaledVector(perp, Math.sin(kk * Math.PI) * side + Math.sin(t * 14 + j) * 0.06);
          p.y = 0.45 + Math.sin(kk * Math.PI) * 0.9;
          m.position.copy(p); m.visible = t >= lag;
          m.material.uniforms.uA.value = kk >= 1 ? 0 : 1;
        });
      }
      setTimeout(() => { fx.emit({ at: to.clone().setY(0.45), count: 12, palette: 'water', speed: 2.2, up: 1.5, life: 0.45, size: 0.1, gravity: 3 }); fx.ring(to, 0xbff4ff, { to: 0.8, ms: 380, opacity: 0.8 }); }, arriveMs);
    },

    /** 紅 2 級「地震」：鋸齒狀的岩漿裂縫一節一節裂向被翻的棋子 */
    fissure(from, to, arriveMs) {
      const n = 5, pts = [from.clone()];
      const perp = new THREE.Vector3(-(to.z - from.z), 0, to.x - from.x).normalize();
      for (let i = 1; i < n; i++) pts.push(new THREE.Vector3().lerpVectors(from, to, i / n).addScaledVector(perp, rand(-0.28, 0.28)));
      pts.push(to.clone());
      for (let i = 0; i < n; i++) setTimeout(() => {
        fx.beam(pts[i], pts[i + 1], 0xff4a10, { ms: 1300, width: 0.2 });
        fx.beam(pts[i], pts[i + 1], 0xffe0a0, { ms: 900, width: 0.06, y: 0.056 });
        fx.emit({ at: pts[i + 1].clone().setY(0.1), count: 5, palette: 'smoke', speed: 0.6, up: 1.2, life: 0.9, gravity: -0.5, size: 0.3 });
      }, (arriveMs / n) * i);
    },

    /** 藍 2 級「衝浪」：一道捲起的浪從落子點那一側橫掃過棋盤 */
    wave(dir, ms) {
      const g = new THREE.PlaneGeometry(10, 2.4, 40, 16); g.userData.own = true;
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) { // 把平面彎成捲浪的斷面
        const v = (pos.getY(i) + 1.2) / 2.4, ang = v * Math.PI * 1.15; // 底部貼地、上緣往前捲過頭
        pos.setXYZ(i, pos.getX(i), Math.sin(ang) * 1.1 * (0.6 + 0.4 * v), -Math.cos(ang) * 1.1 + v * 0.5);
      }
      g.computeVertexNormals();
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending,
        uniforms: { uA: { value: 0 }, uT: { value: 0 } },
        vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: 'uniform float uA; uniform float uT; varying vec2 vU; void main(){ float crest = smoothstep(.55,1.,vU.y); float foam = step(.82, fract(sin(floor(vU.x*60.+uT*20.)*12.9898)*43758.5)); vec3 c = mix(vec3(.04,.35,.8), vec3(.85,.97,1.), crest*.8+foam*crest*.6); gl_FragColor = vec4(c, (.06+.94*crest*crest)*uA*smoothstep(0.,.1,vU.x)*smoothstep(1.,.9,vU.x)); }',
      });
      const m = new THREE.Mesh(g, mat);
      const ang = Math.atan2(dir.x, dir.z); m.rotation.y = ang;
      const start = dir.clone().multiplyScalar(-6.5), end = dir.clone().multiplyScalar(6.5);
      add(m, ms / 1000, (k, dt, t) => {
        m.position.lerpVectors(start, end, k); m.position.y = 0.05;
        mat.uniforms.uA.value = Math.sin(k * Math.PI) * 1.1; mat.uniforms.uT.value = t;
        const crest = m.position.clone().add(new THREE.Vector3(0, 1.1, 0));
        const side = new THREE.Vector3(dir.z, 0, -dir.x);
        const on = Math.sin(k * Math.PI);
        for (let j = 0; j < 12; j++) fx.emit({ at: crest.clone().addScaledVector(side, rand(-4.6, 4.6)).setY(rand(0.5, 1.4)), count: 1, palette: 'water', speed: 0.4, up: 2.4 * on, life: 0.6, gravity: 7, size: rand(0.12, 0.26), vx: dir.x * 4.5, vz: dir.z * 4.5, radius: 0 }); // 浪頭的白沫
        if (Math.random() < 0.35) decal(m.position.clone().addScaledVector(side, rand(-3.5, 3.5)), 'ripple', { size: 0.9, ms: 900, grow: 1.5 }); // 浪走過留下的水紋
      });
    },

    /** 紅 3 級「大地之力」：被翻的棋子底下先發光，翻面瞬間噴出岩漿 */
    groundGlow(to, arriveMs) { glow(to, 0xff5a10, { size: 1.1, ms: arriveMs }); },
    geyser(to) {
      fx.pillar(to, 1, { h: 1.6, r: 0.28, ms: 900 });
      fx.emit({ at: to.clone().setY(0.2), count: 36, palette: 'lava', speed: 0.8, up: 9, spread: 0.4, life: 1.0, gravity: 9, size: 0.2, radius: 0.15 });
    },

    /** 藍 3 級「水炮」：一道道高壓水柱從落子點劃弧線打到被翻的棋子 */
    jet(from, to, arriveMs) {
      const mid = new THREE.Vector3().lerpVectors(from, to, 0.5); mid.y = 1.6 + from.distanceTo(to) * 0.35;
      const curve = new THREE.QuadraticBezierCurve3(from.clone().setY(0.35), mid, to.clone().setY(0.3));
      const g = new THREE.TubeGeometry(curve, 40, 0.07, 8, false); g.userData.own = true;
      const total = g.index.count;
      const m = new THREE.Mesh(g, additive(0x7ae4ff, 0.9));
      add(m, arriveMs / 1000 + 0.35, (k, dt, t) => {
        const kk = Math.min(1, t / (arriveMs / 1000));
        const tail = Math.max(0, (t - arriveMs / 1000) / 0.35);
        const startIdx = Math.floor(total * tail / 6) * 6, endIdx = Math.floor(total * kk / 6) * 6;
        g.setDrawRange(startIdx, Math.max(0, endIdx - startIdx));
        const head = curve.getPoint(kk);
        if (kk < 1) fx.emit({ at: head, count: 1, palette: 'water', speed: 0.4, up: 0.2, life: 0.35, gravity: 3, size: 0.1, radius: 0 });
      });
      setTimeout(() => { fx.emit({ at: to.clone().setY(0.3), count: 22, palette: 'water', speed: 2.6, up: 3.5, life: 0.7, gravity: 10, size: 0.14 }); decal(to, 'ripple', { size: 1.1, ms: 800 }); }, arriveMs);
    },

    /** 紅 4 級「斷崖之劍」：翻面瞬間，每顆棋子周圍竄出三把岩刃 */
    blades(to) {
      for (let j = 0; j < 3; j++) {
        const a = (j / 3) * Math.PI * 2 + rand(0, 2), p = new THREE.Vector3(to.x + Math.cos(a) * 0.42, 0, to.z + Math.sin(a) * 0.42);
        const m = new THREE.Mesh(bladeGeo, new THREE.MeshStandardMaterial({ color: 0x5a1a10, emissive: 0xff3010, emissiveIntensity: 1.4, roughness: 0.4, metalness: 0.2, flatShading: true }));
        m.position.copy(p); m.rotation.set(Math.cos(a) * 0.45, rand(0, 6), -Math.sin(a) * 0.45);
        const h = rand(1.0, 1.6);
        add(m, 1.1, k => {
          const up = k < 0.12 ? 1 - (1 - k / 0.12) ** 3 : k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
          m.scale.set(1, h * up, 1); m.material.emissiveIntensity = 0.3 + 1.6 * (1 - k);
        });
      }
    },

    /** 藍 4 級「根源波動」：發光的水球從天而降，砸在每顆被翻的棋子上 */
    orb(to, arriveMs) {
      const m = new THREE.Mesh(orbGeo, additive(0x9fe8ff, 1));
      const halo = new THREE.Mesh(planeGeo, additive(0x2ab0ff, 0.9, { map: tex('glow'), side: THREE.FrontSide }));
      halo.rotation.x = Math.PI / 2; halo.scale.setScalar(1.6); m.add(halo);
      const from = new THREE.Vector3(to.x + rand(-0.6, 0.6), rand(9, 11), to.z + rand(-0.6, 0.6));
      add(m, arriveMs / 1000, (k, dt, t) => {
        const kk = Math.min(1, t / (arriveMs / 1000));
        m.position.lerpVectors(from, to.clone().setY(0.35), kk ** 1.6);
        halo.lookAt(halo.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 1, 0)));
        fx.emit({ at: m.position.clone(), count: 2, palette: 'water', speed: 0.2, up: 0.4, life: 0.4, gravity: 0, size: 0.16, radius: 0.1 });
      });
      setTimeout(() => {
        fx.emit({ at: to.clone().setY(0.3), count: 30, palette: 'water', speed: 3, up: 4, life: 0.8, gravity: 9, size: 0.16 });
        fx.ring(to, 0xbff4ff, { to: 1.6, ms: 600 }); decal(to, 'ripple', { size: 1.4, ms: 1000, grow: 1.6 });
      }, arriveMs);
    },

    update(dt) {
      for (let i = live.length - 1; i >= 0; i--) {
        const e = live[i];
        e.t += dt;
        const k = Math.min(1, e.t / e.dur);
        e.update(k, dt, e.t);
        if (k >= 1) { kill(e.obj); e.done?.(); live.splice(i, 1); }
      }
    },
    clear() { live.forEach(e => kill(e.obj)); live.length = 0; },
  };
}

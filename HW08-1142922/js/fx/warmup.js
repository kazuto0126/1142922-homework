// 開始之前（封面還蓋著的時候）把整個遊戲用到的著色器全部準備好：場景、落子、規則教學（氣點、眼、浮字）、
// 地盤流光、提子大招（螺旋丸／風環／吸入氣流）、終局麒麟、後製。
// 著色器第一次用到時才編譯的話，那一格會卡 0.1 秒到好幾秒（看顯示卡和瀏覽器有沒有快取），看起來就是開場或落子頓一下。
// 做法：全部擺進場景 → 非同步編譯（不卡住封面的動畫）→ 用真正的後製流程畫一次，把模型和貼圖也送進顯示卡 → 收拾乾淨。
import * as THREE from 'three';
import { rasenCoreMat, rasenShellMat, rasenHaloMat, windRingMat, intakeStream, mangekyoMat, blackFlameMat } from './ultimates.js';
import { electricMaterial } from './kirin.js';
import { softDot } from '../stage/textures.js';

/** 模型最多等這麼久：網路慢就先讓人開始玩，晚到的會在背景編好再用 */
const MODEL_WAIT = 4000;

/** extra：其他要先編好、先畫一次的物件（可以是 promise，沒有就回傳 null）；ready：石像換好模型的 promise */
export async function warmupEffects({ stage, placeFx, ruleFx, teach, n, extra = [], ready = null }) {
  const clearPlaceFx = placeFx.warmup();
  const area = n * n;
  // 1) 規則教學＆地盤：真的打開一次（之後立刻清掉），整組暫時移到台座底下看不到的地方
  const terr = new Float32Array(area); terr[0] = 1; terr[area - 1] = -1;
  ruleFx.setTerritory(terr);
  teach.showLiberties({ chain: [{ i: 0, step: 0 }], libs: [{ i: 1, step: 1 }] }, { hold: true, at: new THREE.Vector3(0, 1, 0) });
  teach.setEyes([{ i: 0, color: 1 }, { i: area - 1, color: 2 }]);
  teach.label('氣', new THREE.Vector3(0, 1, 0), { sub: '暖機', ms: 50 });
  ruleFx.setAtari([{ stones: [0], liberty: 1 }]);   // 叫吃的鎖定環＋倒三角
  ruleFx.setForbidden([0]);                         // 禁著點的紅格
  ruleFx.setAura(false);                            // 勢力圖（還沒開過就先建好）
  // 2) 提子大招與麒麟的材質：掛在暫時的群組裡
  const dummy = new THREE.Group();
  const sph = new THREE.SphereGeometry(1, 16, 12), plane = new THREE.PlaneGeometry(1, 1);
  const mats = [rasenCoreMat(), rasenShellMat(), electricMaterial(), windRingMat(), mangekyoMat(), blackFlameMat()];
  mats.forEach((m, k) => dummy.add(new THREE.Mesh(k >= 3 ? plane : sph, m)));
  const stream = intakeStream(16); dummy.add(stream);
  // 終局對波（螺旋丸光暈、麒麟的眼睛／光暈／電弧、勝方光罩、地盤格）用到的內建材質組合
  const add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };
  const dot = softDot(64);
  const builtins = [
    new THREE.SpriteMaterial({ ...add, map: dot, fog: false, toneMapped: false }),
    new THREE.SpriteMaterial({ ...add, map: dot, fog: false }),
    new THREE.LineBasicMaterial({ ...add, fog: false, toneMapped: false }),
    new THREE.MeshBasicMaterial({ ...add, fog: false, toneMapped: false }),
    new THREE.MeshBasicMaterial({ ...add, toneMapped: false }),
  ];
  const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 1, 0)]);
  dummy.add(new THREE.Sprite(builtins[0]), new THREE.Sprite(builtins[1]), new THREE.LineSegments(lineGeo, builtins[2]), new THREE.Mesh(plane, builtins[3]), new THREE.Mesh(plane, builtins[4]));
  const halos = [rasenHaloMat(), rasenHaloMat({ fog: false })]; for (const m of halos) dummy.add(new THREE.Sprite(m));
  stage.scene.add(dummy);
  const groups = [ruleFx.group, teach.group, teach.breath.group, dummy];
  const saved = groups.map((g) => g.position.y);
  groups.forEach((g) => { g.position.y -= 80; });
  const culled = [], samples = new THREE.Group(); samples.position.y = -80;
  const prepare = async (o) => { o = await o; if (o) { await stage.compileAsync(o); samples.add(o); } };   // 太晚到的一樣會編好，只是不等它
  const models = Promise.all([ready, ...extra.map(prepare)]), late = new Promise((r) => setTimeout(r, MODEL_WAIT));
  try {
    await Promise.all([stage.compileAsync(), Promise.race([models, late])]);
    stage.scene.add(samples);
    await new Promise((r) => requestAnimationFrame(r));   // 等一格讓 onFrame 把 uniform／屬性更新好
    stage.scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });   // 鏡頭外的也畫：模型、貼圖一起送進顯示卡
    stage.rain.visible = true;   // 還沒下雨時不畫，先畫這一次讓顯示卡準備好
    stage.renderOnce();
  } finally {
    for (const o of culled) o.frustumCulled = true;
    groups.forEach((g, k) => { g.position.y = saved[k]; });
    clearPlaceFx();
    stage.scene.remove(dummy, samples);
    for (const m of [...mats, ...builtins, ...halos]) m.dispose(); sph.dispose(); plane.dispose(); lineGeo.dispose(); stream.geometry.dispose();   // dot 是共用快取貼圖，不能釋放
    stream.material.dispose();
    ruleFx.setTerritory(null); ruleFx.setAtari([]); ruleFx.setForbidden([]); teach.clear();
  }
}

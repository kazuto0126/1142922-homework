// 開場動畫期間，先把「第一次出現才會編譯 Shader」的特效全部在畫面外畫一格：
// 規則教學（氣點、眼、浮字）、地盤流光、提子大招（螺旋丸／風環／吸入氣流）、終局麒麟。
// 不先編譯的話，第一次出現時主執行緒會卡 100～200 ms，看起來就是落子瞬間頓一下。
import * as THREE from 'three';
import { rasenCoreMat, rasenShellMat, windRingMat, intakeStream, mangekyoMat, blackFlameMat } from './ultimates.js';
import { electricMaterial } from './kirin.js';

export async function warmupEffects({ stage, ruleFx, teach, n, board, extra = [] }) {
  for (const o of extra) { if (!stage.compileAsync) break; const v = o.visible; o.visible = true; stage.compileAsync(o).finally(() => { o.visible = v; }); }
  if (board?.dangerPlane && stage.compileAsync) { const v = board.dangerPlane.visible; board.dangerPlane.visible = true; stage.compileAsync(board.dangerPlane).finally(() => { board.dangerPlane.visible = v; }); }
  const area = n * n;
  // 1) 規則教學＆地盤：真的打開一次（之後立刻清掉），整組暫時移到台座底下看不到的地方
  const terr = new Float32Array(area); terr[0] = 1; terr[area - 1] = -1;
  ruleFx.setTerritory(terr);
  teach.showLiberties([0, 1, 2]);
  teach.setEyes([{ i: 0, color: 1 }, { i: area - 1, color: 2 }]);
  teach.label('氣', new THREE.Vector3(0, 1, 0), { sub: '暖機', ms: 50 });
  // 2) 提子大招與麒麟的材質：掛在暫時的群組裡
  const dummy = new THREE.Group();
  const sph = new THREE.SphereGeometry(1, 16, 12), plane = new THREE.PlaneGeometry(1, 1);
  const mats = [rasenCoreMat(), rasenShellMat(), electricMaterial(), windRingMat(), mangekyoMat(), blackFlameMat()];
  mats.forEach((m, k) => dummy.add(new THREE.Mesh(k >= 3 ? plane : sph, m)));
  const stream = intakeStream(16); dummy.add(stream);
  stage.scene.add(dummy);
  const groups = [ruleFx.group, teach.group, dummy];
  const saved = groups.map((g) => g.position.y);
  groups.forEach((g) => { g.position.y -= 80; g.traverse((o) => { o.userData.__fc = o.frustumCulled; o.frustumCulled = false; }); });
  // 等一格讓 onFrame 把 uniform／屬性更新好，再用真正的後製流程畫一次
  await new Promise((r) => requestAnimationFrame(() => r()));
  try { stage.renderOnce(); } finally {
    groups.forEach((g, k) => { g.position.y = saved[k]; g.traverse((o) => { if ('__fc' in o.userData) { o.frustumCulled = o.userData.__fc; delete o.userData.__fc; } }); });
    stage.scene.remove(dummy);
    for (const m of mats) m.dispose(); sph.dispose(); plane.dispose(); stream.geometry.dispose(); stream.material.dispose();
    ruleFx.setTerritory(null); teach.clear();
  }
}

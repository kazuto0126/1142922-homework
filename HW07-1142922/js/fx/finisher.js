// 「最後一擊」：決定勝負的那一手，像格鬥遊戲的 KO（大亂鬥的終結一擊、快打旋風的 K.O. 慢動作）：
//   黑邊進場 → 鏡頭推近落點 → 棋子以慢動作落下（時間只剩 0.2 倍）→ 落地瞬間「定格」：
//   畫面反相成陣營色的衝擊幀＋放射集中線＋重震動 → 時間恢復，接著一般的翻面與結局演出。
// 畫面上不出現任何文字（使用者之前要求連翻演出不要文字，這裡一樣）。
import * as THREE from 'three';
import { RED } from '../core/rules.js';
import { hopPlan } from './quake.js';

function speedLines(color) {
  const c = document.createElement('canvas'); c.className = 'speed'; c.width = 1280; c.height = 720;
  const g = c.getContext('2d'), cx = 640, cy = 360;
  g.strokeStyle = color; g.lineCap = 'round';
  for (let i = 0; i < 140; i++) {
    const a = Math.random() * Math.PI * 2, r0 = 170 + Math.random() * 220, r1 = 900;
    g.lineWidth = 1 + Math.random() * 5; g.globalAlpha = 0.4 + Math.random() * 0.6;
    g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.75); g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.75); g.stroke();
  }
  return c;
}

export function createFinisher({ stage, board, discs, fx, sfx, root }) {
  let el = null;
  const realWait = ms => new Promise(r => setTimeout(r, ms));
  return {
    /** 取代一般的落子：慢動作落下＋定格衝擊。回傳時棋子已經落地、時間恢復正常。 */
    async drop(res) {
      const red = res.side === RED, cell = board.cellCenter(res.idx, 0);
      const box = el = document.createElement('section'); // 用區域變數：中途被 close()／reset() 也不會出錯
      box.className = 'opening finisher';
      box.innerHTML = '<i class="bar top"></i><i class="bar bottom"></i><i class="flash"></i>';
      root.appendChild(box);
      // 鏡頭推近：從落點斜前上方看下去
      const toward = new THREE.Vector3(cell.x * 0.3, 0, 5).normalize();
      stage.controls.enabled = false; stage.freeCamera(true);
      stage.cinematic({ pos: cell.clone().addScaledVector(toward, 3.6).setY(2.6).toArray(), target: cell.clone().setY(0.2).toArray() }, 520);
      sfx('whoosh');
      await realWait(380);
      stage.setTimeScale(0.2);
      await discs.drop(res.idx, res.side, 260, 3.2);
      // 定格：衝擊幀
      stage.setTimeScale(0);
      const u = stage.grade.uniforms;
      u.uImpactTint.value.set(red ? 0xff4a10 : 0x2ab0ff); u.uImpact.value = 1;
      const lines = speedLines(red ? '#ffd2a0' : '#d0f0ff'); box.appendChild(lines);
      sfx(red ? 'tier-red-4' : 'tier-blue-4');
      fx.shock(cell, red ? 0xff5a14 : 0x2ab0ff, { to: 9, ms: 700, ...(red ? { teeth: 24, jag: 0.07 } : {}) });
      fx.impact(cell, res.side);
      await realWait(110);
      u.uImpact.value = 0.55; // 第二拍：半反相，像底片閃一下
      await realWait(90);
      u.uImpact.value = 0;
      lines.remove();
      const flash = box.querySelector('.flash');
      flash.style.background = '#fff'; flash.style.opacity = 0.85; void flash.offsetWidth;
      flash.style.transition = 'opacity 420ms ease-out'; flash.style.opacity = 0;
      stage.setTimeScale(1);
      stage.shake(0.9);
      // 時間一恢復，整盤棋子被這一擊震飛、翻滾後落回原位
      const cells = []; for (let i = 0; i < 64; i++) if (i !== res.idx && discs.get(i)) cells.push(i);
      discs.hop(hopPlan(cells, i => board.cellCenter(i, 0), cell, 4));
    },
    /** 黑邊收掉（結局演出會接手鏡頭） */
    close() {
      if (!el) return;
      const e = el; el = null;
      e.classList.add('out'); setTimeout(() => e.remove(), 600);
    },
    /** 重新開始時保險：時間與衝擊幀都歸零 */
    reset() { stage.setTimeScale(1); stage.grade.uniforms.uImpact.value = 0; this.close(); },
  };
}

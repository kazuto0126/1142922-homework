// 時空間忍術・逆轉（悔棋）：時間倒流的演出。
//   畫面褪色偏藍、放射狀模糊往外拉，中央浮出倒轉的時鐘法陣與「逆轉」大字；
//   最後兩手的棋子往上倒飛回天上（藍白光點往上吸），被提掉的子從天上落回原位。
import { tween } from '../stage/tween.js';
import { BOARD_Y } from '../stage/board.js';

export function createRewind({ stage, board, stones, particles }) {
  /**
   * removed: [i]（要收回的子）, restored: [[i, color]]（要放回的子）
   * 回傳 Promise，演完 resolve。
   */
  async function play(removed, restored) {
    const g = stage.grade.uniforms;
    const el = document.createElement('div');
    el.className = 'rewind-fx';
    el.innerHTML = '<i class="rw-clock"><b class="rw-hand"></b><b class="rw-hand h2"></b></i><span>時空間忍術・逆轉</span>';
    document.body.appendChild(el);
    g.uZoomC.value.set(0.5, 0.55);
    stage.shake?.(0.08);
    const fx = tween(1500, (k) => {
      const a = k < 0.2 ? k / 0.2 : k > 0.7 ? (1 - k) / 0.3 : 1;
      g.uDesat.value = 0.85 * a; g.uZoom.value = 0.9 * a; g.uChroma.value = 2 * a;
    }).then(() => { g.uDesat.value = 0; g.uZoom.value = 0; g.uChroma.value = 0; });

    // 收回：新的子先走（倒著播），往上飛、縮小
    removed.forEach((i, n) => setTimeout(() => {
      const s = stones.get(i);
      if (!s) return;
      stones.all().delete(i);
      const p0 = s.group.position.clone();
      particles.burst({ at: p0.clone().setY(BOARD_Y + 0.3), count: 30, speed: 0.6, up: 4, color: 0x9fd8ff, color2: 0xffffff, size: 0.09, life: 0.9, drag: 0.1, gravity: -3 });
      tween(650, (k) => { s.group.position.y = p0.y + k * k * 4.5; s.group.scale.setScalar(1 - 0.9 * k); s.group.rotation.y = -k * 6; })
        .then(() => stones.root.remove(s.group));
    }, 250 + n * 260));

    // 放回：被提掉的子從天上落回來
    const t2 = 250 + removed.length * 260 + 150;
    restored.forEach(([i, c], n) => setTimeout(() => {
      stones.add(i, c);
      particles.burst({ at: board.pos(i, BOARD_Y + 0.2), count: 14, speed: 0.9, up: 0.8, color: 0x9fd8ff, color2: 0xffffff, size: 0.08, life: 0.6 });
    }, t2 + n * 70));

    await Promise.all([fx, new Promise((r) => setTimeout(r, Math.max(1500, t2 + restored.length * 70 + 400)))]);
    el.classList.add('out');
    setTimeout(() => el.remove(), 600);
  }
  return { play };
}

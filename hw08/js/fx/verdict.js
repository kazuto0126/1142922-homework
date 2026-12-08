// 勝負結果打在畫面正中央：「勝利」（紫色雷光）／「敗北」（褪色、帶橘色餘光），砸下、停住、再淡出。
import { wait } from '../stage/tween.js';

export async function showVerdict(stage, playerWon) {
  const el = document.createElement('div');
  el.className = `verdict ${playerWon ? 'win' : 'lose'}`;
  el.innerHTML = `<span class="verdict-flash"></span><b>${playerWon ? '勝利' : '敗北'}</b><i class="verdict-line"></i>`;
  document.body.appendChild(el);
  stage.shake(playerWon ? 0.3 : 0.18);
  const g = stage.grade.uniforms;
  if (playerWon) { g.uImpactTint.value.setRGB(0.75, 0.68, 1); g.uImpact.value = 0.8; setTimeout(() => { g.uImpact.value = 0; }, 90); }
  await new Promise((r) => setTimeout(r, 1900));
  el.classList.add('out');
  setTimeout(() => el.remove(), 700);
  await wait(250);
}

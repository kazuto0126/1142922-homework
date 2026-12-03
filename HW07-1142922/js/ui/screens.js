// 開場畫面與結算畫面。
import { emblemDataURL } from '../assets/emblems.js';
import { RED, BLUE } from '../core/rules.js';

/** 點擊進入：瀏覽器要使用者先點一下才能放聲音，所以開場動畫前先有這一頁。 */
export function showBoot(root) {
  const el = document.createElement('section');
  el.className = 'screen boot';
  el.innerHTML = `
    <div>
      <div class="orbs">
        <img class="orb red" alt="Ω" src="${emblemDataURL('red', 180)}">
        <img class="orb blue" alt="α" src="${emblemDataURL('blue', 180)}">
      </div>
      <h2>始源對決黑白棋</h2>
      <p>點擊畫面進入（建議開啟聲音）</p>
    </div>`;
  root.appendChild(el);
  return new Promise(resolve => {
    el.addEventListener('click', () => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 600);
      resolve();
    }, { once: true });
  });
}

export function showTitle(root) {
  const el = document.createElement('section');
  el.className = 'screen title';
  el.innerHTML = `
    <div class="title-inner">
      <div class="orbs">
        <img class="orb red" alt="Ω" src="${emblemDataURL('red', 220)}">
        <span class="vs">VS</span>
        <img class="orb blue" alt="α" src="${emblemDataURL('blue', 220)}">
      </div>
      <h1><span class="t-red">始源</span>對決<span class="t-blue">黑白棋</span></h1>
      <p class="sub">大地之神 <b class="r">固拉多</b> × 海洋之神 <b class="b">蓋歐卡</b></p>
      <p class="rule">你是 <b class="r">固拉多（紅，先手）</b>，電腦是 <b class="b">蓋歐卡（藍）</b>。<br>夾住對手的棋子就能翻面；佔到四個角，會召喚同陣營的寶可夢。</p>
      <button class="go">開始對戰</button>
      <p class="id">HW07・1142922 許舜甯</p>
    </div>`;
  root.appendChild(el);
  return new Promise(resolve => {
    el.querySelector('.go').addEventListener('click', () => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 700);
      resolve();
    }, { once: true });
  });
}

export function showResult(root, { winner, red, blue }) {
  const el = document.createElement('section');
  el.className = `screen result ${winner === BLUE ? 'blue' : winner === RED ? 'red' : ''}`;
  const title = winner === BLUE ? '海洋吞沒了大地' : winner === RED ? '大地震撼了海洋' : '勢均力敵';
  const who = winner === BLUE ? '蓋歐卡 獲勝' : winner === RED ? '固拉多 獲勝' : '平手';
  el.innerHTML = `
    <div class="result-inner">
      <p class="r-title">${title}</p>
      <h2>${who}</h2>
      <div class="r-score"><span class="r">固拉多 ${red}</span><i>：</i><span class="b">${blue} 蓋歐卡</span></div>
      <button class="again">再來一局</button>
    </div>`;
  root.appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  return new Promise(resolve => {
    el.querySelector('.again').addEventListener('click', () => {
      el.classList.remove('in');
      setTimeout(() => el.remove(), 500);
      resolve('again');
    }, { once: true });
  });
}

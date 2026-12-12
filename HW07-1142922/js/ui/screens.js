// 開場畫面與結算畫面。
import { emblemDataURL } from '../assets/emblems.js';
import { RED, BLUE } from '../core/rules.js';

/** 點擊進入：瀏覽器要使用者先點一下才能放聲音，所以開場動畫前先有這一頁。 */
/** 進入畫面：螢幕沿斜線分成兩半，點哪一半就扮演那一方（不論選哪邊都是玩家先手）。回傳 'red' 或 'blue'。 */
export function showBoot(root, { onLean = () => {}, onSound = () => {} } = {}) {
  const el = document.createElement('section');
  el.className = 'screen boot pick';
  el.innerHTML = `
    <button class="half red" data-side="red" aria-label="選擇固拉多">
      <span class="glow"></span>
      <span class="burst" aria-hidden="true"><i></i><i></i><i></i></span>
      <img class="mark" alt="Ω" src="${emblemDataURL('red', 320)}">
      <span class="name">固拉多</span><span class="tag">大地 ・ Ω</span>
    </button>
    <button class="half blue" data-side="blue" aria-label="選擇蓋歐卡">
      <span class="glow"></span>
      <span class="burst" aria-hidden="true"><i></i><i></i><i></i></span>
      <img class="mark" alt="α" src="${emblemDataURL('blue', 320)}">
      <span class="name">蓋歐卡</span><span class="tag">海洋 ・ α</span>
    </button>
    <i class="seam"></i>
    <p class="hint">選擇你的陣營 ・ 都由你先手（建議開啟聲音）</p>
    <button class="snd" aria-label="開啟背景音樂">🔊 開啟音樂</button>`;
  root.appendChild(el);
  // 滑到哪一半，配樂就偏向哪一方
  el.querySelectorAll('.half').forEach(h => {
    h.addEventListener('pointerenter', () => onLean(h.dataset.side === 'red' ? 1 : -1));
    h.addEventListener('pointerleave', () => onLean(0));
  });
  // 瀏覽器規定要先點一下才能出聲：這顆按鈕只開關音樂，不會選到陣營
  const snd = el.querySelector('.snd');
  snd.addEventListener('click', () => {
    const on = onSound(!snd.classList.contains('on'));
    snd.classList.toggle('on', on); snd.textContent = on ? '🎵 音樂' : '🔇 音樂';
  });
  return new Promise(resolve => {
    el.querySelectorAll('.half').forEach(h => h.addEventListener('click', () => {
      el.classList.add('chosen', h.dataset.side);
      setTimeout(() => el.classList.add('out'), 260); // 選定後很快淡出，開場動畫緊接著出來
      setTimeout(() => el.remove(), 650);
      resolve(h.dataset.side);
    }, { once: true }));
  });
}

export function showTitle(root, player = 'red') {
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
      <p class="rule">${player === 'red'
        ? '你是 <b class="r">固拉多（紅，先手）</b>，電腦是 <b class="b">蓋歐卡（藍）</b>。'
        : '你是 <b class="b">蓋歐卡（藍，先手）</b>，電腦是 <b class="r">固拉多（紅）</b>。'}<br>夾住對手的棋子就能翻面；佔到四個角，會召喚同陣營的寶可夢。</p>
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

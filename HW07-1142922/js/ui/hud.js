// 記分板（畫面右側；手機直式時在下方）：雙方頭像與子數、拔河條、輪到誰、四個角、最近幾手、按鈕。
import { emblemDataURL } from '../assets/emblems.js';
import { createCornerViews } from './cornerViews.js';
import { ALLY_NAMES } from '../core/allies.js';
import { RED, toCoord } from '../core/rules.js';

const CORNER_LABEL = { 0: 'A1', 7: 'H1', 56: 'A8', 63: 'H8' };

export function createHud(root) {
  let player = RED;
  const el = document.createElement('aside');
  el.className = 'hud';
  el.innerHTML = `
    <div class="hud-side red">
      <img class="emblem" alt="Ω" src="${emblemDataURL('red')}">
      <div class="who"><b>固拉多</b><small class="role">玩家・先手</small></div>
      <div class="num" data-n="red">2</div>
    </div>
    <div class="tug"><i class="tug-red"></i><i class="tug-blue"></i><b class="tug-clash"><u></u><s></s><s></s><s></s><s></s><s></s><s></s></b></div>
    <div class="hud-side blue">
      <img class="emblem" alt="α" src="${emblemDataURL('blue')}">
      <div class="who"><b>蓋歐卡</b><small class="role">電腦・後手</small></div>
      <div class="num" data-n="blue">2</div>
    </div>
    <div class="turn"><span class="turn-text">輪到固拉多</span><span class="move">第 1 手</span></div>
    <div class="sec">四個角</div>
    <div class="corners">
      ${[0, 7, 56, 63].map(c => `<div class="corner" data-c="${c}"><span class="cl">${CORNER_LABEL[c]}</span><em></em></div>`).join('')}
    </div>
    <div class="sec">對局紀錄</div>
    <ol class="log"></ol>
    <div class="btns">
      <button data-a="restart" title="重新開始">⟲ 重新開始</button>
      <button data-a="view" title="把鏡頭轉回預設角度">◎ 視角歸位</button>
      <button data-a="music" title="背景音樂開關">🎵 音樂</button>
      <button data-a="sfx" title="音效開關">🔊 音效</button>
    </div>
    <div class="tip">拖曳旋轉棋盤・滾輪縮放</div>`;
  root.appendChild(el);
  const views = createCornerViews(el.querySelector('.corners'));
  const toastEl = document.createElement('div');
  toastEl.className = 'toast';
  root.appendChild(toastEl);

  const $ = s => el.querySelector(s);
  const nums = { red: $('[data-n=red]'), blue: $('[data-n=blue]') };
  const handlers = {};
  el.querySelectorAll('button').forEach(b => b.addEventListener('click', () => handlers[b.dataset.a]?.(b)));

  let shown = { red: 2, blue: 2 };
  const raf = { red: 0, blue: 0 };
  function bump(key, to) {
    const node = nums[key], from = shown[key];
    shown[key] = to;
    cancelAnimationFrame(raf[key]); // 舊的數字動畫若還沒跑完，不能蓋掉新的值
    if (from === to) { node.textContent = to; return; }
    node.classList.remove('bump'); void node.offsetWidth; node.classList.add('bump');
    const t0 = performance.now();
    const step = now => {
      const k = Math.min(1, (now - t0) / 450);
      node.textContent = Math.round(from + (to - from) * k);
      if (k < 1) raf[key] = requestAnimationFrame(step); else node.textContent = to;
    };
    raf[key] = requestAnimationFrame(step);
  }

  let toastTimer = 0;
  return {
    el,
    setScore(red, blue) {
      bump('red', red); bump('blue', blue);
      const p = red + blue ? (red / (red + blue)) * 100 : 50;
      $('.tug-red').style.width = p + '%';
      $('.tug-blue').style.width = 100 - p + '%';
      const tug = $('.tug');
      const prev = parseFloat(tug.style.getPropertyValue('--p'));
      tug.style.setProperty('--p', p + '%');
      if (!Number.isNaN(prev) && Math.abs(prev - p) > 0.01) { // 子數有變 → 碰撞點猛撞一下
        tug.classList.remove('slam'); void tug.offsetWidth; tug.classList.add('slam');
      }
    },
    /** 玩家扮演哪一方（RED／BLUE），更新雙方的身分標籤 */
    setPlayer(side) {
      player = side;
      views.setPlayer(side);
      el.querySelector('.hud-side.red .role').textContent = side === RED ? '玩家・先手' : '電腦・後手';
      el.querySelector('.hud-side.blue .role').textContent = side === RED ? '電腦・後手' : '玩家・先手';
    },
    setTurn(side, moveNo, over = false) {
      el.dataset.turn = over ? '' : side === RED ? 'red' : 'blue';
      const nm = side === RED ? '固拉多' : '蓋歐卡';
      $('.turn-text').textContent = over ? '對局結束' : side === player ? `輪到${nm}（你）` : `${nm}思考中`;
      $('.move').textContent = `第 ${moveNo + 1} 手`;
    },
    setThinking(on) { el.classList.toggle('thinking', on); },
    addLog({ side, idx, flips }) {
      const li = document.createElement('li');
      li.className = side === RED ? 'red' : 'blue';
      li.innerHTML = `<b>${side === RED ? '固拉多' : '蓋歐卡'}</b> ${toCoord(idx)} <span>翻 ${flips.length}</span>`;
      const log = $('.log');
      log.prepend(li);
      while (log.children.length > 8) log.lastChild.remove();
    },
    addPass(side) {
      const li = document.createElement('li');
      li.className = 'pass';
      li.textContent = `${side === RED ? '固拉多' : '蓋歐卡'} 無處可下，跳過`;
      $('.log').prepend(li);
    },
    setCorner(cornerIdx, side, allyId) {
      const c = $(`.corner[data-c="${cornerIdx}"]`);
      c.className = `corner taken ${side === RED ? 'red' : 'blue'}`;
      views.take(cornerIdx, side, allyId);
      c.querySelector('em').textContent = ALLY_NAMES[allyId];
    },
    /** 每一幀：四個角裡的 3D 寶可夢轉圈 */
    update(dt) { views.update(dt); },
    warm: ids => views.warm(ids),
    setPerf: o => views.setPerf(o),
    reset() {
      $('.log').innerHTML = '';
      el.querySelectorAll('.corner').forEach(c => { c.className = 'corner'; c.querySelector('em').textContent = ''; });
      views.reset();
      this.setScore(2, 2);
    },
    toast(text, ms = 1800) {
      toastEl.textContent = text;
      toastEl.classList.add('on');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toastEl.classList.remove('on'), ms);
    },
    on(action, fn) { handlers[action] = fn; },
  };
}

// 遊戲事件 → 聲音。先找音檔（assets/audio/manifest.json），沒有就用 synth 程序化合成；人聲沒有就不出聲。
import * as A from './engine.js';
import * as S from './synth.js';

const SFX = {
  placeBlack: 'sfx/place_chidori', placeWhite: 'sfx/place_rasengan',
  cap1: 'sfx/capture_t1', cap2: 'sfx/capture_t2', cap3: 'sfx/capture_t3',
  heartbeat: 'sfx/atari_heartbeat', ko: 'sfx/ko_seal', barrier: 'sfx/barrier',
  pass: 'sfx/pass_wind', clash: 'sfx/clash', thunder: 'sfx/thunder', ui: 'sfx/ui_click',
  win: 'sfx/result_win', lose: 'sfx/result_lose', moonrise: 'sfx/moonrise',
};

async function either(key, synthFn, opts) {
  A.duckAmbience(key === 'thunder' || key === 'moonrise' ? 0.8 : 0.4, key.startsWith('cap') ? 0.9 : 0.35);
  if (await A.playFile(SFX[key], opts)) return;
  synthFn();
}

let rainLevel = null, heartbeatTimer = 0, starts = 0;

/** 台詞對應（規格書 AUDIO_AND_VOICE_SPEC §4）：黑＝佐助（玩家）、白＝鳴人（電腦） */
const LINES = {
  1: { t1: ['sasuke_chidori'], t2: ['sasuke_chidorinagashi', 'sasuke_sharingan'], t3: 'sasuke_kirin', spirit: 'itachi_spirit' },
  2: { t1: ['naruto_rasengan'], t2: ['naruto_kagebunshin', 'naruto_rasenshuriken'], t3: 'naruto_oodama', spirit: 'jiraiya_spirit' },
};
const t2Turn = { 1: 0, 2: 0 };

export const sound = {
  prepare: A.prepare,
  unlock: A.unlock,
  getVolumes: A.getVolumes,
  setVolumes: A.setVolumes,

  /** 開始對決：「戦闘開始！」人聲（若有）＋太鼓；音樂與環境音淡入 */
  async start() {
    const mine = ++starts;
    A.unlock();
    A.preload(Object.values(SFX));
    const spoke = await A.voice('battle_start', { delay: 0.2 });
    if (!(await A.playFile('sfx/taiko_start'))) S.taikoStart();
    A.startAmbience(S.waterfall);
    if (!rainLevel && A.getCtx()) rainLevel = S.rain(A.getBus('ambience'));
    setTimeout(() => { if (mine === starts) A.startMusic(); }, spoke ? 1800 : 1500);
  },

  place(color, pan = 0) {
    A.duckMusicForSfx(A.DUCK.stone, 0.45);   // 落子時音樂讓開，專心聽棋子聲
    if (color === 1) either('placeBlack', () => S.placeBlack(pan));
    else either('placeWhite', () => S.placeWhite(pan));
  },

  capture(tier, side, pan = 0) {
    if (!tier) return;
    A.duckMusicForSfx(A.DUCK.stone, tier >= 3 ? 1.6 : tier === 2 ? 1.1 : 0.8);
    if (tier >= 3) A.duck(3.2, A.DUCK.tier3);
    either(`cap${Math.min(3, tier)}`, () => S.capture(tier, side, pan));
    const L = LINES[side === 1 ? 1 : 2];
    if (tier === 1) { if (Math.random() < 0.5) A.voice(L.t1[0], { cooldown: 8000 }); }
    else if (tier === 2) { const list = L.t2; A.voice(list[t2Turn[side === 1 ? 1 : 2]++ % list.length], { cooldown: 0 }); }
    else A.voice(L.t3, { cooldown: 0 });   // 招式喊聲（不再有幻影，所以不接幻影的台詞）
  },

  /** 叫吃：心跳（同一局面只響一次，冷卻 4 秒） */
  atari() {
    const now = performance.now();
    if (now - heartbeatTimer < 4000) return;
    heartbeatTimer = now;
    either('heartbeat', S.heartbeat);
  },
  ko() { either('ko', S.koSeal); },
  illegal() { either('barrier', S.barrier); },
  pass() { either('pass', S.pass); },
  ui() { either('ui', S.ui); },
  /** 寫輪眼・洞悉：開眼音效＋佐助「寫輪眼」 */
  sharingan() { A.duckAmbience(0.4, 0.8); S.sharingan(); A.voice('sasuke_sharingan', { delay: 0.25, cooldown: 0, duckTo: 0.5 }); },
  rewind() { A.duck(1.6, 0.4); S.rewind(); },
  combo(n) { S.combo(n); },

  /** 閃電：光速先到，雷聲隨距離延遲 */
  thunder(power = 1) {
    const delay = power >= 0.85 ? 0.05 : 0.3 + Math.random() * 1.2;
    setTimeout(() => either('thunder', () => S.thunder(Math.min(1, 0.35 + power * 0.6))), delay * 1000);
  },

  /** 月出的殘響要先算好：在畫面安靜的時候呼叫 */
  prepareMoonrise: S.prepareMoonrise,
  /** 封面時先把合成很久的素材準備好（雨聲、月出的殘響），對局中就不會為了聲音讓畫面頓一下。idle()：還在封面嗎 */
  async warm(idle) { if (!A.getCtx()) return; try { await S.prepareRain(); if (idle()) S.prepareMoonrise(); } catch (e) { console.warn('sound warm', e); } },
  /** 終局月出：雨停、音樂稍微壓低讓和弦浮出來 */
  moonrise() {
    A.duck(5, 0.8);   // 音樂只稍微讓開，不要像是停掉
    sound.storm(0.05);
    either('moonrise', S.moonrise);
  },

  clash() {
    A.duck(7, 0.7);
    either('clash', S.clash);
    A.voiceChain(['sasuke_naruto', 'naruto_sasuke'], { delay: 0.4, gap: 0.05, duckTo: 0.6 });   // 終結谷互喊（音樂不壓太低）
  },

  result(playerWon) {
    either(playerWon ? 'win' : 'lose', () => S.result(playerWon));
    A.voice(playerWon ? 'sasuke_victory' : 'naruto_nindo', { delay: 0.6, cooldown: 0, duckTo: 0.6 });
  },

  /** 暴風強度 0..1：雨聲、環境音 */
  storm(k) {
    rainLevel?.(Math.max(0, (k - 0.2) / 0.8));
    A.setAmbienceLevel(1 + k * 0.1);
  },

  stopMusic(fade) { starts++; A.stopMusic(fade); },   // 音樂還沒響就離開的話，也不要之後才響
  /** 演到一半離開：收掉還在播的音效與人聲，回傳恢復用的函式 */
  hush: A.hush,
};

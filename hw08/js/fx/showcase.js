// 「一鍵展示」的播放器：照 js/core/showcase.js 的腳本，把遊戲裡真正的演出一段接一段播完（約一分鐘）。
// 這裡不另外做特效：落子、提子、逆轉、寫輪眼、終局對撞都呼叫對局用的同一套函式（main.js 傳進來的 act），
// 只負責三件事：什麼時候演什麼、鏡頭怎麼走、字幕與進度。
import * as THREE from 'three';
import { wait, tween } from '../stage/tween.js';
import { SCENES, HINTS, CHAPTERS } from '../core/showcase.js';
import { edgeOwners } from '../go/links.js';

const STOPPED = Symbol('stopped');   // 中止時丟出來，直接跳出正在播的章節
const HURRY = 12;                    // 中止後，還在播的演出用幾倍速收尾
const $ = (id) => document.getElementById(id);
const clamp = (k) => Math.min(1, Math.max(0, k));
const smooth = (k) => k * k * (3 - 2 * k);

/** 字幕、進度條、換場的帷幕 */
function createUi() {
  const root = $('demo'), cap = $('demoCap'), veil = $('demoVeil');
  const fills = CHAPTERS.map((c) => {
    const seg = document.createElement('i'), fill = document.createElement('b');
    seg.style.flexGrow = c.ms; seg.append(fill); $('demoTrack').append(seg);
    return fill;
  });
  const progress = (k) => fills.forEach((b, j) => {
    for (const a of b.getAnimations()) a.cancel();
    b.style.transform = `scaleX(${j < k ? 1 : 0})`;
    if (j === k) b.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: CHAPTERS[k].ms, fill: 'forwards' });
  });
  let timer = 0;
  return {
    open() { root.classList.remove('hidden'); cap.classList.remove('show'); veil.className = 'demo-veil'; },
    close() { clearTimeout(timer); root.classList.add('hidden'); cap.classList.remove('show'); progress(-1); },
    /** 進到第 k 章：舊字幕先退場，再換上新的 */
    chapter(k) {
      const c = CHAPTERS[k]; progress(k); cap.classList.remove('show'); clearTimeout(timer);
      if (c.title) timer = setTimeout(() => {
        $('demoTitle').textContent = c.title;
        $('demoText').replaceChildren(...c.text.map((p) => (typeof p === 'string' ? p : Object.assign(document.createElement('em'), { className: p[0], textContent: p[1] }))));
        cap.classList.add('show');
      }, 180);
    },
    /** 字幕先退場（畫面要留給勝負大字） */
    quiet() { cap.classList.remove('show'); },
    /** 換場：斜切的漆黑帷幕掃過畫面，全部遮住的那一刻呼叫 swap 換棋局 */
    async cut(swap) {
      veil.className = 'demo-veil in'; await wait(280);
      swap(); await wait(60);
      veil.className = 'demo-veil out'; setTimeout(() => { if (veil.classList.contains('out')) veil.className = 'demo-veil'; }, 420);
    },
  };
}

/**
 * act（main.js 提供的遊戲動作）：
 *   open()        開場（短版），回傳 { warm }（特效暖機的 promise）
 *   enter()       收起封面、亮出 HUD
 *   load(moves)   直接換成某個局面；deal(moves) 快轉：剩下的子像雨一樣落下補齊
 *   place(i, opt) 下一手（輪到誰就是誰的子）；takeBack() 收回兩手（時光倒流）
 *   win(p, judge) 形勢條；judge：順便評價剛下的那一手
 *   chain(i, ms)  秀出那塊棋的氣；stones() 盤面；score() 目前盤面數子
 *   clash(score)  終局對撞；verdict(score) 勝負大字
 */
export function createShowcase({ stage, ruleFx, edgeFire, sharingan, sound, act }) {
  const ui = createUi(), cam = stage.camera, ctl = stage.controls;
  let run = null;

  // ---------- 鏡頭 ----------
  // 構圖＝看著 (x, y, z) 這一點的方位角 az、仰角 el（度）、距離 r。大招、終局的運鏡接管時（camLock）停住，還回來再接著走。
  const HOME = { az: 0, el: 43.7, r: 18.8, x: 0, y: 0.2, z: -1 };   // 開場結束時的構圖
  const pose = { ...HOME };
  let path = null;
  /** 用 ms 毫秒走完一段路，at(k)（k＝0..1）回傳那一刻的構圖 */
  function travel(ms, at) { path = { t: 0, ms, at }; }
  /** 用 ms 毫秒滑到 to；給了 from 就先切過去 */
  function glide(to, ms, from) {
    const a = { ...pose, ...from }, b = { ...a, ...to };
    travel(ms, (k) => Object.fromEntries(Object.keys(a).map((key) => [key, a[key] + (b[key] - a[key]) * smooth(k)])));
  }
  const dir = new THREE.Spherical();
  stage.onFrame((dt) => {
    if (run && !run.alive) stage.setTimeScale(HURRY);   // 收尾中：演出自己的慢動作不能把快轉蓋掉
    if (!path || stage.camLock) return;
    path.t += dt * 1000;
    Object.assign(pose, path.at(clamp(path.t / path.ms)));
    dir.set(pose.r, THREE.MathUtils.degToRad(90 - pose.el), THREE.MathUtils.degToRad(pose.az));
    ctl.enabled = false; ctl.target.set(pose.x, pose.y, pose.z);
    cam.position.setFromSpherical(dir).add(ctl.target); cam.lookAt(ctl.target);
  });

  // ---------- 章節 ----------
  // s.pause：等一下；s.until：等它播完；s.fly：放著播不等
  const chapters = {
    async opening(s) {
      const { warm } = await s.until(act.open());
      act.enter();
      glide({ az: -20, el: 33, r: 14.5, z: 1.3 }, 1200, HOME);
      await s.until(Promise.race([warm, wait(4000)]));   // 特效還沒編譯完就再等一下，免得第一次出現時頓住
    },

    async place(s) {
      glide({ az: 14, el: 40, r: 14.5, y: 0, z: 1.4 }, 6400);
      for (const m of SCENES.duel) { s.fly(act.place(m.i, { wave: false })); act.win(m.win); await s.pause(830); }   // 氣留到下一章再講，這裡只看落地
      await s.pause(200);
    },

    async liberty(s) {
      const b = SCENES.battle;
      act.deal(b.moves); act.win(b.win);
      glide({ az: -4, el: 50, r: 13.4, z: 1.2 }, 6000);
      await s.pause(850);
      act.chain(b.strong, 1700); await s.pause(1750);
      act.chain(b.weak, 1500); await s.pause(1600);
      s.fly(act.place(b.atari.i, { wave: false })); act.win(b.atari.win); await s.pause(420);
      act.chain(b.weak, 1500); await s.pause(1500);
    },

    async capture(s) {
      const b = SCENES.battle;
      glide({ az: 10, el: 42, r: 17.4, x: -1, z: 1 }, 1300);   // 拉遠、往左讓：黑方的兩根火炬都要在畫面裡
      s.fly(act.place(b.run.i, { wave: false })); act.win(b.run.win); await s.pause(1200);
      const cap = act.place(b.capture.i, { wave: false, calm: true }); act.win(b.capture.win);
      await s.until(cap); await s.pause(450);
    },

    async rasengan(s) {
      const t = SCENES.trap;
      await s.until(ui.cut(() => { act.load(t.moves); act.win(t.win); glide({ az: -8, el: 43, r: 17, x: 1, z: 1 }, 2200, { az: 6, el: 48, r: 14.5, x: 0, y: 0, z: 1.2 }); }));
      await s.pause(900);
      s.fly(act.place(t.slip.i, { wave: false, calm: true })); await s.pause(480);
      act.win(t.slip.win, true); await s.pause(750);
      await s.until(act.place(t.punish.i, { wave: false, calm: true })); await s.pause(250);
    },

    async rewind(s) {
      const t = SCENES.trap;
      glide({ az: 0, el: 46, r: 15.6, x: 0, z: 1.1 }, 1800);
      await s.until(act.takeBack()); act.win(t.win);
      s.fly(act.place(t.rescue.i)); await s.pause(600);
      act.win(t.rescue.win, true); await s.pause(700);
      s.fly(act.place(t.reply.i, { wave: false })); act.win(t.reply.win); await s.pause(600);
    },

    async sharingan(s) {
      glide({ az: 0, el: 54, r: 14, z: 1 }, 2400);
      sound.sharingan();
      await s.until(sharingan.awaken());
      sharingan.show(HINTS);
      await s.pause(2400);
    },

    async storm(s) {
      await s.until(ui.cut(() => {
        act.load(SCENES.final.moves); act.win(SCENES.final.win);
        sky(0);
        const { owner } = act.score(), own = Float32Array.from(owner), on = act.stones();
        ruleFx.setTerritory(own.map((o, i) => (on[i] ? 0 : o * 0.95)));   // 空點鑲成琺瑯；有子的地方不蓋
        edgeFire.set(edgeOwners(own, 9), 0.95);
        // 繞棋盤一圈；最後放低、抬頭，讓月亮從兩尊石像之間露出來
        travel(5700, (k) => {
          const low = smooth(clamp(k / 0.35)), up = smooth(clamp((k - 0.58) / 0.42));
          stage.lens.fov = 1 + 0.2 * up;
          return { az: 356 * smooth(k), el: 36 - 20 * low - 10 * up, r: 20 - low - 2 * up, x: 0, y: 0.4 + 1.5 * low + 2.3 * up, z: 0 };
        });
      }));
      sound.storm(0.9);
      const t = tween(5400, sky);
      for (const [ms, power] of [[1700, 1], [650, 0.8], [600, 1]]) { await s.pause(ms); stage.lightning(power); }
      await s.pause(700); sound.moonrise();
      await s.until(t); await s.pause(150);
    },

    async clash(s) {
      const score = act.score();
      path = null; stage.lens.fov = 1;
      await s.until(act.clash(score));
      ui.quiet();
      await s.until(act.verdict(score));
    },
  };

  /** 一天的天色壓進幾秒：黃昏 → 入夜 → 暴風雨 → 雨停月出（k＝0..1） */
  function sky(k) {
    stage.setNight(0.1 + 0.8 * smooth(clamp(k / 0.45)) + 0.1 * smooth(clamp((k - 0.62) / 0.3)), true);
    stage.setStorm(smooth(clamp((k - 0.14) / 0.24)) * (1 - 0.95 * smooth(clamp((k - 0.62) / 0.22))), true);
    stage.setMoon(smooth(clamp((k - 0.66) / 0.3)), true);
  }

  return {
    get playing() { return !!run; },
    /** 播到第幾章（沒在播是 -1） */
    get chapter() { return run ? run.k : -1; },
    /** 播到完回傳 true，中途被 stop() 就回傳 false（還在播的演出已經收乾淨） */
    async play() {
      const me = run = { alive: true, flying: new Set(), k: 0 };
      const live = () => { if (!me.alive) throw STOPPED; };
      const s = {
        fly(p) { const off = () => me.flying.delete(p); me.flying.add(p); p.then(off, off); return p; },
        async until(p) { const v = await s.fly(p); live(); return v; },
        async pause(ms) { await wait(ms); live(); },
      };
      let done = false;
      ui.open();
      try {
        for (let k = 0; k < CHAPTERS.length; k++) { me.k = k; ui.chapter(k); await chapters[CHAPTERS[k].id](s); live(); }
        done = true;
      } catch (e) { if (e !== STOPPED) throw e; } finally {
        path = null; stage.lens.fov = 1;
        if (!done) { stage.setTimeScale(HURRY); await Promise.allSettled([...me.flying]); await new Promise((r) => setTimeout(r, 400)); }   // 最後 0.4 秒等落子後的延遲提示也觸發完
        stage.setTimeScale(1); ui.close(); run = null;
      }
      return done;
    },
    stop() { if (run) { run.alive = false; stage.setTimeScale(HURRY); } },
  };
}

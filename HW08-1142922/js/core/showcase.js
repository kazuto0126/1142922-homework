// 「一鍵展示」的腳本：章節、字幕、每段多長、下哪幾手。純資料＋純函式，不碰 three.js，可以在 node 測試。
// 演出在 js/fx/showcase.js。
//
// 棋是真的棋：每一手都合法，形勢條和寫輪眼用的勝率，都是事先讓 KataGo（遊戲裡的同一個神經網路）在同樣局面算出來的，
// 所以展示不必等 27 MB 的神經網路載完，每次播出來也都一樣。
import { Game } from '../go/board.js';

const N = 9;
export const at = (x, y) => y * N + x;
/** 一手棋＋下完之後黑方的勝率 */
const mv = (x, y, win) => ({ i: at(x, y), win });

/**
 * 文字棋譜（X 黑、O 白、. 空；第一行是離鏡頭最遠的那一路）→ 一黑一白交替的手順。
 * 盤上每塊棋都有氣，照這個順序擺，中途不會有子被提掉。
 */
export function movesOf(diagram) {
  const b = [], w = [];
  diagram.trim().split('\n').forEach((row, y) => row.trim().split(/\s+/).forEach((c, x) => { if (c === 'X') b.push(at(x, y)); else if (c === 'O') w.push(at(x, y)); }));
  if (b.length !== w.length) throw new Error(`黑白子數不同：${b.length}、${w.length}`);
  return b.flatMap((m, i) => [m, w[i]]);
}

// 接觸戰：中央白三子只剩兩口氣，被叫吃之後想逃，還是只剩一口氣
const BATTLE = `
  . . . . . . . . .
  . . . O . . . . .
  . . . . X . . . .
  . O . X X X . . .
  . . . X O O X . .
  . O . . X O . X .
  . . O O . . . . .
  . . . . . . . . .
  . . . . . . . . .`;

// 黑六子只剩一口氣：黑棋貪吃右邊一子，六子被白棋一次提光；逆轉之後改下正著，救回來還領先
const TRAP = `
  . . . . . . . . .
  . O O . . X . X .
  . . . X . . X . .
  . . O O O O X . .
  . O X X X X O . .
  . . O X X O . . .
  . . . O . . . O .
  . . . . . X . . .
  . . . . . . . . .`;

// 下完的一盤：黑白的地都圍好了，黑 47、白 34（加貼目 7.5 是 41.5）
const FINAL = `
  . . . . . X O . .
  . . . . . X O . .
  . . X . X O . O .
  . . . . X O . . .
  . X . . . X O O .
  . . . X . X O . .
  . . . . X O . O .
  . . X X O . O . .
  . . . X O . . . .`;

export const SCENES = {
  /** 開頭一手一手下的六手；之後快轉到 battle（同一盤棋，這六手都在它的盤面上） */
  duel: [mv(3, 4, 0.37), mv(5, 4, 0.36), mv(5, 3, 0.31), mv(3, 6, 0.52), mv(6, 4, 0.47), mv(5, 5, 0.5)],
  battle: { moves: movesOf(BATTLE), win: 0.7, strong: at(4, 3), weak: at(4, 4), atari: mv(5, 6, 0.7), run: mv(6, 5, 0.99), capture: mv(6, 6, 0.97) },
  trap: { moves: movesOf(TRAP), win: 0.69, slip: mv(7, 4, 0.001), punish: mv(4, 6, 0.001), rescue: mv(4, 6, 0.68), reply: mv(2, 6, 0.7) },
  final: { moves: movesOf(FINAL), win: 0.999 },
};

/** 寫輪眼看到的三個好點（救回六子、白棋應一手之後，KataGo 搜尋 900 次的推薦手與勝率） */
export const HINTS = [{ i: at(6, 5), winrate: 0.7 }, { i: at(1, 3), winrate: 0.58 }, { i: at(7, 7), winrate: 0.53 }];

/**
 * 章節。ms 是實際量到的長度（畫進度條用，播放時以演出真的播完為準）。
 * text 的 [樣式, 字] 會上色：jade 綠、amber 黃、blood 紅，和盤面上氣的顏色一樣。
 */
export const CHAPTERS = [
  { id: 'opening', ms: 6000 },
  { id: 'place', ms: 5200, title: '千鳥對螺旋丸', text: ['黑子落下炸開紫雷，白子落下捲起藍風'] },
  { id: 'liberty', ms: 6200, title: '相連與氣，一眼看懂', text: ['顏色就是安危：', ['jade', '綠色安全'], '、', ['amber', '黃色剩兩口氣'], '、', ['blood', '紅色只剩一口']] },
  { id: 'capture', ms: 5600, title: '提子：萬花筒寫輪眼', text: ['被提走的棋子化成能量，飛進自己這邊的火炬'] },
  { id: 'rasengan', ms: 7300, title: '提得越多，招式越大', text: ['黑棋貪吃一子，六子被超大玉螺旋丸一口氣捲走'] },
  { id: 'rewind', ms: 3600, title: '下錯了？讓時間倒流', text: ['收回剛才那兩手，改下正著，救活整塊棋'] },
  { id: 'sharingan', ms: 3900, title: '寫輪眼看穿下一步', text: ['神經網路推薦的前三手，標上照著下之後的勝率'] },
  { id: 'storm', ms: 6000, title: '天色隨棋局推移', text: ['黃昏、入夜、暴風雨到月出，圍好的地鑲成琺瑯'] },
  { id: 'clash', ms: 13700, title: '終局：麒麟對螺旋丸', text: ['數完目數，贏的一方貫穿對手'] },
];
export const TOTAL_MS = CHAPTERS.reduce((s, c) => s + c.ms, 0);

/** 依序下完 moves（交叉點編號）的對局 */
export function gameOf(moves, komi = 7.5) {
  const g = new Game(N, komi);
  for (const m of moves) g.play(m);
  return g;
}

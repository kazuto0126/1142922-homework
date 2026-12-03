// 對局狀態機：輪到誰、跳過回合、終局、佔角、紀錄。
import { RED, BLUE, other, createBoard, flipsFor, legalMoves, applyMove, count, isCorner, toCoord } from './rules.js';
import { flipWaves } from './flipOrder.js';

export const BIG_FLIP = 6;

export class Game {
  constructor(board = null, turn = RED) {
    this._init = board ? Int8Array.from(board) : null;
    this._initTurn = turn;
    this.restart();
  }

  /** 由哪一方先下（玩家選了哪個陣營，那一方就先手）；會重新開局。 */
  setFirst(side) { this._initTurn = side; this.restart(); }

  restart() {
    this.board = this._init ? Int8Array.from(this._init) : createBoard();
    this.turn = this._initTurn;
    this.moveNo = 0;
    this.corners = { 0: 0, 7: 0, 56: 0, 63: 0 };
    this.log = [];
    this.over = false;
    this.winner = 0;
  }

  legal(side = this.turn) { return this.over || side !== this.turn ? [] : legalMoves(this.board, side); }

  /** 下一手；不是 side 的回合、已結束或不合法時回傳 null。 */
  play(idx, side) {
    if (this.over || side !== this.turn || !flipsFor(this.board, idx, side).length) return null;
    const flips = applyMove(this.board, idx, side);
    this.moveNo++;
    this.log.push({ side, idx, flips, coord: toCoord(idx) });
    const corner = isCorner(idx);
    if (corner) this.corners[idx] = side;

    const opp = other(side);
    let passed = null;
    if (legalMoves(this.board, opp).length) this.turn = opp;
    else if (legalMoves(this.board, side).length) { this.turn = side; passed = opp; }
    else {
      this.over = true;
      const { red, blue } = count(this.board);
      this.winner = red > blue ? RED : blue > red ? BLUE : 0;
    }
    return {
      side, idx, flips, waves: flipWaves(idx, flips), corner, bigFlip: flips.length >= BIG_FLIP,
      passed, over: this.over, winner: this.winner,
    };
  }
}

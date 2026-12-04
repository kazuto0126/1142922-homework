// Go rules core shared by the UI thread and the AI workers.
// Points are indices i = y * n + x (y = 0 is the top row, i.e. GTP row n).

export const EMPTY = 0, BLACK = 1, WHITE = 2;
export const PASS = -1;
export const other = (c) => 3 - c;

const geoCache = new Map();
/** Neighbour table: nbr[i*4 + k], -1 when off-board. */
export function geometry(n) {
  let g = geoCache.get(n);
  if (g) return g;
  const area = n * n, nbr = new Int16Array(area * 4).fill(-1);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    if (y > 0) nbr[i * 4] = i - n;
    if (x > 0) nbr[i * 4 + 1] = i - 1;
    if (x < n - 1) nbr[i * 4 + 2] = i + 1;
    if (y < n - 1) nbr[i * 4 + 3] = i + n;
  }
  g = { n, area, nbr };
  geoCache.set(n, g);
  return g;
}

// Zobrist keys: two 32-bit halves per (point, colour), combined into a 53-bit number.
let seed = 0x9e3779b9;
const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed >>> 0; };
const ZA = new Uint32Array(2 * 19 * 19 * 3), ZB = new Uint32Array(2 * 19 * 19 * 3);
for (let i = 0; i < ZA.length; i++) { ZA[i] = rnd(); ZB[i] = rnd(); }

export class Board {
  constructor(n) {
    const g = geometry(n);
    this.n = n; this.area = g.area; this.nbr = g.nbr;
    this.stones = new Uint8Array(g.area);
    this.ko = -1;            // point the side to move may not play (simple ko)
    this.ha = 0; this.hb = 0;
    this._mark = new Int32Array(g.area); this._stamp = 0;
    this._stack = new Int16Array(g.area);
  }

  clone() {
    const b = new Board(this.n);
    b.stones.set(this.stones); b.ko = this.ko; b.ha = this.ha; b.hb = this.hb;
    return b;
  }

  /** Position key (stones only). */
  key() { return (this.ha >>> 0) * 2097152 + (this.hb & 0x1fffff); }

  _toggle(i, c) { const z = i * 3 + c; this.ha ^= ZA[z]; this.hb ^= ZB[z]; }

  /**
   * Flood-fill the chain at i. Returns the number of stones; fills `out` (if given) with them.
   * Liberties are counted up to `libCap` (default: all) and written to `libsOut` if given.
   */
  chain(i, out = null, libsOut = null, libCap = 1e9) {
    const c = this.stones[i], st = this._stack, mark = this._mark, nbr = this.nbr, s = this.stones;
    const stamp = ++this._stamp;
    let sp = 0, size = 0, libs = 0;
    st[sp++] = i; mark[i] = stamp;
    while (sp > 0) {
      const p = st[--sp];
      if (out) out.push(p);
      size++;
      for (let k = 0; k < 4; k++) {
        const q = nbr[p * 4 + k];
        if (q < 0 || mark[q] === stamp) continue;
        if (s[q] === c) { mark[q] = stamp; st[sp++] = q; }
        else if (s[q] === EMPTY) {
          mark[q] = stamp;
          if (libs < libCap) { libs++; if (libsOut) libsOut.push(q); }
        }
      }
    }
    this._lastLibs = libs;
    return size;
  }

  libs(i, cap = 1e9) { this.chain(i, null, null, cap); return this._lastLibs; }

  libPoints(i) { const l = []; this.chain(i, null, l); return l; }

  isLegal(i, c) {
    if (i === PASS) return true;
    if (this.stones[i] !== EMPTY || i === this.ko) return false;
    const nbr = this.nbr, s = this.stones, o = other(c);
    for (let k = 0; k < 4; k++) {
      const q = nbr[i * 4 + k];
      if (q < 0) continue;
      if (s[q] === EMPTY) return true;
    }
    for (let k = 0; k < 4; k++) {
      const q = nbr[i * 4 + k];
      if (q < 0) continue;
      if (s[q] === c && this.libs(q, 2) >= 2) return true;
      if (s[q] === o && this.libs(q, 2) === 1) return true;
    }
    return false;
  }

  /** Is the move legal except for the ko ban? (used to tell "ko" from "suicide" in the UI) */
  isSuicide(i, c) {
    if (this.stones[i] !== EMPTY) return false;
    const saved = this.ko; this.ko = -1;
    const ok = this.isLegal(i, c);
    this.ko = saved;
    return !ok;
  }

  /** Play a legal move. Returns the captured points. */
  play(i, c) {
    if (i === PASS) { this.ko = -1; return []; }
    const nbr = this.nbr, s = this.stones, o = other(c);
    s[i] = c; this._toggle(i, c);
    const captured = [];
    for (let k = 0; k < 4; k++) {
      const q = nbr[i * 4 + k];
      if (q < 0 || s[q] !== o) continue;
      if (this.libs(q, 1) === 0) {
        const grp = []; this.chain(q, grp);
        for (const p of grp) { s[p] = EMPTY; this._toggle(p, o); captured.push(p); }
      }
    }
    this.ko = -1;
    if (captured.length === 1) {
      const lib = [];
      if (this.chain(i, null, lib) === 1 && lib.length === 1) this.ko = captured[0];
    }
    return captured;
  }

  /** Tromp-Taylor area count: stones + empty regions that touch only one colour. */
  areaOwners(dead = null) {
    const n = this.area, s = this.stones.slice(), owner = new Int8Array(n);
    if (dead) for (const p of dead) s[p] = EMPTY;
    const seen = new Uint8Array(n), stack = [], nbr = this.nbr;
    for (let i = 0; i < n; i++) {
      if (s[i] !== EMPTY) { owner[i] = s[i] === BLACK ? 1 : -1; continue; }
      if (seen[i]) continue;
      const region = []; let touch = 0;
      stack.push(i); seen[i] = 1;
      while (stack.length) {
        const p = stack.pop(); region.push(p);
        for (let k = 0; k < 4; k++) {
          const q = nbr[p * 4 + k];
          if (q < 0) continue;
          if (s[q] === EMPTY) { if (!seen[q]) { seen[q] = 1; stack.push(q); } }
          else touch |= s[q];
        }
      }
      const v = touch === BLACK ? 1 : touch === WHITE ? -1 : 0;
      for (const p of region) owner[p] = v;
    }
    return owner;
  }
}

/** A game: board + history + positional superko + pass handling. */
export class Game {
  constructor(n = 9, komi = 7.5) {
    this.n = n; this.komi = komi;
    this.board = new Board(n);
    this.toPlay = BLACK;
    this.moves = [];                 // [{ move, color, captured }]
    this.keys = new Set([this.board.key()]);
    this.recent = [];                // boards before the last two moves (most recent first)
    this.passes = 0;
    this.captures = { [BLACK]: 0, [WHITE]: 0 };
    this.over = false;
  }

  clone() {
    const g = Object.create(Game.prototype);
    g.n = this.n; g.komi = this.komi; g.board = this.board.clone(); g.toPlay = this.toPlay;
    g.moves = this.moves.slice(); g.keys = new Set(this.keys); g.recent = this.recent.slice();
    g.passes = this.passes; g.captures = { ...this.captures }; g.over = this.over;
    return g;
  }

  /** Why a move is illegal: null when legal, else 'occupied' | 'ko' | 'superko' | 'suicide' | 'over'. */
  whyIllegal(i, c = this.toPlay) {
    if (this.over) return 'over';
    if (i === PASS) return null;
    const b = this.board;
    if (b.stones[i] !== EMPTY) return 'occupied';
    if (i === b.ko) return 'ko';
    if (!b.isLegal(i, c)) return 'suicide';
    const t = b.clone(); t.play(i, c);
    if (this.keys.has(t.key())) return 'superko';
    return null;
  }

  isLegal(i, c = this.toPlay) { return this.whyIllegal(i, c) === null; }

  /** All legal points for the side to move (no pass). */
  legalMoves() {
    const out = [];
    for (let i = 0; i < this.board.area; i++) if (this.whyIllegal(i) === null) out.push(i);
    return out;
  }

  play(i) {
    const c = this.toPlay;
    this.recent.unshift(this.board.clone());
    if (this.recent.length > 2) this.recent.length = 2;
    const captured = this.board.play(i, c);
    if (i !== PASS) this.keys.add(this.board.key());
    this.captures[c] += captured.length;
    this.moves.push({ move: i, color: c, captured: captured.length });
    this.passes = i === PASS ? this.passes + 1 : 0;
    if (this.passes >= 2) this.over = true;
    this.toPlay = other(c);
    return captured;
  }

  /**
   * Area score (Chinese). `dead` = points of dead stones. Positive = black ahead after komi.
   */
  score(dead = null) {
    const owner = this.board.areaOwners(dead);
    let b = 0, w = 0;
    for (const v of owner) { if (v > 0) b++; else if (v < 0) w++; }
    return { black: b, white: w + this.komi, margin: b - w - this.komi, owner };
  }
}

/** Dead stones from an ownership map (black perspective, -1..1), judged per chain. */
export function deadFromOwnership(board, ownership, threshold = 0.3) {
  const dead = [], seen = new Uint8Array(board.area);
  for (let i = 0; i < board.area; i++) {
    const c = board.stones[i];
    if (c === EMPTY || seen[i]) continue;
    const grp = []; board.chain(i, grp);
    let sum = 0;
    for (const p of grp) { seen[p] = 1; sum += ownership[p]; }
    const mean = sum / grp.length;
    if ((c === BLACK && mean < -threshold) || (c === WHITE && mean > threshold)) dead.push(...grp);
  }
  return dead;
}

const COLS = 'ABCDEFGHJKLMNOPQRST';
export function toGtp(i, n) {
  if (i === PASS) return 'pass';
  return COLS[i % n] + (n - Math.floor(i / n));
}
export function fromGtp(s, n) {
  s = s.trim().toUpperCase();
  if (s === 'PASS') return PASS;
  const x = COLS.indexOf(s[0]), y = n - parseInt(s.slice(1), 10);
  return y * n + x;
}

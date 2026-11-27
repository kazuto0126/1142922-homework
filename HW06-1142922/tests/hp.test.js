import test from 'node:test';
import assert from 'node:assert/strict';
import { moveDamage, hpTone, MAX_HP, MIN_LEFT } from '../js/core/hp.js';
import { createMatch } from '../js/core/match.js';

const plain = { win: false, block: false, fork: false, center: false };

test('普通一步扣 9，關鍵步扣更多', () => {
  assert.equal(moveDamage(plain, 100), 9);
  assert.ok(moveDamage({ ...plain, block: true }, 100) > 9);
  assert.ok(moveDamage({ ...plain, fork: true }, 100) > moveDamage({ ...plain, block: true }, 100));
});

test('連線那一步直接打到 0', () => {
  assert.equal(moveDamage({ ...plain, win: true }, 37), 37);
});

test('不是連線的步不會把人打死', () => {
  assert.equal(moveDamage({ ...plain, fork: true, block: true }, 20), 20 - MIN_LEFT);
  assert.equal(moveDamage(plain, MIN_LEFT), 0);
  assert.equal(moveDamage(plain, 0), 0);
});

test('顏色階段', () => {
  assert.equal(hpTone(MAX_HP), 'ok');
  assert.equal(hpTone(40), 'warn');
  assert.equal(hpTone(10), 'danger');
});

test('整局打完：輸家剛好 0，平手時雙方都還有血', () => {
  for (let seed = 0; seed < 200; seed++) {
    let s = seed + 1;
    const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const m = createMatch({ mode: 'cpu', firstFaction: 'gojo' });
    const hp = { gojo: MAX_HP, sukuna: MAX_HP };
    while (!m.isOver()) {
      let ev;
      if (m.isCpuTurn()) ev = m.cpuPlay(rng);
      else { const empty = m.board.map((c, i) => (c === 0 ? i : -1)).filter(i => i >= 0); ev = m.play(empty[Math.floor(rng() * empty.length)]); }
      const foe = ev.faction === 'gojo' ? 'sukuna' : 'gojo';
      hp[foe] -= moveDamage(ev.classification, hp[foe]);
    }
    const r = m.result;
    if (r.winnerFaction) {
      const loser = r.winnerFaction === 'gojo' ? 'sukuna' : 'gojo';
      assert.equal(hp[loser], 0);
      assert.ok(hp[r.winnerFaction] > 0);
    } else {
      assert.ok(hp.gojo > 0 && hp.sukuna > 0);
    }
  }
});

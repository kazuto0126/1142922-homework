import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planEssence, flyTime, stagger, MAX_STRANDS } from '../js/core/essence.js';

const MOUTHS = [[-5.4, 1.7, -5.4], [-5.4, 1.7, 5.4]];
const seeded = () => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const field = (n) => Array.from({ length: n }, (_, i) => [(i % 9) - 4, 0.6, Math.floor(i / 9) - 4]);
const mains = (p) => p.strands.filter((s) => !s.thread);

test('提 1 子：一分為二，兩根火炬各收到一縷，互相纏繞（相位差半圈）', () => {
  const p = planEssence({ stones: [[0, 0.6, 0]], mouths: MOUTHS, rnd: seeded() });
  assert.equal(mains(p).length, 2);
  assert.deepEqual(mains(p).map((s) => s.mouth).sort(), [0, 1]);
  assert.ok(Math.abs(Math.abs(mains(p)[0].phase - mains(p)[1].phase) - Math.PI) < 1e-9);
  for (const s of mains(p)) { assert.deepEqual(s.from, [0, 0.6, 0]); assert.deepEqual(s.to, MOUTHS[s.mouth]); }
});

test('任何提子數：每根火炬都收得到、縷數不超過上限、整批節奏不拖太久', () => {
  for (const n of [1, 2, 3, 6, 12, 20, 40, 41, 60, 81]) {
    const p = planEssence({ stones: field(n), mouths: MOUTHS, rise: 0.6, threads: 3, rnd: seeded() });
    assert.ok(p.strands.length <= MAX_STRANDS, `${n} 子 → ${p.strands.length} 縷`);
    assert.deepEqual([...new Set(p.arrivals.map((a) => a.mouth))].sort(), [0, 1], `${n} 子`);
    assert.ok(mains(p).length >= Math.min(n, 80), `${n} 子每顆都有一縷`);
    assert.ok(p.end <= 0.6 + 0.37 + flyTime(14) + 1e-9, `${n} 子 ${p.end}`);
  }
});

test('抵達時間依序，最後一筆就是結束時間；同一根火炬越後面到的竄得越高', () => {
  const p = planEssence({ stones: field(6), mouths: MOUTHS, rnd: seeded() });
  for (let i = 1; i < p.arrivals.length; i++) assert.ok(p.arrivals[i].t >= p.arrivals[i - 1].t);
  assert.equal(p.end, p.arrivals.at(-1).t);
  for (const m of [0, 1]) {
    const k = p.arrivals.filter((a) => a.mouth === m).map((a) => a.k);
    for (let i = 1; i < k.length; i++) assert.ok(k[i] > k[i - 1]);
    assert.ok(k[0] > 0.4 && k.at(-1) < 1.4);
  }
});

test('兩縷往相反的兩側彎開，不會疊在同一條線上', () => {
  const [a, b] = mains(planEssence({ stones: [[0, 0.6, 0]], mouths: MOUTHS, threads: 0, rnd: seeded() }));
  const side = (s) => { const dx = s.to[0] - s.lift[0], dz = s.to[2] - s.lift[2]; return Math.sign(dx * (s.c1[2] - s.lift[2]) - dz * (s.c1[0] - s.lift[0])); };
  assert.equal(side(a), -side(b));
  for (const s of [a, b]) { assert.ok(s.c1[1] > s.lift[1]); assert.ok(s.c2[1] > s.to[1] + 1); }   // 先往上飛，最後從火盆上方灌進去
});

test('沒有子或沒有火炬時不出錯；子剛好在正中央、火炬就在正上方也不會算出 NaN', () => {
  assert.deepEqual(planEssence({ stones: [], mouths: MOUTHS }), { strands: [], arrivals: [], end: 0 });
  assert.deepEqual(planEssence({ stones: [[0, 0, 0]], mouths: [] }), { strands: [], arrivals: [], end: 0 });
  const p = planEssence({ stones: [[-5.4, 0.6, -5.4], [-5.4, 0.6, -5.4]], mouths: MOUTHS, rnd: seeded() });
  for (const s of p.strands) for (const v of [...s.lift, ...s.c1, ...s.c2, s.delay, s.fly]) assert.ok(Number.isFinite(v));
});

test('錯開的間隔：子越多越密，整批最多拖 0.36 秒；飛得越遠越久', () => {
  assert.equal(stagger(1), 0);
  for (let n = 2; n <= 81; n++) assert.ok(stagger(n) * (n - 1) <= 0.36 + 1e-9 && stagger(n) <= 0.07);
  assert.ok(flyTime(3) < flyTime(9) && flyTime(9) < 1 && flyTime(3) > 0.7);
});

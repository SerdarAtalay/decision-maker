// Çalıştır: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../engine.js');

function seeded(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}
const names = (n) => Array.from({ length: n }, (_, i) => 'S' + (i + 1));

// Bir oyunu politika ile sonuna kadar oynatır, her adımda değişmezleri kontrol eder.
function play(n, policy, rnd) {
  const s = E.create(names(n), rnd);
  const labels = [];
  let lastRound = 0;
  let steps = 0;
  while (s.stage !== 'done') {
    assert.ok(++steps <= 4 * n, 'sonlanmalı');
    if (s.roundNo !== lastRound) {
      lastRound = s.roundNo;
      labels.push([s.roundLabel, s.matchTotal, s.stage]);
      const ids = s.queue.flat().concat(s.next);
      assert.equal(new Set(ids).size, ids.length, 'turda aynı seçenek iki kez olamaz');
      if (s.stage === 'bracket') {
        for (const id of s.locked) assert.ok(!ids.includes(id), 'kilitli seçenek eleme turunda oynamaz');
      }
      assert.ok(s.matchTotal >= 1);
    }
    const m = E.current(s);
    assert.notEqual(m[0], m[1]);
    // Geri alma için JSON kopyası bozulmamalı.
    assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
    const [action, side] = policy(s, m);
    if (action === 'lock') assert.equal(E.lock(s, side, rnd), true);
    else E.choose(s, side, rnd);
  }
  return { s, labels };
}

function checkResult(s, n) {
  assert.ok(s.winner >= 0 && s.winner < n);
  const losers = s.log.filter((l) => l.type === 'pick').map((l) => l.loser);
  assert.equal(new Set(losers).size, losers.length, 'kimse iki kez elenmez');
  assert.equal(losers.length, n - 1, 'kazanan hariç herkes tam bir kez elenir');
  assert.ok(!losers.includes(s.winner));
}

test('tur isimleri: 8 seçenek → çeyrek, yarı, final', () => {
  const { s, labels } = play(8, () => ['pick', 0], seeded(1));
  checkResult(s, 8);
  assert.deepEqual(labels, [
    ['Çeyrek final', 4, 'bracket'],
    ['Yarı final', 2, 'bracket'],
    ['Final', 1, 'bracket'],
  ]);
});

test('tur isimleri: 2, 3, 5, 16, 20 seçenek', () => {
  assert.deepEqual(play(2, () => ['pick', 1], seeded(2)).labels, [['Final', 1, 'bracket']]);
  assert.deepEqual(play(3, () => ['pick', 0], seeded(3)).labels, [
    ['Yarı final', 1, 'bracket'],
    ['Final', 1, 'bracket'],
  ]);
  assert.deepEqual(play(5, () => ['pick', 0], seeded(4)).labels, [
    ['Çeyrek final', 2, 'bracket'],
    ['Yarı final', 1, 'bracket'],
    ['Final', 1, 'bracket'],
  ]);
  assert.deepEqual(play(16, () => ['pick', 0], seeded(5)).labels.map((l) => l[0]), [
    'Son 16', 'Çeyrek final', 'Yarı final', 'Final',
  ]);
  assert.deepEqual(play(20, () => ['pick', 0], seeded(6)).labels.map((l) => l[0]), [
    'Son 32', 'Son 16', 'Çeyrek final', 'Yarı final', 'Final',
  ]);
});

test('hep aynı favoriyi seçen kullanıcıda favori kazanır (2–24 seçenek, her favori)', () => {
  for (let n = 2; n <= 24; n++) {
    for (let fav = 0; fav < n; fav++) {
      const { s } = play(n, (st, m) => ['pick', m[1] === fav ? 1 : 0], seeded(n * 100 + fav));
      checkResult(s, n);
      assert.equal(s.winner, fav);
    }
  }
});

test('favori kilitlenirse finale kalır ve kazanabilir', () => {
  for (let n = 3; n <= 16; n++) {
    const fav = n - 1;
    let lockedOnce = false;
    const { s, labels } = play(n, (st, m) => {
      const i = m.indexOf(fav);
      if (i >= 0 && !lockedOnce && E.canLock(st)) { lockedOnce = true; return ['lock', i]; }
      if (i >= 0) return ['pick', i];
      return ['pick', 0];
    }, seeded(n));
    checkResult(s, n);
    assert.equal(s.winner, fav);
    assert.ok(s.locked.includes(fav));
    assert.equal(labels[labels.length - 1][2], 'final', 'kilitten sonra final aşaması oynanır');
  }
});

test('kilitli seçenek final aşamasına kadar elenmez', () => {
  for (let seed = 1; seed <= 400; seed++) {
    const rnd = seeded(seed);
    const n = 3 + (seed % 14);
    const lockedAt = {};
    const { s } = play(n, (st, m) => {
      if (E.canLock(st) && rnd() < 0.25) {
        const side = rnd() < 0.5 ? 0 : 1;
        lockedAt[m[side]] = true;
        return ['lock', side];
      }
      return ['pick', rnd() < 0.5 ? 0 : 1];
    }, rnd);
    checkResult(s, n);
    for (const l of s.log) {
      if (l.type === 'pick' && lockedAt[l.loser]) {
        assert.ok(/^Final( grubu)?( · \d+\. tur)?$/.test(l.round), 'kilitli olan yalnızca finalde elenebilir: ' + l.round);
      }
    }
    if (s.locked.length) {
      assert.ok(s.locked.includes(s.winner) || s.log.some((l) => l.round === 'Final' || l.round === 'Final grubu'));
    }
  }
});

test('rastgele fuzz: 2–32 seçenek, karışık seçim/kilit, değişmezler korunur', () => {
  for (let seed = 1; seed <= 3000; seed++) {
    const rnd = seeded(seed * 7);
    const n = 2 + (seed % 31);
    const lockRate = (seed % 4) * 0.2; // 0, 0.2, 0.4, 0.6
    const { s } = play(n, (st) => {
      if (E.canLock(st) && rnd() < lockRate) return ['lock', rnd() < 0.5 ? 0 : 1];
      return ['pick', rnd() < 0.5 ? 0 : 1];
    }, rnd);
    checkResult(s, n);
  }
});

test('her fırsatta kilitlemek de sonlanır', () => {
  for (let n = 2; n <= 20; n++) {
    const { s } = play(n, (st) => (E.canLock(st) ? ['lock', 0] : ['pick', 0]), seeded(n));
    checkResult(s, n);
  }
});

test('son tek maçta kilit kapalı; final aşamasında kilit kapalı', () => {
  const s = E.create(['A', 'B'], seeded(9));
  assert.equal(E.canLock(s), false);
  assert.equal(E.lock(s, 0), false);
  const t = E.create(['A', 'B', 'C', 'D'], seeded(9));
  assert.equal(E.canLock(t), true);
  E.lock(t, 0, seeded(1));
  E.choose(t, 0, seeded(1)); // ikinci yarı final
  // Kalan: kilitli 1 + (bay geçen 1 + kazanan 1) → eleme finali, kilit açık (başka kilitli var)
  while (t.stage === 'bracket') E.choose(t, 0, seeded(1));
  assert.equal(t.stage, 'final');
  assert.equal(E.canLock(t), false);
});

test('kilit sonrası tekrar eden tur adı ayrışır', () => {
  // 5 seçenek, ilk maçta kilit: havuz 3 + kilit 1 → iki ardışık "Yarı final" olur.
  const { labels } = play(5, (st) => (E.canLock(st) && st.locked.length === 0 ? ['lock', 0] : ['pick', 0]), seeded(3));
  const names = labels.map((l) => l[0]);
  assert.equal(new Set(names).size, names.length, 'tur adları benzersiz: ' + names.join(', '));
  assert.equal(names[names.length - 1], 'Final');
});

test('geri alma: JSON kopyasından devam etmek aynı sonucu verir', () => {
  const s = E.create(names(9), seeded(11));
  E.choose(s, 0, seeded(12));
  const snap = JSON.stringify(s);
  E.choose(s, 1, seeded(13));
  const restored = JSON.parse(snap);
  E.choose(restored, 1, seeded(13));
  assert.deepEqual(restored, s);
});

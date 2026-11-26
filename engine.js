// Turnuva motoru: saf mantık, DOM bilmez. Durum JSON-güvenlidir (geri alma için kopyalanır).
(function (root) {
  function shuffle(arr, rnd) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function roundName(n, stage) {
    if (stage === 'final') return n === 2 ? 'Final' : 'Final grubu';
    if (n <= 2) return 'Final';
    if (n <= 4) return 'Yarı final';
    if (n <= 8) return 'Çeyrek final';
    let p = 16;
    while (p < n) p *= 2;
    return 'Son ' + p;
  }

  function startRound(s, ids, rnd) {
    s.roundNo++;
    const n = s.stage === 'final' ? ids.length : ids.length + s.locked.length;
    const base = roundName(n, s.stage);
    // Kilit yüzünden aynı isim üst üste gelirse ayırt et: "Yarı final · 2. tur"
    s.labelRepeat = base === s.labelBase ? (s.labelRepeat || 1) + 1 : 1;
    s.labelBase = base;
    s.roundLabel = s.labelRepeat > 1 ? `${base} · ${s.labelRepeat}. tur` : base;
    s.next = [];
    s.byeNotice = null;
    const list = ids.slice();
    if (list.length % 2 === 1) {
      // Bay geçme hakkı en az bay geçmiş olanlar arasından rastgele verilir.
      const min = Math.min(...list.map((id) => s.byes[id] || 0));
      const cands = list.filter((id) => (s.byes[id] || 0) === min);
      const bye = cands[Math.floor(rnd() * cands.length)];
      list.splice(list.indexOf(bye), 1);
      s.byes[bye] = (s.byes[bye] || 0) + 1;
      s.next.push(bye);
      s.byeNotice = bye;
    }
    s.queue = [];
    for (let i = 0; i < list.length; i += 2) s.queue.push([list[i], list[i + 1]]);
    s.matchTotal = s.queue.length;
    s.matchIndex = 0;
  }

  function finish(s, id) {
    s.stage = 'done';
    s.winner = id;
    s.queue = [];
  }

  function endRoundIfDone(s, rnd) {
    if (s.queue.length > 0) return;
    const pool = s.next;
    if (pool.length >= 2) return startRound(s, pool, rnd);
    if (s.stage === 'bracket') {
      const finalists = s.locked.concat(pool);
      if (finalists.length === 1) return finish(s, finalists[0]);
      s.stage = 'final';
      return startRound(s, shuffle(finalists, rnd), rnd);
    }
    finish(s, pool[0]);
  }

  function create(names, rnd) {
    rnd = rnd || Math.random;
    if (names.length < 2) throw new Error('En az 2 seçenek gerekli');
    const s = {
      items: names.map((name, id) => ({ id, name })),
      stage: 'bracket',
      locked: [],
      byes: {},
      roundNo: 0,
      log: [],
      winner: null,
    };
    startRound(s, shuffle(s.items.map((it) => it.id), rnd), rnd);
    return s;
  }

  function current(s) {
    return s.stage === 'done' ? null : s.queue[0];
  }

  function canLock(s) {
    if (s.stage !== 'bracket') return false;
    // Kilitli seçenek yokken eldeki son maçı kilitlemek anlamsız: zaten final.
    return !(s.queue.length === 1 && s.next.length === 0 && s.locked.length === 0);
  }

  function choose(s, side, rnd) {
    const m = s.queue.shift();
    s.next.push(m[side]);
    s.log.push({ round: s.roundLabel, type: 'pick', winner: m[side], loser: m[1 - side] });
    s.matchIndex++;
    s.byeNotice = null;
    endRoundIfDone(s, rnd || Math.random);
  }

  function lock(s, side, rnd) {
    if (!canLock(s)) return false;
    const m = s.queue.shift();
    s.locked.push(m[side]);
    s.next.push(m[1 - side]);
    s.log.push({ round: s.roundLabel, type: 'lock', winner: m[side], other: m[1 - side] });
    s.matchIndex++;
    s.byeNotice = null;
    endRoundIfDone(s, rnd || Math.random);
    return true;
  }

  const api = { create, current, canLock, choose, lock, roundName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Engine = api;
})(this);

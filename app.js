(function () {
  const E = window.Engine;
  const app = document.getElementById('app');
  const STORE = 'decision-maker:options';
  const SWIPE = 70; // px eşiği

  let options = load();
  let game = null;
  let history = [];
  let busy = false;

  function load() {
    try {
      const v = JSON.parse(localStorage.getItem(STORE));
      if (Array.isArray(v) && v.length >= 2) return v.map(String);
    } catch (e) {}
    return ['', ''];
  }
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(options)); } catch (e) {}
  }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nameOf = (id) => game.items[id].name;

  function cleaned() {
    const seen = new Set();
    const out = [];
    let dup = false;
    for (const raw of options) {
      const v = raw.trim();
      if (!v) continue;
      const key = v.toLocaleLowerCase('tr');
      if (seen.has(key)) { dup = true; continue; }
      seen.add(key);
      out.push(v);
    }
    return { list: out, dup };
  }

  // ---------- Kurulum ----------
  function renderSetup(focusIndex) {
    game = null;
    const { list, dup } = cleaned();
    app.innerHTML = `
      <h1>Decision Maker</h1>
      <p class="sub">Arada kaldığın seçenekleri yaz. İkişer ikişer karşılaştırıp eleyeceğiz, sonunda tek bir karar kalacak.</p>
      <div class="opts">
        ${options.map((v, i) => `
          <div class="opt">
            <input data-i="${i}" value="${esc(v)}" placeholder="Seçim ${i + 1}" maxlength="80" enterkeyhint="${i === options.length - 1 ? 'next' : 'next'}" aria-label="Seçim ${i + 1}">
            ${options.length > 2 ? `<button class="rm" data-rm="${i}" aria-label="Seçim ${i + 1}'i sil">×</button>` : ''}
          </div>`).join('')}
      </div>
      <button class="btn btn-ghost" id="add">+ Seçenek ekle</button>
      <div class="err" id="err">${dup ? 'Aynı seçenek birden fazla yazılmış, bir kez sayılacak.' : ''}</div>
      <div class="spacer"></div>
      <div class="count" id="count">${list.length < 2 ? 'Başlamak için en az 2 seçenek yaz' : `${list.length} seçenek`}</div>
      <button class="btn btn-primary" id="start" ${list.length < 2 ? 'disabled' : ''}>Başla</button>
    `;
    app.querySelectorAll('input').forEach((inp) => {
      inp.addEventListener('input', () => {
        options[+inp.dataset.i] = inp.value;
        save();
        refreshSetupFooter();
      });
      inp.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const i = +inp.dataset.i;
        if (i === options.length - 1) {
          if (inp.value.trim()) addOption();
          else if (cleaned().list.length >= 2) start();
        } else {
          app.querySelector(`input[data-i="${i + 1}"]`).focus();
        }
      });
    });
    app.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => {
      options.splice(+b.dataset.rm, 1);
      save();
      renderSetup();
    }));
    app.querySelector('#add').addEventListener('click', addOption);
    app.querySelector('#start').addEventListener('click', start);
    if (focusIndex != null) {
      const el = app.querySelector(`input[data-i="${focusIndex}"]`);
      if (el) el.focus();
    }
  }
  function refreshSetupFooter() {
    const { list, dup } = cleaned();
    app.querySelector('#err').textContent = dup ? 'Aynı seçenek birden fazla yazılmış, bir kez sayılacak.' : '';
    app.querySelector('#count').textContent = list.length < 2 ? 'Başlamak için en az 2 seçenek yaz' : `${list.length} seçenek`;
    app.querySelector('#start').disabled = list.length < 2;
  }
  function addOption() {
    options.push('');
    save();
    renderSetup(options.length - 1);
  }
  function start() {
    const { list } = cleaned();
    if (list.length < 2) return;
    game = E.create(list);
    history = [];
    renderMatch();
  }

  // ---------- Maç ----------
  function act(fn) {
    history.push(JSON.stringify(game));
    fn();
    if (game.stage === 'done') renderResult();
    else renderMatch();
  }
  function undo() {
    if (!history.length) return;
    game = JSON.parse(history.pop());
    renderMatch();
  }

  function renderMatch() {
    busy = false;
    const m = E.current(game);
    const lockable = E.canLock(game);
    const toast = game.byeNotice != null && game.matchIndex === 0
      ? `“${esc(nameOf(game.byeNotice))}” bu turu bay geçti, doğrudan bir üst tura çıktı.` : '';
    app.innerHTML = `
      <div class="bar">
        <button class="btn-soft" id="back">‹ Seçenekler</button>
        <button class="btn-soft" id="undo" ${history.length ? '' : 'disabled'}>↶ Geri al</button>
      </div>
      <div class="round"><b>${esc(game.roundLabel)}</b><span>${game.matchTotal > 1 ? `Maç ${game.matchIndex + 1} / ${game.matchTotal}` : 'Tek maç'}</span></div>
      <div class="locked">${game.locked.length && game.stage === 'bracket'
        ? game.locked.map((id) => `<span class="chip">🔒 ${esc(nameOf(id))}</span>`).join('')
        : ''}</div>
      <div class="arena" id="arena">
        ${[0, 1].map((side) => `
          <div class="card" data-side="${side}">
            ${lockable ? `<button class="lockbtn" data-lock="${side}" aria-label="${esc(nameOf(m[side]))} finale kilitle" title="Finale kilitle">🔒</button>` : ''}
            <span>${esc(nameOf(m[side]))}</span>
          </div>`).join('')}
        <div class="vs">VS</div>
      </div>
      <p class="hint">Hangisini istiyorsan <kbd>o tarafa kaydır</kbd> ya da dokun.${lockable ? '<br>Kesin finalde olsun dediğini <kbd>yukarı it</kbd> 🔒' : ''}</p>
      <div class="toast">${toast}</div>
    `;
    app.querySelector('#back').addEventListener('click', () => {
      if (confirm('Turnuva sıfırlansın mı? Seçeneklerin duruyor.')) renderSetup();
    });
    app.querySelector('#undo').addEventListener('click', undo);
    app.querySelectorAll('[data-lock]').forEach((b) => {
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      b.addEventListener('click', (e) => { e.stopPropagation(); commit('lock', +b.dataset.lock); });
    });
    bindSwipe(app.querySelector('#arena'), lockable);
  }

  function commit(type, side) {
    if (busy) return;
    busy = true;
    const cards = app.querySelectorAll('.card');
    if (type === 'lock') cards[side].classList.add('locking');
    else { cards[side].classList.add('win'); cards[1 - side].classList.add('lose'); }
    setTimeout(() => act(() => (type === 'lock' ? E.lock(game, side) : E.choose(game, side))), 260);
  }

  function bindSwipe(arena, lockable) {
    const cards = arena.querySelectorAll('.card');
    let start = null;
    let mode = null;
    function reset() {
      arena.classList.remove('dragging');
      arena.style.transform = '';
      cards.forEach((c) => { c.style.transform = ''; c.classList.remove('hot', 'cold', 'lockhot'); });
    }
    arena.addEventListener('pointerdown', (e) => {
      if (busy) return;
      const card = e.target.closest('.card');
      start = { x: e.clientX, y: e.clientY, side: card ? +card.dataset.side : null };
      mode = null;
      arena.setPointerCapture(e.pointerId);
      arena.classList.add('dragging');
    });
    arena.addEventListener('pointermove', (e) => {
      if (!start) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (!mode && Math.hypot(dx, dy) > 10) {
        mode = lockable && start.side != null && dy < 0 && Math.abs(dy) > Math.abs(dx) ? 'up' : 'x';
      }
      cards.forEach((c) => c.classList.remove('hot', 'cold', 'lockhot'));
      if (mode === 'x') {
        arena.style.transform = `translateX(${dx * 0.4}px) rotate(${dx * 0.02}deg)`;
        if (Math.abs(dx) > 20) {
          const side = dx > 0 ? 1 : 0;
          cards[side].classList.add('hot');
          cards[1 - side].classList.add('cold');
        }
      } else if (mode === 'up') {
        cards[start.side].style.transform = `translateY(${Math.min(0, dy)}px)`;
        if (-dy > 20) cards[start.side].classList.add('lockhot');
      }
    });
    function end(e) {
      if (!start) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      const s = start;
      start = null;
      if (e.type === 'pointercancel') return reset();
      if (mode === 'x' && Math.abs(dx) >= SWIPE) { reset(); return commit('pick', dx > 0 ? 1 : 0); }
      if (mode === 'up' && -dy >= SWIPE) { reset(); return commit('lock', s.side); }
      if (!mode && s.side != null) { reset(); return commit('pick', s.side); } // dokunma
      reset();
    }
    arena.addEventListener('pointerup', end);
    arena.addEventListener('pointercancel', end);
  }

  // ---------- Sonuç ----------
  function renderResult() {
    const w = game.winner;
    const last = [...game.log].reverse().find((l) => l.type === 'pick' && l.winner === w);
    app.innerHTML = `
      <div class="result">
        <div class="emoji">🎉</div>
        <div class="label">Kararın belli:</div>
        <div class="winner" id="winner">${esc(nameOf(w))}</div>
        <div class="path">${last ? `Finalde “${esc(nameOf(last.loser))}” seçeneğini geçti` : ''}</div>
      </div>
      <div class="actions">
        <button class="btn btn-soft" id="undo">↶ Son seçimi geri al</button>
        <button class="btn btn-soft" id="again">Aynı seçeneklerle baştan</button>
        <button class="btn btn-primary" id="new">Seçenekleri düzenle</button>
      </div>
    `;
    app.querySelector('#undo').addEventListener('click', undo);
    app.querySelector('#again').addEventListener('click', start);
    app.querySelector('#new').addEventListener('click', () => renderSetup());
  }

  document.addEventListener('keydown', (e) => {
    if (!game || game.stage === 'done' || busy) return;
    if (e.key === 'ArrowLeft') commit('pick', 0);
    else if (e.key === 'ArrowRight') commit('pick', 1);
    else if ((e.key === 'z' && (e.metaKey || e.ctrlKey)) || e.key === 'Backspace') undo();
  });

  renderSetup();
})();

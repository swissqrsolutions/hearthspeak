// Vocab tab: search + topic filter over core.json (5,000-10,000 words), rendered in chunks so it stays fast on a phone.
(() => {
  const { $, $$, store, HS } = Object.assign({}, window.HS, { HS: window.HS });
  const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>';
  const STOP = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor"/></svg>';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const CHUNK = 50;
  let rows = [], view = [], shown = 0, hay = [], learned = new Set(store.get('learned:kannada', []));
  const list = $('#vlist'), more = $('#vmore');

  const rowHtml = r => {
    const [rank, kn, tr, en, pos, sp, , , , hw] = r, on = learned.has(rank);
    return `<li class="vrow${on ? ' learned' : ''}" data-r="${rank}">
      <button class="vtick" type="button" aria-pressed="${on}" aria-label="Learned"><span aria-hidden="true">✓</span></button>
      <div class="vtext" role="button" tabindex="0" aria-expanded="false">
        <div class="vkn script" dir="ltr">${esc(kn)}${sp ? ` <small class="vsp">say: ${esc(sp)}</small>` : ''}</div>
        <div class="ven">${esc(en)}${pos ? ` <span class="vpos">${esc(pos)}</span>` : ''}</div>
        <div class="vtr small">${esc(tr)}</div>
      </div>
      ${hw ? `<button class="wplay" type="button" data-src="audio/w${rank}.mp3" aria-label="Play word">${PLAY}${STOP}</button>` : ''}
      <div class="vex" hidden></div>
    </li>`;
  };
  const count = () => { $('#vcount').textContent = `${view.length.toLocaleString()} word${view.length === 1 ? '' : 's'}${view.length !== rows.length ? ' found' : ''} · ${learned.size.toLocaleString()} learned`; };
  const renderMore = () => {
    if (shown >= view.length) { more.innerHTML = view.length ? '' : '<p class="small">No words match. Try fewer letters or a different topic.</p>'; return; }
    const end = Math.min(view.length, shown + CHUNK);
    let h = ''; for (let i = shown; i < end; i++) h += rowHtml(rows[view[i]]);
    list.insertAdjacentHTML('beforeend', h);
    shown = end;
    more.innerHTML = shown < view.length ? `<button class="btn ghost" type="button" id="vmorebtn">Show more (${(view.length - shown).toLocaleString()} left)</button>` : '';
    const b = $('#vmorebtn'); if (b) { b.onclick = renderMore; if (io) io.observe(b); }
  };
  let io = null;
  if ('IntersectionObserver' in window) io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); renderMore(); } }, { rootMargin: '600px' });

  const norm = s => s.toLowerCase().normalize('NFC');
  const refresh = () => {
    const q = norm($('#vq').value.trim()).split(/\s+/).filter(Boolean), topic = $('#vtopic').value, sh = $('#vshow').value;
    view = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (topic && r[6] !== topic) continue;
      if (sh === 'done' && !learned.has(r[0])) continue;
      if (sh === 'todo' && learned.has(r[0])) continue;
      if (q.length) { const h = hay[i]; let ok = true; for (const t of q) if (!h.includes(t)) { ok = false; break; } if (!ok) continue; }
      view.push(i);
    }
    list.innerHTML = ''; shown = 0; renderMore(); count();
  };

  const init = data => {
    rows = (data && data.rows) || [];
    if (!rows.length) { $('#vsoon').hidden = false; return; }
    $('#vapp').hidden = false;
    hay = rows.map(r => norm(`${r[1]} ${r[5]} ${r[2]} ${r[3]}`));
    const topics = [...new Set(rows.map(r => r[6]).filter(Boolean))].sort();
    $('#vtopic').insertAdjacentHTML('beforeend', topics.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join(''));
    refresh();
  };
  fetch('core.json').then(r => r.ok ? r.json() : null).then(init).catch(() => init(null));

  let t = 0;
  $('#vq').addEventListener('input', () => { clearTimeout(t); t = setTimeout(refresh, 150); });
  $('#vtopic').onchange = refresh; $('#vshow').onchange = refresh;

  const toggleEx = tx => {
    const li = tx.closest('.vrow'), ex = $('.vex', li), r = rows.find(x => x[0] === +li.dataset.r);
    if (ex.hidden && !ex.innerHTML) {
      ex.innerHTML = r[7] ? `<div class="exkn script" dir="ltr">${esc(r[7])}</div>${r[11] ? `<div class="tr">${esc(r[11])}</div>` : ''}<div class="exen">${esc(r[8])}</div>${r[10] ? `<button class="wplay" type="button" data-src="audio/e${r[0]}.mp3" aria-label="Play example">${PLAY}${STOP}</button>` : ''}` : '<div class="small">No example yet.</div>';
    }
    ex.hidden = !ex.hidden; tx.setAttribute('aria-expanded', String(!ex.hidden)); li.classList.toggle('open', !ex.hidden);
  };
  list.addEventListener('click', e => {
    const tick = e.target.closest('.vtick'), pl = e.target.closest('.wplay'), tx = e.target.closest('.vtext');
    const li = e.target.closest('.vrow'); if (!li) return;
    if (tick) {
      const rank = +li.dataset.r, on = !learned.has(rank);
      if (on) learned.add(rank); else learned.delete(rank);
      store.set('learned:kannada', [...learned]);
      tick.setAttribute('aria-pressed', String(on)); li.classList.toggle('learned', on);
      if ($('#vshow').value !== 'all') refresh(); else count();
    } else if (pl) HS.btnPlay(pl, pl.dataset.src);
    else if (tx) toggleEx(tx);
  });
  list.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('vtext')) { e.preventDefault(); toggleEx(e.target); } });
})();

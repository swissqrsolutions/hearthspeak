// Videos tab, one video page: YouTube player (IFrame API) + line-by-line ▶ / 2× 3× 5× loops, current line highlighted, word meanings,
// pages of 10 lines, speed 0.5/0.75/1×, and shadow mode that LISTENS: you say each line, it moves on only when ≥ 80 % matches.
(() => {
  const { $, $$, sleep, HS } = Object.assign({}, window.HS, { HS: window.HS });
  const rows = $$('.vline');
  const lines = rows.map(r => ({ row: r, start: +r.dataset.start, end: +r.dataset.end }));
  const box = $('#ytbox'), frame = $('#yt'), net = $('#vnet');
  const get = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } };
  const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  let rate = get('vrate', 1), shadowing = false;
  let yt = null, ready = false, vtoken = 0, seg = null, selfPause = false, hiTimer = 0, lastHi = -1;

  // tap a word = its meaning
  $$('.vline .w[data-g]').forEach(w => w.addEventListener('click', e => { e.stopPropagation(); HS.showTip(w, HS.translit(w.textContent.replace(/[.,!?…:;"'()]/g, '')) + ' · ' + w.dataset.g); }));

  const offline = why => {
    box.hidden = true; net.hidden = false;
    net.textContent = why === 'blocked' ? 'Could not reach YouTube. Videos need the internet; the lines below can still be read.' : 'Videos need the internet. You are offline, so the video cannot play, but you can still read the lines below.';
  };
  const needVideo = () => !ready;

  // ---------- pages of 10 lines (no long scroll) ----------
  const PER = 10, pages = Math.max(1, Math.ceil(rows.length / PER)), pkey = 'vpage:' + location.pathname;
  const turns = $('.yourturn');
  const pager = document.createElement('div'); pager.className = 'stepper vpager';
  pager.innerHTML = '<button type="button" class="bigbtn" id="vback">◀ Back</button><span class="vpinfo small" id="vpinfo"></span><button type="button" class="bigbtn primary" id="vnext">Continue ▶</button>';
  $('.vlines').after(pager);
  const top = document.createElement('div'); top.className = 'vptop small'; $('.vlines').before(top);
  let page = Math.min(get(pkey, 0), pages - 1);
  const pageOf = i => Math.floor(i / PER);
  function showPage(p, scroll) {
    page = Math.max(0, Math.min(pages - 1, p));
    rows.forEach((r, i) => { r.hidden = pageOf(i) !== page; });
    if (turns) turns.hidden = page !== pages - 1;
    const a = page * PER + 1, b = Math.min(rows.length, a + PER - 1);
    top.textContent = $('#vpinfo').textContent = `Part ${page + 1} of ${pages} · lines ${a}–${b}`;
    $('#vback').disabled = page === 0; $('#vnext').disabled = page === pages - 1;
    put(pkey, page);
    if (scroll) top.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('#vback').onclick = () => { stopAllV(); showPage(page - 1, true); };
  $('#vnext').onclick = () => { stopAllV(); showPage(page + 1, true); };
  showPage(page);

  // ---------- highlight the current line while the video plays ----------
  const highlight = i => {
    if (i === lastHi) return;
    rows.forEach(r => r.classList.remove('now'));
    if (i >= 0) { if (pageOf(i) !== page) showPage(pageOf(i)); rows[i].classList.add('now'); rows[i].scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    lastHi = i;
  };
  const lineAt = t => { let k = -1; for (let i = 0; i < lines.length; i++) if (lines[i].start <= t + 0.15) k = i; else break; return k; };
  const startFollow = () => { clearInterval(hiTimer); hiTimer = setInterval(() => { if (!ready || seg) return; highlight(lineAt(yt.getCurrentTime())); }, 250); };
  const stopFollow = () => clearInterval(hiTimer);

  // ---------- play one line, or loop it n times ----------
  const resetUi = () => {
    rows.forEach(r => { r.classList.remove('playing'); $$('.vrep', r).forEach(b => { b.textContent = b.dataset.n + '×'; b.classList.remove('active'); }); });
  };
  const stopSeg = (pause = true) => {
    vtoken++; seg = null; resetUi();
    if (pause && ready) { selfPause = true; try { yt.pauseVideo(); } catch {} setTimeout(() => { selfPause = false; }, 400); }
  };
  const applyRate = () => { if (ready) try { if (yt.getPlaybackRate() !== rate) yt.setPlaybackRate(rate); } catch {} };
  const playFrom = t => { yt.seekTo(t, true); yt.playVideo(); applyRate(); setTimeout(applyRate, 300); };
  const waitEnd = async (my, end) => {
    await sleep(350);   // give the seek time to land before reading the clock
    while (my === vtoken) {
      let t = 0; try { t = yt.getCurrentTime(); } catch {}
      if (t >= end - 0.04) return true;
      await sleep(60);
    }
    return false;
  };
  async function segment(i, n, btn) {
    if (needVideo()) return;
    const was = seg && seg.i === i && seg.n === n;
    HS.stop(); stopShadow(); stopSeg();
    if (was) return;
    const my = ++vtoken, ln = lines[i];
    seg = { i, n }; ln.row.classList.add('playing'); highlight(i);
    for (let k = 1; k <= n && my === vtoken; k++) {
      if (btn && n > 1) btn.textContent = `${k}/${n}`;
      playFrom(ln.start);
      const ok = await waitEnd(my, ln.end);
      if (!ok || my !== vtoken) return;
      selfPause = true; yt.pauseVideo(); setTimeout(() => { selfPause = false; }, 400);
      if (k < n) await sleep(Math.max(1200, (ln.end - ln.start) * 1000 * 1.1 / rate));
    }
    if (my === vtoken) { seg = null; resetUi(); }
  }
  rows.forEach((row, i) => {
    $('.vplay', row).onclick = () => segment(i, 1);
    $$('.vrep', row).forEach(b => { b.onclick = () => { if (b.classList.contains('active')) { stopSeg(); return; } resetUi(); b.classList.add('active'); segment(i, +b.dataset.n, b); }; });
  });
  HS.onStop(() => { if (seg) stopSeg(false); });

  // ---------- speech check: how close is what you said to the line? ----------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const norm = s => HS.translit(String(s)).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const similar = (a, b) => {
    a = norm(a); b = norm(b); if (!a || !b) return 0;
    const m = a.length, n = b.length; let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return Math.max(0, 1 - prev[n] / Math.max(m, n));
  };
  let rec = null;
  const listen = (target, ms) => new Promise(res => {
    let best = { text: '', score: 0 }, done = false;
    const finish = err => { if (done) return; done = true; clearTimeout(t); try { rec.abort(); } catch {} rec = null; res(err ? { err } : best); };
    try {
      rec = new SR(); rec.lang = 'kn-IN'; rec.interimResults = true; rec.maxAlternatives = 3; rec.continuous = false;
    } catch { return res({ err: 'unsupported' }); }
    rec.onresult = e => {
      let text = '';
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript + ' ';
      const alts = [text];
      const last = e.results[e.results.length - 1]; for (let k = 1; k < last.length; k++) alts.push(text.replace(last[0].transcript, last[k].transcript));
      for (const a of alts) { const s = similar(a, target); if (s >= best.score) best = { text: a.trim(), score: s }; }
      onHeard(best);
    };
    rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'audio-capture') finish(e.error); };
    rec.onend = () => finish();
    const t = setTimeout(() => finish(), ms);
    try { rec.start(); } catch { finish('unsupported'); }
  });
  let onHeard = () => {};

  // the feedback box shown under the line during shadow mode
  const box2 = document.createElement('div'); box2.className = 'vcheck'; box2.hidden = true;
  box2.innerHTML = '<div class="vcmsg"></div><div class="vcheard small"></div><div class="vcbtns"><button type="button" class="vcagain">↻ Again</button><button type="button" class="vcskip">Skip ▶</button></div>';
  const msg = $('.vcmsg', box2), heard = $('.vcheard', box2);
  let userAct = null;   // 'again' | 'skip'
  $('.vcagain', box2).onclick = () => { userAct = 'again'; if (rec) try { rec.stop(); } catch {} };
  $('.vcskip', box2).onclick = () => { userAct = 'skip'; if (rec) try { rec.stop(); } catch {} };
  const say = (cls, text, h = '') => { box2.className = 'vcheck ' + cls; msg.textContent = text; heard.textContent = h; };

  // ---------- speed and shadow mode ----------
  const ctl = document.createElement('div'); ctl.className = 'vctl';
  ctl.innerHTML = '<span class="small">Speed</span>' + [0.5, 0.75, 1].map(r => `<button type="button" class="vspd" data-r="${r}">${r}×</button>`).join('') +
    '<button type="button" class="vshadow">Shadow mode</button>';
  box.after(ctl);
  const paintSpd = () => $$('.vspd', ctl).forEach(b => b.classList.toggle('active', +b.dataset.r === rate));
  $$('.vspd', ctl).forEach(b => b.onclick = () => { rate = +b.dataset.r; put('vrate', rate); paintSpd(); applyRate(); });
  paintSpd();
  const shBtn = $('.vshadow', ctl);
  function stopShadow() {
    shadowing = false; shBtn.classList.remove('active'); shBtn.textContent = 'Shadow mode';
    if (rec) try { rec.abort(); } catch {}
    box2.hidden = true; rows.forEach(r => r.classList.remove('yourturnnow'));
  }
  function stopAllV() { stopShadow(); if (seg) stopSeg(); }
  shBtn.onclick = async () => {
    if (shadowing) { stopShadow(); stopSeg(); return; }
    if (needVideo()) return;
    HS.stop(); stopSeg(); stopFollow();
    shadowing = true; shBtn.classList.add('active'); shBtn.textContent = '■ Stop shadowing';
    let micOk = !!SR;
    const first = lastHi >= 0 && pageOf(lastHi) === page ? lastHi : page * PER;
    for (let i = first; i < lines.length && shadowing; i++) {
      const ln = lines[i], dur = Math.max(1, ln.end - ln.start);
      ln.row.append(box2); box2.hidden = false;
      let tries = 0, passed = false;
      while (shadowing && !passed) {
        const my = ++vtoken;
        seg = { i, n: 1 }; rows.forEach(r => r.classList.remove('playing', 'yourturnnow')); ln.row.classList.add('playing'); highlight(i);
        say('', 'Listen…');
        playFrom(ln.start);
        const ok = await waitEnd(my, ln.end);
        if (!ok || !shadowing) break;
        selfPause = true; yt.pauseVideo(); setTimeout(() => { selfPause = false; }, 400);
        ln.row.classList.remove('playing'); ln.row.classList.add('yourturnnow');
        userAct = null;
        if (!micOk) {
          say('wait', 'Your turn: say it now.', SR ? 'Microphone not allowed, so I cannot check you. Tap Skip ▶ when you are done.' : 'This browser cannot listen, so I cannot check you. Tap Skip ▶ when you are done.');
          const until = Date.now() + Math.max(4000, dur * 1000 * 2.5 / rate);
          while (shadowing && !userAct && Date.now() < until) await sleep(100);
          passed = userAct !== 'again'; continue;
        }
        say('wait', '🎙 Your turn: say it now…');
        onHeard = b => { heard.textContent = 'Heard: ' + b.text + '  (' + Math.round(b.score * 100) + ' %)'; };
        const r = await listen(ln.row.querySelector('.vkn').textContent, Math.max(5000, dur * 1000 * 2.5 / rate + 2500));
        if (!shadowing) break;
        if (r.err) { micOk = false; say('wait', 'Microphone not available, so I cannot check you.', 'Allow the microphone for this site to get checked. For now: speak in the pause, then tap Skip ▶.'); await sleep(1500); continue; }
        if (userAct === 'skip') { passed = true; break; }
        if (userAct === 'again') continue;
        const pct = Math.round(r.score * 100);
        if (r.score >= 0.8) { say('good', `✓ ${pct} % — well done`, r.text ? 'Heard: ' + r.text : ''); await sleep(1100); passed = true; }
        else {
          tries++;
          say('bad', r.text ? `${pct} % — not yet. Listen again and repeat (try ${tries + 1}).` : 'I did not hear you. Listen again and say it louder.', r.text ? 'Heard: ' + r.text : '');
          await sleep(1600);
        }
      }
      ln.row.classList.remove('yourturnnow');
    }
    seg = null; resetUi(); stopShadow();
  };
  HS.onStop(() => { if (shadowing) stopShadow(); });

  // ---------- the YouTube player ----------
  const onState = e => {
    // 1 playing, 2 paused, 0 ended
    if (e.data === 1) { applyRate(); if (!seg) startFollow(); }
    else if (e.data === 2 || e.data === 0) { stopFollow(); if (seg && !selfPause) { stopSeg(false); stopShadow(); } }
  };
  const boot = () => {
    if (!navigator.onLine) return offline('offline');
    const origin = location.protocol.startsWith('http') ? '&origin=' + encodeURIComponent(location.origin) : '';
    frame.src = frame.dataset.src + origin;
    let loaded = false;
    window.onYouTubeIframeAPIReady = () => {
      yt = new YT.Player(frame, { events: { onReady: () => { ready = true; loaded = true; applyRate(); $('.ytwait') && $('.ytwait').remove(); }, onStateChange: onState, onPlaybackRateChange: () => paintSpd(), onError: () => offline('blocked') } });
    };
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = () => offline('blocked');
    document.head.append(s);
    setTimeout(() => { if (!loaded && !ready) { const w = $('.ytwait'); if (w) w.textContent = 'Still loading… (videos need the internet)'; } }, 7000);
  };
  addEventListener('offline', () => { if (!ready) offline('offline'); });
  boot();
})();

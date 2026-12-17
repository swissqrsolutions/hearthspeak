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
  const PER = 10, pageOf0 = i => Math.floor(i / PER), pageOf = pageOf0, pages = Math.max(1, Math.ceil(rows.length / PER)), pkey = 'vpage:' + location.pathname;
  const turns = $('.yourturn');
  const pager = document.createElement('div'); pager.className = 'stepper vpager';
  pager.innerHTML = '<button type="button" class="bigbtn" id="vback">◀ Back</button><span class="vpinfo small" id="vpinfo"></span><button type="button" class="bigbtn primary" id="vnext">Continue ▶</button>';
  $('.vlines').after(pager);
  const top = document.createElement('div'); top.className = 'vptop small'; $('.vlines').before(top);
  const dkey = 'vdone:' + location.pathname, oldKey = 'vdone:' + location.pathname.replace(/^\/(kan|kannada-learning)\//, '/hearthspeak/');
  if (get(dkey, null) === null && get(oldKey, null) !== null) put(dkey, get(oldKey, []));   // keep progress from the old address
  const doneSet = new Set(get(dkey, []));
  const markDone = i => { doneSet.add(i); put(dkey, [...doneSet]); rows[i].classList.add('spoken'); paintDone(); };
  rows.forEach((r, i) => r.classList.toggle('spoken', doneSet.has(i)));
  const firstOpen = () => { for (let i = 0; i < rows.length; i++) if (!doneSet.has(i)) return i; return 0; };
  let page = Math.min(get(pkey, pageOf0(firstOpen())), pages - 1);

  function showPage(p, scroll) {
    page = Math.max(0, Math.min(pages - 1, p));
    rows.forEach((r, i) => { r.hidden = pageOf(i) !== page; });
    if (turns) turns.hidden = page !== pages - 1;
    const a = page * PER + 1, b = Math.min(rows.length, a + PER - 1);
    $('#vpinfo').textContent = `Part ${page + 1} of ${pages} · lines ${a}–${b}`; paintDone();
    $('#vback').disabled = page === 0; $('#vnext').disabled = page === pages - 1;
    put(pkey, page);
    if (scroll) top.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function paintDone() { top.textContent = `Part ${page + 1} of ${pages} · ${doneSet.size} of ${rows.length} lines spoken ✓`; }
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
  const SR = HS.speak.ok;
  let onHeard = () => {};

  // the feedback box shown under the line during shadow mode
  const box2 = document.createElement('div'); box2.className = 'vcheck'; box2.hidden = true;
  box2.innerHTML = '<div class="vcmsg"></div><div class="vcheard small"></div><div class="vcbtns"><button type="button" class="vcdone">✓ Done</button><button type="button" class="vcagain">↻ Again</button><button type="button" class="vcskip">Skip ▶</button></div>';
  const msg = $('.vcmsg', box2), heard = $('.vcheard', box2);
  let userAct = null;   // 'again' | 'skip'
  $('.vcagain', box2).onclick = () => { userAct = 'again'; HS.speak.stop(); };
  $('.vcskip', box2).onclick = () => { userAct = 'skip'; HS.speak.stop(); };
  $('.vcdone', box2).onclick = () => HS.speak.stop();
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
    HS.speak.stop(); try { if (yt) yt.unMute(); } catch {}
    box2.hidden = true; rows.forEach(r => r.classList.remove('yourturnnow'));
  }
  function stopAllV() { stopShadow(); if (seg) stopSeg(); }
  shBtn.onclick = async () => {
    if (shadowing) { stopShadow(); stopSeg(); return; }
    if (needVideo()) return;
    HS.stop(); stopSeg(); stopFollow();
    shadowing = true; shBtn.classList.add('active'); shBtn.textContent = '■ Stop shadowing';
    let micOk = !!SR;
    // start at the line you last played (or that the video is on); otherwise at the first line you have not spoken yet
    const first = lastHi >= 0 ? lastHi : (doneSet.size >= rows.length ? 0 : firstOpen());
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
        say('wait', '🎙 Your turn: say it now… (video plays without sound)');
        // show the same part of the video again, muted, looping, while you speak
        let silentOn = true;
        try { yt.mute(); } catch {}
        playFrom(ln.start);
        (async () => { while (silentOn && shadowing) { await sleep(150); let tt = 0; try { tt = yt.getCurrentTime(); } catch {} if (tt >= ln.end - 0.05) { try { yt.seekTo(ln.start, true); } catch {} } } })();
        const stopSilent = () => { if (!silentOn) return; silentOn = false; selfPause = true; try { yt.pauseVideo(); yt.unMute(); } catch {} setTimeout(() => { selfPause = false; }, 400); };
        onHeard = b => { heard.textContent = 'Heard: ' + b.text + '  (' + Math.round(b.score * 100) + ' %)'; };
        const r = await HS.speak.listen(ln.row.querySelector('.vkn').textContent, Math.max(9000, dur * 1000 * 3 / rate + 5000), b => onHeard(b));
        stopSilent();
        if (!shadowing) break;
        if (r.err) { micOk = false; say('wait', 'Microphone not available, so I cannot check you.', 'Allow the microphone for this site to get checked. For now: speak in the pause, then tap Skip ▶.'); await sleep(1500); continue; }
        if (userAct === 'skip') { passed = true; break; }
        if (userAct === 'again') continue;
        const pct = Math.round(r.score * 100);
        if (r.score >= 0.8) { say('good', `✓ ${pct} % — well done`, r.text ? 'Heard: ' + r.text : ''); markDone(i); await sleep(1100); passed = true; }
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

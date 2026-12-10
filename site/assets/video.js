// Videos tab, one video page: YouTube player (IFrame API) + line-by-line ▶ / 2× 3× 5× loops, current line highlighted, word meanings.
(() => {
  const { $, $$, sleep, HS } = Object.assign({}, window.HS, { HS: window.HS });
  const rows = $$('.vline');
  const lines = rows.map(r => ({ row: r, start: +r.dataset.start, end: +r.dataset.end }));
  const box = $('#ytbox'), frame = $('#yt'), net = $('#vnet');
  let rate = HS.store ? HS.store.get('vrate', 1) : 1, shadowing = false;
  try { rate = JSON.parse(localStorage.getItem('vrate')) || 1; } catch {}
  let yt = null, ready = false, vtoken = 0, seg = null, selfPause = false, hiTimer = 0, lastHi = -1;

  // tap a word = its meaning (no audio for single words here)
  $$('.vline .w[data-g]').forEach(w => w.addEventListener('click', e => { e.stopPropagation(); HS.showTip(w, HS.translit(w.textContent.replace(/[.,!?…:;"'()]/g, '')) + ' · ' + w.dataset.g); }));

  const offline = why => {
    box.hidden = true; net.hidden = false;
    net.textContent = why === 'blocked' ? 'Could not reach YouTube. Videos need the internet; the lines below can still be read.' : 'Videos need the internet. You are offline, so the video cannot play, but you can still read the lines below.';
  };
  const needVideo = () => !ready;

  // ---------- highlight the current line while the video plays ----------
  const highlight = i => {
    if (i === lastHi) return;
    rows.forEach(r => r.classList.remove('now'));
    if (i >= 0) { rows[i].classList.add('now'); rows[i].scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    lastHi = i;
  };
  const lineAt = t => { let k = -1; for (let i = 0; i < lines.length; i++) if (lines[i].start <= t + 0.15) k = i; else break; return k; };
  const startFollow = () => { clearInterval(hiTimer); hiTimer = setInterval(() => { if (!ready || seg) return; highlight(lineAt(yt.getCurrentTime())); }, 250); };
  const stopFollow = () => clearInterval(hiTimer);

  // ---------- play one line, or loop it n times (a pause after each so you can repeat) ----------
  const resetUi = () => {
    rows.forEach(r => { r.classList.remove('playing'); $$('.vrep', r).forEach(b => { b.textContent = b.dataset.n + '×'; b.classList.remove('active'); }); });
  };
  const stopSeg = (pause = true) => {
    vtoken++; seg = null; resetUi();
    if (pause && ready) { selfPause = true; try { yt.pauseVideo(); } catch {} setTimeout(() => { selfPause = false; }, 400); }
  };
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
    HS.stop();
    stopSeg();
    if (was) return;
    const my = ++vtoken, ln = lines[i];
    seg = { i, n }; ln.row.classList.add('playing'); highlight(i);
    for (let k = 1; k <= n && my === vtoken; k++) {
      if (btn && n > 1) btn.textContent = `${k}/${n}`;
      yt.seekTo(ln.start, true); yt.playVideo();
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

  // ---------- speed and shadow mode (listen to a line, then say it yourself in the pause) ----------
  const ctl = document.createElement('div'); ctl.className = 'vctl';
  ctl.innerHTML = '<span class="small">Speed</span>' + [0.5, 0.75, 1].map(r => `<button type="button" class="vspd" data-r="${r}">${r}×</button>`).join('') +
    '<button type="button" class="vshadow">Shadow mode</button>';
  box.after(ctl);
  const paintSpd = () => $$('.vspd', ctl).forEach(b => b.classList.toggle('active', +b.dataset.r === rate));
  const applyRate = () => { if (ready) try { yt.setPlaybackRate(rate); } catch {} };
  $$('.vspd', ctl).forEach(b => b.onclick = () => { rate = +b.dataset.r; try { localStorage.setItem('vrate', JSON.stringify(rate)); } catch {} paintSpd(); applyRate(); });
  paintSpd();
  const shBtn = $('.vshadow', ctl);
  const stopShadow = () => { shadowing = false; shBtn.classList.remove('active'); shBtn.textContent = 'Shadow mode'; };
  shBtn.onclick = async () => {
    if (shadowing) { stopShadow(); stopSeg(); return; }
    if (needVideo()) return;
    HS.stop(); stopSeg(); stopFollow();
    shadowing = true; shBtn.classList.add('active'); shBtn.textContent = '■ Stop shadowing';
    for (let i = Math.max(0, lastHi); i < lines.length && shadowing; i++) {
      const my = ++vtoken, ln = lines[i];
      seg = { i, n: 1 }; rows.forEach(r => r.classList.remove('playing')); ln.row.classList.add('playing'); highlight(i);
      yt.seekTo(ln.start, true); yt.playVideo();
      const ok = await waitEnd(my, ln.end);
      if (!ok || !shadowing) break;
      selfPause = true; yt.pauseVideo(); setTimeout(() => { selfPause = false; }, 400);
      ln.row.classList.remove('playing'); ln.row.classList.add('yourturnnow');
      await sleep(Math.max(1800, (ln.end - ln.start) * 1000 * 1.3 / rate));   // your turn: say the line
      ln.row.classList.remove('yourturnnow');
      if (my !== vtoken) break;
    }
    seg = null; resetUi(); stopShadow();
  };
  HS.onStop(() => { if (shadowing) stopShadow(); });

  // ---------- the YouTube player ----------
  const onState = e => {
    // 1 playing, 2 paused, 0 ended
    if (e.data === 1) { if (!seg) startFollow(); }
    else if (e.data === 2 || e.data === 0) { stopFollow(); if (seg && !selfPause) { stopSeg(false); stopShadow(); } }
  };
  const boot = () => {
    if (!navigator.onLine) return offline('offline');
    const origin = location.protocol.startsWith('http') ? '&origin=' + encodeURIComponent(location.origin) : '';
    frame.src = frame.dataset.src + origin;
    let loaded = false;
    window.onYouTubeIframeAPIReady = () => {
      yt = new YT.Player(frame, { events: { onReady: () => { ready = true; loaded = true; applyRate(); $('.ytwait') && $('.ytwait').remove(); }, onStateChange: onState, onError: () => offline('blocked') } });
    };
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = () => offline('blocked');
    document.head.append(s);
    setTimeout(() => { if (!loaded && !ready) { const w = $('.ytwait'); if (w) w.textContent = 'Still loading… (videos need the internet)'; } }, 7000);
  };
  addEventListener('offline', () => { if (!ready) offline('offline'); });
  boot();
})();

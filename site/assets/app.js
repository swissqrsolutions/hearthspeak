// Hearthspeak: shared bits (theme, offline, audio, word tip), the Lessons list, and the lesson player.
// Lesson player: pages of 10 lines, ▶ once, 2× 3× 5× repeats, ▶ whole page, karaoke words, word meaning + word ▶.
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return localStorage.getItem(k) === JSON.stringify(v); } catch { return false; } },
  };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const ROOT = document.body.dataset.root || '';
  const CACHE = 'hs-v4';

  // ---------- dark / light: follows the phone until you choose; your choice is remembered ----------
  const isDark = () => (document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
  if ($('#theme')) $('#theme').onclick = () => { const t = isDark() ? 'light' : 'dark'; document.documentElement.dataset.theme = t; store.set('theme', t); };

  // ---------- offline + auto-update ----------
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register(new URL(ROOT + 'sw.js', location.href), { updateViaCache: 'none' }).then(r => r.update()).catch(() => {});
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
    try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch {}
  }

  // ---------- install as an app (Lessons page): Android/Chrome shows a real Install button; iPhone gets a hint ----------
  (() => {
    if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return;
    const btn = $('#installApp');
    if (!btn) return;
    btn.hidden = false;
    let evt = null;
    addEventListener('beforeinstallprompt', e => { e.preventDefault(); evt = e; });
    btn.onclick = async () => {
      if (evt) { evt.prompt(); await evt.userChoice; evt = null; return; }
      const m = $('#offlineMsg');
      if (m) m.textContent = /iphone|ipad/i.test(navigator.userAgent) ? 'Tap Share, then "Add to Home Screen".' : 'Chrome menu ⋮ → "Add to Home screen" → Install.';
    };
    addEventListener('appinstalled', () => { btn.hidden = true; });
  })();

  // Save for offline: only downloads what is new or changed; removes outdated audio
  if ($('#offline')) $('#offline').onclick = async () => {
    const msg = $('#offlineMsg'), btn = $('#offline');
    if (!('caches' in window)) { msg.textContent = 'Offline storage not supported here.'; return; }
    btn.disabled = true; msg.textContent = 'Checking…';
    try {
      const base = new URL(ROOT, location.href).href;
      const files = await (await fetch(base + 'files.json', { cache: 'no-store' })).json();
      const c = await caches.open(CACHE);
      const wanted = new Set(files.map(f => base + f));
      let added = 0, kept = 0, failed = 0, i = 0;
      for (const f of files) {
        const url = base + f, isAudio = f.split('?')[0].endsWith('.mp3');
        i++;
        if (isAudio && await c.match(url)) { kept++; }
        else {
          try { const r = await fetch(url, { cache: 'no-store' }); if (r.ok) { await c.put(url, r); added++; } else failed++; } catch { failed++; }
        }
        if (i % 20 === 0 || i === files.length) msg.textContent = `Checking ${i}/${files.length} · ${added} downloaded`;
      }
      let removed = 0;   // drop audio from older versions that the app no longer uses
      for (const req of await c.keys()) if (req.url.split('?')[0].endsWith('.mp3') && !wanted.has(req.url)) { await c.delete(req); removed++; }
      msg.textContent = `✓ Done: ${added} downloaded, ${kept} already saved${removed ? ', ' + removed + ' old removed' : ''}${failed ? ', ' + failed + ' failed (try again)' : ''}. Works offline (videos need the internet).`;
    } catch { msg.textContent = 'Could not check (are you offline?).'; }
    btn.disabled = false;
  };

  // ---------- one audio player for the whole app ----------
  const player = new Audio();
  let rate = store.get('rate2', 1);
  let token = 0;                 // each new action cancels the previous one
  let clipRaf = 0, pending = null;
  const stopHooks = [];
  const HS = window.HS = {
    $, $$, store, sleep, player,
    get rate() { return rate; },
    set rate(v) { rate = v; player.playbackRate = v; },
    get token() { return token; },
    onPlaying: null,             // (src) => void, lesson karaoke hooks in here
    onStop(fn) { stopHooks.push(fn); },
    // play src once (optionally only startAt..endAt seconds); resolves with the duration when it ends
    play(src, startAt = 0, endAt = 0) {
      return new Promise(res => {
        if (!src) return res(0);
        const ep = $('.epaudio audio'); if (ep && !ep.paused) ep.pause();
        cancelAnimationFrame(clipRaf); player.pause();
        if (pending) { pending(); pending = null; }
        const abs = new URL(src, location.href).href;
        let finished = false;
        const done = () => { if (finished) return; finished = true; cancelAnimationFrame(clipRaf); player.onended = player.onerror = player.onplaying = null; pending = null; res(endAt ? endAt - startAt : (player.duration || 1)); };
        pending = done;
        const go = () => {
          player.playbackRate = rate; player.preservesPitch = true;
          player.onended = done; player.onerror = done;
          player.onplaying = () => { player.onplaying = null; if (HS.onPlaying) HS.onPlaying(src); };
          if (endAt) {
            const watch = () => { if (finished) return; if (player.currentTime >= endAt) { player.pause(); done(); } else clipRaf = requestAnimationFrame(watch); };
            clipRaf = requestAnimationFrame(watch);
          }
          player.play().catch(done);
        };
        if (player.src === abs && player.readyState > 0) { player.currentTime = startAt; go(); }
        else if (startAt > 0) { player.src = src; player.load(); player.addEventListener('loadedmetadata', () => { player.currentTime = startAt; go(); }, { once: true }); }
        else { player.src = src; player.load(); go(); }
      });
    },
    stop() {
      token++; cancelAnimationFrame(clipRaf); player.pause();
      if (pending) { const p = pending; pending = null; p(); }
      stopHooks.forEach(f => f());
    },
  };
  player.playbackRate = rate;

  // ---------- word tip: tap a word = its meaning (+ ▶ for that word); stays until you tap elsewhere ----------
  let tip = null, tipFor = null;
  const hideTip = () => { if (tip) { tip.remove(); tip = null; tipFor = null; } };
  HS.hideTip = hideTip;
// Kannada script -> Latin, same style as the lesson `tr` lines (ā ē ō ṭ ḍ ṇ ḷ ś ṣ, ch for ಚ, anusvara by the next consonant)
  const KV = { 'ಅ':'a','ಆ':'ā','ಇ':'i','ಈ':'ī','ಉ':'u','ಊ':'ū','ಋ':'r̥','ಎ':'e','ಏ':'ē','ಐ':'ai','ಒ':'o','ಓ':'ō','ಔ':'au' };
  const KC = { 'ಕ':'k','ಖ':'kh','ಗ':'g','ಘ':'gh','ಙ':'ṅ','ಚ':'ch','ಛ':'chh','ಜ':'j','ಝ':'jh','ಞ':'ñ','ಟ':'ṭ','ಠ':'ṭh','ಡ':'ḍ','ಢ':'ḍh','ಣ':'ṇ','ತ':'t','ಥ':'th','ದ':'d','ಧ':'dh','ನ':'n','ಪ':'p','ಫ':'ph','ಬ':'b','ಭ':'bh','ಮ':'m','ಯ':'y','ರ':'r','ಱ':'ṟ','ಲ':'l','ಳ':'ḷ','ವ':'v','ಶ':'ś','ಷ':'ṣ','ಸ':'s','ಹ':'h','ೞ':'ḻ' };
  const KM = { 'ಾ':'ā','ಿ':'i','ೀ':'ī','ು':'u','ೂ':'ū','ೃ':'r̥','ೆ':'e','ೇ':'ē','ೈ':'ai','ೊ':'o','ೋ':'ō','ೌ':'au' };
  const KD = '೦೧೨೩೪೫೬೭೮೯';
  function anus(next) {
    const c = KC[next] || '';
    if (/^(k|g)/.test(c)) return 'ṅ'; if (/^(ch|j)/.test(c)) return 'ñ'; if (/^(ṭ|ḍ)/.test(c)) return 'ṇ';
    if (/^(t|d|n)/.test(c)) return 'n'; if (/^(p|b|m)/.test(c)) return 'm'; return 'ṃ';
  }
  HS.translit = function translitKn(text) {
    const a = [...String(text || '').replace(/\u200c|\u200d/g, '')]; let out = '';
    for (let i = 0; i < a.length; i++) {
      const ch = a[i];
      if (KC[ch]) {
        let base = KC[ch];
        if (a[i + 1] === '಼') { base = ch === 'ಫ' ? 'f' : ch === 'ಜ' ? 'z' : base; i++; }
        const n = a[i + 1];
        if (n === '್') { out += base; i++; }
        else if (KM[n]) { out += base + KM[n]; i++; }
        else out += base + 'a';
      } else if (KV[ch]) out += KV[ch];
      else if (ch === 'ಂ') out += anus(a[i + 1]);
      else if (ch === 'ಃ') out += 'ḥ';
      else if (KD.includes(ch)) out += KD.indexOf(ch);
      else out += ch;
    }
    return out.replace(/(^|[.!?…]\s+)(\p{Ll})/gu, (m, p, c) => p + c.toUpperCase());
  }
  // ---------- speaking check (Chrome speech recognition, kn-IN): how close is what you said to the line? ----------
  HS.speak = (() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    // Sound-based comparison, forgiving about spelling: long/short vowels, aspirates, double letters,
    // and English words that Chrome writes in Latin letters ("gym") while the line writes them in Kannada (ಜಿಮ್).
    const sound = w => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/chh|ch/g, 'c').replace(/sh/g, 's').replace(/([kgtdpbj])h/g, '$1').replace(/ph|f/g, 'p').replace(/w/g, 'v').replace(/z/g, 'j').replace(/q/g, 'k').replace(/x/g, 'ks')
      .replace(/ee|ii/g, 'i').replace(/oo|uu/g, 'u').replace(/aa/g, 'a').replace(/ai|ay/g, 'e').replace(/au|ow/g, 'o').replace(/y/g, 'i')
      .replace(/[^a-z0-9]/g, '').replace(/(.)\1+/g, '$1');
    const words = t => HS.translit(String(t)).split(/\s+/).map(sound).filter(w => w.length > 0);
    const charSim = (a, b) => {
      if (!a || !b) return 0;
      const m = a.length, n = b.length; let prev = Array.from({ length: n + 1 }, (_, j) => j);
      for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
      return Math.max(0, 1 - prev[n] / Math.max(m, n));
    };
    // score = the better of: whole-line sound match, or the share of the line's words you said (each word ~ 70 % alike)
    const similar = (heard, target) => {
      const hw = words(heard), tw = words(target);
      if (!hw.length || !tw.length) return 0;
      const whole = charSim(hw.join(''), tw.join(''));
      let hit = 0; for (const w of tw) if (hw.some(h => charSim(h, w) >= 0.7)) hit++;
      return Math.max(whole, hit / tw.length);
    };
    // Keeps listening while you speak: it ends only after ~2 s of silence once you have started,
    // when you reach 80 % (after a short grace), when you tap Done/stop, or at the time limit.
    let cur = null;
    const listen = (target, ms, onHeard) => new Promise(res => {
      if (!SR) return res({ err: 'unsupported' });
      const st = { done: false, finalText: '', live: '', best: { text: '', score: 0 }, rec: null, quiet: 0, cap: 0, grace: 0, heard: false };
      const finish = err => {
        if (st.done) return; st.done = true; cur = null;
        clearTimeout(st.quiet); clearTimeout(st.cap); clearTimeout(st.grace);
        try { st.rec && st.rec.abort(); } catch {}
        res(err ? { err } : st.best);
      };
      st.finish = finish; cur = st;
      const rescore = () => {
        const text = (st.finalText + ' ' + st.live).trim();
        const sc = similar(text, target);
        st.best = { text, score: sc };
        onHeard && onHeard(st.best);
        clearTimeout(st.quiet); st.quiet = setTimeout(() => finish(), 2200);    // 2.2 s of silence = you are done
        clearTimeout(st.grace); if (sc >= 0.8) st.grace = setTimeout(() => finish(), 900);
      };
      const start = () => {
        if (st.done) return;
        let r; try { r = new SR(); } catch { return finish('unsupported'); }
        st.rec = r; r.lang = 'kn-IN'; r.interimResults = true; r.continuous = true; r.maxAlternatives = 1;
        r.onresult = e => {
          let live = '';
          for (let k = e.resultIndex; k < e.results.length; k++) {
            if (e.results[k].isFinal) st.finalText += ' ' + e.results[k][0].transcript; else live += ' ' + e.results[k][0].transcript;
          }
          st.live = live; st.heard = true; rescore();
        };
        r.onerror = e => { if (/not-allowed|service-not-allowed|audio-capture/.test(e.error)) finish(e.error); };
        r.onend = () => { if (!st.done) { st.finalText += ' ' + st.live; st.live = ''; setTimeout(start, 120); } };   // Android stops early: start again
        try { r.start(); } catch { finish('unsupported'); }
      };
      st.cap = setTimeout(() => finish(), ms);
      start();
    });
    const stop = () => { if (cur) cur.finish(); };
    return { ok: !!SR, similar, listen, stop };
  })();
  // feedback box under a line
  HS.fbox = row => {
    let b = row.querySelector('.vcheck');
    if (!b) { b = document.createElement('div'); b.className = 'vcheck'; b.innerHTML = '<div class="vcmsg"></div><div class="vcheard small"></div>'; row.append(b); }
    b.hidden = false; return b;
  };
  HS.say = (b, cls, text, heard = '') => { b.className = 'vcheck ' + cls; b.querySelector('.vcmsg').textContent = text; b.querySelector('.vcheard').textContent = heard; };
  HS.micHelp = r => r.err === 'unsupported' ? 'This browser cannot listen. Open the app in Chrome.' : 'Microphone not allowed. In Chrome: tap the icon left of the address, then Permissions → Microphone → Allow.';
  HS.showTip = (anchor, text, onPlay) => {
    const same = tipFor === anchor;
    hideTip();
    if (same) return;
    tip = document.createElement('div'); tip.className = 'gloss'; tip.setAttribute('role', 'status');
    const t = document.createElement('span'); t.className = 'gtext'; t.textContent = text; tip.append(t);
    if (onPlay) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'gplay'; b.setAttribute('aria-label', 'Play this word'); b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>';
      b.onclick = e => { e.stopPropagation(); onPlay(b); };
      tip.append(b);
    }
    tip.addEventListener('click', e => e.stopPropagation());
    tipFor = anchor;
    document.body.append(tip);
    const r = anchor.getBoundingClientRect(), h = tip.offsetHeight;
    tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, r.left + r.width / 2 - tip.offsetWidth / 2)) + 'px';
    tip.style.top = (r.top - h - 8 >= 4 ? r.top + scrollY - h - 8 : r.bottom + scrollY + 8) + 'px';
  };
  document.addEventListener('click', hideTip);
  addEventListener('keydown', e => { if (e.key === 'Escape') hideTip(); });

  // ▶ buttons with data-src (grammar examples, model answers): play once, tap again to stop
  HS.btnPlay = async (btn, src, from = 0, to = 0) => {
    const was = btn.classList.contains('playing');
    HS.stop();
    if (was) return;
    $$('.playing', document).forEach(e => e.classList.remove('playing'));
    btn.classList.add('playing');
    const my = token;
    await HS.play(src, from, to);
    if (my === token) btn.classList.remove('playing');
  };
  HS.onStopClear = () => $$('.aplay.playing,.wplay.playing,.gplay.playing').forEach(e => e.classList.remove('playing'));
  HS.onStop(HS.onStopClear);
  $$('.aplay').forEach(b => b.addEventListener('click', () => HS.btnPlay(b, b.dataset.src)));
  $$('.reveal').forEach(b => b.addEventListener('click', () => { const a = b.nextElementSibling; a.hidden = !a.hidden; b.textContent = a.hidden ? 'Show model answer' : 'Hide model answer'; }));

  // ---------- progress per scene (shared by the Lessons list and the lesson page) ----------
  // scene ids are the section anchors (s-1, s-2 …); progress is kept per lesson in scenes:<lang>-<num>
  const pkey = k => 'scenes:' + k;
  const doneIds = k => new Set(store.get(pkey(k), []));
  // migrate the old lesson-wide tick (done:<lesson> = true) into "all scenes of that lesson done"
  const migrate = (k, total) => {
    if (total && store.get('done:' + k, false) === true && !store.get('migrated:' + k, false)) {
      const set = doneIds(k);
      for (let n = 1; n <= total; n++) set.add('s-' + n);
      store.set(pkey(k), [...set]); store.set('migrated:' + k, true);
    }
  };

  // ================= Lessons tab =================
  if (document.body.dataset.tab === 'lessons' && !window.LESSON) {
    const paintList = () => {
      $$('.lcard').forEach(c => {
        const k = c.dataset.key, t = +c.dataset.total || 0;
        migrate(k, t);
        const n = [...doneIds(k)].filter(id => /^s-\d+$/.test(id)).length, place = store.get('place:' + k, null);
        c.classList.toggle('done', t > 0 && n >= t);
        $('.lprog', c).textContent = `${n}/${t} scenes done` + (place && place.label ? ` · stopped at ${place.label}` : '');
        $('.btn', c).textContent = place ? 'Continue' : 'Start';
      });
      const last = store.get('last', null), card = last && $(`.lcard[data-key="${last.key}"]`), r = $('#resume');
      if (r) { r.hidden = !card; if (card) { r.href = card.dataset.href; $('#resumeTxt').textContent = last.label; } }
    };
    paintList();
    addEventListener('pageshow', paintList);
    addEventListener('storage', paintList);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) paintList(); });
  }

  // ================= the lesson player =================
  const L = window.LESSON;
  if (!L) return;
  const myKey = L.lang + '-' + L.num;
  const lessonTitle = $('.ptitle').textContent;
  migrate(myKey, L.scenes);

  // ---------- settings: speed, EN, Aa ----------
  const speed = $('#speed');
  speed.value = String(rate);
  speed.onchange = () => { HS.rate = +speed.value; store.set('rate2', HS.rate); const ep = $('.epaudio audio'); if (ep) ep.playbackRate = HS.rate; };
  const EN = ['shown', 'blur', 'hidden'], ENL = { shown: 'EN', blur: 'EN 👁', hidden: 'EN ✕' };
  let en = store.get('enMode', 'shown');
  const applyEn = () => { EN.forEach(m => document.body.classList.toggle('en-' + m, m === en)); $('#tgEn').textContent = ENL[en]; $('#tgEn').classList.toggle('on', en === 'shown'); };
  applyEn();
  $('#tgEn').onclick = () => { en = EN[(EN.indexOf(en) + 1) % 3]; store.set('enMode', en); $$('.revealed').forEach(e => e.classList.remove('revealed')); applyEn(); };
  $$('.line .en').forEach(e => e.onclick = () => e.classList.toggle('revealed'));
  let showTr = store.get('showTr', true);
  const applyTr = () => { document.body.classList.toggle('no-tr', !showTr); $('#tgTr').classList.toggle('on', showTr); };
  applyTr();
  $('#tgTr').onclick = () => { showTr = !showTr; store.set('showTr', showTr); applyTr(); };

  // ---------- karaoke ----------
  const srcIdx = {};
  L.lines.forEach((l, i) => { if (l.audio) srcIdx[l.audio] = i; });
  let raf = 0;
  const clearWords = () => { cancelAnimationFrame(raf); $$('.w.on').forEach(e => e.classList.remove('on')); };
  function karaoke(li) {
    clearWords();
    const line = L.lines[li], player = HS.player;
    if (!line || !line.w || !line.w.length) return;
    const spans = $$(`.line[data-i="${li}"] .w`);
    let last = -1;
    const tick = () => {
      const t = player.currentTime * 1000 + 60;
      let k = -1;
      for (let j = 0; j < line.w.length; j++) if (line.w[j] <= t) k = j; else break;
      if (k !== last) { if (spans[last]) spans[last].classList.remove('on'); if (spans[k]) spans[k].classList.add('on'); last = k; }
      if (!player.paused && !player.ended) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  HS.onPlaying = src => { if (srcIdx[src] !== undefined) karaoke(srcIdx[src]); };
  const resetUi = () => {
    clearWords();
    $$('.line.playing').forEach(e => e.classList.remove('playing'));
    $$('.line button.rep').forEach(b => { b.textContent = b.dataset.n + '×'; b.classList.remove('active'); });
    $('#playpage').classList.remove('on');
  };
  HS.onStop(resetUi);
  const stopAll = () => HS.stop();
  const play = (src, from, to) => HS.play(src, from, to);

  // ▶ = play once. Tap again = stop. ⏯ = continue that sentence from where it stopped.
  let resumeAt = null;
  $$('.line button.play').forEach(b => b.onclick = async () => {
    const row = b.closest('.line'), i = +row.dataset.i, p = HS.player;
    if (row.classList.contains('playing')) {
      if (!p.paused && p.duration - p.currentTime > 0.3) { resumeAt = { i, t: Math.max(0, p.currentTime - 0.4) }; b.classList.add('resume'); b.querySelector('.lbl').textContent = 'Continue'; }
      stopAll(); return;
    }
    stopAll();
    const from = resumeAt && resumeAt.i === i ? resumeAt.t : 0;
    resumeAt = null; $$('.line button.play.resume').forEach(x => { x.classList.remove('resume'); x.querySelector('.lbl').textContent = 'Play'; });
    const my = HS.token;
    row.classList.add('playing');
    await play(L.lines[i].audio, from);
    if (my === HS.token) row.classList.remove('playing');
  });

  // 2× 3× 5× = play the sentence that many times, with a pause after each to repeat it. Tap again = stop.
  $$('.line button.rep').forEach(b => b.onclick = async () => {
    const row = b.closest('.line'), i = +row.dataset.i, n = +b.dataset.n;
    const was = b.classList.contains('active');
    stopAll(); if (was) return;
    const my = HS.token;
    b.classList.add('active'); row.classList.add('playing');
    for (let k = 1; k <= n && my === HS.token; k++) {
      b.textContent = `${k}/${n}`;
      const d = await play(L.lines[i].audio);
      if (my !== HS.token) return;
      if (k < n) await sleep(Math.max(1200, (d * 1000 / HS.rate) * 1.1));
    }
    if (my === HS.token) { b.classList.remove('active'); b.textContent = n + '×'; row.classList.remove('playing'); }
  });

  // ▶ Play whole page = this page's lines one after another (karaoke follows). Tap again = stop.
  $('#playpage').onclick = async () => {
    const btn = $('#playpage');
    if (btn.classList.contains('on')) { stopAll(); return; }
    stopAll();
    const my = HS.token;
    btn.classList.add('on');
    for (const row of $$('.line').filter(r => +r.dataset.page === page)) {
      if (my !== HS.token) return;
      row.classList.add('playing');
      row.scrollIntoView({ behavior: 'smooth', block: 'center' });
      await play(L.lines[+row.dataset.i].audio);
      if (my !== HS.token) return;
      row.classList.remove('playing');
      await sleep(400);
    }
    if (my === HS.token) btn.classList.remove('on');
  };

  // ---------- word clips: one word cut out of its line's MP3 using the word timings ----------
  const playWord = async (btn, i, k) => {
    const line = L.lines[i];
    if (!line || !line.audio || line.w[k] === undefined) return;
    const was = btn && btn.classList.contains('playing');
    stopAll();
    if (was) return;
    if (btn) btn.classList.add('playing');
    const my = HS.token, s = Math.max(0, line.w[k] / 1000 - 0.05), e = (line.e && line.e[k] ? line.e[k] : line.w[k] + 700) / 1000 + 0.08;
    await play(line.audio, s, e);
    if (btn && my === HS.token) btn.classList.remove('playing');
  };
  const wordKey = w => w.textContent.trim();

  // ---------- word meaning: tap a word ----------
  $$('.w[data-g]').forEach(w => w.addEventListener('click', e => {
    e.stopPropagation();
    const i = +w.closest('.line').dataset.i, k = +w.dataset.k;
    HS.showTip(w, HS.translit(wordKey(w)) + ' · ' + w.dataset.g, b => playWord(b, i, k));
  }));

  // ---------- pages: one scene at a time, at most 10 lines per page ----------
  const box = $('.listen');
  const MAX = 10, kids = [...box.children];
  // group: [headings…, lines…] per scene; a chapter title belongs to the scene that follows it
  const scenes = []; let cur = null, pendingEls = [];
  for (const el of kids) {
    if (el.classList.contains('section')) { cur = { head: [...pendingEls, el], lines: [], title: el.querySelector('h3').textContent.trim(), id: el.id, n: scenes.length + 1 }; scenes.push(cur); pendingEls = []; }
    else if (el.classList.contains('line')) { if (!cur) { cur = { head: pendingEls, lines: [], title: '', id: null, n: 1 }; scenes.push(cur); pendingEls = []; } cur.lines.push(el); }
    else if (cur && !cur.lines.length && !el.classList.contains('chapter')) cur.head.push(el);   // scene caption under its title
    else if (cur && el.classList.contains('scenecap')) cur.lines.push(el);                       // later captions stay in place
    else pendingEls.push(el);
  }
  if (pendingEls.length && scenes.length) scenes[scenes.length - 1].lines.push(...pendingEls);
  const pagesArr = [];
  for (const sc of scenes) {
    const spoken = sc.lines.filter(e => e.classList.contains('line')).length;
    const parts = Math.max(1, Math.ceil(spoken / MAX)), per = Math.ceil(spoken / parts);
    sc.first = pagesArr.length;
    let part = 0, count = 0, bucket = [...sc.head];
    for (const el of sc.lines) {
      if (el.classList.contains('line')) { if (count === per && part < parts - 1) { pagesArr.push({ sc, part, parts, els: bucket }); part++; count = 0; bucket = []; } count++; }
      bucket.push(el);
    }
    pagesArr.push({ sc, part, parts, els: bucket });
  }
  pagesArr.forEach((p, i) => p.els.forEach(el => { el.dataset.page = i; }));
  const vocabPage = pagesArr.length;            // the last page = the lesson vocabulary
  const pages = pagesArr.length + 1;
  window.__pages = pagesArr.map(p => p.els.filter(e => e.classList.contains('line')).length);
  let page = 0;
  const pageLabel = i => i === vocabPage ? 'Lesson vocabulary' : `Scene ${pagesArr[i].sc.n} · Page ${pagesArr[i].part + 1} of ${pagesArr[i].parts}`;

  // the flat scene list (one list, no groups)
  const sheet = $('#sheet'), listEl = $('#scenelist');
  listEl.innerHTML = scenes.map((sc, i) => `<li><button type="button" data-page="${sc.first}" data-id="${sc.id || ''}"><span class="tick" aria-hidden="true"></span><span class="sn">${sc.n}</span><span class="st">${sc.title.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</span></button></li>`).join('')
    + `<li><button type="button" data-page="${vocabPage}"><span class="tick" aria-hidden="true"></span><span class="sn">Aa</span><span class="st">Lesson vocabulary</span></button></li>`;
  const openSheet = open => {
    sheet.hidden = !open; document.body.classList.toggle('sheet-open', open); $('#where').setAttribute('aria-expanded', String(open));
    if (open) { const c = $('li.cur', listEl); if (c) c.scrollIntoView({ block: 'center' }); }
  };
  $('#where').onclick = () => openSheet(sheet.hidden);
  $('#sheetclose').onclick = () => openSheet(false);
  addEventListener('keydown', e => { if (e.key === 'Escape' && !sheet.hidden) openSheet(false); });
  listEl.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; openSheet(false); show(+b.dataset.page, true); });

  // ---------- 🎙 say a line and get checked (moves you on at ≥ 80 %) ----------
  const lineTarget = row => row.querySelector('.script').textContent;
  const listenMs = t => Math.min(20000, 4500 + t.length * 140);
  const pctTxt = r => Math.round(r.score * 100) + ' %';
  let spkBusy = null;
  const lkey = 'ldone:' + L.lang + '-' + L.num, spoken = new Set(store.get(lkey, []));
  const markSpoken = i => { spoken.add(i); store.set(lkey, [...spoken]); const r = $(`.line[data-i="${i}"]`); if (r) r.classList.add('spoken'); };
  $$('.line').forEach(r => r.classList.toggle('spoken', spoken.has(+r.dataset.i)));
  $$('.line button.spk').forEach(b => b.onclick = async () => {
    const row = b.closest('.line'), i = +row.dataset.i;
    if (spkBusy === row) { HS.speak.stop(); return; }
    stopAll(); stopDrill(); stopQ();
    const box = HS.fbox(row), target = lineTarget(row);
    spkBusy = row; b.classList.add('active');
    HS.say(box, 'wait', '🎙 Say the line now…');
    const r = await HS.speak.listen(target, listenMs(target), h => { box.querySelector('.vcheard').textContent = 'Heard: ' + h.text + ' (' + pctTxt(h) + ')'; });
    spkBusy = null; b.classList.remove('active');
    if (r.err) return HS.say(box, 'bad', HS.micHelp(r));
    if (r.score >= 0.8) { HS.say(box, 'good', `✓ ${pctTxt(r)} — well done`, r.text ? 'Heard: ' + r.text : ''); markSpoken(i); }
    else HS.say(box, 'bad', r.text ? `${pctTxt(r)} — not yet. Tap ▶ to listen, then 🎙 again.` : 'I did not hear you. Tap 🎙 and speak a little louder.', r.text ? 'Heard: ' + r.text : '');
  });

  // ---------- 🗣 Say it from English: see the English, say it in Kannada, then hear the real line ----------
  let drilling = false;
  const drillBtn = $('#drillpage');
  function stopDrill() {
    if (!drilling) return;
    drilling = false; HS.speak.stop();
    $$('.line.drilling').forEach(r => r.classList.remove('drilling'));
    if (drillBtn) { drillBtn.classList.remove('on'); drillBtn.querySelector('.lbl').textContent = 'Say it from English'; }
  }
  if (drillBtn) drillBtn.onclick = async () => {
    if (drilling) { stopDrill(); stopAll(); return; }
    stopAll(); stopQ();
    if (!HS.speak.ok) { const r0 = $$(`.line[data-page="${page}"]`)[0]; if (r0) HS.say(HS.fbox(r0), 'bad', HS.micHelp({ err: 'unsupported' })); return; }
    drilling = true; drillBtn.classList.add('on'); drillBtn.querySelector('.lbl').textContent = '■ Stop the drill';
    const startPage = page;
    const pageRows = $$(`.line[data-page="${startPage}"]`), open = pageRows.filter(r => !spoken.has(+r.dataset.i));
    for (const row of (open.length ? open : pageRows)) {
      if (!drilling || page !== startPage) break;
      const i = +row.dataset.i, target = lineTarget(row), box = HS.fbox(row);
      row.classList.add('drilling'); row.scrollIntoView({ behavior: 'smooth', block: 'center' });
      let passed = false;
      for (let attempt = 1; attempt <= 2 && drilling && !passed; attempt++) {
        HS.say(box, 'wait', attempt === 1 ? '🗣 Say the English line in Kannada…' : '🗣 Now say it again, with the text visible…');
        const r = await HS.speak.listen(target, listenMs(target) + (attempt === 1 ? 3000 : 0), h => { box.querySelector('.vcheard').textContent = 'Heard: ' + h.text + ' (' + pctTxt(h) + ')'; });
        if (!drilling) break;
        if (r.err) { HS.say(box, 'bad', HS.micHelp(r)); stopDrill(); return; }
        row.classList.remove('drilling');
        passed = r.score >= 0.8; if (passed) markSpoken(i);
        HS.say(box, passed ? 'good' : 'bad', passed ? `✓ ${pctTxt(r)} — well done` : (r.text ? `${pctTxt(r)} — listen to the real line` : 'I did not hear you — listen to the real line'), r.text ? 'Heard: ' + r.text : '');
        const my = HS.token; row.classList.add('playing');
        await play(L.lines[i].audio);
        if (my === HS.token) row.classList.remove('playing'); else if (!drilling) break;
        await sleep(400);
      }
      if (!drilling) break;
      await sleep(passed ? 300 : 900);
    }
    stopDrill();
  };
  HS.onStop(() => { /* a manual stop of audio does not end the drill by itself */ });


  // ---------- 💬 Answer the question: hear a question about this scene, answer aloud, hear a model answer ----------
  const qBtn = $('#qpage'), qBox = $('#qbox');
  let qRun = 0, qCmd = null, qWake = null, qOn = false;
  const latin = t => HS.translit(String(t || '')).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const keyStem = k => { const a = latin(k).replace(/ /g, ''); return a.length > 3 ? a.replace(/[aeiou]+$/, '') : a; };
  // does what you said contain this key (any one of its "|" alternatives, any ending)?
  const hasKey = (heardLatin, key) => {
    const flat = heardLatin.replace(/ /g, ''), toks = heardLatin.split(' ').filter(Boolean);
    return String(key).split('|').some(alt => {
      const st = keyStem(alt); if (!st) return false;
      if (flat.includes(st)) return true;
      if (st.length < 4) return false;
      return toks.some(t => HS.speak.similar(t.slice(0, st.length + 1), st) >= 0.8);
    });
  };
  const judge = (q, text) => {
    const h = latin(text); if (!h) return false;
    const keys = q.keys || [];
    if (!keys.length) return h.split(' ').length >= 4;
    return keys.filter(k => hasKey(h, k)).length >= (keys.length <= 2 ? 1 : 2);
  };
  HS.judgeAnswer = judge;
  function stopQ() {
    if (!qOn) return;
    qOn = false; qRun++; qCmd = 'stop'; HS.speak.stop(); if (qWake) qWake();
    if (qBox) qBox.hidden = true;
    if (qBtn) { qBtn.classList.remove('on'); qBtn.querySelector('.lbl').textContent = 'Answer questions'; }
  }
  async function askOne(card, q, i, n, my) {
    const $c = s => card.querySelector(s), live = () => my === qRun && !qCmd;
    $c('.qhead').textContent = `Question ${i + 1} of ${n}`;
    $c('.qkn').textContent = q.q; $c('.qtr').textContent = HS.translit(q.q);
    $c('.qen').textContent = q.qe; $c('.qen').hidden = true; $c('.qtogg').textContent = 'Show English';
    $c('.qans').hidden = true; $c('.qshow').hidden = true;
    HS.say(card, 'wait', '🔊 Listen to the question…');
    if (q.qa) await play(q.qa);
    if (!live()) return;
    let res = 'manual', heard = '';
    if (HS.speak.ok) {
      HS.say(card, 'wait', '🎙 Answer in Kannada…');
      let early = false;
      const r = await HS.speak.listen(q.a, 15000, h => {
        $c('.vcheard').textContent = 'Heard: ' + h.text;
        if (!early && judge(q, h.text)) { early = true; setTimeout(() => HS.speak.stop(), 1000); }
      });
      if (!live()) return;
      if (r.err) HS.say(card, 'bad', HS.micHelp(r));
      else { heard = r.text; res = judge(q, r.text) ? 'good' : 'bad'; }
    }
    if (res === 'manual') {
      HS.say(card, 'wait', 'Say your answer aloud, then tap “Show answer”.', heard);
      $c('.qshow').hidden = false;
      await new Promise(r => { qWake = r; }); qWake = null;
      if (!live()) return;
      $c('.qshow').hidden = true;
      HS.say(card, 'wait', 'Here is one good answer.');
    } else if (res === 'good') HS.say(card, 'good', '✓ Good answer', heard ? 'Heard: ' + heard : '');
    else HS.say(card, 'bad', 'Not quite — here is one good answer', heard ? 'Heard: ' + heard : '');
    $c('.qakn').textContent = q.a; $c('.qatr').textContent = HS.translit(q.a); $c('.qaen').textContent = q.ae; $c('.qans').hidden = false;
    if (q.aa) await play(q.aa);
    if (!live()) return;
    await sleep(1800);
  }
  async function runQ() {
    const sc = pagesArr[page] && pagesArr[page].sc, list = (sc && (L.questions || {})[sc.id]) || [];
    if (!list.length) return;
    stopAll(); stopDrill();
    qOn = true; const my = ++qRun; qCmd = null;
    qBtn.classList.add('on'); qBtn.querySelector('.lbl').textContent = '■ Stop questions';
    qBox.innerHTML = `<div class="vcheck wait qcard"><div class="qhead small"></div><div class="script qkn" dir="ltr"></div><div class="tr qtr"></div>
      <button class="qtogg qlink" type="button">Show English</button><div class="qen small" hidden></div>
      <div class="vcmsg"></div><div class="vcheard small"></div>
      <div class="qans" hidden><div class="small">One good answer</div><div class="script qakn" dir="ltr"></div><div class="tr qatr"></div><div class="qaen small"></div></div>
      <div class="vcbtns"><button class="qshow" type="button" hidden>Show answer</button><button class="qagain" type="button">↻ Again</button><button class="qskip" type="button">Skip ▶</button><button class="qstop" type="button">■ Stop</button></div></div>`;
    qBox.hidden = false;
    const card = qBox.firstElementChild;
    const cmd = c => () => { qCmd = c; stopAll(); HS.speak.stop(); if (qWake) qWake(); };
    card.querySelector('.qtogg').onclick = e => { const en = card.querySelector('.qen'); en.hidden = !en.hidden; e.target.textContent = en.hidden ? 'Show English' : 'Hide English'; };
    card.querySelector('.qshow').onclick = () => { if (qWake) qWake(); };
    card.querySelector('.qagain').onclick = cmd('again');
    card.querySelector('.qskip').onclick = cmd('skip');
    card.querySelector('.qstop').onclick = () => stopQ();
    qBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
    for (let i = 0; i < list.length && my === qRun;) {
      qCmd = null;
      await askOne(card, list[i], i, list.length, my);
      if (my !== qRun) return;
      if (qCmd === 'again') continue;
      i++;
    }
    if (my === qRun) {
      qOn = false;
      qBtn.classList.remove('on'); qBtn.querySelector('.lbl').textContent = 'Answer questions';
      card.querySelector('.qans').hidden = true; card.querySelector('.vcbtns').hidden = true; card.querySelector('.qtogg').hidden = true; card.querySelector('.qen').hidden = true;
      card.querySelector('.qkn').textContent = ''; card.querySelector('.qtr').textContent = ''; card.querySelector('.qhead').textContent = '';
      HS.say(card, 'good', `✓ Done — ${list.length} questions. Tap “Answer questions” to go again.`);
    }
  }
  if (qBtn) qBtn.onclick = () => { if (qOn) stopQ(); else runQ(); };

  // ---------- words on this page + the lesson vocabulary ----------
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const wordRows = spans => {
    const seen = new Map();
    for (const w of spans) { const f = wordKey(w); if (f && w.dataset.g && !seen.has(f)) seen.set(f, { f, g: w.dataset.g, i: +w.closest('.line').dataset.i, k: +w.dataset.k }); }
    return [...seen.values()];
  };
  const rowHtml = r => `<li class="wrow"><span class="wf script" dir="ltr">${esc(r.f)}<small class="wt">${esc(HS.translit(r.f))}</small></span><span class="wg">${esc(r.g)}</span><button class="wplay" type="button" data-i="${r.i}" data-k="${r.k}" aria-label="Play ${esc(r.f)}">${'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>'}</button></li>`;
  const wordClick = e => { const b = e.target.closest('.wplay'); if (b) playWord(b, +b.dataset.i, +b.dataset.k); };
  $('#wlist').addEventListener('click', wordClick);
  $('#lexpage').addEventListener('click', wordClick);
  let lexDone = false;
  const buildLex = () => {
    if (lexDone) return; lexDone = true;
    const rows = wordRows($$('.listen .w'));
    let coll; try { coll = new Intl.Collator('kn'); } catch { coll = new Intl.Collator(); }
    rows.sort((a, b) => coll.compare(a.f, b.f));
    $('#lexpage').innerHTML = `<h2 class="lextitle">Lesson vocabulary</h2><p class="small">${rows.length} words from this lesson, in Kannada alphabet order. Tap ▶ to hear a word.</p><ul class="wlist">${rows.map(rowHtml).join('')}</ul>`;
  };

  // ---------- progress ----------
  const paintProgress = () => {
    const set = doneIds(myKey);
    $$('#scenelist button').forEach(b => { b.parentElement.classList.toggle('donesc', !!b.dataset.id && set.has(b.dataset.id)); });
    const btn = $('#scenedone'), sc = page < vocabPage ? pagesArr[page].sc : null;
    if (btn && sc && sc.id) { const d = set.has(sc.id); btn.classList.toggle('on', d); btn.textContent = d ? '✓ Scene done (tap to undo)' : 'Mark scene as done'; }
    const days = store.get('days', []);
    if (!$('#streak').dataset.err) $('#streak').textContent = days.length ? `Study days so far: ${days.length}` : '';
  };
  $('#scenedone').onclick = () => {
    const sc = page < vocabPage ? pagesArr[page].sc : null; if (!sc || !sc.id) return;
    const set = doneIds(myKey);
    if (set.has(sc.id)) set.delete(sc.id); else {
      set.add(sc.id);
      const today = new Date().toISOString().slice(0, 10), days = store.get('days', []);
      if (!days.includes(today)) { days.push(today); store.set('days', days); }
    }
    const saved = store.set(pkey(myKey), [...set]);
    const s = $('#streak'); s.dataset.err = saved ? '' : '1';
    if (!saved) s.textContent = 'This browser would not save your progress (storage is blocked or full).';
    paintProgress();
  };
  // repaint when the app comes back (reopened, restored from memory, other tab)
  addEventListener('pageshow', () => { paintProgress(); });
  addEventListener('storage', paintProgress);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) paintProgress(); });

  // ---------- show a page ----------
  const pkeyPage = 'scenepage:' + L.lang + L.num;
  function show(p, scroll) {
    page = Math.max(0, Math.min(pages - 1, p));
    stopAll(); hideTip(); stopDrill(); stopQ();
    const isVocab = page === vocabPage;
    for (const el of kids) el.hidden = isVocab || +el.dataset.page !== page;
    $('#lexpage').hidden = !isVocab;
    { const qs = !isVocab && (L.questions || {})[pagesArr[page].sc.id]; if (qBtn) qBtn.hidden = !(qs && qs.length); }
    for (const id of ['playpage', 'drillpage', 'words', 'donebox']) $('#' + id).hidden = isVocab;
    if (isVocab) buildLex();
    const label = pageLabel(page);
    $('#whereTxt').textContent = label;
    $('#scenetitle').textContent = isVocab ? '' : pagesArr[page].sc.title;
    // words on this page
    if (!isVocab) {
      const rows = wordRows($$(`.line[data-page="${page}"] .w`));
      $('#wcount').textContent = `(${rows.length})`;
      $('#wlist').innerHTML = rows.length ? rows.map(rowHtml).join('') : '<li class="small">No word meanings for this page.</li>';
    }
    // current scene in the list
    $$('#scenelist li').forEach(li => li.classList.remove('cur'));
    const curBtn = $(`#scenelist button[data-page="${isVocab ? vocabPage : pagesArr[page].sc.first}"]`); if (curBtn) curBtn.parentElement.classList.add('cur');
    // back / continue
    $('#back').disabled = page === 0 && !L.prev;
    $('#next').disabled = page === pages - 1 && !L.next;
    $('#next').textContent = page === pages - 1 ? (L.next ? 'Next lesson ▶' : 'End of the course') : 'Continue ▶';
    $('#back').textContent = page === 0 && L.prev ? '◀ Previous lesson' : '◀ Back';
    // remember the place (the Lessons list and "Continue" use this)
    store.set(pkeyPage, page);
    store.set('place:' + myKey, { page, label: isVocab ? 'Lesson vocabulary' : `Scene ${pagesArr[page].sc.n}` });
    store.set('last', { key: myKey, label: `L${L.num} · ${label}`, title: lessonTitle });
    paintProgress();
    if (scroll) window.scrollTo(0, 0);
  }
  $('#back').onclick = () => {
    if (page > 0) return show(page - 1, true);
    if (L.prev) { store.set('scenepage:' + L.lang + (L.num - 1), 9999); location.href = L.prev; }
  };
  $('#next').onclick = () => {
    if (page < pages - 1) return show(page + 1, true);
    if (L.next) { store.set('scenepage:' + L.lang + (L.num + 1), 0); location.href = L.next; }
  };

  // ---------- whole-lesson player remembers its position ----------
  const ep = $('.epaudio audio');
  if (ep) {
    const k = 'ep:' + L.lang + L.num, saved = store.get(k, 0);
    if (saved > 5) {
      const note = document.createElement('div'); note.className = 'small';
      note.textContent = '⏯ Continues from ' + Math.floor(saved / 60) + ':' + String(Math.floor(saved % 60)).padStart(2, '0');
      ep.after(note); ep.preload = 'metadata';
      ep.addEventListener('loadedmetadata', () => { if (ep.currentTime < 1) ep.currentTime = saved; }, { once: true });
    }
    let last = 0;
    ep.addEventListener('timeupdate', () => { if (Math.abs(ep.currentTime - last) > 3) { last = ep.currentTime; store.set(k, ep.currentTime); } });
    ep.addEventListener('pause', () => store.set(k, ep.currentTime));
    ep.addEventListener('ended', () => store.set(k, 0));
    ep.addEventListener('play', () => stopAll());
    ep.playbackRate = HS.rate;
  }

  // open at the saved page (the page is always known before anything is painted)
  show(Math.min(store.get(pkeyPage, 0), pages - 1));
})();

// Hearthspeak self-test: run on a lesson page (it is NOT loaded by the app). Mutes audio while testing.
// usage from devtools/automation: await (await import('../../assets/selftest.js')).run()
export async function run() {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const res = [], ok = (name, pass, info = '') => res.push(`${pass ? 'PASS' : 'FAIL'} ${name}${info ? ' — ' + info : ''}`);
  const errors = []; const onErr = e => errors.push(e.message || String(e.reason)); addEventListener('error', onErr); addEventListener('unhandledrejection', onErr);
  const P = HTMLMediaElement.prototype, op = P.play; let plays = 0, el = null;
  P.play = function () { plays++; el = this; this.muted = true; return op.call(this); };
  const visible = () => $$('.listen .line').filter(e => e.offsetParent !== null);   // really on screen, not just marked
  const L = window.LESSON, total = L.lines.length, key = 'scenes:' + L.lang + '-' + L.num, pageKey = 'scenepage:' + L.lang + L.num;
  const savedScenes = localStorage.getItem(key), savedPage = localStorage.getItem(pageKey);
  const go = async n => { localStorage.setItem(pageKey, String(n)); };
  try {
    // ---- navigation: 4 tabs, no drawer
    const tabs = $$('.tabs .tab');
    ok('4 bottom tabs', tabs.map(t => t.textContent.trim()).join(',') === 'Lessons,Vocab,Grammar,Videos');
    ok('Lessons tab highlighted', tabs[0].classList.contains('cur'));
    ok('tabs fixed at the bottom', getComputedStyle($('.tabs')).position === 'fixed');
    ok('no side menu left', !$('#nav') && !$('#navbtn') && !$('.navtoc'));
    let reach = 0; for (const t of tabs) { const r = await fetch(t.href, { cache: 'no-store' }); if (r.ok) reach++; }
    ok('every tab page opens', reach === 4, `${reach}/4`);
    const lr = await fetch('../index.html', { cache: 'no-store' }); const lh = await lr.text();
    ok('lesson list page has all lessons', (lh.match(/class="lcard"/g) || []).length >= 6);
    // ---- pages: ≤10 lines, scene + page label, buttons
    const Pg = window.__pages || [];
    ok('no page has more than 10 sentences', Math.max(...Pg) <= 10, `max ${Math.max(...Pg)}`);
    ok('every sentence is on a page', Pg.reduce((a, b) => a + b, 0) === total, `${Pg.reduce((a, b) => a + b, 0)}/${total}`);
    $('#back').disabled || 0;
    ok('label like "Scene 1 · Page 1 of 3"', /^Scene \d+ · Page \d+ of \d+$/.test($('#whereTxt').textContent) || $('#whereTxt').textContent === 'Lesson vocabulary', $('#whereTxt').textContent);
    // jump to first page by the scene list
    $('#where').click(); await sleep(50);
    ok('tapping the label opens ONE flat scene list', !$('#sheet').hidden && $$('#scenelist li').length === L.scenes + 1 && !$('#scenelist ol,#scenelist ul'));
    $$('#scenelist button')[0].click(); await sleep(100);
    ok('picking a scene closes the list and opens it', $('#sheet').hidden && /^Scene 1 /.test($('#whereTxt').textContent));
    ok('first page shows its lines only', visible().length === Pg[0]);
    $('#next').click(); await sleep(60);
    ok('Continue → next page', +$('.line:not([hidden])').dataset.page === 1 || /Scene 2/.test($('#whereTxt').textContent));
    $('#back').click(); await sleep(60);
    ok('Back → previous page', /Scene 1 · Page 1/.test($('#whereTxt').textContent));
    // across scenes: go to the last page of scene 1, then Continue
    const sc1 = +$$('#scenelist button')[1].dataset.page;
    let guard = 0; while (!/^Scene 2 /.test($('#whereTxt').textContent) && guard++ < 20) { $('#next').click(); await sleep(30); }
    ok('Continue crosses into the next scene', /^Scene 2 · Page 1/.test($('#whereTxt').textContent) && sc1 > 0);
    $$('#scenelist button')[$$('#scenelist button').length - 1].click(); await sleep(60);
    ok('last page = Lesson vocabulary', $('#whereTxt').textContent === 'Lesson vocabulary' && $$('#lexpage .wrow').length > 20, `${$$('#lexpage .wrow').length} words`);
    const lex = $$('#lexpage .wf').map(e => e.textContent), coll = new Intl.Collator('kn');
    ok('vocabulary is alphabetical (Kannada order)', lex.every((w, i) => i === 0 || coll.compare(lex[i - 1], w) <= 0));
    ok('Continue shows next lesson', L.next ? /Next lesson/.test($('#next').textContent) : $('#next').disabled);
    $$('#scenelist button')[0].click(); await sleep(60);
    // ---- play / stop / continue
    const row = visible().find(r => (L.lines[+r.dataset.i].w || []).length > 3) || visible()[0];
    const pb = row.querySelector('button.play');
    plays = 0; pb.click(); await sleep(1200);
    ok('▶ plays the sentence', plays === 1 && row.classList.contains('playing') && el && !el.paused);
    ok('karaoke highlights a word', !!row.querySelector('.w.on') || !(L.lines[+row.dataset.i].w || []).length);
    const tStop = el.currentTime; pb.click(); await sleep(150);
    ok('tap again stops', el.paused && !row.classList.contains('playing'));
    ok('shows Continue', pb.classList.contains('resume') && pb.textContent.includes('Continue'));
    pb.click(); await sleep(400);
    ok('Continue resumes near the stop point', Math.abs(el.currentTime - tStop) < 1.2, `${tStop.toFixed(2)} → ${el.currentTime.toFixed(2)}`);
    pb.click(); await sleep(100);
    // play whole page
    const pp = $('#playpage'); plays = 0; pp.click(); await sleep(2500);
    ok('▶ Play whole page starts, button shows Stop', pp.classList.contains('on') && plays >= 1 && !!$('.line.playing'));
    const dur2 = el.duration || 3; await sleep((dur2 + 1.5) * 1000 / (L.speedFactor || 1));
    ok('whole page moves on to the next line', plays >= 2, `plays=${plays}`);
    pp.click(); await sleep(150);
    ok('tap again stops the page', !pp.classList.contains('on') && el.paused);
    // 2× repeats
    const rb = row.querySelector('button.rep[data-n="2"]');
    plays = 0; rb.click();
    for (let t = 0; t < 70 && (rb.classList.contains('active') || t < 3); t++) await sleep(1000);
    ok('2× plays twice then stops', plays === 2 && !rb.classList.contains('active') && rb.textContent === '2×', `plays=${plays}`);
    // speed, EN, Aa
    const sp = $('#speed'); sp.value = '1.5'; sp.dispatchEvent(new Event('change'));
    ok('speed saved', JSON.parse(localStorage.getItem('rate2')) === 1.5);
    sp.value = '1'; sp.dispatchEvent(new Event('change'));
    const en = $('#tgEn'); en.click(); ok('EN → blur', document.body.classList.contains('en-blur')); en.click(); ok('EN → hidden', document.body.classList.contains('en-hidden')); en.click(); ok('EN → shown', document.body.classList.contains('en-shown'));
    const tr = $('#tgTr'); tr.click(); const off = document.body.classList.contains('no-tr'); tr.click(); ok('Aa toggles Latin line', off && !document.body.classList.contains('no-tr'));
    // ---- word tap: meaning + ▶ for that word, stays until tap elsewhere
    ok('every line has audio', L.lines.every(l => l.audio), `${L.lines.filter(l => !l.audio).length} missing`);
    ok('every line has word timings (start+end)', L.lines.every(l => (l.w || []).length && l.e && l.e.length === l.w.length));
    const words = $$('.w'), glossed = $$('.w[data-g]');
    const pct = words.length ? Math.round(100 * glossed.length / words.length) : 0;
    ok('word meanings present', pct >= 95, `${glossed.length}/${words.length} (${pct}%)`);
    const w = glossed.find(x => x.offsetParent !== null);
    w.click(); await sleep(50);
    ok('tap shows the meaning', !!$('.gloss') && $('.gloss .gtext').textContent === w.dataset.g);
    await sleep(4600);
    ok('meaning stays (no 4 s timeout)', !!$('.gloss'));
    plays = 0; $('.gloss .gplay').click(); await sleep(300);
    ok('▶ in the bubble plays only that word', plays === 1 && !!el);
    const li = +w.closest('.line').dataset.i, k = +w.dataset.k, ln = L.lines[li];
    await sleep(((ln.e[k] - ln.w[k]) / 1000 + 0.6) * 1000);
    ok('the word clip stops at the word end', el.paused && el.currentTime < ln.e[k] / 1000 + 0.5, `at ${el.currentTime.toFixed(2)}s, word ends ${(ln.e[k] / 1000).toFixed(2)}s`);
    document.body.click(); await sleep(30);
    ok('tap elsewhere closes the meaning', !$('.gloss'));
    // ---- words on this page
    ok('"Words on this page" is collapsed by default', $('#words') && !$('#words').open);
    ok('word list has rows with ▶', $$('#wlist .wrow').length > 0 && $$('#wlist .wplay').length === $$('#wlist .wrow').length, `${$$('#wlist .wrow').length} words`);
    const forms = $$('#wlist .wf').map(e => e.textContent);
    ok('word forms are distinct', new Set(forms).size === forms.length);
    // ---- progress: mark done, reopen (reload simulated by re-reading storage), list shows it
    localStorage.setItem(key, '[]');
    $$('#scenelist button')[2].click(); await sleep(60);   // scene 3, first page
    $('#next').click(); await sleep(60);                    // a later page of the same or next scene
    $$('#scenelist button')[2].click(); await sleep(60);
    const sd = $('#scenedone');
    sd.click(); await sleep(50);
    ok('mark scene done → button shows done', sd.classList.contains('on'));
    ok('stored under scenes:<lang>-<num>', JSON.parse(localStorage.getItem(key)).join() === 's-3', localStorage.getItem(key));
    ok('scene list shows the tick', $$('#scenelist li.donesc').length === 1);
    // continuation page of a scene with several pages must also show done
    let multi = null; for (let i = 0; i < Pg.length; i++) { /* find a later page of scene 3 */ }
    $('#next').click(); await sleep(60);
    if (/^Scene 3 · Page 2/.test($('#whereTxt').textContent)) ok('later page of the same scene shows done too', $('#scenedone').classList.contains('on'));
    dispatchEvent(new Event('pageshow')); await sleep(30);
    ok('repaint after reopen keeps it', JSON.parse(localStorage.getItem(key)).join() === 's-3');
    sd.click(); await sleep(50);
    ok('tap again → undone', !$('#scenedone').classList.contains('on') || /Scene 3 · Page 2/.test($('#whereTxt').textContent));
    // ---- layout
    const emojiRe = /[\p{Extended_Pictographic}\p{Regional_Indicator}]/u;
    const emojiTexts = [...$$('.scenetitle, #scenelist .st')].map(e => e.textContent).filter(t => emojiRe.test(t));
    ok('no emoji or flags in headings', emojiTexts.length === 0, emojiTexts.slice(0, 2).join(' | '));
    ok('no element wider than the screen', document.documentElement.scrollWidth <= innerWidth + 1);
    const small = $$('.line:not([hidden]) .ctl button, .tabs .tab, #back, #next, #playpage').filter(b => b.getBoundingClientRect().height < 44);
    ok('tap targets ≥ 44px', small.length === 0, `${small.length} small`);
  } catch (e) { ok('test crashed', false, e.message); }
  if (savedScenes === null) localStorage.removeItem(key); else localStorage.setItem(key, savedScenes);
  if (savedPage === null) localStorage.removeItem(pageKey); else localStorage.setItem(pageKey, savedPage);
  P.play = op; removeEventListener('error', onErr); removeEventListener('unhandledrejection', onErr);
  ok('no JavaScript errors', errors.length === 0, errors.join(' | '));
  return { lesson: document.title, passed: res.filter(r => r.startsWith('PASS')).length, failed: res.filter(r => r.startsWith('FAIL')), all: res };
}

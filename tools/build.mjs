// Builds the static site from content/<lang>/:
//   lessons  content/kannada/<num>.yaml          -> site/kannada/<num>/index.html
//   lesson list (Lessons tab)                    -> site/kannada/index.html
//   vocab    content/kannada/vocab/core.tsv      -> site/kannada/vocab/index.html + core.json
//   grammar  content/kannada/grammar.yaml        -> site/kannada/grammar/index.html + <topic>/index.html
//   videos   content/kannada/videos/<id>.yaml    -> site/kannada/videos/index.html + <id>/index.html
// Formats: docs/V2_FORMATS.md. A missing vocab/grammar/videos file just gives a calm "coming soon" page.
// Usage: node tools/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as yaml from 'js-yaml';
import { marked } from 'marked';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), '..');
const CONTENT = process.env.HS_CONTENT || path.join(ROOT, 'content');   // HS_CONTENT / HS_SITE let you build test data elsewhere
const SITE = process.env.HS_SITE || path.join(ROOT, 'site');

const LANGS = {
  kannada: { name: 'Kannada', native: 'ಕನ್ನಡ', dir: 'ltr' },
};

const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const md = s => marked.parseInline(String(s || '').trim());
const mdBlock = s => marked.parse(String(s || '').trim());
const pad = n => String(n).padStart(3, '0');
const slug = s => String(s).replace(/[^a-z0-9-]/gi, '-');
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const exists = p => fs.existsSync(p);
const readTsv = file => fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(r => r.trim()).map(r => r.split('\t'));

// word meanings: content/<lang>/gloss/*.tsv  (form<TAB>gloss); video-<id>.tsv belong to that video only
function readGloss(file, m = new Map()) {
  for (const row of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const [form, g] = row.split('\t');
    if (form && g) m.set(form.trim(), g.trim());
  }
  return m;
}
const glossCache = {};
function glossFor(langKey) {
  if (glossCache[langKey]) return glossCache[langKey];
  const m = new Map(), dir = path.join(CONTENT, langKey, 'gloss');
  if (exists(dir))
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.tsv') && !f.startsWith('video-'))) readGloss(path.join(dir, f), m);
  return (glossCache[langKey] = m);
}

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
function translitKn(text) {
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
const ICON = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>',
  stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor"/></svg>',
  sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="currentColor"/><path d="M12 2.5v2.5M12 19v2.5M4.6 4.6l1.8 1.8M17.6 17.6l1.8 1.8M2.5 12H5M19 12h2.5M4.6 19.4l1.8-1.8M17.6 6.4l1.8-1.8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  moon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="currentColor"/></svg>',
};
// bottom tab icons (24px, stroke style)
const TABICON = {
  lessons: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5.5c3-1.2 6.5-1 9 1 2.5-2 6-2.2 9-1V19c-3-1.2-6.5-1-9 1-2.5-2-6-2.2-9-1zM12 6.5V20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  vocab: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6.5h11M9 12h11M9 17.5h11" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none"/><circle cx="4.5" cy="6.5" r="1.4" fill="currentColor"/><circle cx="4.5" cy="12" r="1.4" fill="currentColor"/><circle cx="4.5" cy="17.5" r="1.4" fill="currentColor"/></svg>',
  grammar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4.2L16.3 4.5a1.6 1.6 0 0 1 2.2 0l1 1a1.6 1.6 0 0 1 0 2.2L8.2 19zM14.5 6.3l3.2 3.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  videos: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10 9.2v5.6l4.8-2.8z" fill="currentColor"/></svg>',
};
const TABS = [['lessons', 'Lessons', 'index.html'], ['vocab', 'Vocab', 'vocab/index.html'], ['grammar', 'Grammar', 'grammar/index.html'], ['videos', 'Videos', 'videos/index.html']];

const noEmoji = t => String(t || '').replace(/^[\p{Extended_Pictographic}\p{Regional_Indicator}\u{FE0F}\u{200D}\s]+/u, '').trim();
const stamp = f => crypto.createHash('sha1').update(fs.readFileSync(path.join(SITE, 'assets', f))).digest('hex').slice(0, 8);
const ASSETV = { css: stamp('style.css'), js: stamp('app.js'), vocab: stamp('vocab.js'), video: stamp('video.js') };
const normWord = w => w.replace(/[!?.,…‘’“”—:;()"'\[\]–-]/g, '').trim();
const ver = p => Math.round(fs.statSync(p).mtimeMs / 1000).toString(36);

// One page shell for every page: header, content, fixed bottom tabs.
//  root  = relative path from this page to site/        kroot = relative path to site/kannada/
//  tab   = which bottom tab is highlighted
function shell({ title, root, kroot, tab, head = '', main, scripts = [], bodyAttrs = '', pageClass = '' }) {
  const tabs = TABS.map(([k, label, href]) => `<a class="tab${k === tab ? ' cur' : ''}" href="${kroot}${href}"${k === tab ? ' aria-current="page"' : ''}>${TABICON[k]}<span>${label}</span></a>`).join('');
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title>
<link rel="stylesheet" href="${root}assets/style.css?v=${ASSETV.css}">
<link rel="manifest" href="${root}manifest.webmanifest">
<link rel="icon" href="${root}assets/icon.svg?v=door" type="image/svg+xml"><link rel="apple-touch-icon" href="${root}assets/icon-192.png?v=door"><meta name="theme-color" content="#8a3a1c">
<script>try{var t=JSON.parse(localStorage.getItem('theme'));if(t)document.documentElement.dataset.theme=t}catch(e){}</script>
</head><body data-lang="kannada" data-root="${root}" data-kroot="${kroot}" data-tab="${tab}" ${bodyAttrs}>
${head}
<main class="${pageClass}">
${main}
</main>
<nav class="tabs" aria-label="Main">${tabs}</nav>
${scripts.join('\n')}
</body></html>`;
}
const topbar = (titleHtml, extra = '') => `<header class="top"><h1 class="ptitle">${titleHtml}</h1>${extra}<button id="theme" class="themebtn" type="button" aria-label="Switch dark or light mode">${ICON.moon}${ICON.sun}</button></header>`;
const soon = (what, hint) => `<div class="soon"><div class="soonbig">Coming soon</div><p>${esc(what)} is not ready yet.${hint ? ' ' + esc(hint) : ''}</p></div>`;
const jsTag = (root, f, v) => `<script src="${root}assets/${f}?v=${v}"></script>`;

// ================= lessons =================
function buildLesson(langKey, file) {
  const L = yaml.load(fs.readFileSync(file, 'utf8'));
  const gloss = glossFor(langKey);
  const meta = LANGS[langKey];
  const outDir = path.join(SITE, langKey, pad(L.num));
  fs.mkdirSync(outDir, { recursive: true });
  const a = n => { const p = path.join(outDir, 'audio', n); return exists(p) ? `audio/${n}?v=${ver(p)}` : null; };
  const dir = meta.dir;

  const spoken = [];
  const wjson = path.join(outDir, 'audio', 'words.json');
  const wordTimes = exists(wjson) ? JSON.parse(fs.readFileSync(wjson, 'utf8')) : {};
  let html = '';
  let scenes = 0;
  for (const item of L.lines) {
    if (item.part) { html += `<h2 class="part">${md(item.part)}</h2>`; continue; }
    if (item.chapter) { html += `<h2 class="chapter">${esc(item.chapter)}</h2>`; continue; }
    if (item.section) {
      scenes++;
      html += `<div class="section" id="s-${scenes}"><h3>${esc(noEmoji(item.section))}</h3>${item.learn ? `<p class="learn">${esc(item.learn)}</p>` : ''}</div>`;
      continue;
    }
    if (item.scene) { html += `<p class="scenecap">${md(item.scene)}</p>`; continue; }
    const i = spoken.length;
    const src = a(`line-${i + 1}.mp3`);
    // word-by-word karaoke: wrap each spoken word (from the TTS word timings) in a span
    const wb = (wordTimes[i + 1] || []);
    let scriptHtml = '', cursor = 0, starts = [], ends = [];
    for (const [s, e, w] of wb) {
      const at = item.t.indexOf(w, cursor);
      if (at < 0) continue;
      const g = gloss.get(normWord(w));
      scriptHtml += esc(item.t.slice(cursor, at)) + `<span class="w" data-k="${starts.length}"${g ? ` data-g="${esc(g)}"` : ''}>${esc(w)}</span>`;
      starts.push(s); ends.push(e);
      cursor = at + w.length;
    }
    scriptHtml += esc(item.t.slice(cursor));
    spoken.push({ who: item.who, en: item.en, audio: src, w: starts, e: ends });
    const sp = L.speakers[item.who];
    html += `
    <div class="line" data-i="${i}" data-who="${esc(item.who)}">
      <div class="tgt" dir="${dir}">
        <span class="who c-${esc(item.who)}">${esc(sp.name)}</span>
        <div class="script">${scriptHtml}</div>
        <div class="tr">${esc(item.tr)}</div>
      </div>
      <div class="en"><div class="natural">${esc(item.en)}</div>${item.lit ? `<div class="lit">lit. ${esc(item.lit)}</div>` : ''}</div>
      <div class="ctl">
        <button class="play" data-src="${src || ''}" aria-label="Play">${ICON.play}${ICON.stop}<span class="lbl">Play</span></button>
        <button class="rep" data-n="2" aria-label="Play 2 times">2×</button>
        <button class="rep" data-n="3" aria-label="Play 3 times">3×</button>
        <button class="rep" data-n="5" aria-label="Play 5 times">5×</button>
        <button class="spk" aria-label="Say it and get checked">🎙</button>
      </div>
    </div>`;
  }

  // 'Answer the question' drill: content/kannada/questions/lNNN.yaml (+ q-/a- audio per question)
  const qfile = path.join(path.dirname(file), 'questions', `l${pad(L.num)}.yaml`);
  const questions = {};
  if (exists(qfile)) {
    const qd = yaml.load(fs.readFileSync(qfile, 'utf8')) || {};
    for (const [sid, list] of Object.entries(qd.scenes || {})) {
      questions[sid] = (list || []).map((q, i) => ({ q: q.q, qe: q.q_en, a: q.a, ae: q.a_en, keys: q.keys || [], qa: a(`q-${sid}-${i + 1}.mp3`), aa: a(`a-${sid}-${i + 1}.mp3`) }));
    }
  }
  const cast = Object.entries(L.speakers).map(([k, s]) => `<span class="castm c-${k}">${esc(s.name)}</span>`).join('');
  const ep = a('episode.mp3');
  return { questions, langKey, num: L.num, title: L.title, level: L.level, scenes, html, spoken, speakers: L.speakers, intro: L.intro, cast, ep, dir, next: L.next, out: path.join(outDir, 'index.html') };
}

function lessonPage(x, prev, next) {
  const href = l => l ? `../${pad(l.num)}/index.html` : '';
  const data = { lang: x.langKey, num: x.num, speakers: x.speakers, lines: x.spoken, scenes: x.scenes, questions: x.questions, prev: href(prev), next: href(next), nextTitle: next ? next.title.en : '' };
  const main = `
<button id="where" class="where" type="button" aria-expanded="false" aria-controls="sheet"><span id="whereTxt">Scene 1 · Page 1 of 1</span><span class="chev" aria-hidden="true"></span></button>
<div id="scenetitle" class="scenetitle"></div>
<button id="playpage" class="playpage" type="button">${ICON.play}${ICON.stop}<span class="lbl">Play whole page</span></button>
<button id="drillpage" class="playpage drillbtn" type="button"><span class="lbl">Say it from English</span></button>
<button id="qpage" class="playpage drillbtn qbtn" type="button" hidden><span class="lbl">Answer questions</span></button>
<section id="qbox" class="qbox" hidden></section>
<section class="card listen">
  ${x.html}
</section>
<section id="lexpage" class="lexpage" hidden></section>
<details id="words" class="words"><summary>Words on this page <span id="wcount" class="count"></span></summary><div id="wlist" class="wlist"></div></details>
<section class="done" id="donebox">
  <button id="scenedone" class="scenedone" type="button">Mark scene as done</button>
  <div id="streak" class="small"></div>
</section>
<div class="stepper"><button id="back" class="bigbtn" type="button">◀ Back</button><button id="next" class="bigbtn primary" type="button">Continue ▶</button></div>
<div id="sheet" class="sheet" hidden role="dialog" aria-label="Scenes">
  <div class="sheethead"><b>Scenes</b><button id="sheetclose" type="button">Close</button></div>
  <ol id="scenelist" class="scenelist"></ol>
  <div class="sheetextra">${x.ep ? `<div class="epaudio"><div class="small">Whole lesson (plays with the screen off)</div><audio controls preload="none" src="${x.ep}"></audio></div>` : ''}<details class="about"><summary>About this lesson and its characters</summary><p class="scene">${md(x.intro)}</p><div class="cast">${x.cast}</div></details></div>
</div>
${x.next ? `<section class="card next" hidden>${md(x.next)}</section>` : ''}
<script>window.LESSON = ${JSON.stringify(data)};</script>`;
  const head = `${topbar(`L${x.num} · ${esc(x.title.en)}`)}
<div class="tools">
  <label class="spd">Speed <select id="speed" aria-label="Playback speed">
    <option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="0.75">0.75×</option>
    <option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option>
    <option value="1.75">1.75×</option><option value="2">2×</option>
  </select></label>
  <button id="tgEn" type="button" title="English: shown / tap to reveal / hidden">EN</button>
  <button id="tgTr" type="button" title="Show/hide Latin letters">Aa</button>
</div>`;
  return shell({ title: `Kannada Learning · Kannada ${x.num} · ${x.title.en}`, root: '../../', kroot: '../', tab: 'lessons', head, main, scripts: [jsTag('../../', 'app.js', ASSETV.js)], pageClass: 'lessonpage' });
}

// ---- Lessons tab: the list of lessons
function lessonsIndex(built) {
  const cards = built.map(x => `
  <li class="lcard" data-key="${x.langKey}-${x.num}" data-total="${x.scenes}" data-href="${pad(x.num)}/index.html">
    <a class="ltitle" href="${pad(x.num)}/index.html"><b class="lnum">${x.num}</b><span class="lname">${esc(x.title.en)}<small class="script" dir="${x.dir}">${esc(x.title.t)}</small></span></a>
    <div class="lprog small" data-total="${x.scenes}">0/${x.scenes} scenes done</div>
    <a class="btn go" href="${pad(x.num)}/index.html">Start</a>
  </li>`).join('');
  const main = `
<a id="resume" class="resume" href="#" hidden><small>Where you stopped</small><b id="resumeTxt"></b><span class="btn go">Continue ▶</span></a>
<ol class="lessonlist">${cards}</ol>
<section class="settings">
  <button id="installApp" class="btn ghost" type="button" hidden>Install as app</button>
  <button id="offline" class="btn ghost" type="button">Save all lessons for offline use</button>
  <div id="offlineMsg" class="small"></div>
</section>`;
  return shell({ title: 'Kannada Learning · Kannada', root: '../', kroot: './', tab: 'lessons', head: topbar('Lessons'), main, scripts: [jsTag('../', 'app.js', ASSETV.js)], pageClass: 'listpage' });
}

// ================= vocab =================
function buildVocab() {
  const kdir = path.join(SITE, 'kannada', 'vocab');
  const src = path.join(CONTENT, 'kannada', 'vocab', 'core.tsv');
  let note = '';
  if (exists(src)) {
    const rows = readTsv(src).slice(1);   // header: rank kn translit en pos spoken topic ex_kn ex_en
    const has = (kind, rank) => exists(path.join(kdir, 'audio', `${kind}${rank}.mp3`)) ? 1 : 0;
    const data = rows.filter(r => r[1]).map(r => {
      const rank = +r[0] || 0;
      return [rank, r[1], r[2] || '', r[3] || '', r[4] || '', r[5] || '', r[6] || '', r[7] || '', r[8] || '', has('w', rank), has('e', rank), translitKn(r[7] || '')];
    });
    write(path.join(kdir, 'core.json'), JSON.stringify({ v: 1, rows: data }));
    note = `${data.length} words`;
  } else if (exists(path.join(kdir, 'core.json'))) fs.rmSync(path.join(kdir, 'core.json'));
  const main = `
<div id="vsoon" hidden>${soon('The word list', 'It will appear here once it is built.')}</div>
<div id="vapp" hidden>
  <div class="vtools">
    <input id="vq" class="vsearch" type="search" placeholder="Search Kannada, Latin letters or English" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Search words">
    <div class="vfilters">
      <select id="vtopic" aria-label="Topic"><option value="">All topics</option></select>
      <select id="vshow" aria-label="Show"><option value="all">All words</option><option value="todo">Still learning</option><option value="done">Learned</option></select>
    </div>
    <div id="vcount" class="small"></div>
  </div>
  <ul id="vlist" class="vlist"></ul>
  <div id="vmore" class="vmore"></div>
</div>
<noscript><p class="small">This page needs JavaScript.</p></noscript>`;
  write(path.join(kdir, 'index.html'), shell({ title: 'Kannada Learning · Vocab', root: '../../', kroot: '../', tab: 'vocab', head: topbar('Vocab'), main, scripts: [jsTag('../../', 'app.js', ASSETV.js), jsTag('../../', 'vocab.js', ASSETV.vocab)], pageClass: 'listpage vocabpage' }));
  return note || 'no core.tsv (placeholder page)';
}

// ================= grammar =================
function buildGrammar() {
  const kdir = path.join(SITE, 'kannada', 'grammar');
  const src = path.join(CONTENT, 'kannada', 'grammar.yaml');
  const topics = exists(src) ? ((yaml.load(fs.readFileSync(src, 'utf8')) || {}).topics || []).filter(t => t && t.id) : [];
  const idxMain = topics.length
    ? `<p class="small lead">Short guides to the patterns that keep coming back. Tap one to open it.</p><ol class="toplist">${topics.map(t => `<li><a class="topcard" href="${slug(t.id)}/index.html"><span class="toptitle">${md(t.title)}</span>${t.intro ? `<span class="topintro small">${md(String(t.intro).split(/(?<=[.!?])\s/)[0])}</span>` : ''}<span class="chev2" aria-hidden="true"></span></a></li>`).join('')}</ol>`
    : soon('The grammar guide', 'Short topics with tables, examples and tips will appear here.');
  write(path.join(kdir, 'index.html'), shell({ title: 'Kannada Learning · Grammar', root: '../../', kroot: '../', tab: 'grammar', head: topbar('Grammar'), main: idxMain, scripts: [jsTag('../../', 'app.js', ASSETV.js)], pageClass: 'listpage' }));
  topics.forEach((t, ti) => {
    const audioFor = (pi, ei) => { const f = `${slug(t.id)}-${pi}-${ei}.mp3`, p = path.join(kdir, 'audio', f); return exists(p) ? `../audio/${f}?v=${ver(p)}` : ''; };
    const ex = (e, pi, ei) => { const au = audioFor(pi, ei); return `<li class="ex"><div class="exkn script" dir="ltr">${esc(e.kn)}</div><div class="tr">${esc(translitKn(e.kn))}</div><div class="exen">${esc(e.en)}${e.from ? ` <small class="from">(${esc(e.from)})</small>` : ''}</div>${au ? `<button class="aplay" type="button" data-src="${au}" aria-label="Play">${ICON.play}${ICON.stop}</button>` : ''}</li>`; };
    const points = (t.points || []).map((p, pi) => `
      <section class="gpoint">
        <h2>${md(p.h)}</h2>
        ${p.explain ? `<div class="gexplain">${mdBlock(p.explain)}</div>` : ''}
        ${Array.isArray(p.table) && p.table.length ? `<div class="gtablewrap"><table class="gtable"><thead><tr>${p.table[0].map(c => `<th>${md(c)}</th>`).join('')}</tr></thead><tbody>${p.table.slice(1).map(r => `<tr>${r.map(c => `<td>${md(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}
        ${(p.examples || []).length ? `<ul class="exlist">${p.examples.map((e, ei) => ex(e, pi, ei)).join('')}</ul>` : ''}
      </section>`).join('');
    const tips = (t.tips || []).length ? `<section class="gtips"><h2>Tips</h2><ul>${t.tips.map(x => `<li>${md(x)}</li>`).join('')}</ul></section>` : '';
    const prev = topics[ti - 1], next = topics[ti + 1];
    const main = `<a class="backlink" href="../index.html">◀ All grammar topics</a>
      <h1 class="gtitle">${md(t.title)}</h1>
      ${t.intro ? `<div class="gintro">${mdBlock(t.intro)}</div>` : ''}
      ${points}${tips}
      <div class="stepper">${prev ? `<a class="bigbtn" href="../${slug(prev.id)}/index.html">◀ Back</a>` : '<span></span>'}${next ? `<a class="bigbtn primary" href="../${slug(next.id)}/index.html">Next topic ▶</a>` : '<span></span>'}</div>`;
    write(path.join(kdir, slug(t.id), 'index.html'), shell({ title: `Kannada Learning · ${noEmoji(String(t.title).replace(/[*_`]/g, ''))}`, root: '../../../', kroot: '../../', tab: 'grammar', head: topbar('Grammar'), main, scripts: [jsTag('../../../', 'app.js', ASSETV.js)], pageClass: 'grammarpage' }));
  });
  return `${topics.length} topic(s)`;
}

// ================= videos =================
function buildVideos(lessonGloss) {
  const kdir = path.join(SITE, 'kannada', 'videos');
  const dir = path.join(CONTENT, 'kannada', 'videos');
  const vids = exists(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.yaml')).sort().map(f => yaml.load(fs.readFileSync(path.join(dir, f), 'utf8'))).filter(v => v && v.id && v.youtube) : [];
  const fmt = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
  const idxMain = vids.length
    ? `<p class="small lead">Real Kannada from real people. Videos need the internet.</p><ol class="toplist">${vids.map(v => { const end = Math.max(0, ...(v.lines || []).map(l => +l.end || 0)); return `<li><a class="topcard" href="${slug(v.id)}/index.html"><span class="toptitle">${esc(v.title)}</span>${v.about ? `<span class="topintro small">${md(v.about)}</span>` : ''}<span class="small">${(v.lines || []).length} lines${end ? ' · ' + fmt(end) : ''}</span><span class="chev2" aria-hidden="true"></span></a></li>`; }).join('')}</ol>`
    : soon('The video lessons', 'Short Kannada videos with line-by-line help will appear here.');
  write(path.join(kdir, 'index.html'), shell({ title: 'Kannada Learning · Videos', root: '../../', kroot: '../', tab: 'videos', head: topbar('Videos'), main: idxMain, scripts: [jsTag('../../', 'app.js', ASSETV.js)], pageClass: 'listpage' }));
  for (const v of vids) {
    const g = new Map(), gf = path.join(CONTENT, 'kannada', 'gloss', `video-${v.id}.tsv`);
    if (exists(gf)) readGloss(gf, g);
    const wrap = text => String(text).replace(/\S+/g, tok => { const m = g.get(normWord(tok)) || lessonGloss.get(normWord(tok)); return m ? `<span class="w" data-g="${esc(m)}">${esc(tok)}</span>` : esc(tok); });
    const lines = (v.lines || []).map((l, i) => `
    <div class="vline" data-i="${i}" data-start="${+l.start || 0}" data-end="${+l.end || 0}">
      <div class="vkn script" dir="ltr">${wrap(l.kn)}</div>
      <div class="tr">${esc(translitKn(l.kn))}</div>
      <div class="ven">${esc(l.en)}</div>
      <div class="ctl">
        <button class="vplay" type="button" aria-label="Play this part of the video">${ICON.play}${ICON.stop}<span class="lbl">Play</span></button>
        <button class="vrep" data-n="2" type="button" aria-label="Loop 2 times">2×</button>
        <button class="vrep" data-n="3" type="button" aria-label="Loop 3 times">3×</button>
        <button class="vrep" data-n="5" type="button" aria-label="Loop 5 times">5×</button>
      </div>
    </div>`).join('');
    const turns = (v.yourturn || []).map((y, i) => {
      const f = `${slug(v.id)}-yt${i}.mp3`, p = path.join(kdir, 'audio', f), au = exists(p) ? `../audio/${f}?v=${ver(p)}` : '';
      return `<li class="turn"><div class="turnq">${esc(y.en)}</div><button class="reveal" type="button">Show model answer</button><div class="turna" hidden><div class="script" dir="ltr">${esc(y.kn)}</div><div class="tr">${esc(translitKn(y.kn))}</div>${au ? `<button class="aplay" type="button" data-src="${au}" aria-label="Play model answer">${ICON.play}${ICON.stop}</button>` : ''}</div></li>`;
    }).join('');
    const main = `<a class="backlink" href="../index.html">◀ All videos</a>
<h1 class="gtitle">${esc(v.title)}</h1>
${v.about ? `<div class="gintro">${mdBlock(v.about)}</div>` : ''}
<div class="vstick"><div id="ytbox" class="ytbox"><div class="ytwait small">Loading the video…</div><iframe id="yt" title="${esc(v.title)}" data-src="https://www.youtube-nocookie.com/embed/${esc(v.youtube)}?enablejsapi=1&amp;playsinline=1&amp;rel=0" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div></div>
<div id="vnet" class="vnet small" hidden>Videos need the internet. You are offline, so the video cannot play, but you can still read the lines below.</div>
<section class="vlines">${lines}</section>
${turns ? `<section class="yourturn"><h2>Your turn</h2><p class="small">Say each one out loud in Kannada about your own house. Tap to check the model answer.</p><ol class="turns">${turns}</ol></section>` : ''}`;
    write(path.join(kdir, slug(v.id), 'index.html'), shell({ title: `Kannada Learning · ${v.title}`, root: '../../../', kroot: '../../', tab: 'videos', head: topbar('Videos'), main, scripts: [jsTag('../../../', 'app.js', ASSETV.js), jsTag('../../../', 'video.js', ASSETV.video)], pageClass: 'videopage', bodyAttrs: `data-vid="${esc(v.id)}"` }));
  }
  return `${vids.length} video(s)`;
}

// ================= build all =================
const built = [];
for (const langKey of Object.keys(LANGS)) {
  const dir = path.join(CONTENT, langKey);
  if (!exists(dir)) continue;
  for (const f of fs.readdirSync(dir).filter(f => /^\d+\.yaml$/.test(f)).sort())
    built.push(buildLesson(langKey, path.join(dir, f)));
}
built.forEach((x, i) => write(x.out, lessonPage(x, built[i - 1], built[i + 1])));
write(path.join(SITE, 'kannada', 'index.html'), lessonsIndex(built));
const vnote = buildVocab(), gnote = buildGrammar(), videoNote = buildVideos(glossFor('kannada'));

// ---- the start page opens the Lessons tab
write(path.join(SITE, 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Kannada Learning</title><link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="assets/icon.svg?v=door" type="image/svg+xml"><link rel="apple-touch-icon" href="assets/icon-192.png?v=door">
<meta http-equiv="refresh" content="0;url=kannada/index.html">
<script>location.replace('kannada/index.html');</script></head><body><a href="kannada/index.html">Open Kannada Learning</a></body></html>`);

const files = [];
(function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (!/sw\.js$/.test(f)) {
      const rel = path.relative(SITE, p).split(path.sep).join('/');
      files.push(f.endsWith('.mp3') ? `${rel}?v=${ver(p)}` : rel);
    }
  }
})(SITE);
fs.writeFileSync(path.join(SITE, 'files.json'), JSON.stringify(files));
console.log(`Built ${built.length} lesson(s); vocab: ${vnote}; grammar: ${gnote}; videos: ${videoNote}; ${files.length} files.`);

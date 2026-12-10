'use strict';
/* Déclic Maths — moteur. Le contenu vit dans content/*.json. */
const APP_VERSION = '0.7.0';
const STORE_KEY = 'declic-maths';
const DATA_VERSION = 2; // v2 (lot 4) : diagnostic des fondations, preuves classées, révisions espacées
const ANSWERABLE = ['choice', 'number', 'rows', 'terms', 'place'];
const PLAN = {
  5:  { flash: 1, review: 1, fresh: 3,  paper: 0 },
  15: { flash: 2, review: 3, fresh: 7,  paper: 0 },
  30: { flash: 3, review: 5, fresh: 14, paper: 1 }
};
const STATE_LABEL = { new: 'À découvrir', progress: 'En cours', review: 'À revoir', mastered: 'Réussi sans aide' };
const STATE_CHIP = { new: 'line', progress: 'blue', review: 'ko', mastered: 'ok' };
const BLOCK = {
  echauffement: { ic: '⚡', label: 'Échauffement : intuitions et règles' },
  erreurs: { ic: '↺', label: 'Tes erreurs à revoir' },
  bases: { ic: '◆', label: 'Bases + intuition' },
  parcours: { ic: '◇', label: 'Parcours Statistics' },
  melange: { ic: '✦', label: 'Mélange des compétences' },
  papier: { ic: '✎', label: 'Exercice sur papier' },
  diag: { ic: '◎', label: 'Diagnostic' },
  fond: { ic: '◆', label: 'Fondations' },
  pont: { ic: '◇', label: 'Pont vers ton examen' },
  detour: { ic: '↪', label: 'Détour' },
  retour: { ic: '↩', label: 'Retour au problème de départ' }
};

let C = null;   // contenu
let S = null;   // progression
let view = 'home';
let swInfo = { ready: false, supported: 'serviceWorker' in navigator, cached: 0, total: 0, waiting: null };

/* ---------------- Utilitaires ---------------- */
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pad2 = n => String(n).padStart(2, '0');
let clock = () => Date.now(); // remplaçable dans les tests (frontières de date)
const dayKey = (d = new Date(clock())) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const daysUntil = iso => Math.round((new Date(iso + 'T12:00') - new Date(dayKey() + 'T12:00')) / 864e5);
const rnd = a => a[Math.floor(Math.random() * a.length)];
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2200); }

/* ---------------- Mini-rendu des formules ---------------- */
const SYM = { forall: '∀', exists: '∃', in: '∈', R: 'ℝ', N: 'ℕ', Z: 'ℤ', ge: '≥', le: '≤', neq: '≠', implies: '⇒', iff: '⇔',
  subset: '⊂', notin: '∉', empty: '∅', lb: '{', rb: '}', dots: '…', times: '×', cdot: '·', to: '→', sigma: 'σ', mu: 'μ', det: 'det ' };
function tex(s) {
  let i = 0, out = '';
  const raw = () => {
    if (s[i] !== '{') return s[i++] || '';
    let d = 0; const st = ++i;
    for (; i < s.length; i++) { if (s[i] === '{') d++; else if (s[i] === '}') { if (!d) break; d--; } }
    const r = s.slice(st, i); i++; return r;
  };
  const grp = () => tex(raw());
  while (i < s.length) {
    const c = s[i];
    if (c === '@') {
      const m = /^@([A-Za-z]+)/.exec(s.slice(i));
      if (!m) { out += '@'; i++; continue; }
      i += m[0].length; const n = m[1];
      if (n === 'sum') {
        if (s[i] === '{') { const lo = grp(), hi = grp(); out += `<span class="bigop"><span class="op-hi">${hi}</span><span class="op">Σ</span><span class="op-lo">${lo}</span></span>`; }
        else out += '<span class="op-inline">Σ</span>';
      } else if (n === 'frac') { const a = grp(), b = grp(); out += `<span class="frac"><span class="num">${a}</span><span class="den">${b}</span></span>`; }
      else if (n === 'bar') out += `<span class="bar">${grp()}</span>`;
      else if (n === 'vec') out += `<span class="vec">${grp()}</span>`;
      else if (n === 'mat') {
        const rows = raw().split(';').map(r => r.split(','));
        out += `<span class="mat" style="--cols:${rows[0].length}">${rows.map(r => r.map(x => `<span>${tex(x.trim())}</span>`).join('')).join('')}</span>`;
      } else out += SYM[n] ?? n;
    } else if (c === '_' || c === '^') { i++; const g = grp(); out += c === '_' ? `<sub>${g}</sub>` : `<sup>${g}</sup>`; }
    else if (c === '{') out += grp();
    else if (/[A-Za-z]/.test(c)) { out += `<i>${c}</i>`; i++; }
    else if (c === '-') { out += '−'; i++; }
    else if (c === '<') { out += '&lt;'; i++; }
    else if (c === '>') { out += '&gt;'; i++; }
    else if (c === '&') { out += '&amp;'; i++; }
    else { out += c; i++; }
  }
  return out;
}
const rich = str => str == null ? '' : String(str).split('$').map((seg, k) => k % 2 ? `<span class="m">${tex(seg)}</span>` : seg).join('');

/* ---------------- Progression (stockée sur l'appareil) ---------------- */
function freshState() {
  return { v: DATA_VERSION, created: Date.now(), attempts: [], seen: {}, flashSeen: {}, pathPos: {}, session: null,
    days: {}, diag: { idx: 0, results: {}, done: false }, videos: {}, videoOfDay: null,
    settings: { duration: 30, exams: [], focus: 'mix' }, firstDone: false, lastExport: null,
    fond: { done: {}, pred: {}, explore: {} }, parked: null };
}
const validSave = d => !!d && typeof d === 'object' && typeof d.v === 'number' && Array.isArray(d.attempts);
/* Migration répétable : ne touche ni aux horodatages des tentatives, ni aux jours (dates locales « AAAA-MM-JJ »), ni aux dates d'examen. */
function migrate(d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.attempts)) return freshState();
  const f = freshState();
  for (const k in f) if (!(k in d)) d[k] = f[k];
  if (!d.settings || typeof d.settings !== 'object') d.settings = f.settings;
  if (!Array.isArray(d.settings.exams)) d.settings.exams = [];
  if (![5, 15, 30].includes(d.settings.duration)) d.settings.duration = 30;
  if (!FOCUS_KEYS.includes(d.settings.focus)) d.settings.focus = 'mix';
  for (const k of ['done', 'pred', 'explore']) if (!d.fond[k] || typeof d.fond[k] !== 'object') d.fond[k] = {};
  if (!(d.v >= 2)) {
    // v1 → v2 : l'ancien diagnostic (8 questions d'examen) est gardé à part et consultable ; ses réponses ne valident plus rien.
    if (d.diag && Object.keys(d.diag.results || {}).length) d.diagV1 = d.diag;
    d.diag = { idx: 0, results: {}, done: false };
    if (d.session && d.session.mode === 'diag') d.session = null; // un ancien diagnostic interrompu repart sur le nouveau
    if (d.parked && d.parked.mode === 'diag') d.parked = null;
    d.attempts.forEach(a => { if (a.ctx === 'diag') a.d = 1; });
  }
  if (!d.diag || typeof d.diag !== 'object' || typeof d.diag.results !== 'object') d.diag = { idx: 0, results: {}, done: false };
  d.v = Math.max(d.v || 1, DATA_VERSION);
  return d;
}
const FOCUS_KEYS = ['mix', 'bases', 'cours'];
function load() { try { const r = localStorage.getItem(STORE_KEY); return r ? migrate(JSON.parse(r)) : freshState(); } catch (e) { return freshState(); } }
function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) { toast('Sauvegarde impossible sur cet appareil'); } }

function logDay(field, n = 1) {
  const k = dayKey(); const d = S.days[k] || (S.days[k] = { items: 0, sec: 0, sessions: 0 });
  d[field] = (d[field] || 0) + n;
}
const active = k => { const d = S.days[k]; return !!d && (d.sessions > 0 || d.items >= 3); };
function streak() {
  const d = new Date(); if (!active(dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0, lastJoker = -99;
  for (let g = 0; g < 500; g++) {
    if (active(dayKey(d))) n++;
    else {
      const prev = new Date(d); prev.setDate(prev.getDate() - 1);
      if (n > 0 && active(dayKey(prev)) && n - lastJoker >= 6) lastJoker = n; // un jour manqué pardonné par semaine
      else break;
    }
    d.setDate(d.getDate() - 1);
  }
  return n;
}

/* ---------------- Compétences ---------------- */
function skillInfo(skill) { // preuves du diagnostic et questions passées exclues (suivi.js › evidence)
  const at = evidence(skill);
  if (!at.length) return { state: 'new', fails: 0 };
  const clean = at.filter(a => a.ok && !a.help && !a.g); // une étape guidée d'activité ne prouve pas la maîtrise
  const qs = new Set(clean.map(a => a.q));
  const first = clean[0];
  const delayed = !!first && clean.some(a => dayKey(new Date(a.t)) !== dayKey(new Date(first.t)) && a.t - first.t >= 12 * 3600e3);
  const last = at[at.length - 1];
  const fails = at.filter(a => !a.ok).length;
  let state = 'progress';
  if (!last.ok || last.help) state = 'review';
  else if (qs.size >= 2 && delayed) state = 'mastered';
  return { state, last, fails, clean: clean.length };
}
function record(q, qid, ok, help, ctx, extra = {}) {
  if (!q.skill) return;
  S.attempts.push({ t: clock(), q: qid, s: q.skill, ok: !!ok, help: !!help, ctx, ...(q.guided ? { g: 1 } : {}), ...(ctx === 'diag' ? { d: 1 } : {}), ...extra });
  if (S.attempts.length > 3000) S.attempts = S.attempts.slice(-3000);
}
/* pickVariant, dueSkills, variantOrCard : voir suivi.js (lot 4). */
const reviewNow = () => Object.keys(C.meta.skills).filter(sk => skillInfo(sk).state === 'review');

/* ---------------- Construction des séances ---------------- */
const path = (id = 'p1') => C.meta.paths.find(p => p.id === id) || C.meta.paths[0];
const pathPos = (id = 'p1') => S.pathPos[id] || 0;
const aheadIds = () => C.meta.paths.flatMap(p => p.steps.slice(pathPos(p.id)));
/* Séance du jour : suivi.js › buildDaily / takeByTime (lot 4). */

function buildSession(mode, duration) {
  const items = []; const P = PLAN[duration] || PLAN[30];
  const p = path('p1');
  if (mode === 'first') {
    p.steps.slice(0, p.firstSession).forEach((id, k) => items.push({ id, kind: 'q', block: 'parcours', pathId: 'p1', pathIdx: k }));
  } else if (mode === 'review') {
    const used = []; reviewNow().forEach(sk => { const v = variantOrCard(sk, used); if (v && !used.includes(v.id)) { used.push(v.id); items.push({ ...v, block: 'erreurs' }); } });
  } else if (mode === 'diag') {
    C.meta.diagnostic.slice(S.diag.idx).forEach(id => items.push({ id, kind: 'q', block: 'diag' }));
  } else if (mode.startsWith('skill:')) {
    const sk = mode.slice(6); const used = [];
    for (let k = 0; k < 3; k++) { const v = variantOrCard(sk, used); if (!v || used.includes(v.id)) break; used.push(v.id); items.push({ ...v, block: 'erreurs' }); if (v.replace) break; }
  } else items.push(...buildDaily(duration)); // séance du jour : suivi.js › buildDaily (bases d'abord, pont de cours si examen proche)
  return { id: Date.now(), mode, duration, items, idx: 0, cur: null, started: Date.now(), results: { clean: 0, help: 0, fail: 0 } };
}
function startSession(mode, duration) {
  if (mode === 'diag' && S.diag.done) { S.diag = { idx: 0, results: {}, done: false, prev: S.diag.done ? { rec: S.diag.rec, at: S.diag.at } : undefined }; }
  const cur = S.session;
  const live = cur && cur.idx < cur.items.length && !(cur.idx === cur.items.length - 1 && cur.cur && (cur.cur.solved || cur.cur.failed)); // dernière question déjà corrigée = séance finie
  if (live && cur.mode === mode) return go('player'); // même séance déjà en cours : on la reprend
  const s = buildSession(mode, duration ?? S.settings.duration);
  if (!s.items.length) { toast(mode === 'review' ? 'Rien à revoir pour l’instant 🎉' : 'Rien à proposer pour l’instant'); return; }
  if (live && !S.parked) S.parked = cur; // la séance en cours est mise de côté, pas écrasée
  S.session = s; save(); go('player');
}

/* ---------------- Navigation ---------------- */
function go(v) {
  view = v;
  const tabs = $('#tabs');
  tabs.hidden = v === 'player' || v === 'end';
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === (v === 'fond' ? 'path' : v)));
  render(); window.scrollTo(0, 0);
}
function render() {
  const app = $('#app');
  app.className = '';
  const fn = { home: viewHome, path: viewPath, progress: viewProgress, more: viewMore, player: viewPlayer, end: viewEnd, fond: viewFond }[view] || viewHome;
  app.innerHTML = '';
  app.dataset.view = view;
  fn(app);
  sideFoot();
}
/* ---------------- Niveau, XP, objectif du jour (calculés depuis la progression locale, rien de nouveau n'est stocké) ---------------- */
const XP_STEP = 150;
const xpOf = r => r.clean * 10 + r.help * 6 + r.fail * 2;
function xpInfo() {
  let xp = 0;
  for (const a of S.attempts) xp += !a.ok ? 2 : a.help ? 6 : 10;
  xp += Object.keys(S.fond?.done || {}).length * 20;
  return { xp, lvl: Math.floor(xp / XP_STEP) + 1, into: xp % XP_STEP };
}
function goalInfo() {
  const min = Math.floor((S.days[dayKey()]?.sec || 0) / 60), dur = S.settings.duration;
  return { min, dur, pct: Math.min(1, min / dur) };
}
const FLAME = `<svg class="flame" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c.6 3.2 3 4.6 4.6 7 1.5 2.3 1.6 5.2-.1 7.6A6 6 0 0 1 6 15.3c0-2.4 1.3-3.8 2.4-5 .3 1.4 1 2.4 2.1 2.9-.6-3.5.4-7 1.5-10.7Z"/><path class="core" d="M12.2 12.6c1.7 1.4 2.6 2.7 2.2 4.4a2.5 2.5 0 0 1-4.8-.3c-.1-1.6.9-2.6 2.6-4.1Z"/></svg>`;
function ring(pct, size = 56) {
  const r = 22, c = 2 * Math.PI * r;
  return `<svg class="ring" viewBox="0 0 56 56" width="${size}" height="${size}" aria-hidden="true"><circle cx="28" cy="28" r="${r}" class="ring-bg"/><circle cx="28" cy="28" r="${r}" class="ring-fg" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - pct)).toFixed(1)}"/></svg>`;
}
function sideFoot() {
  const sf = $('#sidefoot'); if (!sf || !S || !C) return;
  const st = streak(), x = xpInfo();
  sf.innerHTML = `<div class="sf-row">${FLAME}<b>${st}</b><span>jour${st > 1 ? 's' : ''}</span></div><div class="sf-row"><span class="lvl-badge sm">${x.lvl}</span><span>Niveau ${x.lvl}</span></div><div class="xpbar"><i style="width:${Math.round(x.into / XP_STEP * 100)}%"></i></div>`;
}
function railHtml() {
  const st = streak(), x = xpInfo(), g = goalInfo();
  const sk = Object.keys(C.meta.skills), mastered = sk.filter(k => skillInfo(k).state === 'mastered').length;
  return `<aside class="rail" aria-label="Ma progression">
    <div class="rw streakw ${st ? '' : 'off'}">${FLAME}<div><b>${st}</b><span>jour${st > 1 ? 's' : ''} d’affilée</span></div></div>
    <div class="rw goalw">${ring(g.pct)}<div><b>${g.min}<small>/${g.dur} min</small></b><span>${g.pct >= 1 ? 'Objectif atteint !' : 'objectif du jour'}</span></div></div>
    <div class="rw lvlw"><span class="lvl-badge">${x.lvl}</span><div><b>Niveau ${x.lvl}</b><span>${x.xp} XP · encore ${XP_STEP - x.into}</span><div class="xpbar"><i style="width:${Math.round(x.into / XP_STEP * 100)}%"></i></div></div></div>
    <div class="rw skillw"><div class="row spread"><b>Compétences acquises</b><span class="chip ok">${mastered}/${sk.length}</span></div><div class="xpbar ok"><i style="width:${Math.round(mastered / sk.length * 100)}%"></i></div><span>Une étoile s’allume à chaque compétence réussie sans aide, deux jours différents.</span></div>
    <div class="rw tipw">${mascot('hint')}<p><b>Sur ordi :</b> tape tes réponses au clavier. <kbd>Entrée</kbd> valide, <kbd>Tab</kbd> passe à la case suivante.</p></div>
  </aside>`;
}

/* ---------------- Mascotte ---------------- */
/* Pim (version Galet, choisie le 08/12) : un π jaune qui écoute, se réjouit, s'inquiète ou indique. */
const PIM_Y = '#F6B40E', PIM_INK = '#2B2213';
function pimStroke(paths) {
  return `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${paths.map(([d, w]) => `<path d="${d}" stroke="${PIM_INK}" stroke-width="${w + 9}"/>`).join('')}${paths.map(([d, w]) => `<path d="${d}" stroke="${PIM_Y}" stroke-width="${w}"/>`).join('')}</g>`;
}
function pimEyes(mood) {
  if (mood === 'happy') return `<g class="eye"><path d="M82 105 Q89 95 96 105" fill="none" stroke="${PIM_INK}" stroke-width="3.6" stroke-linecap="round"/><path d="M104 105 Q111 95 118 105" fill="none" stroke="${PIM_INK}" stroke-width="3.6" stroke-linecap="round"/></g>`;
  const dy = mood === 'oops' ? 4 : mood === 'hint' ? 3 : 0, dx = mood === 'hint' ? 3 : 1;
  return [89, 111].map(x => `<g class="eye"><ellipse cx="${x}" cy="103" rx="7.2" ry="8.6" fill="#fff" stroke="${PIM_INK}" stroke-width="2.6"/><circle cx="${x + dx}" cy="${100 + dy}" r="3.8" fill="${PIM_INK}"/><circle cx="${x + dx + 1.4}" cy="${98.4 + dy}" r="1.1" fill="#fff"/></g>`).join('');
}
function mascot(mood = '') {
  const oops = mood === 'oops', happy = mood === 'happy', hint = mood === 'hint';
  // les bouts de la barre font les sourcils : levés = attentif, tombants = soucieux
  const bar = oops ? 'M38 118 C50 106 70 104 100 104 C130 104 150 106 162 118' : happy ? 'M38 84 C50 106 70 104 100 104 C130 104 150 106 162 84' : 'M38 90 C50 108 70 104 100 104 C130 104 150 108 162 90';
  const arm = happy ? ['M121 130 C142 122 152 104 152 84', 150, 82] : hint ? ['M121 132 C150 136 176 124 196 112', 198, 111] : ['M121 138 C146 140 162 126 160 110', 160, 109];
  const mouth = happy ? 'M93 112 Q100 122 107 112' : oops ? 'M95 116 Q100 111.5 105 116' : 'M95 113 Q100 117.5 105 113';
  const sparks = hint ? `<g stroke="${PIM_INK}" stroke-width="3.2" stroke-linecap="round"><path d="M212 98 L218 90"/><path d="M216 112 L226 110"/><path d="M204 92 L203 82"/></g>` : '';
  return `<svg class="mascot pim ${mood}" viewBox="${hint ? '14 62 222 140' : '14 50 172 152'}" aria-hidden="true">
    <ellipse cx="100" cy="194" rx="46" ry="5" fill="${PIM_INK}" opacity=".08"/>
    <g class="body">
      ${pimStroke([[arm[0], 6]])}
      ${pimStroke([[bar, 30], ['M82 112 C80 140 78 160 72 180', 26], ['M118 112 C120 142 122 162 136 176', 26], ['M136 176 C144 184 155 181 158 172', 14]])}
      ${pimEyes(mood)}
      <ellipse cx="78" cy="113" rx="4.5" ry="2.6" fill="#E3900B" opacity="${happy ? .8 : .55}"/><ellipse cx="122" cy="113" rx="4.5" ry="2.6" fill="#E3900B" opacity="${happy ? .8 : .55}"/>
      <path d="${mouth}" fill="${happy ? PIM_INK : 'none'}" stroke="${PIM_INK}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="${arm[1]}" cy="${arm[2]}" r="6" fill="${PIM_Y}" stroke="${PIM_INK}" stroke-width="3"/>
    </g>${sparks}</svg>`;
}
/* Petite tête de Pim pour les boutons « Un indice ? » (lisible à 22-32 px). */
function pimIcon() {
  return `<svg class="pim-ico" viewBox="0 0 64 64" aria-hidden="true"><g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21 C12 33 22 31 32 31 C42 31 52 33 59 21" stroke="${PIM_INK}" stroke-width="22.2"/><path d="M23 36 L21 54" stroke="${PIM_INK}" stroke-width="18.2"/><path d="M41 36 C42 45 43 50 48 54" stroke="${PIM_INK}" stroke-width="18.2"/><path d="M5 21 C12 33 22 31 32 31 C42 31 52 33 59 21" stroke="${PIM_Y}" stroke-width="17"/><path d="M23 36 L21 54" stroke="${PIM_Y}" stroke-width="13"/><path d="M41 36 C42 45 43 50 48 54" stroke="${PIM_Y}" stroke-width="13"/></g><ellipse cx="26.5" cy="30" rx="4.4" ry="5" fill="#fff" stroke="${PIM_INK}" stroke-width="1.8"/><circle cx="27.1" cy="28.6" r="2.3" fill="${PIM_INK}"/><ellipse cx="37.5" cy="30" rx="4.4" ry="5" fill="#fff" stroke="${PIM_INK}" stroke-width="1.8"/><circle cx="38.1" cy="28.6" r="2.3" fill="${PIM_INK}"/></svg>`;
}
/* Encadré d'indice : Pim se penche et montre le texte. */
function pimHint(title, body) {
  return `<div class="fb hint pim-hint">${mascot('hint')}<div class="pim-say">${title ? `<h4>${title}</h4>` : ''}${body}</div></div>`;
}
function confetti() {
  const box = document.createElement('div'); box.className = 'confetti';
  const cols = ['#FFC531', '#6C47FF', '#FF6B4A', '#17C08E', '#3BB6FF'];
  for (let k = 0; k < 40; k++) { const i = document.createElement('i'); i.style.left = Math.random() * 100 + 'vw'; i.style.background = rnd(cols); i.style.animationDelay = Math.random() * .4 + 's'; box.appendChild(i); }
  document.body.appendChild(box); setTimeout(() => box.remove(), 2200);
}

/* ---------------- Accueil ---------------- */
function sessionLabel() {
  const s = S.session;
  if (s && s.idx < s.items.length) return { label: `Reprendre · ${s.idx + 1}/${s.items.length}`, action: 'resume' };
  if (!S.firstDone) return { label: 'Commencer', action: 'first' };
  return { label: `Commencer ma séance · ${S.settings.duration} min`, action: 'daily' };
}
function videoOfDay() {
  const today = dayKey();
  if (S.videoOfDay && S.videoOfDay.day === today && C.videos.find(v => v.id === S.videoOfDay.id)) return C.videos.find(v => v.id === S.videoOfDay.id);
  const next = C.videos.find(v => !S.videos[v.id]?.done) || C.videos[(Object.keys(S.days).length) % C.videos.length];
  S.videoOfDay = { day: today, id: next.id }; save();
  return next;
}
const ytUrl = v => `https://www.youtube.com/watch?v=${v.yt}${v.start ? '&t=' + v.start + 's' : ''}`;

const MOTTOS = ['« Comprendre, <em>une marche</em> à la fois. »', '« Une erreur bien regardée vaut <em>trois exercices</em>. »', '« Lentement, c’est <em>encore avancer</em>. »',
  '« Le déclic vient <em>après</em> l’effort, pas avant. »', '« Dessine-le, et tu vas <em>le voir</em>. »', '« Pas besoin d’être matheux : <em>juste régulier</em>. »'];
/* Ciel du soir (v0.7) : étoiles, planète, collines. La semaine s'allume comme une constellation dans l'affiche. */
function sunScene(withPim = false) {
  let seed = 7; const r = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  const stars = Array.from({ length: 90 }, (_, i) => { const x = r() * 1200, y = r() * 250, s = r() * 1.5 + .4;
    return `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${s.toFixed(1)}" ${i % 7 === 0 ? `class="tw" style="animation-delay:${(r() * 4).toFixed(1)}s"` : ''} opacity="${(.35 + r() * .6).toFixed(2)}"/>`; }).join('');
  return `<svg class="scene" viewBox="0 0 1200 360" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
    <defs><radialGradient id="pg" cx=".35" cy=".3"><stop offset="0" stop-color="#FFE9A8"/><stop offset=".55" stop-color="#FFB23F"/><stop offset="1" stop-color="#FF6B4A"/></radialGradient>
      <radialGradient id="pglow"><stop offset="0" stop-color="#FFB86B" stop-opacity=".55"/><stop offset="1" stop-color="#6C47FF" stop-opacity="0"/></radialGradient>
      <linearGradient id="h1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3A2C8F"/><stop offset="1" stop-color="#251C66"/></linearGradient>
      <linearGradient id="h2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2A2075"/><stop offset="1" stop-color="#18124A"/></linearGradient></defs>
    <g fill="#fff">${stars}</g>
    <g class="shoot"><path d="M0 0 L-90 -30" stroke="url(#pglow)" stroke-width="2" stroke-linecap="round"/><circle r="2" fill="#fff"/></g>
    <circle cx="1040" cy="150" r="170" fill="url(#pglow)"/>
    <g class="planet"><circle cx="1040" cy="150" r="62" fill="url(#pg)"/><path d="M990 128 q30 -10 70 6 M1000 170 q40 10 78 -4" stroke="#fff" stroke-opacity=".22" stroke-width="5" fill="none" stroke-linecap="round"/>
      <ellipse cx="1040" cy="152" rx="112" ry="22" fill="none" stroke="#FFE9A8" stroke-opacity=".7" stroke-width="3" transform="rotate(-14 1040 152)"/></g>
    <path d="M-20 300 Q 260 220 560 262 T 1220 236 V 360 H -20 Z" fill="url(#h1)"/>
    <path d="M-20 330 Q 360 280 760 304 T 1220 290 V 360 H -20 Z" fill="url(#h2)"/>
    ${withPim ? mascot().replace('<svg ', '<svg x="820" y="214" width="64" height="57" ') : ''}
    <g transform="translate(900 270)"><path d="M0 0 V-34" stroke="#FFE9A8" stroke-width="2"/><path d="M0 -34 L18 -27 L0 -20 Z" fill="#FFC531"/></g>
  </svg>`;
}

function viewHome(app) {
  const now = new Date();
  const dateStr = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const st = streak();
  const sl = sessionLabel();
  const monday = new Date(now); monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const week = ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((l, k) => {
    const d = new Date(monday); d.setDate(monday.getDate() + k); const key = dayKey(d);
    return `<div class="${active(key) ? 'done' : ''} ${key === dayKey() ? 'today' : ''}">${l}<b>✓</b></div>`;
  }).join('');
  const exams = S.settings.exams.map(e => ({ ...e, d: daysUntil(e.date) })).filter(e => e.d >= 0).sort((a, b) => a.d - b.d)
    .map(e => `<span class="chip">${esc(e.label)} · <b>J-${e.d}</b></span>`).join('') || `<button class="chip" id="addex">＋ Ajouter mes dates d’examen</button>`;
  const rev = reviewNow();
  const preview = S.firstDone ? planPreview(S.settings.duration) : null;
  const todayDone = S.days[dayKey()]?.sessions > 0;
  const v = videoOfDay();
  const vdone = S.videos[v.id]?.done;

  const firstScreen = !S.firstDone && sl.action !== 'resume' && F; // pas de carte du jour : Pim attend sur la colline
  app.innerHTML = `
    <header class="poster ${firstScreen ? 'first' : ''}">
      ${sunScene(firstScreen)}
      <div class="eyebrow">${esc(dateStr)}</div>
      <p class="motto">${MOTTOS[Object.keys(S.days).length % MOTTOS.length]}</p>
      <h1>${S.firstDone ? (todayDone ? 'Bien joué <em>aujourd’hui</em>' : `Prêt pour tes <em>${S.settings.duration} min</em> ?`) : '<em>Salut</em> !'}</h1>
      <div class="chips"><span class="chip"><i></i>${st ? `Jour ${st} de ta série` : 'Ta série commence aujourd’hui'}</span>${exams}</div>
      <div class="week">${week}</div>
    </header>
    ${swInfo.waiting ? `<div class="banner" style="margin-top:14px">Nouvelle version prête <button id="upd">Mettre à jour</button></div>` : ''}
    <div class="home-grid">${S.firstDone ? railHtml() : ''}<div class="home-main">

    ${!S.firstDone && sl.action !== 'resume' && F ? startChoice() : `<div class="card hero">
      ${mascot()}
      <div class="txt">
        <div class="eyebrow">${!S.firstDone ? 'Premier pas' : sl.action === 'resume' ? 'En cours' : `Séance du jour · ${S.settings.duration} min`}</div>
        <h3>${!S.firstDone ? 'Ta première séance : 3 minutes' : sl.action === 'resume' ? 'Tu t’es arrêté en route' : todayDone ? 'Encore un tour ?' : 'Ta séance du jour'}</h3>
        <div class="sub">${!S.firstDone ? rich('Lire $x_i$, développer Σ, calculer une moyenne.') : sl.action === 'resume' ? 'On reprend à la question près.' : focusLine()}</div>
      </div>
      ${preview && sl.action !== 'resume' ? `<div class="blocks">${preview.map(p => `<div class="block"><span class="ic">${BLOCK[p.b]?.ic || '·'}</span><span>${p.label ? rich(p.label) : BLOCK[p.b]?.label || ''}</span><span class="t">${p.min} min</span></div>`).join('')}</div>` : ''}
      <button class="btn" id="go">${sl.label} →</button>
    </div>`}
    ${S.firstDone ? `<div class="seg dur" role="group" aria-label="Durée">${[5, 15, 30].map(d => `<button data-d="${d}" class="${S.settings.duration === d ? 'on' : ''}">${d} min</button>`).join('')}</div>
      <div class="seg focus" role="group" aria-label="Contenu de la séance">${Object.entries(FOCUS).map(([k, l]) => `<button data-focus="${k}" class="${(S.settings.focus || 'mix') === k ? 'on' : ''}">${l}</button>`).join('')}</div>` : ''}

    ${fondHomeCard()}

    ${rev.length ? `<h2>À revoir maintenant</h2>
      <button class="li" id="rev"><div><b>${rev.length} compétence${rev.length > 1 ? 's' : ''} à reprendre</b><div class="meta">${rev.map(sk => esc(C.meta.skills[sk].title)).join(' · ')}</div></div><span class="chip ko">↺ ${rev.length}</span></button>` : ''}

    <h2>🎬 La vidéo du jour <span class="muted small">en plus des 30 min</span></h2>
    <div class="card vid">
      <a class="thumb" href="${ytUrl(v)}" target="_blank" rel="noopener" id="vlink" aria-label="Ouvrir la vidéo">▶<span>${esc(v.lang)} · ${esc(v.topic)}</span></a>
      <h3>${esc(v.title)}</h3>
      <div class="muted small">${esc(v.author)} · s'ouvre avec Internet</div>
      <div class="before"><b>Avant :</b> ${rich(v.before)}</div>
      <details><summary class="link">Pas de réseau ? L'essentiel en 20 secondes</summary><p>${rich(v.summary)}</p></details>
      <div id="vq" style="margin-top:12px">${vdone ? `<span class="chip ok">✓ Vue et vérifiée</span>` : `<div class="muted small" style="margin-bottom:8px"><b>Après la vidéo :</b> ${rich(v.after.prompt)}</div>
        <div class="opts">${v.after.options.map((o, k) => `<button class="opt" data-k="${k}">${rich(o)}</button>`).join('')}</div>`}</div>
    </div>

    ${C.visuels?.length ? `<h2>🎨 Un dessin pour comprendre</h2>${visuCard(C.visuels[Object.keys(S.days).length % C.visuels.length])}` : ''}

    ${S.firstDone && !S.diag.done ? `<h2>Trouver mon point de départ</h2>
      <button class="li" id="diag"><div><b>${S.diag.idx ? 'Reprendre le diagnostic' : `${C.meta.diagnostic.length} questions pour viser juste`}</b><div class="meta">Facultatif · « Je bloque » et « Passer » possibles · interrompable</div></div><span class="chip">${S.diag.idx}/${C.meta.diagnostic.length}</span></button>` : ''}

    <p style="margin-top:22px;text-align:center"><span class="offline ${swInfo.ready ? 'ready' : ''}" id="offl"><span class="dot"></span>${offlineText()}</span></p>
    </div></div>`;

  if ($('#go')) $('#go').onclick = () => {
    if (sl.action === 'resume') go('player');
    else startSession(sl.action);
  };
  $$('.dur button').forEach(b => b.onclick = () => { S.settings.duration = +b.dataset.d; save(); render(); });
  $$('.focus button').forEach(b => b.onclick = () => { S.settings.focus = b.dataset.focus; save(); render(); });
  if ($('#start-act')) $('#start-act').onclick = () => startRecommended();
  if ($('#start-diag')) $('#start-diag').onclick = () => startSession('diag');
  if ($('#start-map')) $('#start-map').onclick = () => go('fond');
  if ($('#rev')) $('#rev').onclick = () => startSession('review');
  if ($('#diag')) $('#diag').onclick = () => startSession('diag');
  if ($('#upd')) $('#upd').onclick = applyUpdate;
  fondBind();
  if ($('#addex')) $('#addex').onclick = () => { go('more'); setTimeout(() => $('#exams')?.scrollIntoView({ block: 'center' }), 50); };
  $('#vlink').onclick = () => { (S.videos[v.id] ||= {}).opened = Date.now(); save(); };
  $$('#vq .opt').forEach(b => b.onclick = () => {
    const ok = +b.dataset.k === v.after.answer;
    b.classList.add(ok ? 'right' : 'wrong');
    if (ok) { (S.videos[v.id] ||= {}).done = dayKey(); save(); toast('Vidéo validée ✓'); setTimeout(render, 700); }
    else toast('Pas tout à fait. Relis l’essentiel ou revois le passage.');
  });
}
function offlineText() {
  if (!swInfo.supported || location.protocol === 'file:') return 'Hors ligne indisponible ici (ouvre via l’adresse web)';
  return swInfo.ready ? 'Prêt hors ligne' : `Préparation hors ligne… ${swInfo.total ? swInfo.cached + '/' + swInfo.total : ''}`;
}

/* ---------------- Lecteur de séance ---------------- */
function curItem() { const s = S.session; return s && s.items[s.idx]; }
function viewPlayer(app) {
  const s = S.session; window.onkeydown = null;
  if (!s) return go('home');
  if (s.idx >= s.items.length) return finishSession();
  const it = s.items[s.idx];
  if (!s.cur || s.cur.key !== s.idx + ':' + it.id) s.cur = { key: s.idx + ':' + it.id, tries: 0, hint: false, steps: 0, solved: false, failed: false, shown: Date.now(), vals: null };
  save();
  const pct = Math.round(s.idx / s.items.length * 100);
  app.className = 'player';
  app.innerHTML = `
    <div class="ptop"><button class="close" id="quit" aria-label="Fermer et garder ma place">✕</button>
      <div class="bar-prog"><i style="width:${pct}%"></i></div><span class="pcount">${s.idx + 1}/${s.items.length}</span></div>
    <div class="tag">${BLOCK[it.block]?.ic || ''} ${BLOCK[it.block]?.label || ''}${it.role && F_ROLE[it.role] ? ` · <b>${F_ROLE[it.role]}</b>` : ''}</div>
    <div id="stage"></div>
    <div style="height:${it.kind === 'q' && ['number', 'terms'].includes(C.q[it.id]?.type) ? 330 : 150}px"></div>
    <div class="dock"><div class="in" id="dock"></div></div>`;
  $('#quit').onclick = () => { save(); toast('Place gardée. Tu reprendras ici.'); go('home'); };
  const stage = $('#stage');
  if (it.kind === 'flash') return playFlash(stage, it);
  if (it.kind === 'fstep') return playFStep(stage, it);
  const q = C.q[it.id];
  if (!q) { s.idx++; return render(); }
  if (!s.cur.countedSeen) { S.seen[it.id] = (S.seen[it.id] || 0) + 1; s.cur.countedSeen = true; }
  ({ lesson: playLesson, video: playVideo, paper: playPaper }[q.type] || playQuestion)(stage, it, q);
}
let lastNext = 0, dockAt = 0;
function next(extraSec = true) {
  const s = S.session; const it = curItem();
  // double appui : le 2e clic tombe sur le bouton qui vient d'apparaître (écran suivant ou « Continuer » après « Valider »)
  if (!s || Date.now() - lastNext < 200 || Date.now() - dockAt < 200) return;
  lastNext = Date.now();
  if (it && it.endLesson && !S.fond.done[it.endLesson]) S.fond.done[it.endLesson] = { at: clock(), results: { ...s.results }, in: s.mode };
  if (extraSec && s.cur) logDay('sec', Math.min(120, Math.round((Date.now() - s.cur.shown) / 1000)));
  logDay('items');
  if (it && it.pathIdx != null) { const pid = it.pathId || 'p1'; S.pathPos[pid] = Math.max(pathPos(pid), it.pathIdx + 1); }
  s.idx++; s.cur = null; save(); render(); window.scrollTo(0, 0);
}
function dock(html) { const d = $('#dock'); d.innerHTML = html; dockAt = Date.now(); const fb = $('#fb'); if (fb && fb.innerHTML) requestAnimationFrame(() => { const r = fb.getBoundingClientRect(); const lim = d.getBoundingClientRect().top - 12; if (r.bottom > lim) window.scrollBy({ top: r.bottom - lim, behavior: 'smooth' }); }); return d; }

function tableHtml(t, pick = false) {
  if (!t) return '';
  const rows = t.values.map((v, k) => `<tr data-i="${t.start + k}"><td class="m"><i>i</i> = ${t.start + k}</td><td class="m">${tex(`${t.name}_{${t.start + k}}`)} = ${tex(String(v))}</td></tr>`).join('');
  return `<table class="tbl ${pick ? 'pick' : ''}"><thead><tr><th>numéro i</th><th>valeur</th></tr></thead><tbody>${rows}</tbody></table>`;
}
function freqHtml(f) {
  if (!f) return '';
  return `<table class="tbl"><thead><tr><th>valeur</th><th>effectif</th></tr></thead><tbody>${f.values.map((v, k) => `<tr><td class="m">${tex(String(v))}</td><td class="m">${f.counts[k]}</td></tr>`).join('')}</tbody></table>`;
}
function enHtml(q) {
  if (!q.en) return '';
  return `<div class="en" id="en"><div class="lab">CONSIGNE TYPE EXAMEN <button id="frb">Aide en français</button></div>${rich(q.en)}<div class="fr">${rich(q.fr || '')}</div></div>`;
}
function bindEn() { const b = $('#frb'); if (b) b.onclick = () => { $('#en').classList.toggle('showfr'); const s = S.session; if (s && s.cur) s.cur.frUsed = true; }; }
function speak(text, lang) {
  if (!('speechSynthesis' in window)) return toast('Lecture vocale indisponible');
  speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = lang || 'fr-FR'; u.rate = .95; speechSynthesis.speak(u);
}

function playLesson(stage, it, q) {
  stage.innerHTML = `<div class="card lesson"><h3 style="font-size:22px">${rich(q.title)}</h3>${q.intuition ? `<div class="read" style="margin:0 0 14px"><span style="font-size:20px">💡</span><div><b>L’intuition :</b> ${rich(q.intuition)}</div></div>` : ''}${tableHtml(q.table)}<div class="body">${rich(q.body)}</div>
    ${q.read ? `<div class="read"><button id="say" aria-label="Écouter">🔊</button><div><b>À voix haute :</b> « ${esc(q.read)} »</div></div>` : ''}</div>`;
  if ($('#say')) $('#say').onclick = () => speak(q.read, q.readLang);
  dock(`<button class="btn yellow" id="ok">J’ai compris →</button>`);
  $('#ok').onclick = () => next();
}

function playVideo(stage, it, q) {
  const v = C.videos.find(x => x.id === q.video);
  stage.innerHTML = `<div class="card vid"><a class="thumb" href="${ytUrl(v)}" target="_blank" rel="noopener" id="vl">▶<span>${esc(v.lang)} · ${esc(v.author)}</span></a>
    <h3>${esc(v.title)}</h3><div class="before"><b>Avant :</b> ${rich(v.before)}</div>
    <p class="small muted">Ta place est gardée : tu peux quitter l’appli pour la vidéo et revenir ici.</p>
    <details><summary class="link">Pas de réseau ? L'essentiel</summary><p>${rich(v.summary)}</p></details></div>`;
  $('#vl').onclick = () => { (S.videos[v.id] ||= {}).opened = Date.now(); save(); };
  dock(`<button class="btn yellow" id="ok">J’ai regardé (ou lu l’essentiel) →</button><div class="aux"><span></span><button id="skip">Passer la vidéo</button></div>`);
  $('#ok').onclick = () => next(); $('#skip').onclick = () => next();
}

function playPaper(stage, it, q) {
  const s = S.session;
  stage.innerHTML = `<div class="card paper"><div class="badge-help">✎ Sur papier · environ 5 min</div><div class="qtitle">${rich(q.prompt)}</div>
    <div id="sol" ${s.cur.revealed ? '' : 'hidden'}><h3>Correction</h3><ol class="steps">${q.solution.map(x => `<li>${rich(x)}</li>`).join('')}</ol>
    <h3 style="margin-top:14px">Vérifie ta copie</h3><div class="crit">${q.criteria.map((c, k) => `<label><input type="checkbox" data-k="${k}">${rich(c)}</label>`).join('')}</div></div></div>`;
  if (!s.cur.revealed) {
    dock(`<button class="btn yellow" id="rev">J’ai fini sur papier, voir la correction</button>`);
    $('#rev').onclick = () => { s.cur.revealed = true; save(); render(); };
  } else {
    dock(`<div class="btns two" style="margin:0"><button class="btn ghost small" data-r="help">Juste avec la correction</button><button class="btn ghost small" data-r="fail">Raté</button></div><button class="btn yellow" data-r="ok">Juste, sans aide ✓</button>`);
    $$('#dock [data-r]').forEach(b => b.onclick = () => {
      const r = b.dataset.r; record(q, it.id, r !== 'fail', r === 'help', 'paper');
      s.results[r === 'ok' ? 'clean' : r === 'help' ? 'help' : 'fail']++;
      next();
    });
  }
}

function playFlash(stage, it) {
  const f = C.flash.find(x => x.id === it.id); const s = S.session;
  stage.innerHTML = `<div class="card flash"><span class="kind">${esc(f.kind)}</span><h3>${rich(f.title)}</h3><div class="body">${rich(f.body)}</div>
    ${f.check ? `<div style="margin-top:16px"><div class="small muted" style="margin-bottom:8px"><b>Vérifie :</b> ${rich(f.check.prompt)}</div><div class="opts">${f.check.options.map((o, k) => `<button class="opt" data-k="${k}">${rich(o)}</button>`).join('')}</div></div>` : ''}</div>`;
  const finish = () => { S.flashSeen[f.id] = dayKey(); next(); };
  dock(`<button class="btn yellow" id="ok" ${f.check ? 'disabled' : ''}>Suivant →</button>`);
  $('#ok').onclick = finish;
  $$('#stage .opt').forEach(b => b.onclick = () => {
    if (s.cur.solved) return;
    const ok = +b.dataset.k === f.check.answer;
    $$('#stage .opt').forEach(x => { if (+x.dataset.k === f.check.answer) x.classList.add('right'); });
    if (!ok) b.classList.add('wrong');
    s.cur.solved = true; $('#ok').disabled = false; toast(ok ? 'Exact ✓' : 'Retiens la bonne réponse en vert');
  });
}

/* ----- Questions notées ----- */
function parseNum(str) {
  const s = String(str).replace(/\s/g, '').replace(/−/g, '-').replace(/,/g, '.');
  if (!s) return null;
  let m = /^([-+]?\d*\.?\d+)\/([-+]?\d*\.?\d+)$/.exec(s);
  if (m) { const b = parseFloat(m[2]); return b === 0 ? null : parseFloat(m[1]) / b; }
  if (/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return parseFloat(s);
  return null;
}
const near = (a, b, tol = 1e-9) => a != null && Math.abs(a - b) <= tol;
function trapMsg(q, value) {
  if (!q.traps) return null;
  for (const [k, msg] of Object.entries(q.traps)) {
    const kv = k.includes('/') ? k.split('/')[0] / k.split('/')[1] : parseFloat(k);
    if (q.type === 'choice' ? String(value) === k : near(value, kv, 1e-6)) return msg;
  }
  return null;
}

function playQuestion(stage, it, q) {
  const s = S.session; const cur = s.cur; const diag = it.block === 'diag';
  const laterBadge = it.later ? `<div class="badge-help">↺ Variante sans indice : montre que c’est acquis</div>` : '';
  const varBadge = it.back ? `<div class="badge-help">↩ Retour au problème de départ : à toi de le finir</div>`
    : it.detourOf ? `<div class="badge-help">↪ Détour : ${esc(C.meta.skills[q.skill]?.title || '')}</div>`
    : it.variant ? `<div class="badge-help">↻ Variante, même compétence</div>` : '';
  let ui = '';
  if (q.type === 'choice') ui = `<div class="opts">${q.options.map((o, k) => `<button class="opt" data-k="${k}">${rich(o)}</button>`).join('')}</div>`;
  if (q.type === 'number') ui = `<div class="row"><span class="field wide on" data-f="0"></span></div>`;
  if (q.type === 'place') ui = `<div id="place"></div><div class="fact two"><button class="opt" data-mv="-1" aria-label="Reculer d’une graduation">← Reculer</button><button class="opt" data-mv="1" aria-label="Avancer d’une graduation">Avancer →</button></div>`;
  if (q.type === 'terms') ui = `<div class="terms">${q.labels.map((l, k) => `${k ? '<span class="op">+</span>' : ''}<div class="slot"><span class="lbl">${rich(l)}</span><span class="field" data-f="${k}"></span></div>`).join('')}<span class="op">=</span><div class="slot"><span class="lbl">total</span><span class="field" data-f="${q.labels.length}"></span></div></div>`;
  stage.innerHTML = `${laterBadge}${varBadge}${diag ? `<div class="dghead small muted">Point de départ · question ${S.diag.idx + 1}/${C.meta.diagnostic.length} <button class="link small" id="dstop">Arrêter et voir mon résultat</button></div>` : ''}${enHtml(q)}<div class="qtitle">${rich(q.prompt)}</div>${q.type === 'rows' ? tableHtml(q.table, true) : tableHtml(q.table)}${freqHtml(q.freq)}${q.type !== 'place' && q.model ? fModel(q.model) : ''}${ui}<div id="fb"></div>`;
  bindEn();

  // état de la saisie (gardé pour la reprise)
  if (!cur.vals) cur.vals = q.type === 'choice' ? { k: null } : q.type === 'rows' ? { sel: [] } : q.type === 'place' ? { pos: fNum(q.model.marker ?? q.model.min) } : { f: Array((q.labels?.length || 0) + 1).fill(''), on: 0 };
  const paint = () => {
    if (q.type === 'choice') $$('#stage .opt').forEach(b => b.classList.toggle('sel', +b.dataset.k === cur.vals.k));
    if (q.type === 'rows') $$('#stage tbody tr').forEach(r => r.classList.toggle('sel', cur.vals.sel.includes(+r.dataset.i)));
    if (q.type === 'number' || q.type === 'terms') $$('#stage .field').forEach(f => { const k = +f.dataset.f; f.textContent = cur.vals.f[k] || ''; f.classList.toggle('on', k === cur.vals.on && !cur.solved); });
    if (q.type === 'place') fPlaceDraw(q, cur);
    const btn = $('#check'); if (btn) btn.disabled = !complete();
  };
  const complete = () => q.type === 'place' ? true : q.type === 'choice' ? cur.vals.k != null : q.type === 'rows' ? cur.vals.sel.length > 0 : cur.vals.f.slice(0, q.type === 'number' ? 1 : undefined).every(x => x !== '');
  if (q.type === 'choice') $$('#stage .opt').forEach(b => b.onclick = () => { if (cur.solved) return; cur.vals.k = +b.dataset.k; clearMarks(); paint(); });
  if (q.type === 'rows') $$('#stage tbody tr').forEach(r => r.onclick = () => { if (cur.solved) return; const i = +r.dataset.i; const a = cur.vals.sel; a.includes(i) ? a.splice(a.indexOf(i), 1) : a.push(i); clearMarks(); paint(); });
  if (q.type === 'place') $$('#stage [data-mv]').forEach(b => b.onclick = () => { fPlaceMove(q, cur, +b.dataset.mv); clearMarks(); });
  if (q.type === 'number' || q.type === 'terms') $$('#stage .field').forEach(f => f.onclick = () => { if (cur.solved) return; cur.vals.on = +f.dataset.f; paint(); });
  const clearMarks = () => $$('#stage .wrong, #stage .bad, #stage .miss').forEach(e => e.classList.remove('wrong', 'bad', 'miss'));
  const key = k => {
    if (cur.solved) return;
    const f = cur.vals.f; let v = f[cur.vals.on] || '';
    if (k === 'del') v = v.slice(0, -1);
    else if (k === 'next') { cur.vals.on = (cur.vals.on + 1) % f.length; return paint(); }
    else if (k === '-') v = v.startsWith('−') ? v.slice(1) : '−' + v;
    else if (v.length < 9) v += k;
    f[cur.vals.on] = v; clearMarks(); paint(); save();
  };
  window.onkeydown = e => {
    if (view === 'player' && q.type === 'place') {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); fPlaceMove(q, cur, e.key === 'ArrowLeft' ? -1 : 1); clearMarks(); }
      else if (e.key === 'Enter' && document.activeElement?.tagName !== 'BUTTON') $('#check')?.click();
      return;
    }
    if (view !== 'player' || !(q.type === 'number' || q.type === 'terms')) return;
    if (/^[0-9]$/.test(e.key)) key(e.key); else if (e.key === 'Backspace') key('del'); else if (e.key === '-') key('-');
    else if (e.key === '/' || e.key === ',' || e.key === '.') key(e.key === '.' ? ',' : e.key);
    else if (e.key === 'Tab') { e.preventDefault(); key('next'); } else if (e.key === 'Enter') $('#check')?.click();
  };

  const padHtml = () => (q.type === 'number' || q.type === 'terms') ? `<div class="pad">${['7', '8', '9', 'del', '4', '5', '6', '-', '1', '2', '3', '/', ',', '0', 'next'].map(k => `<button data-key="${k}" class="${k === 'del' ? 'k-del' : ''}" aria-label="${k}">${{ del: '⌫', '-': '±', next: '→', ',': ',' }[k] || k}</button>`).join('')}<span></span></div>` : '';
  const bindPad = () => $$('#dock [data-key]').forEach(b => b.onclick = () => key(b.dataset.key));
  function check() {
    let ok = false, val = null;
    if (q.type === 'choice') { val = cur.vals.k; ok = val === q.answer; }
    if (q.type === 'rows') { const a = [...cur.vals.sel].sort((x, y) => x - y); ok = a.length === q.answer.length && a.every((x, k) => x === q.answer[k]); val = a; }
    if (q.type === 'number' && q.exact) { const r = fCheckNumber(q, cur.vals.f[0]); return { ok: !!r.ok, val: r.val ?? null, input: r.input }; }
    if (q.type === 'number') { val = parseNum(cur.vals.f[0]); if (val == null) return { ok: false, val, input: 'Écriture incomplète ou illisible : termine ton nombre.' }; ok = near(val, q.answer, q.tol ?? 1e-9); }
    if (q.type === 'place') { val = cur.vals.pos; ok = near(val, fNum(q.answer), 1e-9); }
    if (q.type === 'terms') {
      const nums = cur.vals.f.map(parseNum); const want = [...q.answers, q.total];
      ok = nums.every((n, k) => near(n, want[k]));
      val = nums[nums.length - 1];
    }
    return { ok, val };
  }
  function markWrong() {
    if (q.type === 'choice') $$('#stage .opt').forEach(b => { if (+b.dataset.k === cur.vals.k) b.classList.add('wrong'); });
    if (q.type === 'rows') $$('#stage tbody tr').forEach(r => { const i = +r.dataset.i; if (cur.vals.sel.includes(i) && !q.answer.includes(i)) r.classList.add('bad'); });
    if (q.type === 'terms') { const want = [...q.answers, q.total]; $$('#stage .field').forEach(f => { const k = +f.dataset.f; f.classList.toggle('bad', !near(parseNum(cur.vals.f[k]), want[k])); }); }
    if (q.type === 'number') $('#stage .field').classList.add('bad');
    if (q.type === 'place') $('#place').classList.add('bad');
  }
  function markRight() {
    if (q.type === 'choice') $$('#stage .opt').forEach(b => { if (+b.dataset.k === q.answer) b.classList.add('right'); });
    if (q.type === 'rows') $$('#stage tbody tr').forEach(r => { if (q.answer.includes(+r.dataset.i)) r.classList.add(cur.vals.sel.includes(+r.dataset.i) ? 'sel' : 'miss'); });
    if (q.type === 'number' || q.type === 'terms') $$('#stage .field').forEach(f => f.classList.add('good'));
    if (q.type === 'place') { $('#place').classList.remove('bad'); $('#place').classList.add('good'); if (cur.vals.pos !== fNum(q.answer)) { cur.vals.pos = fNum(q.answer); fPlaceDraw(q, cur); } }
  }
  const answerText = () => q.answerLabel ? rich(q.answerLabel) : q.exact ? String(q.answer).replace('.', ',') : q.type === 'choice' ? rich(q.options[q.answer]) : q.type === 'rows' ? 'lignes ' + q.answer.join(', ') : q.type === 'terms' ? q.answers.join(' + ') + ' = ' + q.total : String(Math.round(q.answer * 1000) / 1000).replace('.', ',');

  function resolve(ok, help, extra = {}) { // fin de la question
    if (cur.solved) return; cur.solved = true;
    help = help || !!it.back; // après un détour, le problème de départ est réussi « avec aide »
    record(q, it.id, ok, help, diag ? 'diag' : it.block, { ...extra, ...(it.back ? { back: 1 } : {}) });
    s.results[ok ? (help ? 'help' : 'clean') : 'fail']++;
    if (diag) { S.diag.results[it.id] = extra.x === 'block' ? 'bloque' : ok ? 'ok' : 'ko'; S.diag.idx++; }
    // variante sans indice plus tard dans la séance si aide
    if (!diag && !it.back && ok && help && q.skill && s.items.length - s.idx < 40) { // après un détour, la révision sans aide vient le lendemain
      const id = pickVariant(q.skill, [it.id]); if (id) s.items.push({ id, kind: 'q', block: 'erreurs', later: true, variantOf: q.skill });
    }
    save();
  }

  function feedback(state, res) {
    const fb = $('#fb');
    if (state === 'ok') {
      const mood = cur.hint || cur.tries ? 'Juste, avec un coup de pouce' : rnd(['Juste !', 'Exact !', 'Parfait.', 'C’est ça !']);
      fb.innerHTML = `<div class="fb ok"><h4>✓ ${mood}</h4>${cur.hint || cur.tries ? '<div class="small">On te reproposera une variante sans indice plus tard.</div>' : ''}${q.steps && !diag ? `<details style="margin-top:6px"><summary class="small link">Revoir le raisonnement</summary><ol class="steps">${q.steps.map(x => `<li>${rich(x)}</li>`).join('')}</ol></details>` : ''}</div>`;
      dock(`<button class="btn yellow" id="cont">Continuer →</button>`); $('#cont').onclick = () => next();
      if (!cur.hint && !cur.tries && Math.random() < .25) confetti();
      return;
    }
    if (diag) {
      fb.innerHTML = `<div class="fb hint"><h4>Noté</h4><div class="small">${state === 'skip' ? 'Question passée.' : state === 'block' ? 'C’est noté comme un point à travailler.' : 'Pas juste cette fois.'} Réponse : ${answerText()}</div></div>`;
      dock(`<button class="btn yellow" id="cont">Question suivante →</button>`); $('#cont').onclick = () => next();
      return;
    }
    if (state === 'ko') {
      const trap = trapMsg(q, res.val) || (q.exact && typeof fAutoTrap === 'function' ? fAutoTrap(q, res.val) : null);
      const close = q.type === 'number' && !q.exact && res.val != null && Math.abs(res.val - q.answer) < .02 && !trap;
      const dt = !it.back && !it.detourOf && q.skill ? detourSkill(q, res.val) : null;
      if (dt) { cur.detour = { sk: dt.sk, signal: dt.signal, val: res.val }; save(); }
      fb.innerHTML = `<div class="fb ko"><h4>Pas encore</h4><div>${trap ? rich(trap) : close ? 'Presque : donne la valeur exacte (une fraction comme 5/6) ou plus de décimales.' : cur.hint ? 'Relis l’indice et corrige ta réponse.' : 'Modifie ta réponse, ou prends un indice.'}</div>
        ${cur.hint ? pimHint('', `<b>Indice :</b> ${rich(q.hint)}`).replace('class="fb hint pim-hint"', 'class="fb hint pim-hint" style="margin:10px 0 0"') : ''}
        ${dt ? `<div class="detour"><div class="small">${dt.signal ? `Cette réponse ressemble à une confusion sur « <b>${esc(C.meta.skills[dt.sk].title)}</b> ».` : 'Si ça coince, on peut revoir le modèle.'} Détour proposé : la carte, une variante, puis retour ici.</div><button class="btn soft small" id="detour">↪ Faire le détour (≈ 3 min)</button></div>` : ''}</div>`;
      dock(`${padHtml()}<div class="aux"><button id="h">${cur.hint ? '' : `${pimIcon()} Un indice ?`}</button><button id="corr">Voir la correction</button></div><button class="btn" id="check">Valider à nouveau</button>`); bindPad();
      if (!cur.hint) $('#h').onclick = showHint; else $('#h').remove();
      if (dt) $('#detour').onclick = () => takeDetour(dt, res.val);
      $('#corr').onclick = showSteps; $('#check').onclick = onCheck; paint();
      return;
    }
  }
  function takeDetour(dt, val) {
    if (cur.solved) return;
    const tr = Object.keys(q.trapSkill || {}).find(k => trapKeyMatches(q, k, val));
    resolve(false, false, { dt: dt.sk, ...(tr != null ? { tr } : {}) });
    insertDetour(s, it, dt.sk); save(); next();
  }
  function showHint() {
    cur.hint = true; save();
    $('#fb').innerHTML = pimHint('Indice de Pim', rich(q.hint));
    baseDock(); paint();
  }
  function showSteps() {
    cur.steps = Math.max(cur.steps, 1); save();
    const st = q.steps || [];
    const draw = () => {
      $('#fb').innerHTML = `<div class="fb hint"><h4>Correction en étapes</h4><ol class="steps">${st.slice(0, cur.steps).map(x => `<li>${rich(x)}</li>`).join('')}</ol></div>`;
      if (cur.steps < st.length) { dock(`<button class="btn soft" id="more">Étape suivante (${cur.steps}/${st.length})</button>`); $('#more').onclick = () => { cur.steps++; save(); draw(); }; }
      else {
        resolve(false, true); markRight();
        const v = q.skill ? variantOrCard(q.skill, [it.id]) : null;
        dock(`${v ? `<button class="btn yellow" id="var">${v.replace ? 'Revoir la carte de la leçon →' : 'Une variante pour vérifier →'}</button>` : ''}<button class="btn ${v ? 'ghost' : 'yellow'}" id="cont">Continuer</button>`);
        if (v) $('#var').onclick = () => { s.items.splice(s.idx + 1, 0, { ...v, block: ['parcours', 'bases', 'fond'].includes(it.block) ? it.block : 'erreurs', variant: !v.replace }); next(); };
        $('#cont').onclick = () => next();
      }
    };
    draw();
  }
  function onCheck() {
    if (cur.solved || !complete()) return;
    const res = check();
    if (res.input) { // saisie à corriger : ce n'est pas une erreur de compétence
      $('#fb').innerHTML = `<div class="fb hint"><h4>À corriger avant de valider</h4>${rich(res.input)}</div>`; return;
    }
    if (res.ok) { markRight(); resolve(true, cur.hint || cur.tries > 0); feedback('ok', res); return; }
    cur.tries++; save(); markWrong();
    if (diag) { resolve(false, false); markRight(); feedback('ko-diag', res); return; }
    feedback('ko', res);
  }
  function baseDock() {
    const numeric = q.type === 'number' || q.type === 'terms';
    const aux = diag ? `<div class="aux"><button id="block">Je bloque</button><button id="skip">Passer</button></div>`
      : `<div class="aux"><button id="block">${cur.hint || it.later ? '' : `${pimIcon()} Je bloque`}</button><button id="cards">Carte de secours</button></div>`;
    dock(`${padHtml()}${aux}<button class="btn" id="check" disabled>Valider</button>`);
    bindPad();
    $('#check').onclick = onCheck;
    if (diag) {
      $('#block').onclick = () => { if (cur.solved) return; resolve(false, false, { x: 'block' }); save(); markRight(); feedback('block'); };
      $('#skip').onclick = () => { if (cur.solved) return; cur.solved = true; record(q, it.id, false, false, 'diag', { x: 'pass' }); S.diag.results[it.id] = 'passe'; S.diag.idx++; save(); feedback('skip'); };
    } else {
      if (cur.hint || it.later) $('#block').textContent = ''; else $('#block').onclick = showHint;
      $('#cards').onclick = () => openCard(q.skill);
    }
  }
  if ($('#dstop')) $('#dstop').onclick = () => { if (S.session !== s) return; s.idx = s.items.length; s.cur = null; save(); finishSession(); };
  if (cur.solved) { // reprise après fermeture sur une question terminée
    markRight(); dock(`<button class="btn yellow" id="cont">Continuer →</button>`); $('#cont').onclick = () => next(); paint(); return;
  }
  baseDock();
  if (cur.hint) $('#fb').innerHTML = pimHint('Indice de Pim', rich(q.hint));
  if (cur.steps) showSteps();
  paint();
}

function openCard(skill) {
  const m = C.meta.skills[skill] || {}; const L = m.lesson && C.q[m.lesson];
  const fb = $('#fb');
  if (L) fb.innerHTML = `<div class="fb hint"><h4>📖 ${rich(L.title)}</h4>${L.intuition ? `<p><b>L’intuition :</b> ${rich(L.intuition)}</p>` : ''}<div>${rich(L.body)}</div></div>`;
  else { const c = C.cards.find(x => x.id === m.card) || C.cards[0]; fb.innerHTML = `<div class="fb hint"><h4>${esc(c.icon)} ${esc(c.title)}</h4><div>${rich(c.body)}</div></div>`; }
  fb.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/* ---------------- Fin de séance ---------------- */
function finishSession() {
  const s = S.session; if (!s) return go('home');
  const wasFirst = s.mode === 'first'; const wasDiag = s.mode === 'diag';
  if (s.mode.startsWith('lesson:')) S.fond.done[s.mode.slice(7)] = { at: clock(), results: s.results };
  logDay('sessions');
  if (wasFirst || wasDiag || s.mode.startsWith('lesson:')) S.firstDone = true;
  if (wasDiag) diagFinish();
  S.lastSession = { mode: s.mode, results: s.results, n: s.items.length, at: Date.now() };
  S.session = null;
  if (S.parked) { S.session = S.parked; S.parked = null; } // la séance du jour mise de côté redevient la séance en cours
  save();
  go('end');
}
function viewEnd(app) {
  const L = S.lastSession || { results: { clean: 0, help: 0, fail: 0 }, mode: 'daily' };
  const r = L.results; const st = streak();
  let extra = '';
  const lessonEnd = L.mode.startsWith('lesson:') && F?.lessons[L.mode.slice(7)];
  if (lessonEnd) extra = fondEndExtra(L.mode.slice(7));
  else if (L.mode === 'first') extra = `<div class="card" style="text-align:left"><h3>En 3 minutes, tu sais :</h3><p>• lire $x_i$ comme « la valeur de la case $i$ »<br>• sélectionner les lignes de $@sum{i=1}{3}$<br>• développer une somme et calculer $@bar{x}$</p>
      <h3 style="margin-top:12px">La suite, à ton rythme</h3><div class="seg" id="durs">${[5, 15, 30].map(d => `<button data-d="${d}" class="${S.settings.duration === d ? 'on' : ''}">${d} min</button>`).join('')}</div>
      <div class="btns"><button class="btn yellow" id="dgo">Diagnostic express (facultatif, ~4 min)</button><button class="btn ghost" id="cont">Continuer le parcours</button></div></div>`;
  else if (L.mode === 'diag') extra = diagEndHtml();
  app.innerHTML = `<div class="end">${mascot('happy')}<h1>${lessonEnd ? 'Activité terminée' : L.mode === 'first' ? 'Premier déclic !' : L.mode === 'diag' ? 'Ton point de départ' : 'Séance bouclée'}</h1>
    <p class="muted">🔥 ${st} jour${st > 1 ? 's' : ''} d’affilée${st ? '' : ' (ça démarre demain)'}</p>
    ${(() => { const x = xpInfo(), g = xpOf(r) + (lessonEnd ? 20 : 0); return g ? `<div class="xpgain"><span class="xp-plus">+${g} XP</span><span class="lvl-badge">${x.lvl}</span><div><b>Niveau ${x.lvl}</b><div class="xpbar"><i style="width:${Math.round(x.into / XP_STEP * 100)}%"></i></div></div></div>` : ''; })()}
    ${L.mode === 'diag' ? '' : `<div class="stats"><div><b>${r.clean}</b><span>sans aide</span></div><div><b>${r.help}</b><span>avec aide</span></div><div><b>${r.fail}</b><span>à revoir</span></div></div>`}
    ${extra}
    <div class="btns"><button class="btn ${L.mode === 'first' ? 'ghost' : 'yellow'}" id="home">Retour à l’accueil</button></div></div>`;
  confetti();
  $('#home').onclick = () => go('home');
  $$('#durs button').forEach(b => b.onclick = () => { S.settings.duration = +b.dataset.d; save(); render(); });
  if ($('#dgo')) $('#dgo').onclick = () => startSession('diag');
  if ($('#cont')) $('#cont').onclick = () => startSession('daily');
  if (lessonEnd) fondBindEnd();
  if (L.mode === 'diag') diagBindEnd();
}

/* ---------------- Parcours ---------------- */
function viewPath(app) {
  const prog = C.programme || [];
  const byCourse = {};
  prog.forEach(ch => (byCourse[ch.matiere] ||= []).push(ch));
  const statut = { confirme: ['ok', 'confirmé'], a_confirmer: ['blue', 'à confirmer'], exclu: ['line', 'exclu'] };
  const nodes = (p, from, to) => p.steps.slice(from, to).map((id, j) => { const k = from + j; const q = C.q[id]; if (!q) return ''; const pos = pathPos(p.id);
    const kind = { lesson: 'Leçon', video: 'Vidéo', paper: 'Papier' }[q.type] || 'Exercice';
    return `<div class="node ${k < pos ? 'done' : k === pos ? 'here' : ''}"><span class="ball">${k < pos ? '✓' : k + 1}</span><div><div class="nt">${rich(q.title || q.prompt).replace(/<br>.*/, '').replace(/<\/?p>/g, ' ')}</div><div class="nk">${kind}</div></div><span></span></div>`; }).join('');
  const card = p => {
    const fl = fondLinks(p);
    const pos = pathPos(p.id);
    const head = `<div class="row spread"><h3>${esc(p.title)}</h3><span class="chip">${Math.min(pos, p.steps.length)}/${p.steps.length}</span></div><div class="small muted" style="margin-bottom:8px">${esc(p.course || '')}</div>`;
    if (!p.chapters) return `<div class="card">${head}${fl}${nodes(p, 0, p.steps.length)}</div>`;
    return `<div class="card">${head}${fl}${p.chapters.map(ch => { const end = ch.to + 1, done = Math.max(0, Math.min(pos, end) - ch.from), n = end - ch.from;
      return `<details class="helpcard" ${pos >= ch.from && pos < end ? 'open' : ''}><summary><span class="ic">${done >= n ? '✓' : Math.round(done / n * 100) + '%'}</span>${esc(ch.title)}</summary>${nodes(p, ch.from, end)}</details>`; }).join('')}</div>`;
  };
  const order = [...C.meta.paths].sort((a, b) => (b.id === 'bases') - (a.id === 'bases'));
  app.innerHTML = `<h1>Parcours</h1><p class="muted">Fil principal : les bases et l’intuition, en petites marches. Les parcours d’examen viennent en plus.</p>
    ${fondPathCard()}
    <div class="cols">${order.map(card).join('')}</div>
    <h2>Programme jusqu’aux finals</h2>
    ${prog.length ? '<div class="cols">' + Object.entries(byCourse).map(([m, chs]) => `<div class="card"><h3>${esc(m)}</h3>${chs.map(ch => `<div class="skill"><div><b>${esc(ch.titre_fr)}</b><div class="meta small muted">${esc(ch.titre_en || '')}${ch.examen ? ' · examen ' + esc(ch.examen) : ''}</div></div><div style="text-align:right"><span class="chip ${statut[ch.statut]?.[0] || 'line'}">${statut[ch.statut]?.[1] || '?'}</span><div class="small muted" style="margin-top:4px">${ch.pret ? 'jouable' : 'à préparer'}</div></div></div>${typeof fondBridgeChips === 'function' ? fondBridgeChips(ch.id) : ''}`).join('')}</div>`).join('') + '</div>'
      : `<div class="card"><p>La carte complète (Foundations, Linear Algebra, Statistics) est en préparation à partir de tes supports. Les chapitres apparaîtront ici avec l’état « à préparer » tant que leurs exercices ne sont pas prêts.</p></div>`}`;
  fondBind();
}

/* ---------------- Progrès ---------------- */
function viewProgress(app) {
  const groups = {};
  for (const [sk, m] of Object.entries(C.meta.skills)) (groups[m.area] ||= []).push(sk);
  const days = Object.values(S.days); const min = Math.round(days.reduce((a, d) => a + (d.sec || 0), 0) / 60);
  app.innerHTML = `<h1>Progrès</h1><p class="muted">« Réussi sans aide » = deux exercices différents réussis sans aide, dont un un autre jour (date de l’appareil, au moins 12 h d’écart). Le diagnostic, les questions passées et les manipulations ne valident rien.</p>
    <div class="stats"><div><b>${streak()}</b><span>jours d’affilée</span></div><div><b>${min}</b><span>minutes au total</span></div><div><b>${Object.keys(C.meta.skills).filter(s => skillInfo(s).state === 'mastered').length}</b><span>acquises</span></div></div>
    <div class="cols">${Object.entries(groups).map(([a, sks]) => `<div class="card"><h3>${esc(C.meta.areas[a])}</h3>${sks.map(sk => { const inf = skillInfo(sk);
      return `<div class="skill"><div><b>${esc(C.meta.skills[sk].title)}</b>${evidenceLine(sk)}${inf.fails >= 3 ? `<div><button class="link small" data-help="${sk}">Préparer une demande d’aide</button></div>` : ''}</div><div class="row"><span class="chip ${STATE_CHIP[inf.state]}">${STATE_LABEL[inf.state]}</span>${inf.state !== 'new' ? `<button class="chip line" data-train="${sk}">▶</button>` : ''}</div></div>`; }).join('')}</div>`).join('')}</div>`;
  $$('[data-train]').forEach(b => b.onclick = () => startSession('skill:' + b.dataset.train));
  $$('[data-help]').forEach(b => b.onclick = () => helpRequest(b.dataset.help));
}
function helpRequest(sk) {
  const fails = S.attempts.filter(a => a.s === sk && !a.ok).slice(-3).map(a => C.q[a.q]);
  const ex = fails[fails.length - 1];
  const plain = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\$/g, '').replace(/@sum\{([^}]*)\}\{([^}]*)\}/g, 'Σ($1→$2) ').replace(/@frac\{([^}]*)\}\{([^}]*)\}/g, '($1)/($2)').replace(/@bar\{([^}]*)\}/g, '$1̄').replace(/@(\w+)/g, '$1');
  const txt = `Je bloque sur : ${C.meta.skills[sk].title}.\nJ'ai raté ce type de question ${skillInfo(sk).fails} fois.\nExemple de question : ${plain(ex?.prompt)}\nCe que je n'arrive pas à faire : (complète ici)\nPeux-tu m'expliquer avec un exemple très concret, puis me donner une question pour vérifier ?`;
  navigator.clipboard?.writeText(txt).then(() => toast('Demande copiée : colle-la à Claude ou montre-la au prof'), () => prompt('Copie ce texte :', txt));
}

/* ---------------- Plus ---------------- */
function visuCard(x) {
  return `<details class="card helpcard visu"><summary><span class="ic">🎨</span><div><b>${esc(x.title)}</b><div class="meta small muted">${esc(x.topic)} · ${esc(x.author)} · ${esc(x.lang)}</div></div></summary>
    <div class="body"><p>${esc(x.why)}</p><p><b>À essayer :</b> ${esc(x.try)}</p><a class="btn soft small" href="${esc(x.url)}" target="_blank" rel="noopener">Ouvrir ↗</a></div></details>`;
}

function viewMore(app) {
  app.innerHTML = `<h1>Plus</h1>
    <h2>Cartes de secours</h2>
    <div class="list">${C.cards.map(c => `<details class="card helpcard"><summary><span class="ic">${esc(c.icon)}</span>${esc(c.title)}</summary><div class="body">${rich(c.body)}</div></details>`).join('')}</div>
    <h2>Diagnostic</h2>
    <button class="li" id="diag"><div><b>${S.diag.done ? 'Refaire le diagnostic' : S.diag.idx ? 'Reprendre le diagnostic' : 'Faire le diagnostic'}</b><div class="meta">${C.meta.diagnostic.length} questions, facultatif, interrompable</div></div><span class="chip">${S.diag.done ? 'fait' : S.diag.idx + '/' + C.meta.diagnostic.length}</span></button>
    <h2>🎨 Dessins et animations pour comprendre</h2>
    <p class="muted small">À ouvrir avec Internet. Chaque fiche dit quoi essayer.</p>
    <div class="list">${(C.visuels || []).map(visuCard).join('')}</div>
    <h2>Toutes les vidéos</h2>
    <div class="list">${C.videos.map(v => `<a class="li" href="${ytUrl(v)}" target="_blank" rel="noopener" style="color:inherit;text-decoration:none"><div><b>${esc(v.topic)}</b><div class="meta">${esc(v.author)} · ${esc(v.lang)}</div></div><span class="chip ${S.videos[v.id]?.done ? 'ok' : 'line'}">${S.videos[v.id]?.done ? '✓' : '▶'}</span></a>`).join('')}</div>
    <h2 id="exams">Mes dates d’examen</h2>
    <div class="card"><p class="small muted">Gardées sur cet appareil seulement. Une ligne par examen : <code>2027-01-15 Examen de stats</code></p>
      <textarea id="extxt">${S.settings.exams.map(e => e.date + ' ' + e.label).join('\n')}</textarea>
      <div class="btns"><button class="btn soft small" id="exsave">Enregistrer les dates</button></div></div>
    <h2>Sauvegarde</h2>
    <div class="card"><p class="small muted">Ta progression reste sur cet appareil. Exporte-la avant de changer d’adresse ou de téléphone.${S.lastExport ? ' Dernier export : ' + new Date(S.lastExport).toLocaleDateString('fr-FR') + '.' : ''}</p>
      <div class="btns two"><button class="btn soft small" id="exp">Exporter</button><button class="btn soft small" id="imp">Importer</button></div>
      <input type="file" id="file" accept="application/json,.json" hidden>
      <details style="margin-top:10px"><summary class="link small">Copier / coller le code à la place</summary><div class="btns"><button class="btn ghost small" id="copy">Copier ma progression</button></div><textarea id="paste" placeholder="Colle ici un code de sauvegarde"></textarea><div class="btns"><button class="btn ghost small" id="pasteok">Importer ce code</button></div></details></div>
    <h2>À propos</h2>
    <div class="card small"><p>Déclic Maths v${APP_VERSION} · contenu v${C.meta.contentVersion}. Exercices et corrigés originaux écrits pour l’appli. Vidéos : liens externes vers leurs auteurs.</p><p><span class="offline ${swInfo.ready ? 'ready' : ''}"><span class="dot"></span>${offlineText()}</span></p></div>`;
  $('#diag').onclick = () => startSession('diag');
  $('#exp').onclick = exportData; $('#copy').onclick = () => { navigator.clipboard?.writeText(exportString()).then(() => toast('Code copié'), () => toast('Copie impossible')); S.lastExport = Date.now(); save(); };
  $('#imp').onclick = () => $('#file').click();
  $('#file').onchange = e => { const f = e.target.files[0]; if (!f) return; f.text().then(importString); };
  $('#pasteok').onclick = () => importString($('#paste').value);
  $('#exsave').onclick = () => {
    const lines = $('#extxt').value.split('\n').map(l => l.trim()).filter(Boolean);
    const ex = []; let bad = 0;
    for (const l of lines) { const m = /^(\d{4}-\d{2}-\d{2})\s+(.+)$/.exec(l); if (m && !isNaN(new Date(m[1] + 'T12:00'))) ex.push({ date: m[1], label: m[2].slice(0, 40) }); else bad++; }
    S.settings.exams = ex; save(); toast(bad ? `${ex.length} date(s) gardée(s), ${bad} ligne(s) illisible(s)` : 'Dates enregistrées ✓');
  };
}
const exportString = () => JSON.stringify({ app: 'declic-maths', exported: new Date().toISOString(), data: S });
function exportData() {
  const blob = new Blob([exportString()], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `declic-maths-sauvegarde-${dayKey()}.json`;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  S.lastExport = Date.now(); save(); toast('Sauvegarde exportée');
}
/* Import : rien n'est remplacé tant que la sauvegarde n'est pas lisible et compatible. Copie de l'ancienne progression gardée. */
function checkImport(str) {
  let o; try { o = JSON.parse(str); } catch (e) { return { err: 'Ce texte n’est pas une sauvegarde Déclic Maths (JSON illisible). Ta progression n’a pas changé.' }; }
  if (!o || o.app !== 'declic-maths' || !o.data) return { err: 'Ce fichier n’est pas une sauvegarde Déclic Maths. Ta progression n’a pas changé.' };
  if (!validSave(o.data)) return { err: 'Sauvegarde incomplète ou abîmée (version ou tentatives manquantes). Ta progression n’a pas changé.' };
  if (o.data.v > DATA_VERSION) return { err: `Sauvegarde faite avec une version plus récente de l’appli (données v${o.data.v}, appli v${DATA_VERSION}) : mets l’appli à jour. Ta progression n’a pas changé.` };
  return { data: migrate(JSON.parse(JSON.stringify(o.data))) };
}
function importString(str) {
  const r = checkImport(str);
  if (r.err) { toast(r.err); return false; }
  if (!confirm('Remplacer la progression de cet appareil par cette sauvegarde ?')) return false;
  try { localStorage.setItem(STORE_KEY + '-avant-import', JSON.stringify(S)); } catch (e) {}
  S = r.data; save(); toast('Progression importée ✓'); go('home'); return true;
}

/* ---------------- Hors ligne (service worker) ---------------- */
function setupSW() {
  if (!swInfo.supported || location.protocol === 'file:') return;
  navigator.serviceWorker.register('sw.js').then(reg => {
    const ask = () => navigator.serviceWorker.ready.then(r => r.active && r.active.postMessage({ type: 'status' }));
    ask();
    if (reg.waiting && navigator.serviceWorker.controller) { swInfo.waiting = reg.waiting; render(); }
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w && w.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) { swInfo.waiting = w; if (view !== 'player') render(); }
        if (w.state === 'activated') ask();
      });
    });
    setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('message', e => {
    if (e.data?.type === 'status') {
      swInfo.cached = e.data.cached; swInfo.total = e.data.total;
      const was = swInfo.ready; swInfo.ready = e.data.cached === e.data.total && e.data.total > 0;
      const o = $('#offl'); if (o) { o.className = 'offline' + (swInfo.ready ? ' ready' : ''); o.innerHTML = `<span class="dot"></span>${offlineText()}`; }
      if (!swInfo.ready) setTimeout(() => navigator.serviceWorker.controller?.postMessage({ type: 'status' }), 1500);
      else if (!was) save();
    }
  });
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading) return; reloading = true; location.reload(); });
}
function applyUpdate() { save(); swInfo.waiting?.postMessage({ type: 'skipWaiting' }); }

/* ---------------- Démarrage ---------------- */
async function boot() {
  const get = f => fetch(f, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
  try {
    const [meta, q, cards, flash, videos] = await Promise.all(['content/meta.json', 'content/questions.json', 'content/cartes.json', 'content/flash.json', 'content/videos.json'].map(get));
    C = { meta, q, cards, flash, videos, programme: await get('content/programme.json').catch(() => []), visuels: await get('content/visuels.json').catch(() => []) };
    const bases = await get('content/bases.json').catch(() => null);
    if (bases && Array.isArray(bases.paths)) {
      Object.assign(C.q, bases.questions || {}); Object.assign(meta.skills, bases.skills || {}); Object.assign(meta.areas, bases.areas || {});
      C.flash.push(...(bases.flash || [])); meta.paths.push(...bases.paths);
    }
    const fond = await get('content/fondations.json').catch(() => null);
    if (fond && Array.isArray(fond.modules)) fondRegister(fond);
    if (F) diagRegister(await get('content/diagnostic.json').catch(() => null));
  } catch (e) {
    $('#app').innerHTML = `<div class="card"><h3>Contenu introuvable</h3><p>Ouvre l’appli une première fois avec Internet pour la mettre en cache.</p></div>`; return;
  }
  S = load();
  $$('#tabs button').forEach(b => b.onclick = () => go(b.dataset.tab));
  document.addEventListener('visibilitychange', () => { if (document.hidden && S) save(); });
  window.addEventListener('pagehide', () => S && save());
  go('home');
  setupSW();
}
boot();

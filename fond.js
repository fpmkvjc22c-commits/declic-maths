'use strict';
/* Déclic Maths — fondations interactives : modèles manipulables, étapes typées, nombres exacts.
   Le contenu vit dans content/fondations.json. Ce fichier ne touche pas au DOM au chargement :
   scripts/check-fondations.mjs le charge dans Node pour rejouer les manipulations. */

let F = null; // { modules, lessons: {id: leçon}, order: [ids], start }
const F_ROLE = { objectif: 'Objectif', comprendre: 'Comprendre', predire: 'Prédire', manipuler: 'Manipuler', relier: 'Relier',
  ecrire: 'Écrire', pratiquer: 'S’entraîner', transferer: 'Transférer', reviser: 'Réviser' };
const F_GRADED = ['choice', 'number', 'rows', 'place'];

/* ---------- Nombres exacts ---------- */
const fGcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
function fRat(n, d = 1) { if (d < 0) { n = -n; d = -d; } const g = fGcd(n, d); return { n: n / g, d: d / g }; }
/* Lit « −3 », « 0,25 », « 0.25 », « 2/4 ». Renvoie { n, d, form, reduced } ou { err: 'vide' | 'incomplet' | 'zero' | 'format' }. */
function fParse(str) {
  const s = String(str ?? '').replace(/\s/g, '').replace(/[−–]/g, '-').replace(/,/g, '.');
  if (!s) return { err: 'vide' };
  let m = /^([-+]?\d+)\/([-+]?\d+)$/.exec(s);
  if (m) { const n = +m[1], d = +m[2]; if (d === 0) return { err: 'zero' }; return { ...fRat(n, d), form: 'frac', reduced: fGcd(n, d) === 1 && d > 0 }; }
  m = /^([-+]?)(\d*)\.?(\d*)$/.exec(s);
  if (m && (m[2] || m[3])) { const k = m[3].length; const r = fRat(+(m[1] + (m[2] || '0') + m[3]), 10 ** k); return { ...r, form: k ? 'dec' : 'int', reduced: true }; }
  if (/^[-+]?[\d.]*\/?$|^\/\d+$|^[-+]?\d*\.?\d*\/[-+]?$/.test(s)) return { err: 'incomplet' };
  return { err: 'format' };
}
const fVal = r => r.n / r.d;
const fEqR = (a, b) => a.n * b.d === b.n * a.d;
const fStr = r => r.d === 1 ? String(r.n) : `${r.n}/${r.d}`;
/* Vérifie une saisie pour une question à réponse exacte. Une saisie illisible ou une bonne valeur sous une forme
   non demandée renvoie { input: message } : ce n'est pas compté comme une erreur de compétence. */
function fCheckNumber(q, str) {
  const r = fParse(str);
  if (r.err) return { input: { vide: 'Écris une réponse.', incomplet: 'Écriture incomplète : termine ton nombre (par exemple 3/4 ou 0,75).', zero: 'Division par zéro : un dénominateur ne peut pas valoir 0.', format: 'Je n’arrive pas à lire ce nombre. Utilise les chiffres, la virgule, − et /.' }[r.err] };
  const want = fParse(q.answer);
  const val = fVal(r);
  if (fEqR(r, want)) {
    if (q.accept === 'irreducible' && !(r.form === 'int' || (r.form === 'frac' && r.reduced) || (r.form === 'dec' && r.d === 1)))
      return { input: 'C’est la bonne valeur, mais la consigne demande la fraction irréductible : simplifie-la.', val };
    if (q.accept === 'fraction' && r.form === 'dec') return { input: 'Bonne valeur : écris-la sous forme de fraction.', val };
    return { ok: true, val };
  }
  if (r.form === 'dec' && want.d !== 1 && Math.abs(val - fVal(want)) < 0.01) return { input: 'Presque : c’est une valeur approchée. Donne la valeur exacte, en fraction.', val };
  return { ok: false, val };
}

/* ---------- Petites expressions du contenu (actions, buts, textes) ---------- */
const fFnCache = {};
function fx(expr, st) {
  const f = fFnCache[expr] ||= new Function('s', `with (s) { return (${expr}); }`);
  return f(st);
}
const fTpl = (tpl, st) => String(tpl || '').replace(/\[\[(.+?)\]\]/g, (_, e) => fx(e, st));
function fSide(x, u) { const t = []; if (x) t.push(x === 1 ? 'x' : `${x}x`); if (u) t.push(String(u)); return t.join(' + ') || '0'; }
function fDerive(m) { // champs calculés à partir de l'état d'un modèle
  if (m.kind === 'balance') { m.bal = m.lx * m.x + m.lu === m.rx * m.x + m.ru; m.eq = `${fSide(m.lx, m.lu)} ${m.bal ? '=' : '≠'} ${fSide(m.rx, m.ru)}`; }
  return m;
}
/* Applique une action { do: {champ: expression}, guard, refuse } à une copie de l'état. Renvoie { st } ou { refuse }. */
function fApply(st, a) {
  if (a.guard && !fx(a.guard, st)) return { refuse: a.refuse || 'Ce geste n’est pas possible ici.' };
  const next = JSON.parse(JSON.stringify(st));
  for (const [k, e] of Object.entries(a.do || {})) next[k] = typeof e === 'string' ? fx(e, st) : e;
  return { st: fDerive(next) };
}
const fNum = v => typeof v === 'string' ? fVal(fParse(v)) : v;

/* ---------- Rendu des modèles (SVG) ---------- */
const fEsc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function fModel(m, opt = {}) {
  if (!m) return '';
  if (m.kind === 'table') return typeof tableHtml === 'function' ? tableHtml(m) : '';
  const r = { fracbar: fFracbar, balance: fBalance, numline: fNumline }[m.kind];
  return r ? `<div class="fmodel">${r(fDerive(JSON.parse(JSON.stringify(m))), opt)}</div>` : '';
}
function fFracbar(m) {
  const W = 300, X = 10, H = 34; const bars = [];
  if (m.ref) bars.push({ ...m.ref, ref: true });
  bars.push({ parts: m.parts, colored: m.colored, label: m.label });
  const out = bars.map((b, j) => {
    const y = 8 + j * 64; const w = W / b.parts;
    const cells = Array.from({ length: b.parts }, (_, k) => `<rect class="fb-cell ${k < b.colored ? 'on' : ''} ${b.ref ? 'ref' : ''}" x="${X + k * w}" y="${y}" width="${w}" height="${H}"/>`).join('');
    return `${cells}<rect class="fb-frame" x="${X}" y="${y}" width="${W}" height="${H}"/>
      <text class="fb-lab" x="${X}" y="${y + H + 18}">${b.label ? fEsc(b.label) + ' : ' : ''}${b.colored} sur ${b.parts}</text>`;
  }).join('');
  const lab = bars.map(b => `${b.label ? b.label + ', ' : ''}barre coupée en ${b.parts} parts égales, ${b.colored} colorées`).join(' ; ');
  return `<svg viewBox="0 0 320 ${bars.length * 64 + 4}" role="img" aria-label="${fEsc(lab)}">${out}</svg>`;
}
function fNumline(m, opt = {}) {
  const min = fNum(m.min), max = fNum(m.max), den = m.den || 1; const X0 = 22, W = 276, Y = 58;
  const x = v => X0 + (v - min) / (max - min) * W;
  const ticks = []; for (let k = Math.round(min * den); k <= Math.round(max * den); k++) ticks.push(k);
  const tk = ticks.map(k => { const v = k / den, big = k % den === 0;
    return `<line class="nl-tick ${big ? 'big' : ''}" x1="${x(v)}" x2="${x(v)}" y1="${Y - (big ? 9 : 6)}" y2="${Y + (big ? 9 : 6)}"/>${big ? `<text class="nl-lab" x="${x(v)}" y="${Y + 26}">${v < 0 ? '−' + -v : v}</text>` : ''}${opt.place ? `<rect class="nl-hit" data-v="${k}" x="${x(v) - W / ticks.length / 2}" y="${Y - 30}" width="${W / ticks.length}" height="60"/>` : ''}`; }).join('');
  const seen = {};
  const pts = (m.points || []).map(p => { const v = fNum(p.v); const n = seen[v.toFixed(6)] = (seen[v.toFixed(6)] || 0) + 1;
    return `<circle class="nl-pt" cx="${x(v)}" cy="${Y}" r="6"/><text class="nl-pl" x="${x(v)}" y="${Y - 16 - (n - 1) * 17}">${fEsc(p.label || '')}</text>`; }).join('');
  const mk = opt.marker != null ? `<g class="nl-mk"><path d="M${x(opt.marker)} ${Y - 4} l-8 -14 h16 z"/><text class="nl-pl" x="${x(opt.marker)}" y="${Y - 24}">?</text></g>` : '';
  const lab = `Droite graduée de ${min} à ${max}${den > 1 ? `, une graduation = 1/${den}` : ''}${(m.points || []).map(p => `, point ${p.label}`).join('')}${opt.marker != null ? `, repère sur la graduation ${Math.round((opt.marker - min) * den)} après ${min}` : ''}`;
  return `<svg viewBox="0 0 320 96" role="img" aria-label="${fEsc(lab)}"><line class="nl-axis" x1="${X0 - 8}" x2="${X0 + W + 8}" y1="${Y}" y2="${Y}"/>${tk}${pts}${mk}</svg>`;
}
function fBalance(m) {
  const wl = m.lx * m.x + m.lu, wr = m.rx * m.x + m.ru;
  const ang = Math.max(-8, Math.min(8, (wr - wl) * 1.2));
  const pan = (cx, nx, nu) => {
    const items = []; let k = 0;
    for (let j = 0; j < nx; j++, k++) items.push({ box: true, k });
    for (let j = 0; j < nu; j++, k++) items.push({ k });
    return items.map(({ box, k }) => { const col = k % 5, row = Math.floor(k / 5); const px = cx - 52 + col * 22, py = 62 - row * 22;
      return box ? `<g class="bl-box"><rect x="${px}" y="${py}" width="20" height="20" rx="4"/><text x="${px + 10}" y="${py + 15}">x</text></g>` : `<circle class="bl-unit" cx="${px + 10}" cy="${py + 10}" r="7"/>`; }).join('');
  };
  const lab = `Balance ${m.bal ? 'équilibrée' : 'qui penche'} : à gauche ${m.lx} boîte(s) et ${m.lu} unité(s), à droite ${m.rx} boîte(s) et ${m.ru} unité(s)`;
  return `<svg viewBox="0 0 320 150" role="img" aria-label="${fEsc(lab)}">
    <path class="bl-foot" d="M160 92 l-16 40 h32 z"/>
    <g class="bl-beam" style="transform: rotate(${ang}deg)">
      <rect class="bl-bar" x="20" y="86" width="280" height="6" rx="3"/>${pan(84, m.lx, m.lu)}${pan(244, m.rx, m.ru)}</g>
    <text class="bl-sign" x="160" y="146">${m.bal ? '=' : '≠'}</text></svg>`;
}

/* ---------- Chargement du contenu ---------- */
function fondRegister(data) {
  F = { modules: data.modules, lessons: {}, order: [], start: data.start, skills: data.skills };
  for (const mod of data.modules) {
    C.meta.areas['f-' + mod.id] = 'Fondations · ' + mod.title;
    for (const L of mod.lessons) {
      L.module = mod.id; F.lessons[L.id] = L; F.order.push(L.id);
      C.q[`f.${L.id}.carte`] = { type: 'lesson', skill: L.skills[0], title: L.title, intuition: L.card.intuition, body: L.card.body };
      const reg = (x, id, guided) => { const q = { ...x, guided, lesson: L.id };
        if (q.type === 'number' || q.type === 'place') q.exact = true;
        C.q[id] = q; };
      L.steps.forEach(st => { if (F_GRADED.includes(st.type)) reg(st, `f.${L.id}.${st.id}`, true); });
      reg({ ...L.transfer, role: 'transferer' }, `f.${L.id}.t`, false);
      L.reserve.forEach((x, k) => reg({ ...x, role: 'reviser' }, `f.${L.id}.r${k + 1}`, false));
    }
  }
  for (const [sk, m] of Object.entries(data.skills)) {
    const L = F.lessons[m.lesson];
    C.meta.skills[sk] = { title: m.title, area: 'f-' + L.module, lesson: `f.${L.id}.carte` };
  }
}
function fondItems(lid) {
  const L = F.lessons[lid];
  const items = [{ id: `${lid}#intro`, kind: 'fstep', block: 'fond', role: 'objectif' }];
  L.steps.forEach(st => items.push(F_GRADED.includes(st.type)
    ? { id: `f.${lid}.${st.id}`, kind: 'q', block: 'fond', role: st.role }
    : { id: `${lid}#${st.id}`, kind: 'fstep', block: 'fond', role: st.role }));
  items.push({ id: `f.${lid}.t`, kind: 'q', block: 'fond', role: 'transferer' });
  return items;
}
const fondNext = () => F && (F.order.find(id => !S.fond.done[id]) || F.order[0]);
const fondCurrent = () => { const s = S.session; return s && s.mode.startsWith('lesson:') && s.idx < s.items.length ? s.mode.slice(7) : null; };
function startLesson(lid) {
  const s = S.session;
  if (s && s.mode === 'lesson:' + lid && s.idx < s.items.length) return go('player');
  if (s && s.idx < s.items.length && !s.mode.startsWith('lesson:')) S.parked = s; // séance du jour mise de côté
  S.session = { id: Date.now(), mode: 'lesson:' + lid, duration: F.lessons[lid].minutes, items: fondItems(lid), idx: 0, cur: null, started: Date.now(), results: { clean: 0, help: 0, fail: 0 } };
  save(); go('player');
}

/* ---------- Lecteur : étapes non notées (objectif, lecture, prédiction, manipulation) ---------- */
function playFStep(stage, it) {
  const s = S.session, cur = s.cur; const [lid, sid] = it.id.split('#'); const L = F.lessons[lid];
  if (!L) { s.idx++; return render(); }
  const okBtn = (label = 'Continuer →', dis = false) => { dock(`<button class="btn yellow" id="ok" ${dis ? 'disabled' : ''}>${label}</button>`); $('#ok').onclick = () => next(); };
  if (sid === 'intro') {
    const n = L.steps.length + 1;
    stage.innerHTML = `<div class="card lesson fintro"><div class="eyebrow">Objectif · environ ${L.minutes} min · ${n} étapes</div><h3 style="font-size:22px">${rich(L.title)}</h3><p>${rich(L.goal)}</p>
      <p class="small muted">Tu manipules d’abord, la règle vient ensuite. Tu peux fermer à tout moment : ta place est gardée.</p></div>`;
    return okBtn('C’est parti →');
  }
  const st = L.steps.find(x => x.id === sid);
  if (st.type === 'read') {
    stage.innerHTML = `<div class="card lesson">${st.title ? `<h3 style="font-size:20px">${rich(st.title)}</h3>` : ''}${fModel(st.model)}<div class="body">${rich(st.body)}</div></div>`;
    return okBtn();
  }
  if (st.type === 'predict') {
    const key = `${lid}#${sid}`; const chosen = S.fond.pred[key];
    stage.innerHTML = `<div class="qtitle">${rich(st.prompt)}</div>${fModel(st.model)}<div class="opts">${st.options.map((o, k) => `<button class="opt ${chosen === k ? 'sel' : ''}" data-k="${k}">${rich(o)}</button>`).join('')}</div>
      <div id="fb">${chosen != null ? `<div class="fb hint"><h4>Prédiction notée</h4>${rich(st.after || 'Vérifie maintenant.')}</div>` : ''}</div>`;
    okBtn('Vérifier ma prédiction →', chosen == null);
    $$('#stage .opt').forEach(b => b.onclick = () => { S.fond.pred[key] = +b.dataset.k; save(); render(); });
    return;
  }
  if (st.type === 'explore') {
    if (!cur.fs) cur.fs = { st: fDerive(JSON.parse(JSON.stringify(st.model))), done: false, note: '' };
    const fs = cur.fs;
    const draw = () => {
      $('#fm').innerHTML = fModel(fs.st);
      $('#fsay').innerHTML = rich(fTpl(st.say, fs.st));
      const pred = st.recall != null ? S.fond.pred[`${lid}#${st.recall}`] : null; const pst = st.recall && L.steps.find(x => x.id === st.recall);
      $('#fb').innerHTML = fs.done ? `<div class="fb ok"><h4>✓ C’est ça</h4>${rich(st.reveal)}${pst && pred != null ? `<p class="small" style="margin-top:8px">Tu avais prévu : « ${rich(pst.options[pred])} ». ${pred === pst.expect ? 'Bien vu.' : 'La manipulation montre autre chose : se tromper en prévoyant aide à retenir.'}</p>` : ''}</div>`
        : fs.note ? `<div class="fb ko"><div>${rich(fs.note)}</div></div>` : fs.hint ? `<div class="fb hint"><b>Indice :</b> ${rich(st.hint)}</div>` : '';
      $('#ok').disabled = !fs.done;
    };
    stage.innerHTML = `<div class="qtitle">${rich(st.prompt)}</div><div id="fm"></div><p class="fsay" id="fsay" aria-live="polite"></p>
      <div class="fact">${st.actions.map((a, k) => `<button class="opt" data-a="${k}">${rich(a.label)}</button>`).join('')}</div><div id="fb" aria-live="polite"></div>`;
    dock(`<div class="aux"><button id="freset">↺ Recommencer</button><button id="fhint">💡 Un indice</button></div><button class="btn yellow" id="ok" disabled>Continuer →</button>`);
    $('#ok').onclick = () => next();
    $('#freset').onclick = () => { fs.st = fDerive(JSON.parse(JSON.stringify(st.model))); fs.note = ''; save(); draw(); };
    $('#fhint').onclick = () => { fs.hint = true; fs.note = ''; save(); draw(); };
    $$('#stage [data-a]').forEach(b => b.onclick = () => {
      const r = fApply(fs.st, st.actions[+b.dataset.a]);
      if (r.refuse) { fs.note = r.refuse; save(); return draw(); }
      fs.st = r.st; fs.note = (st.checks || []).find(c => fx(c.if, fs.st))?.msg || '';
      if (!fs.done && fx(st.goal, fs.st)) fs.done = true;
      save(); draw();
    });
    draw();
  }
}

/* ---------- Question « placer sur la droite » (notée) ---------- */
function fPlaceDraw(q, cur) {
  const box = $('#place'); if (!box) return;
  box.innerHTML = fModel(q.model, { marker: cur.vals.pos, place: true });
  $$('#place .nl-hit').forEach(r => r.onclick = () => { if (cur.solved) return; cur.vals.pos = +r.dataset.v / (q.model.den || 1); fPlaceDraw(q, cur); save(); });
}
function fPlaceMove(q, cur, dir) {
  if (cur.solved) return;
  const den = q.model.den || 1, min = fNum(q.model.min), max = fNum(q.model.max);
  cur.vals.pos = Math.max(min, Math.min(max, Math.round((cur.vals.pos + dir / den) * den) / den));
  fPlaceDraw(q, cur); save();
}

/* ---------- Écrans : accueil, parcours, liste des activités ---------- */
function fondStatus(lid) {
  if (fondCurrent() === lid) return ['blue', 'En cours'];
  if (S.fond.done[lid]) return ['ok', 'Faite ✓'];
  return ['line', `≈ ${F.lessons[lid].minutes} min`];
}
function fondHomeCard() {
  if (!F) return '';
  const curL = fondCurrent(); const L = F.lessons[curL || fondNext()];
  const s = S.session;
  return `<h2>◆ Fondations interactives</h2>
    <div class="card fcard"><div class="eyebrow">${curL ? `En cours · étape ${s.idx + 1}/${s.items.length}` : `Activité · environ ${L.minutes} min`}</div><h3>${rich(L.title)}</h3><div class="sub small muted">${rich(L.goal)}</div>
      <div class="btns two"><button class="btn yellow small" id="fond-start">${curL ? 'Reprendre' : 'Commencer'} →</button><button class="btn ghost small" id="fond-all">Toutes les activités</button></div></div>`;
}
function fondBind() {
  if ($('#fond-start')) $('#fond-start').onclick = () => startLesson(fondCurrent() || fondNext());
  if ($('#fond-all')) $('#fond-all').onclick = () => go('fond');
}
function fondPathCard() {
  if (!F) return '';
  const done = F.order.filter(id => S.fond.done[id]).length;
  return `<button class="li fpath" id="fond-all"><div><b>◆ Fondations interactives</b><div class="meta">${F.order.length} activités à manipuler · ${done} faite${done > 1 ? 's' : ''}</div></div><span class="chip yellow">Ouvrir →</span></button>`;
}
function viewFond(app) {
  app.innerHTML = `<button class="link small" id="fback">← Parcours</button><h1>Fondations</h1>
    <p class="muted">Des activités courtes : tu prévois, tu manipules, puis tu écris la règle et tu la réutilises seul. Choisis ton point d’entrée.</p>
    ${F.modules.map(mod => `<div class="card"><h3>${esc(mod.title)}</h3><div class="small muted" style="margin-bottom:8px">${esc(mod.group || '')}</div>
      ${mod.lessons.map(L => { const [c, t] = fondStatus(L.id); return `<button class="li" data-lesson="${L.id}"><div><b>${rich(L.title)}</b><div class="meta">${rich(L.goal)}</div></div><span class="chip ${c}">${t}</span></button>`; }).join('')}</div>`).join('')}`;
  $('#fback').onclick = () => go('path');
  $$('[data-lesson]').forEach(b => b.onclick = () => startLesson(b.dataset.lesson));
}
function fondEndExtra(lid) {
  const L = F.lessons[lid]; const nx = F.order.find(id => !S.fond.done[id]);
  const parked = S.session && !S.session.mode.startsWith('lesson:');
  return `<div class="card" style="text-align:left"><h3>Objectif de l’activité</h3><p>${rich(L.goal)}</p>
    <div class="btns">${parked ? `<button class="btn yellow" id="fresume">Reprendre ma séance · ${S.session.idx + 1}/${S.session.items.length}</button>` : ''}
    ${nx ? `<button class="btn ${parked ? 'ghost' : 'yellow'}" id="fnext">Activité suivante : ${rich(F.lessons[nx].title)}</button>` : ''}
    <button class="btn ghost" id="fall">Toutes les activités</button></div></div>`;
}
function fondBindEnd() {
  const nx = F && F.order.find(id => !S.fond.done[id]);
  if ($('#fnext')) $('#fnext').onclick = () => startLesson(nx);
  if ($('#fall')) $('#fall').onclick = () => go('fond');
  if ($('#fresume')) $('#fresume').onclick = () => go('player');
}

if (typeof module !== 'undefined') module.exports = { fParse, fCheckNumber, fApply, fDerive, fx, fTpl, fModel, fRat, fEqR, fVal };

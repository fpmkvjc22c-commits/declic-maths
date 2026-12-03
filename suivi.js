'use strict';
/* Déclic Maths — lot 4 : point de départ (diagnostic), recommandation, révisions espacées, détours après une erreur.
   S'appuie sur app.js (S, C, dayKey, skillInfo, PLAN…) et fond.js (F, fondItems). Aucune action au chargement. */

/* ---------- Dates locales (clock() est dans app.js, remplaçable dans les tests) ---------- */
const addDays = (key, n) => { const d = new Date(key + 'T12:00'); d.setDate(d.getDate() + n); return dayKey(d); };
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 864e5);

/* ---------- Preuves d'une compétence ----------
   Une tentative (S.attempts) est classée ainsi :
   - « passée »  : x = 'pass' (diagnostic, bouton Passer) — aucune preuve ;
   - « je bloque » : x = 'block' — un obstacle signalé, pas une erreur de calcul ;
   - « erreur »  : ok = false ;
   - « avec aide » : ok = true et help = true (indice, essai raté, correction, retour après un détour) ;
   - « sans aide » : ok = true, help = false.
   Une manipulation d'exploration n'est jamais une tentative : elle est comptée à part (S.fond.explore) et ne juge rien.
   Les réponses du diagnostic (d = 1) restent consultables mais ne valident ni ne pénalisent une compétence. */
const OUTCOME_LABEL = { net: 'sans aide', aide: 'avec aide', erreur: 'erreur', diag: 'au diagnostic', bloque: 'je bloque', passe: 'passée' };
function outcome(a) { return a.x === 'pass' ? 'passe' : a.x === 'block' ? 'bloque' : !a.ok ? 'erreur' : a.help ? 'aide' : 'net'; }
/* Ancien fil → compétences des fondations : seulement quand c'est exactement le même savoir-faire (docs/fondations-contenu.md). */
const LEGACY_SKILL = { 'idx-read': 'f-idx-value', 'sigma-bounds': 'f-sigma-select', 'sigma-expand': 'f-sigma-sum' };
const evidence = sk => S.attempts.filter(a => !a.d && !a.x && (a.s === sk || LEGACY_SKILL[a.s] === sk));
function evidenceCount(sk) {
  const n = { net: 0, aide: 0, erreur: 0, diag: 0, bloque: 0, passe: 0 };
  for (const a of S.attempts) if (a.s === sk || LEGACY_SKILL[a.s] === sk) { const o = outcome(a); n[a.d && (o === 'net' || o === 'erreur') ? 'diag' : o]++; }
  return n;
}

/* ---------- Révisions espacées ----------
   Après une erreur ou une aide : révision dès le lendemain (date locale). Puis 1, 3, 7, 14, 30 jours selon le nombre
   de jours distincts de réussite sans aide depuis la dernière erreur. */
const SPACING = [1, 3, 7, 14, 30];
function reviewPlan(sk) {
  const ev = evidence(sk); if (!ev.length) return null;
  const last = ev[ev.length - 1]; const days = new Set();
  for (let k = ev.length - 1; k >= 0; k--) { const a = ev[k]; if (!a.ok || a.help) break; if (!a.g) days.add(dayKey(new Date(a.t))); }
  const gap = days.size ? SPACING[Math.min(days.size, SPACING.length) - 1] : 1;
  return { last, gap, streakDays: days.size, due: addDays(dayKey(new Date(last.t)), gap) };
}
/* Compétences à reprendre, dans un ordre stable : obstacles (p 0), puis révisions arrivées à échéance (p 1). */
function dueSkills(all = false) {
  const today = dayKey(); const out = [];
  for (const sk of Object.keys(C.meta.skills)) {
    const inf = skillInfo(sk); if (inf.state === 'new') continue;
    const lastDay = dayKey(new Date(inf.last.t));
    if (inf.state === 'review' && (all || lastDay !== today)) { out.push({ sk, p: 0, inf, due: lastDay }); continue; }
    if (all) continue;
    const pl = reviewPlan(sk);
    if (pl && pl.due <= today) out.push({ sk, p: 1, inf, due: pl.due, gap: pl.gap });
  }
  return out.sort((a, b) => a.p - b.p || a.due.localeCompare(b.due) || a.inf.last.t - b.inf.last.t || a.sk.localeCompare(b.sk));
}

/* ---------- Variantes ----------
   Déterministe : la moins vue, puis une autre leçon que l'exercice de départ (autre présentation), puis l'ordre des id.
   Les exercices encore à venir dans un parcours ne servent pas de variante. */
function pickVariant(skill, exclude = []) {
  const ahead = new Set(aheadIds()); const exLessons = new Set(exclude.map(id => C.q[id]?.lesson).filter(Boolean));
  const ids = Object.keys(C.q).filter(id => { const q = C.q[id]; return q.skill === skill && ANSWERABLE.includes(q.type) && !q.guided && !q.diag && !exclude.includes(id) && !ahead.has(id); });
  if (!ids.length) return null;
  const key = id => [S.seen[id] || 0, exLessons.has(C.q[id].lesson) ? 1 : 0];
  return ids.sort((a, b) => { const ka = key(a), kb = key(b); return ka[0] - kb[0] || ka[1] - kb[1] || a.localeCompare(b); })[0];
}
/* Une variante réellement disponible, sinon la carte de la leçon comme révision de remplacement. */
function variantOrCard(sk, exclude = []) {
  const id = pickVariant(sk, exclude);
  if (id) return { id, kind: 'q', variantOf: sk };
  const card = C.meta.skills[sk]?.lesson;
  return card && C.q[card] ? { id: card, kind: 'q', variantOf: sk, replace: true } : null;
}

/* ---------- Détour après une erreur ----------
   Signal explicite seulement : une mauvaise réponse prévue dans `trapSkill` du contenu (ex. la somme des numéros au
   lieu des valeurs → f-idx-value). Sans signal, le détour reprend la compétence de la question avec son modèle. */
function trapKeyMatches(q, k, val) {
  if (val == null) return false;
  if (q.type === 'choice') return String(val) === k;
  const t = typeof fParse === 'function' ? fParse(k) : null; const kv = t && !t.err ? fVal(t) : parseFloat(k);
  return Math.abs(val - kv) <= 1e-6 * Math.max(1, Math.abs(kv));
}
function detourSkill(q, val) {
  for (const [k, sk] of Object.entries(q.trapSkill || {})) if (trapKeyMatches(q, k, val) && C.meta.skills[sk]) return { sk, signal: true };
  return q.skill && C.meta.skills[q.skill] ? { sk: q.skill, signal: false } : null;
}
/* Insère après l'élément courant : la carte (modèle) de la compétence en cause, une variante indépendante, puis le problème de départ. */
function insertDetour(s, it, sk) {
  const card = C.meta.skills[sk]?.lesson; const add = [];
  if (card && C.q[card]) add.push({ id: card, kind: 'q', block: 'detour', detourOf: it.id, role: 'detour-carte' });
  const v = pickVariant(sk, [it.id]);
  if (v) add.push({ id: v, kind: 'q', block: 'detour', detourOf: it.id, variant: true, variantOf: sk, role: 'detour-variante' });
  add.push({ id: it.id, kind: 'q', block: 'retour', back: true, from: it.block, ...(it.endLesson ? { endLesson: it.endLesson } : {}) });
  if (it.endLesson) delete it.endLesson; // la leçon se termine au retour, pas avant
  s.items.splice(s.idx + 1, 0, ...add);
  return add;
}

/* ---------- Diagnostic : point de départ ---------- */
function diagRegister(d) {
  if (!d || !Array.isArray(d.items)) return;
  d.items.forEach(x => { C.q[x.id] = { ...x, diag: true, ...(x.type === 'number' ? { exact: true } : {}) }; });
  C.meta.diagnostic = d.items.map(x => x.id);
}
const lessonOfSkill = sk => F?.skills?.[sk]?.lesson || null;
function prereqClosure(sk, seen = new Set()) {
  for (const p of F?.skills?.[sk]?.prereq || []) if (!seen.has(p)) { seen.add(p); prereqClosure(p, seen); }
  return seen;
}
const firstInOrder = ids => [...ids].filter(Boolean).sort((a, b) => F.order.indexOf(a) - F.order.indexOf(b))[0] || null;
const lessonTitle = lid => String(F.lessons[lid]?.title || '').replace(/\$/g, '');
/* Résultat actionnable : une leçon, une suite, une raison en une phrase. Provisoire si trop peu de réponses. */
function diagResult(res = S.diag.results) {
  const ids = C.meta.diagnostic.filter(id => C.q[id]); const r = id => res[id];
  const st = {}; ids.forEach(id => { st[C.q[id].skill] = r(id); });
  const answered = ids.filter(id => ['ok', 'ko', 'bloque'].includes(r(id))).length;
  const weakId = ids.find(id => ['ko', 'bloque'].includes(r(id)));
  const modOf = sk => F.lessons[lessonOfSkill(sk)]?.module;
  let lesson, provisional = answered < 4, reason;
  if (weakId) {
    const sk = C.q[weakId].skill; const mod = modOf(sk);
    const back = [...prereqClosure(sk)].filter(p => ['ko', 'bloque'].includes(st[p]) || (st[p] == null && modOf(p) === mod && !S.fond.done[lessonOfSkill(p)] && skillInfo(p).state !== 'mastered'));
    lesson = firstInOrder([lessonOfSkill(sk), ...back.map(lessonOfSkill)]);
    const how = r(weakId) === 'bloque' ? 'tu as dit « Je bloque »' : 'ta réponse n’était pas juste';
    const basesOk = ids.filter(id => /^A/.test(modOf(C.q[id].skill) || '')).every(id => r(id) === 'ok');
    const lead = basesOk && /^B/.test(mod || '') ? 'Tu réussis les nombres, les fractions et les pourcentages : passe à l’algèbre. ' : '';
    reason = lessonOfSkill(sk) === lesson
      ? `${lead}À la question « ${C.meta.skills[sk].title} », ${how}.`
      : `${lead}À la question « ${C.meta.skills[sk].title} », ${how} ; « ${lessonTitle(lesson)} » est la marche juste avant.`;
  } else if (answered >= 4 && ids.some(id => r(id) !== 'ok')) {
    const id = ids.find(x => r(x) !== 'ok'); lesson = lessonOfSkill(C.q[id].skill); provisional = true;
    reason = `Tout ce que tu as répondu est juste ; « ${C.meta.skills[C.q[id].skill].title} » n’a pas été vu, on commence par là.`;
  } else if (answered >= 4) {
    const tested = new Set(ids.map(id => modOf(C.q[id].skill)));
    lesson = F.order.find(lid => !tested.has(F.lessons[lid].module) && !S.fond.done[lid]) || F.order.find(lid => !S.fond.done[lid]) || F.order[0];
    reason = 'Tout est juste : tu peux passer directement à une marche que le diagnostic ne teste pas.';
  } else {
    const id = ids.find(x => r(x) !== 'ok'); lesson = (id && lessonOfSkill(C.q[id].skill)) || F.start || F.order[0];
    reason = 'Trop peu de réponses pour viser juste : commence par une découverte, le résultat s’affinera ensuite.';
  }
  const k = F.order.indexOf(lesson); const then = F.order.slice(k + 1).find(lid => !S.fond.done[lid]) || null;
  return { lesson, then, provisional, reason, answered, total: ids.length };
}
function diagFinish() {
  const R = diagResult();
  S.diag.done = true; S.diag.at = clock(); S.diag.rec = R.lesson; S.diag.reason = R.reason; S.diag.provisional = R.provisional;
  return R;
}
const DIAG_MARK = { ok: ['ok', '✓', 'juste'], ko: ['ko', '✗', 'erreur'], bloque: ['blue', '✋', 'je bloque'], passe: ['line', '⤼', 'passée'] };
function diagEndHtml() {
  const R = diagResult(); const L = F.lessons[R.lesson];
  const rows = C.meta.diagnostic.filter(id => C.q[id]).map(id => { const m = DIAG_MARK[S.diag.results[id]] || ['line', '·', 'non vue'];
    return `<div class="skill"><span>${esc(C.meta.skills[C.q[id].skill]?.title || id)}</span><span class="chip ${m[0]}">${m[1]} ${m[2]}</span></div>`; }).join('');
  return `<div class="card" style="text-align:left" id="diagres"><div class="eyebrow">${R.provisional ? 'Résultat provisoire' : 'Ton point de départ'} · ${R.answered}/${R.total} réponses</div>
    <h3>Commence par « ${rich(L.title)} ».</h3>${R.then ? `<p>Tu pourras ensuite passer à « ${rich(F.lessons[R.then].title)} ».</p>` : ''}
    <p class="small"><b>Pourquoi :</b> ${esc(R.reason)}</p>
    <div class="btns"><button class="btn yellow" id="dstart">Commencer « ${rich(L.title)} » →</button><button class="btn ghost" id="dmap">Voir toute la carte</button></div>
    <details style="margin-top:10px"><summary class="link small">Le détail de mes réponses</summary>${rows}<p class="small muted">Le diagnostic propose un départ : il ne valide aucune compétence.</p></details></div>`;
}
function diagBindEnd() {
  const R = diagResult();
  if ($('#dstart')) $('#dstart').onclick = () => startLesson(R.lesson);
  if ($('#dmap')) $('#dmap').onclick = () => go('fond');
}

/* ---------- Prochaine marche (accueil) : obstacle, puis révision due, puis découverte ---------- */
const ago = t => { const n = daysBetween(dayKey(new Date(t)), dayKey()); return n <= 0 ? 'aujourd’hui' : n === 1 ? 'hier' : `il y a ${n} jours`; };
/* Une leçon est prête quand chaque leçon prérequise est faite, acquise, ou réussie au diagnostic (sans réponse fausse).
   Le diagnostic sert à ordonner les découvertes ; il ne valide rien. */
function prereqMet(p) {
  if (S.fond.done[p]) return true;
  const sks = F.lessons[p]?.skills || [];
  if (sks.length && sks.every(sk => skillInfo(sk).state === 'mastered')) return true;
  const dg = sks.map(sk => (C.meta.diagnostic || []).find(id => C.q[id]?.skill === sk)).filter(Boolean).map(id => S.diag.results[id]);
  return dg.length > 0 && dg.every(r => r === 'ok');
}
const lessonReady = lid => (F.lessons[lid].prereq || []).every(prereqMet);
function nextLesson() {
  if (!F) return null;
  if (S.diag.rec && F.lessons[S.diag.rec] && !S.fond.done[S.diag.rec]) return { lid: S.diag.rec, why: 'diag' };
  const k = S.diag.rec ? Math.max(0, F.order.indexOf(S.diag.rec)) : 0; // on repart du point de départ, puis on boucle
  const order = [...F.order.slice(k), ...F.order.slice(0, k)].filter(id => !S.fond.done[id]);
  const lid = order.find(lessonReady) || order[0];
  return lid ? { lid, why: 'next' } : null;
}
function recommend() {
  const due = dueSkills();
  const ob = due.find(d => d.p === 0);
  if (ob) { const t = C.meta.skills[ob.sk].title; return { kind: 'skill', sk: ob.sk, title: `Revoir : ${t}`, min: 3,
    reason: `${ob.inf.last.ok ? 'Tu as eu besoin d’aide' : 'Ta dernière réponse était fausse'} ${ago(ob.inf.last.t)} : une variante sans indice pour vérifier que c’est réglé.` }; }
  const rv = due.find(d => d.p === 1);
  if (rv) { const t = C.meta.skills[rv.sk].title; return { kind: 'skill', sk: rv.sk, title: `Révision courte : ${t}`, min: 2,
    reason: `Réussi ${ago(rv.inf.last.t)} : le revoir maintenant l’ancre pour de bon.` }; }
  const nx = nextLesson(); if (!nx) return null;
  const L = F.lessons[nx.lid]; const k = F.order.indexOf(nx.lid); const prev = F.order.slice(0, k).reverse().find(id => S.fond.done[id]);
  const fromDiag = S.diag.rec && S.fond.done[S.diag.rec] && nx.why === 'next';
  const reason = nx.why === 'diag' ? S.diag.reason
    : prev ? `Tu as fini « ${lessonTitle(prev)} » : c’est la marche suivante${fromDiag && prev === S.diag.rec ? ' depuis ton point de départ' : ''}.`
    : !S.attempts.length ? 'Porte d’entrée : manipuler les nombres signés, la base de tout le reste.'
    : 'La première marche pas encore faite, dans l’ordre de la carte.';
  return { kind: 'lesson', lid: nx.lid, title: L.title, min: L.minutes, reason };
}
function startRecommended(r = recommend()) {
  if (!r) return;
  if (r.kind === 'skill') startSession('skill:' + r.sk);
  else startLesson(r.lid);
}

/* ---------- Séance du jour : bases d'abord, pont vers le cours à l'approche d'une date ---------- */
const FOCUS = { mix: 'Suggestion', bases: 'Bases', cours: 'Cours' };
const ITEM_MIN = { echauffement: 1, erreurs: 1.5, bases: 1.3, parcours: 1.2, pont: 1.2, melange: 1.5, papier: 6, detour: 1, retour: 1.2 };
function nextExam() { return S.settings.exams.map(e => ({ ...e, d: daysUntil(e.date) })).filter(e => e.d >= 0 && e.d <= 14).sort((a, b) => a.d - b.d)[0] || null; }
function buildDaily(duration, focus = S.settings.focus || 'mix') {
  const P = PLAN[duration] || PLAN[30]; const items = []; const used = []; const today = dayKey();
  let rem = duration;
  // 1. Obstacles puis révisions dues (variantes indépendantes ou carte de remplacement)
  for (const d of dueSkills()) {
    if (items.length >= P.review) break;
    const v = variantOrCard(d.sk, used); if (!v || used.includes(v.id)) continue;
    used.push(v.id); items.push({ ...v, block: 'erreurs', due: d.p ? 'revision' : 'obstacle' }); rem -= ITEM_MIN.erreurs;
  }
  rem = Math.max(0, rem);
  // 2. Partage du temps restant : bases d'abord ; un pont de cours à moins de 14 jours d'une date saisie
  const exam = nextExam();
  const cShare = focus === 'cours' ? 1 : focus === 'bases' ? 0 : exam ? .5 : duration >= 15 ? .35 : 0;
  let cB = rem * cShare;
  if (focus === 'mix' && exam && duration <= 5) cB = Math.min(rem, ITEM_MIN.pont); // 5 min : un seul pas vers le cours
  let bB = rem - cB;
  // 3. Bases : activités des fondations qui tiennent dans le temps, puis intuitions, puis le fil Bases (Tilt)
  const lessons = []; let firstL = true;
  if (F && bB > 0) for (const lid of [nextLesson()?.lid, ...F.order].filter((x, i, a) => x && a.indexOf(x) === i && !S.fond.done[x] && (i === 0 || lessonReady(x)))) {
    const m = F.lessons[lid].minutes; if (m > bB + (firstL ? 2 : 1)) { if (firstL) break; continue; }
    lessons.push(lid); bB -= m; firstL = false; if (lessons.length >= 3) break;
  }
  for (const lid of lessons) { const li = fondItems(lid); li[li.length - 1].endLesson = lid; li.forEach(x => { x.les = lid; }); items.push(...li); }
  const flashes = [...C.flash].sort((a, b) => (S.flashSeen[a.id] || '').localeCompare(S.flashSeen[b.id] || '') || a.id.localeCompare(b.id)).filter(f => S.flashSeen[f.id] !== today);
  for (let k = 0; k < P.flash && bB >= 1 && flashes[k]; k++) { items.push({ id: flashes[k].id, kind: 'flash', block: 'echauffement' }); bB -= ITEM_MIN.echauffement; }
  bB = takeByTime(C.meta.paths.find(p => p.id === 'bases'), 'bases', bB, items, P);
  // 4. Cours : parcours Statistics (pont si un examen approche)
  const before = items.length;
  cB = takeByTime(path('p1'), exam && focus !== 'cours' ? 'pont' : 'parcours', cB, items, P);
  if (exam) items.slice(before).forEach(x => { x.exam = exam.label; });
  // parcours fini : on mélange les compétences déjà travaillées
  const known = Object.keys(C.meta.skills).filter(sk => skillInfo(sk).state !== 'new').sort();
  for (let k = 0; cB >= ITEM_MIN.melange && k < known.length; k++) { const id = pickVariant(known[k], used); if (!id) continue; used.push(id); items.push({ id, kind: 'q', block: 'melange', variantOf: C.q[id].skill }); cB -= ITEM_MIN.melange; }
  return items;
}
/* Prend les étapes suivantes d'un parcours tant qu'elles tiennent dans le temps donné. Renvoie le temps restant. */
function takeByTime(p, block, budget, items, P) {
  if (!p) return budget;
  let pos = pathPos(p.id);
  while (pos < p.steps.length) {
    const id = p.steps[pos]; const q = C.q[id]; if (!q) { pos++; continue; }
    const paper = q.type === 'paper'; const m = paper ? ITEM_MIN.papier : q.type === 'lesson' || q.type === 'video' ? 1 : ITEM_MIN[block] || 1.2;
    if ((paper && !P.paper) || m > budget + .2) break;
    items.push({ id, kind: 'q', block: paper ? 'papier' : block, pathId: p.id, pathIdx: pos });
    budget -= m; pos++;
  }
  return budget;
}
const itemMin = it => { const q = C.q[it.id]; return it.block === 'papier' ? ITEM_MIN.papier : it.pathId && q && (q.type === 'lesson' || q.type === 'video') ? 1 : ITEM_MIN[it.block] || 1; };
/* Aperçu de la séance : blocs et minutes, sans rien enregistrer. */
function planPreview(duration) {
  const items = buildDaily(duration); const groups = []; const seenL = new Set();
  for (const it of items) {
    const key = it.les ? 'fond:' + it.les : it.block;
    let g = groups.find(x => x.key === key);
    if (!g) { g = { key, b: it.les ? 'fond' : it.block, n: 0, min: 0, label: it.les ? `Fondations : ${lessonTitle(it.les)}` : it.block === 'pont' ? `Pont vers ton examen « ${it.exam} »` : null }; groups.push(g); }
    g.n++;
    if (it.les) { if (!seenL.has(it.les)) { seenL.add(it.les); g.min += F.lessons[it.les].minutes; } }
    else g.min += itemMin(it);
  }
  return groups.map(g => ({ ...g, min: Math.max(1, Math.round(g.min)) }));
}

/* ---------- Affichage ---------- */
/* Appareil neuf : un choix simple, lisible sur un petit écran. La carte reste ouverte à tout moment. */
function startChoice() {
  const r = recommend(); const L = r && r.kind === 'lesson' ? F.lessons[r.lid] : F.lessons[F.start];
  return `<div class="card hero start" id="startcard"><div class="txt"><div class="eyebrow">Premier pas · 5 minutes</div><h3>Par où commencer ?</h3></div>
    <div class="btns"><button class="btn yellow" id="start-act">Une activité concrète : ${rich(L.title)} →</button>
    <button class="btn ghost" id="start-diag">Trouver mon point de départ · ${C.meta.diagnostic.length} questions</button></div>
    <button class="link small" id="start-map">Ou choisir librement sur la carte</button></div>`;
}
function focusLine() {
  const ex = nextExam(); const f = S.settings.focus || 'mix';
  if (f === 'bases') return 'Séance « Bases » : fondations et intuitions.';
  if (f === 'cours') return 'Séance « Cours » : le parcours Statistics, après tes révisions.';
  return ex ? `Bases d’abord, puis un pont vers « ${esc(ex.label)} » (J-${ex.d}).` : 'Bases + intuition d’abord, puis un peu de Statistics.';
}
function evidenceLine(sk) {
  const n = evidenceCount(sk); const parts = Object.entries(n).filter(([, v]) => v).map(([k, v]) => `${v} ${OUTCOME_LABEL[k]}`);
  return parts.length ? `<div class="meta small muted evid">${parts.join(' · ')}</div>` : '';
}

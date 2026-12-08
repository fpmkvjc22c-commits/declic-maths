// Valide content/fondations.json sans l'interface. Usage : node scripts/check-fondations.mjs
// - structure, identifiants, prérequis sans cycle, rôles et types d'étapes ;
// - réponses recalculées en fractions exactes à partir de « calc » (ou du tableau pour une somme Σ), indépendamment de « answer » ;
// - chaque manipulation est rejouée avec le moteur réel (fond.js) : but atteignable, faux au départ ;
// - un exercice réemployé de Tilt (« src ») doit avoir la même réponse que dans content/bases.json ;
// - socle (modules A…) : chaque compétence a au moins 2 exercices non guidés (transfert, réserves) pour les révisions.
// Chaque erreur indique module › leçon › étape.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ROOT = new URL('..', import.meta.url);
const ctx = { module: { exports: {} } }; vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('fond.js', ROOT), 'utf8'), ctx);
const E = ctx.module.exports;

/* Calcul exact indépendant : + − × ÷ ( ) sur des entiers et décimaux. */
function calc(expr) {
  const t = String(expr).replace(/\s/g, '').replace(/−/g, '-'); let i = 0;
  const R = (n, d = 1) => E.fRat(n, d);
  const add = (a, b) => R(a.n * b.d + b.n * a.d, a.d * b.d), mul = (a, b) => R(a.n * b.n, a.d * b.d);
  const atom = () => {
    if (t[i] === '(') { i++; const v = sum(); if (t[i++] !== ')') throw new Error('parenthèse'); return v; }
    if (t[i] === '-') { i++; const v = atom(); return R(-v.n, v.d); }
    const m = /^\d+(\.\d+)?/.exec(t.slice(i)); if (!m) throw new Error('nombre attendu en ' + i);
    i += m[0].length; const r = E.fParse(m[0]); return R(r.n, r.d);
  };
  const prod = () => { let v = atom(); while (t[i] === '*' || t[i] === '/') { const op = t[i++]; const w = atom(); if (op === '/' && w.n === 0) throw new Error('division par 0'); v = op === '*' ? mul(v, w) : mul(v, R(w.d, w.n)); } return v; };
  const sum = () => { let v = prod(); while (t[i] === '+' || t[i] === '-') { const op = t[i++]; const w = prod(); v = add(v, op === '+' ? w : R(-w.n, w.d)); } return v; };
  const v = sum(); if (i !== t.length) throw new Error('reste « ' + t.slice(i) + ' »'); return v;
}

/* Lot 5 : statistiques recalculées depuis les données (indépendamment de « answer » et de « calc »).
   stat = { op, data } ou, pour un tableau d'effectifs, op seul + q.freq. op : mean, median, range, var (÷ n), var1 (÷ (n − 1)),
   total (effectif total), wsum (Σ effectif × valeur), pct (fréquence en % de la valeur stat.value), dev (écart stat.value − moyenne),
   cov (covariance de stat.x et stat.y, division par n). */
const CONV = /divis\w* par (\$?n\$?|\$?n − 1\$?|le nombre de valeurs|l’effectif total)|÷ \$?n\b|1\/n|@frac\{1\}\{n/;
function statOf(q) {
  const R = (n, d = 1) => E.fRat(n, d), add = (a, b) => R(a.n * b.d + b.n * a.d, a.d * b.d), mul = (a, b) => R(a.n * b.n, a.d * b.d), div = (a, b) => R(a.n * b.d, a.d * b.n);
  const P = v => { const r = E.fParse(String(v)); return R(r.n, r.d); };
  if (q.stat.op === 'cov') { // covariance de deux séries appariées x, y (division par n)
    const xs = q.stat.x.map(P), ys = q.stat.y.map(P), m = xs.length; if (ys.length !== m) throw new Error('cov : séries de longueurs différentes');
    const avg = a => div(a.reduce(add, R(0)), R(m)), mx = avg(xs), my = avg(ys);
    return div(xs.reduce((s, x, k) => add(s, mul(add(x, R(-mx.n, mx.d)), add(ys[k], R(-my.n, my.d)))), R(0)), R(m));
  }
  const data = q.stat.data ? q.stat.data.map(P) : q.freq.values.flatMap((v, k) => Array(q.freq.counts[k]).fill(P(v)));
  const n = data.length, sum = data.reduce(add, R(0)), mean = div(sum, R(n));
  const sorted = data.slice().sort((a, b) => E.fVal(a) - E.fVal(b));
  const sq = data.reduce((s, x) => { const d = add(x, R(-mean.n, mean.d)); return add(s, mul(d, d)); }, R(0));
  switch (q.stat.op) {
    case 'mean': return mean;
    case 'median': return n % 2 ? sorted[(n - 1) / 2] : div(add(sorted[n / 2 - 1], sorted[n / 2]), R(2));
    case 'range': return add(sorted[n - 1], R(-sorted[0].n, sorted[0].d));
    case 'var': return div(sq, R(n));
    case 'var1': return div(sq, R(n - 1));
    case 'total': return R(n);
    case 'wsum': return sum;
    case 'pct': return div(R(100 * data.filter(x => E.fEqR(x, P(q.stat.value))).length), R(n));
    case 'dev': return add(P(q.stat.value), R(-mean.n, mean.d));
  }
  throw new Error('opération inconnue ' + q.stat.op);
}

export function validate(D) {
  const errs = []; const err = (where, m) => errs.push(`${where.join(' › ')} — ${m}`);
  const ROLES = ['comprendre', 'predire', 'manipuler', 'relier', 'ecrire', 'pratiquer', 'transferer', 'reviser'];
  const TYPES = ['read', 'predict', 'explore', 'choice', 'number', 'rows', 'place'];
  const KINDS = ['fracbar', 'balance', 'numline', 'table', 'grid', 'fracadd', 'dline', 'bars', 'expr', 'ratio', 'area', 'plane', 'mat'];
  const lessons = {}; const seenMod = new Set();
  for (const mod of D.modules || []) {
    if (seenMod.has(mod.id)) err([mod.id], 'module en double'); seenMod.add(mod.id);
    if (!mod.title || !mod.lessons?.length) err([mod.id], 'titre ou leçons manquants');
    for (const L of mod.lessons || []) { if (lessons[L.id]) err([mod.id, L.id], 'leçon en double'); lessons[L.id] = { ...L, module: mod.id }; }
  }
  if (!lessons[D.start]) err(['start'], 'activité de départ inconnue ' + D.start);
  for (const [sk, m] of Object.entries(D.skills || {})) {
    if (!m.title || !lessons[m.lesson]) err(['compétence ' + sk], 'titre ou leçon de rattachement invalide');
    for (const p of m.prereq || []) if (!D.skills[p]) err(['compétence ' + sk], 'prérequis inconnu ' + p);
  }
  // graphe des prérequis sans cycle (leçons et compétences)
  const cyc = (nodes, deps, label) => { const st = {}; const dfs = (n, path) => { if (st[n] === 1) return err([label], 'cycle ' + [...path, n].join(' → ')); if (st[n]) return; st[n] = 1; for (const d of deps(n)) dfs(d, [...path, n]); st[n] = 2; }; nodes.forEach(n => dfs(n, [])); };
  cyc(Object.keys(lessons), n => lessons[n].prereq || [], 'prérequis des leçons');
  cyc(Object.keys(D.skills || {}), n => D.skills[n].prereq || [], 'prérequis des compétences');

  const checkModel = (where, m) => {
    if (!m) return;
    if (!KINDS.includes(m.kind)) return err(where, 'modèle inconnu ' + m.kind);
    if (m.kind !== 'table') try { if (!/<(svg|div)/.test(E.fModel(m))) err(where, 'rendu vide'); } catch (e) { err(where, 'rendu impossible : ' + e.message); }
    if (m.kind === 'fracbar' && !(m.parts > 0 && m.colored >= 0 && m.colored <= m.parts)) err(where, 'barre : parts/colorées incohérentes');
    if (m.kind === 'balance') { const st = E.fDerive({ ...m }); if (!st.bal) err(where, 'balance de départ non équilibrée : ' + st.eq); }
    if (m.kind === 'numline') for (const p of m.points || []) { const v = E.fVal(E.fParse(p.v)); if (v < m.min || v > m.max) err(where, 'point hors droite ' + p.v); }
    if (m.kind === 'numline' && m.at != null) { const v = E.fVal(E.fParse(String(m.at))); if (v < m.min || v > m.max) err(where, 'position de départ hors droite'); }
    if (m.kind === 'table' && !Array.isArray(m.values)) err(where, 'tableau sans valeurs');
    if (m.kind === 'grid' && !(m.rows > 0 && m.cols > 0 && (m.dots || (m.fill != null ? m.fill >= 0 && m.fill <= m.rows * m.cols : m.sc <= m.cols && m.sr <= m.rows)))) err(where, 'quadrillage incohérent');
    if (m.kind === 'fracadd' && !(m.an <= m.ad && m.bn <= m.bd && m.la && m.lb)) err(where, 'deux fractions : parts incohérentes');
    if (m.kind === 'dline' && !(m.tmax > 0 && m.bmax > 0 && (m.pairs || []).every(([a, b]) => a >= 0 && a <= m.tmax && b >= 0 && b <= m.bmax))) err(where, 'double droite : point hors échelle');
    if (m.kind === 'bars' && !(m.max > 0 && (m.items || []).every(it => it.v >= 0 && it.v <= m.max))) err(where, 'barres : valeur hors échelle');
    if (m.kind === 'area' && !(m.h?.label && m.h.v > 0 && m.parts?.length >= 2 && m.parts.every(p => p.label && p.v > 0))) err(where, 'surface : hauteur ou parts incohérentes');
    if (m.kind === 'plane') { const okStep = (a, b, st) => st > 0 && Math.abs((b - a) / st - Math.round((b - a) / st)) < 1e-9;
      if (!(m.xmax > m.xmin && m.ymax > m.ymin && okStep(m.xmin, m.xmax, m.xstep) && okStep(m.ymin, m.ymax, m.ystep))) err(where, 'repère : bornes ou graduations incohérentes');
      for (const p of m.points || []) if (p.x < m.xmin || p.x > m.xmax || p.y < m.ymin || p.y > m.ymax) err(where, `point hors repère (${p.x} ; ${p.y})`);
      if (m.px != null && (m.px < m.xmin || m.px > m.xmax || m.py < m.ymin || m.py > m.ymax)) err(where, 'curseur hors repère'); }
    if (m.kind === 'expr' && !m.lines?.length) err(where, 'calcul sans lignes');
    if (m.kind === 'mat' && !(m.rows?.length && m.rows.every(r => r.length === m.rows[0].length) && (!m.x || m.x.length === m.rows[0].length))) err(where, 'matrice non rectangulaire ou vecteur de mauvaise taille');
    try { inBounds(where, E.fDerive(JSON.parse(JSON.stringify(m)))); } catch (e) { err(where, 'expression du modèle invalide : ' + e.message); }
    if (m.kind === 'ratio' && !(m.rows?.length === 2 && m.rows[0].length === m.rows[1].length)) err(where, 'tableau de proportion incohérent');
  };
  function inBounds(where, st) { // lot 5 : flèches et points calculés restent dans le cadre
    if (st.kind === 'plane') for (const a of st.arw || []) for (const [X, Y] of [[a.x, a.y], [a.x + a.dx, a.y + a.dy]])
      if (!(X >= st.xmin && X <= st.xmax && Y >= st.ymin && Y <= st.ymax)) return err(where, `flèche ${a.label || ''} hors repère (${X} ; ${Y})`);
    if (st.kind === 'numline') for (const p of [...(st.pts || []), ...(st.mks || [])]) { const v = typeof p.v === 'number' ? p.v : E.fVal(E.fParse(p.v)); if (!(v >= E.fVal(E.fParse(String(st.min))) && v <= E.fVal(E.fParse(String(st.max))))) return err(where, `point ou repère hors droite ${p.label} = ${v}`); }
  }
  const sumRe = /@sum\{(\w)=(-?\d+)\}\{(-?\d+)\}/;
  const checkStat = (where, q) => {
    let v; try { v = statOf(q); } catch (e) { return err(where, 'stat : ' + e.message); }
    if (!E.fEqR(v, E.fParse(String(q.answer)))) err(where, `stat ${q.stat.op} recalculée = ${v.n}/${v.d} ≠ réponse ${q.answer}`);
    const txt = q.prompt + ' ' + JSON.stringify(q.model || '') + JSON.stringify(q.freq || ''); // chaque donnée doit être visible dans l'énoncé
    for (const x of [...(q.stat.data || []), ...(q.stat.x || []), ...(q.stat.y || [])]) if (!txt.includes(String(x).replace('.', ',')) && !txt.includes(String(x))) err(where, `stat : la donnée ${x} n’apparaît pas dans l’énoncé`);
    if (/^(var|cov)/.test(q.stat.op) && !(q.stat.op !== 'var1' ? /par \$?n\$?(?! −)|÷ \$?n\b|1\/n/ : /n − 1/).test(q.prompt)) err(where, 'stat : la consigne ne dit pas la même convention que le calcul');
  };
  const PROG = JSON.parse(readFileSync(new URL('content/programme.json', ROOT)));
  const checkQ = (where, q, lesson) => {
    if (!['choice', 'number', 'rows', 'place'].includes(q.type)) return err(where, 'type noté inconnu ' + q.type);
    if (!q.skill || !D.skills[q.skill]) err(where, 'compétence inconnue ' + q.skill);
    else if (!lesson.skills.includes(q.skill)) err(where, 'compétence non déclarée dans la leçon ' + q.skill);
    if (!q.prompt || !q.hint || !q.steps?.length) err(where, 'consigne, indice ou correction manquants');
    checkModel(where, q.model); if (q.table) checkModel(where, { kind: 'table', ...q.table });
    if (q.type === 'choice') {
      if (!(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options?.length)) err(where, 'réponse hors des options');
      for (const k of Object.keys(q.traps || {})) if (+k === q.answer || +k >= q.options.length) err(where, 'piège invalide ' + k);
      if (q.values) { const tgt = E.fParse(q.target); const good = q.values.map((v, k) => E.fEqR(E.fParse(v), tgt) ? k : -1).filter(k => k >= 0);
        if (good.length !== 1 || good[0] !== q.answer) err(where, `recalcul : options égales à ${q.target} = ${good}, réponse ${q.answer}`); }
    }
    if (q.type === 'number' || q.type === 'place') {
      const a = E.fParse(q.answer); if (a.err) return err(where, 'réponse illisible ' + q.answer);
      let c = null;
      try { if (q.calc != null) c = calc(q.calc); } catch (e) { err(where, 'calc invalide : ' + e.message); }
      const m = sumRe.exec(q.prompt || '');
      if (q.table && m && !/moyenne/i.test(q.prompt)) { // somme Σ recalculée depuis le tableau
        let s = 0; for (let i = +m[2]; i <= +m[3]; i++) { const v = q.table.values[i - q.table.start]; if (v === undefined) err(where, 'indice hors tableau ' + i); s += v; }
        if (!E.fEqR(a, E.fRat(s))) err(where, `somme recalculée ${s} ≠ réponse ${q.answer}`);
      }
      if (!c && !(q.table && m)) err(where, 'aucun recalcul indépendant (ajouter « calc »)');
      if (c && !E.fEqR(a, c)) err(where, `recalcul ${q.calc} = ${c.n}/${c.d} ≠ réponse ${q.answer}`);
      if (q.accept === 'integer' && a.d !== 1) err(where, 'réponse entière attendue');
      for (const k of Object.keys(q.traps || {})) { const t = E.fParse(k); if (t.err) err(where, 'piège illisible ' + k); else if (E.fEqR(t, a)) err(where, 'un piège est la bonne réponse ' + k); }
      if (q.src) { // exercice réemployé de Tilt : même réponse que la source
        const src = BASES.questions[q.src];
        if (!src) err(where, 'source Tilt inconnue ' + q.src);
        else if (Math.abs(src.answer - E.fVal(a)) > 1e-9) err(where, `réponse ${q.answer} ≠ réponse Tilt ${src.answer} (${q.src})`);
      }
      if (q.type === 'place') {
        if (q.model?.kind !== 'numline') err(where, 'placer : il faut une droite graduée');
        else { const v = E.fVal(a) * q.model.den; if (Math.abs(v - Math.round(v)) > 1e-9 || E.fVal(a) < q.model.min || E.fVal(a) > q.model.max) err(where, 'la réponse ne tombe pas sur une graduation');
          if (E.fVal(a) === (q.model.marker ?? q.model.min)) err(where, 'le repère démarre déjà sur la réponse'); }
      }
    }
    if (q.stat) checkStat(where, q);
    const said = [q.prompt, ...(q.options || [])].join(' '), corr = (q.steps || []).join(' ');
    if (/(?<!co)variance/i.test(said + corr) && !(CONV.test(said) && CONV.test(corr))) err(where, 'variance : la convention (division par n ou par n − 1) doit être écrite dans la consigne et dans la correction');
    if (q.type === 'rows') {
      const m = sumRe.exec(q.prompt || ''); if (!m || !q.table) return err(where, 'lignes : il faut une somme Σ et un tableau');
      const want = []; for (let i = +m[2]; i <= +m[3]; i++) want.push(i);
      if (JSON.stringify(want) !== JSON.stringify(q.answer)) err(where, `lignes attendues ${want}, stockées ${q.answer}`);
    }
  };
  for (const L of Object.values(lessons)) {
    const W = [L.module, L.id];
    if (!L.title || !L.goal || !L.card?.body) err(W, 'titre, objectif ou carte manquants');
    if (!(L.minutes >= 2 && L.minutes <= 8)) err(W, 'durée hors 2–8 min');
    if (/^C/.test(L.module)) { // pont vers un cours : chapitre de la carte publique, état du rattachement, au moins un prérequis
      const ch = PROG.find(c => c.id === L.bridge?.chapter);
      if (!ch) err(W, 'pont : chapitre inconnu ' + L.bridge?.chapter);
      else if (ch.matiere !== L.bridge.course || ch.titre_fr !== L.bridge.title) err(W, `pont : cours ou titre différent de la carte (${ch.matiere} · ${ch.titre_fr})`);
      if (!['manuel', 'a_confirmer'].includes(L.bridge?.status)) err(W, 'pont : état du rattachement invalide');
      if (!L.prereq?.length) err(W, 'pont : aucun prérequis relié');
    }
    for (const p of L.prereq || []) if (!lessons[p]) err(W, 'prérequis inconnu ' + p);
    for (const sk of L.skills || []) if (!D.skills?.[sk]) err(W, 'compétence inconnue ' + sk);
    const ids = new Set();
    for (const st of L.steps || []) {
      const w = [...W, st.id || '?'];
      if (!st.id || ids.has(st.id)) err(w, 'identifiant d’étape absent ou en double'); ids.add(st.id);
      if (!TYPES.includes(st.type)) { err(w, 'type inconnu ' + st.type); continue; }
      if (!ROLES.includes(st.role)) err(w, 'rôle inconnu ' + st.role);
      if (['choice', 'number', 'rows', 'place'].includes(st.type)) { checkQ(w, st, L); continue; }
      checkModel(w, st.model);
      if (st.type === 'read' && !st.body) err(w, 'texte manquant');
      if (st.type === 'predict' && !(st.options?.length >= 2 && st.expect >= 0 && st.expect < st.options.length)) err(w, 'options ou prédiction attendue invalides');
      if (st.type === 'explore') {
        if (!st.actions?.length || !st.goal || !st.reveal) { err(w, 'actions, but ou révélation manquants'); continue; }
        if (st.recall && !L.steps.find(x => x.id === st.recall && x.type === 'predict')) err(w, 'recall ne vise pas une prédiction');
        let start; try { start = E.fDerive(JSON.parse(JSON.stringify(st.model))); if (E.fx(st.goal, start)) err(w, 'le but est déjà atteint au départ'); E.fTpl(st.say, start); for (const c of st.checks || []) E.fx(c.if, start); }
        catch (e) { err(w, 'expression invalide : ' + e.message); continue; }
        for (const a of st.actions) for (const k of Object.keys(a.do || {})) if (!(k in start)) err(w, `l’action « ${a.label} » modifie un champ inconnu ${k}`);
        // rejoue toutes les suites de gestes (largeur d'abord, 6 gestes au plus)
        let frontier = [start], found = false; const seen = new Set([JSON.stringify(start)]);
        for (let d = 0; d < 6 && !found && frontier.length; d++) {
          const nxt = [];
          for (const s of frontier) for (const a of st.actions) { const r = E.fApply(s, a); if (r.refuse) continue; const key = JSON.stringify(r.st); if (seen.has(key)) continue; seen.add(key); inBounds([...w, 'après « ' + a.label + ' »'], r.st); if (E.fx(st.goal, r.st)) found = true; nxt.push(r.st); }
          frontier = nxt;
        }
        if (!found) err(w, 'but impossible à atteindre en 6 gestes');
      }
    }
    if (!L.transfer) err(W, 'transfert manquant'); else checkQ([...W, 'transfert'], L.transfer, L);
    if (!(L.reserve?.length >= 2)) err(W, 'il faut au moins 2 exercices de réserve');
    (L.reserve || []).forEach((q, k) => checkQ([...W, 'réserve ' + (k + 1)], q, L));
    const prompts = [L.transfer, ...(L.reserve || [])].filter(Boolean).map(q => q.prompt + JSON.stringify(q.table || q.model || ''));
    if (new Set(prompts).size !== prompts.length) err(W, 'transfert et réserves doivent être distincts');
    if (/^[ABC]/.test(L.module)) for (const sk of L.skills || []) {
      const n = [L.transfer, ...(L.reserve || [])].filter(q => q && q.skill === sk).length;
      if (n < 2) err(W, `compétence ${sk} : ${n} exercice(s) de révision, il en faut 2`);
    }
  }
  return { errs, lessons: Object.keys(lessons).length, graded: Object.values(lessons).reduce((n, L) => n + 1 + (L.reserve?.length || 0), 0) };
}

const BASES = JSON.parse(readFileSync(new URL('content/bases.json', ROOT)));
const D = JSON.parse(readFileSync(new URL('content/fondations.json', ROOT)));
const res = validate(D);
// Auto-test : une réponse fausse doit être localisée précisément.
const broken = JSON.parse(JSON.stringify(D)); const M0 = broken.modules.find(m => m.lessons.some(L => L.steps.some(s => s.type === 'number')));
const L0 = M0.lessons.find(L => L.steps.some(s => s.type === 'number'));
const st0 = L0.steps.find(s => s.type === 'number'); st0.answer = '1234';
const loc = `${M0.id} › ${L0.id} › ${st0.id}`;
const selftest = validate(broken).errs.some(e => e.startsWith(loc) && e.includes('recalcul'));
// Auto-test de saisie
const T = (s, a, extra = {}) => E.fCheckNumber({ answer: a, ...extra }, s);
const inputOk = T('−3', '-3').ok && T('0,25', '1/4').ok && T('0.25', '1/4').ok && T('2/4', '1/2').ok && !!T('2/4', '1/2', { accept: 'irreducible' }).input
  && !!T('3/', '3').input && !!T('5/0', '3').input && T('4,67', '14/3').input && T('4', '14/3').ok === false && !!T('', '1').input
  && T('−0,06', '-3/50').ok && T('22/30', '11/15').ok && !!T('22/24', '11/12', { accept: 'irreducible' }).input && T('-7', '-7').ok && T('7', '-7').ok === false;
// Auto-test des retours automatiques : signe, virgule décalée, piège saisi arrondi
const AT = (v, a, traps) => E.fAutoTrap({ type: 'number', answer: a, traps }, v) || '';
const autoOk = AT(7, '-7').includes('signe') && AT(0.6, '0.06').includes('10 fois trop grande') && AT(4.76, '5', { '100/21': 'arrivée' }) === 'arrivée' && AT(3, '5') === '';
// Lot 4 : banque du diagnostic (content/diagnostic.json) et étiquettes de détour (trapSkill) des pièges.
const DG = JSON.parse(readFileSync(new URL('content/diagnostic.json', ROOT)));
const QS = JSON.parse(readFileSync(new URL('content/questions.json', ROOT)));
const META = JSON.parse(readFileSync(new URL('content/meta.json', ROOT)));
const allSkills = new Set([...Object.keys(D.skills), ...Object.keys(META.skills)]);
const sameVal = (a, b) => { const x = E.fParse(String(a)), y = E.fParse(String(b)); return !x.err && !y.err && E.fEqR(x, y); };
const dgIds = new Set();
if (!(DG.items?.length >= 6 && DG.items.length <= 10)) res.errs.push(`diagnostic — ${DG.items?.length} questions, il en faut 6 à 10`);
for (const q of DG.items || []) {
  const W = 'diagnostic › ' + q.id; const e = m => res.errs.push(`${W} — ${m}`);
  if (dgIds.has(q.id)) e('identifiant en double'); dgIds.add(q.id);
  if (!D.skills[q.skill]) e('compétence des fondations inconnue ' + q.skill);
  if (!q.prompt || !q.hint || !q.steps?.length || !q.why) e('consigne, indice, correction ou « why » manquant');
  if (!Object.keys(q.traps || {}).length) e('aucun piège prévu');
  if (q.type === 'choice') {
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= (q.options || []).length) e('index de réponse invalide');
    for (const k of Object.keys(q.traps || {})) if (+k === q.answer || +k >= q.options.length) e('piège ' + k + ' invalide');
  } else if (q.type === 'number') {
    try { if (!E.fEqR(calc(q.calc), E.fParse(String(q.answer)))) e(`recalcul ${q.calc} ≠ ${q.answer}`); } catch (x) { e('calc illisible : ' + x.message); }
    for (const k of Object.keys(q.traps || {})) if (sameVal(k, q.answer)) e('un piège égale la bonne réponse : ' + k);
  } else e('type non prévu ' + q.type);
  if (q.table) { /* somme Σ : recalcul depuis le tableau */
    const m = /@sum\{i=(\d+)\}\{(\d+)\}/.exec(q.prompt); if (m) { const v = q.table.values.slice(+m[1] - q.table.start, +m[2] - q.table.start + 1).reduce((a, b) => a + b, 0); if (!sameVal(v, q.answer)) e(`somme du tableau ${v} ≠ ${q.answer}`); }
  }
}
const order = (DG.items || []).map(q => Object.values(D.modules).findIndex(m => m.lessons.some(L => L.id === D.skills[q.skill]?.lesson)));
if (order.some((x, k) => k && x < order[k - 1] && D.modules[x].id[0] === D.modules[order[k - 1]].id[0])) res.errs.push('diagnostic — questions pas rangées des bases vers l’algèbre');
let tagged = 0;
const checkTag = (W, q) => { for (const [k, sk] of Object.entries(q.trapSkill || {})) { tagged++; if (!allSkills.has(sk)) res.errs.push(`${W} — trapSkill vers une compétence inconnue ${sk}`); if (!(q.traps || {})[k]) res.errs.push(`${W} — trapSkill « ${k} » sans piège écrit`); } };
for (const m of D.modules) for (const L of m.lessons) { [...L.steps, L.transfer, ...L.reserve].forEach((q, i) => q && checkTag(`${m.id} › ${L.id} › ${q.id || i}`, q)); }
for (const [id, q] of Object.entries(QS)) checkTag('questions › ' + id, q);
console.log(`✓ diagnostic : ${DG.items.length} questions vérifiées ; ${tagged} piège(s) étiqueté(s) pour un détour`);
for (const e of res.errs) console.log('✗', e);
console.log(selftest ? '✓ auto-test : une réponse fausse est localisée (module › leçon › étape)' : '✗ auto-test de localisation');
console.log(inputOk ? '✓ auto-test de saisie : −3, 0,25, 0.25, 2/4, incomplet, division par 0, approché, irréductible, −0,06, 22/30 = 11/15, signe' : '✗ auto-test de saisie');
console.log(autoOk ? '✓ auto-test des retours automatiques : signe, virgule décalée, piège saisi arrondi' : '✗ auto-test des retours automatiques');
// Lot 5 : fautes injectées exprès dans une copie — chacune doit être détectée et localisée.
const L5 = (lid, f, want) => { const B = JSON.parse(JSON.stringify(D)); const L = B.modules.flatMap(m => m.lessons).find(x => x.id === lid); f(L); return validate(B).errs.some(e => e.includes(lid) && e.includes(want)); };
const lot5 = [
  ['convention de variance absente de la consigne', L5('c1-dispersion', L => { L.transfer.prompt = 'Série : 2, 6, 7, 9 (moyenne 6). Calcule sa variance.'; }, 'convention')],
  ['variance calculée en n − 1 au lieu de n', L5('c1-dispersion', L => { L.transfer.answer = '26/3'; L.transfer.calc = '26/3'; L.transfer.traps = {}; }, 'stat var')],
  ['médiane fausse', L5('c1-mediane', L => { L.transfer.answer = '10'; L.transfer.calc = '50/5'; L.transfer.traps = {}; }, 'stat median')],
  ['donnée absente de l’énoncé', L5('c1-ponderee', L => { L.reserve[0].stat.data[3] = 41; }, 'n’apparaît pas')],
  ['moyenne pondérée fausse', L5('c1-ponderee', L => { L.transfer.answer = '11/4'; L.transfer.calc = '11/4'; L.transfer.traps = {}; }, 'stat mean')],
  ['flèche qui sort du repère', L5('c3-combinaison', L => { L.steps[1].actions[0].guard = 'true'; L.steps[1].actions[0].do.a = 'a + 5'; }, 'hors repère')],
  ['covariance divisée par n − 1', L5('c1-covariance', L => { L.transfer.answer = '4'; L.transfer.calc = '16/4'; L.transfer.traps = {}; }, 'stat cov')],
  ['chapitre de la carte inconnu', L5('c3-systeme', L => { L.bridge.chapter = 'alg-inconnu'; }, 'pont')],
  ['pont sans prérequis', L5('c2-ensembles', L => { L.prereq = []; }, 'aucun prérequis')],
];
for (const [k, v] of lot5) console.log(v ? '✓' : '✗', 'auto-test lot 5 :', k, v ? 'détecté' : 'NON détecté');
const lot5ok = lot5.every(x => x[1]);
console.log(`\n${res.lessons} leçon(s), ${res.graded} exercices de transfert/réserve, ${res.errs.length} erreur(s).`);
process.exit(res.errs.length || !selftest || !inputOk || !autoOk || !lot5ok ? 1 : 0);

// Recalcule les réponses du contenu indépendamment du moteur. Usage : node scripts/check-content.mjs
import { readFileSync } from 'node:fs';
const J = f => JSON.parse(readFileSync(new URL('../content/' + f, import.meta.url)));
const meta = J('meta.json'), Q = J('questions.json'), cards = J('cartes.json'), flash = J('flash.json'), videos = J('videos.json');
let errors = 0, checks = 0, notRecalc = 0;
import { existsSync } from 'node:fs';
if (existsSync(new URL('../content/bases.json', import.meta.url))) { // fil « bases » converti depuis Tilt lycée
  const B = J('bases.json'); Object.assign(Q, B.questions); Object.assign(meta.skills, B.skills); Object.assign(meta.areas, B.areas);
  flash.push(...(B.flash || [])); meta.paths.push(...B.paths);
  for (const [sk, m] of Object.entries(B.skills)) if (!Q[m.lesson]) console.log('✗', sk, 'leçon absente');
}
const err = (id, m) => { errors++; console.log('✗', id, '—', m); };
const ok = () => checks++;
const eq = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
const sumRe = /@sum\{(\w)=(-?\d+)\}\{(-?\d+)\}/;
const cardIds = new Set(cards.map(c => c.id));
for (const [sk, m] of Object.entries(meta.skills)) { if (!cardIds.has(m.card) && !Q[m.lesson]) err(sk, 'ni carte ni leçon ' + (m.card || m.lesson)); else ok(); if (!meta.areas[m.area]) err(sk, 'domaine inconnu'); else ok(); }
for (const p of meta.paths) for (const id of p.steps) { if (!Q[id]) err(p.id, 'étape absente ' + id); else ok(); }
for (const id of meta.diagnostic) { if (!Q[id]) err('diag', 'absente ' + id); else ok(); }
const perSkill = {};
for (const [id, q] of Object.entries(Q)) {
  if (q.skill && !meta.skills[q.skill]) err(id, 'compétence inconnue ' + q.skill);
  if (['choice', 'number', 'rows', 'terms'].includes(q.type)) {
    perSkill[q.skill] = (perSkill[q.skill] || 0) + 1;
    if (!q.hint || !q.steps?.length) err(id, 'indice ou correction manquants'); else ok();
  }
  const T = q.table; const val = i => T.values[i - T.start];
  const m = sumRe.exec(q.prompt || '');
  if (q.type === 'choice') {
    if (!(q.answer >= 0 && q.answer < q.options.length)) err(id, 'index de réponse hors options'); else ok();
    for (const k of Object.keys(q.traps || {})) if (+k === q.answer || +k >= q.options.length) err(id, 'piège invalide ' + k); else ok();
  }
  if (q.type === 'rows') {
    const [, , a, b] = m; const want = []; for (let i = +a; i <= +b; i++) want.push(i);
    if (JSON.stringify(want) !== JSON.stringify(q.answer)) err(id, `lignes attendues ${want}`); else ok();
    if (q.answer.some(i => val(i) === undefined)) err(id, 'ligne hors tableau'); else ok();
  }
  if (q.type === 'terms') {
    const s = q.answers.reduce((x, y) => x + y, 0);
    if (!eq(s, q.total)) err(id, `total ${q.total} ≠ somme ${s}`); else ok();
    if (q.labels.length !== q.answers.length) err(id, 'labels/réponses'); else ok();
    q.labels.forEach((l, k) => {
      const lm = /\$\w_(\d+)\$/.exec(l); const im = /\$\w=(-?\d+)\$/.exec(l);
      if (lm && T) { if (val(+lm[1]) !== q.answers[k]) err(id, `terme ${l} ≠ ${val(+lm[1])}`); else ok(); }
      if (im && m) { // évalue le terme de la somme pour cette valeur de l'indice
        const v = m[1], n = +im[1];
        const body = (q.prompt.split(m[0])[1] || '').replace(/\$.*$/, '').trim().replace(/\.$/, '');
        const js = body.replace(/(\d)([a-z])/g, '$1*$2').replace(new RegExp(v + '\\^2', 'g'), `(${v}*${v})`);
        const f = new Function(v, `return ${js};`);
        if (f(n) !== q.answers[k]) err(id, `terme ${v}=${n} : attendu ${f(n)} (formule « ${body} »)`); else ok();
      }
    });
  }
  if (q.type === 'number') {
    let calc = null;
    if (q.freq) { const f = q.freq; calc = f.values.reduce((a, v, k) => a + v * f.counts[k], 0) / f.counts.reduce((a, b) => a + b, 0); }
    else if (/Combien de termes/.test(q.prompt) && m) calc = +m[3] - +m[2] + 1;
    else if (T && m) { let s = 0, n = 0; for (let i = +m[2]; i <= +m[3]; i++) { s += val(i); n++; } calc = /moyenne|@bar/.test(q.prompt) ? s / n : s; }
    else if (T && /moyenne des valeurs/.test(q.prompt)) { calc = T.values.reduce((a, b) => a + b, 0) / T.values.length; }
    else if (T && /Calcule \$@bar\{x\}\$/.test(q.prompt)) { calc = T.values.reduce((a, b) => a + b, 0) / T.values.length; }
    else { const mm = /moyenne de ([−\-\d, et]+)/.exec(q.en || q.prompt) || /mean: ([\d, ]+)/.exec(q.en || '');
      if (mm) { const xs = mm[1].replace(/−/g, '-').split(/,| et /).map(x => parseFloat(x)).filter(x => !isNaN(x)); calc = xs.reduce((a, b) => a + b, 0) / xs.length; } }
    if (calc != null) { if (!eq(calc, q.answer, q.tol ?? 1e-9)) err(id, `recalcul ${calc} ≠ réponse ${q.answer}`); else ok(); }
    else if (id.startsWith('b-')) notRecalc++; else console.log('·', id, 'non recalculé automatiquement (vérifié à la main)');
    for (const k of Object.keys(q.traps || {})) if (eq(+k, q.answer, q.tol ?? 1e-9)) err(id, 'un piège est accepté comme juste ' + k); else ok();
  }
}
for (const [sk] of Object.entries(meta.skills)) if ((perSkill[sk] || 0) < 3) err(sk, `seulement ${perSkill[sk] || 0} question(s) : pas assez de variantes`); else ok();
for (const f of flash) if (f.check && !(f.check.answer < f.check.options.length)) err(f.id, 'réponse flash'); else ok();
for (const v of videos) { if (!(v.after.answer < v.after.options.length) || !/^[\w-]{11}$/.test(v.yt)) err(v.id, 'vidéo'); else ok(); }
if (notRecalc) console.log(`· ${notRecalc} questions « bases » non recalculées ici (réponses reprises de Tilt, comparées à la source par scripts/convert_tilt.py)`);
console.log(`\n${checks} contrôles réussis, ${errors} erreur(s).`);
process.exit(errors ? 1 : 0);

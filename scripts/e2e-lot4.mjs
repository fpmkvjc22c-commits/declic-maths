// Test de bout en bout du lot 4 (point de départ, prochaine marche, révisions, détours, migration) dans Chrome sans fenêtre.
// Usage : node scripts/e2e-lot4.mjs [dossier-temporaire]   (captures d'écran écrites dans ce dossier)
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TMP = process.argv[2] || mkdtempSync(join(tmpdir(), 'declic-lot4-'));
const PORT = 8770, URL0 = `http://127.0.0.1:${PORT}/`, DBG = 9337;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (cond, label) => { cond ? pass++ : fail++; console.log(cond ? '✓' : '✗', label); };

let server = null;
function serve(dir) { server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: dir, stdio: 'ignore' }); return sleep(700); }
function stopServer() { if (server) { server.kill(); server = null; } return sleep(400); }
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${join(TMP, 'profil-' + Date.now())}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });
let ws, seq = 0; const pending = new Map(); const handlers = [];
async function connect() {
  for (let k = 0; k < 40; k++) { try { const l = await (await fetch(`http://127.0.0.1:${DBG}/json/list`)).json(); const p = l.find(t => t.type === 'page'); if (p) return p.webSocketDebuggerUrl; } catch {} await sleep(250); }
  throw new Error('Chrome introuvable');
}
const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
async function ev(expr) { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; }
async function waitFor(expr, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { try { if (await ev(expr)) return true; } catch {} await sleep(150); } return false; }
async function point(sel, text) {
  const pt = await ev(`(() => { const els = [...document.querySelectorAll(${JSON.stringify(sel)})].filter(e => ${text ? `e.textContent.includes(${JSON.stringify(text)})` : 'true'} && (e.offsetParent !== null || e instanceof SVGElement));
    const e = els[0]; if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!pt) throw new Error('élément introuvable : ' + sel + (text ? ' « ' + text + ' »' : ''));
  return pt;
}
async function tap(pt) { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: pt.x, y: pt.y, button: 'left', clickCount: 1 }); }
async function click(sel, text) { const pt = await point(sel, text); await sleep(60); await tap(pt); await sleep(330); }
async function doubleTap(sel) { const pt = await point(sel); await sleep(60); await tap(pt); await sleep(90); await tap(pt); await sleep(400); }
async function press(key) {
  const codes = { Enter: 13, ArrowLeft: 37, ArrowRight: 39, Tab: 9 };
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: codes[key], ...(key === 'Enter' ? { text: '\r' } : {}) });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: codes[key] });
  await sleep(150);
}
const cur = () => ev(`(() => { const s = S.session; if (!s) return null; const it = s.items[s.idx]; return it ? { ...it, idx: s.idx, n: s.items.length, q: C.q[it.id] || null, mode: s.mode } : null; })()`);
const fb = () => ev(`document.querySelector('#fb')?.innerText || ''`);
const body = () => ev(`document.body.innerText`);
const stored = () => ev(`JSON.parse(localStorage.getItem('declic-maths'))`);
let shotN = 0;
async function shot(name) { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(TMP, `${String(++shotN).padStart(2, '0')}-${name}.png`), Buffer.from(r.data, 'base64')); }
async function typeKeys(str) { for (const ch of String(str)) await click(`#dock [data-key="${ch === '.' ? ',' : ch}"]`); }
async function clearField() { for (let k = 0; k < 12 && await ev(`!!S.session.cur.vals.f[0]`); k++) await click('#dock [data-key="del"]'); }
async function typeNumber(str) { str = String(str); await clearField(); await typeKeys(str.replace('-', '')); if (str.startsWith('-')) await click('#dock [data-key="-"]'); }
async function answerQ(c, val) { // val absent : bonne réponse
  const q = c.q;
  if (q.type === 'choice') await click(`#stage .opt[data-k="${val ?? q.answer}"]`);
  if (q.type === 'rows') for (const i of val ?? q.answer) await click(`#stage tbody tr[data-i="${i}"]`);
  if (q.type === 'number') await typeNumber(val ?? q.answer);
  if (q.type === 'place') { const d = await ev(`Math.round((fNum(${JSON.stringify(val ?? q.answer)}) - S.session.cur.vals.pos) * C.q[${JSON.stringify(c.id)}].model.den)`); for (let k = 0; k < Math.abs(d); k++) await press(d > 0 ? 'ArrowRight' : 'ArrowLeft'); }
  await click('#check');
}
async function stepOnce() { // élément en cours : bonne réponse, vrais clics
  const c = await cur(); if (!c) return false;
  if (c.kind === 'fstep') {
    const st = await ev(`(() => { const [l, s] = ${JSON.stringify(c.id)}.split('#'); return s === 'intro' ? { type: 'intro' } : F.lessons[l].steps.find(x => x.id === s); })()`);
    if (st.type === 'predict') await click(`#stage .opt[data-k="${st.expect}"]`);
    if (st.type === 'explore') {
      const path = await ev(`(() => { const [l, s] = ${JSON.stringify(c.id)}.split('#'); const st = F.lessons[l].steps.find(x => x.id === s); let fr = [{ st: S.session.cur?.fs?.st || fDerive(JSON.parse(JSON.stringify(st.model))), p: [] }];
        if (S.session.cur?.fs?.done) return [];
        for (let d = 0; d < 6; d++) { const nx = []; for (const n of fr) for (let k = 0; k < st.actions.length; k++) { const r = fApply(n.st, st.actions[k]); if (r.refuse) continue; if (fx(st.goal, r.st)) return [...n.p, k]; nx.push({ st: r.st, p: [...n.p, k] }); } fr = nx; } return null; })()`);
      for (const k of path) await click(`#stage [data-a="${k}"]`);
    }
    await click('#ok');
  } else if (c.q?.type === 'lesson' || c.q?.type === 'video') await click('#ok');
  else if (c.kind === 'flash') { if (await ev(`!!document.querySelector('#stage .opt')`)) await click('#stage .opt[data-k="0"]'); await click('#ok'); }
  else { await answerQ(c); await click('#cont'); }
  return true;
}
async function playUntil(pred, max = 40) { for (let g = 0; g < max; g++) { const c = await cur(); if (!c || pred(c)) return c; await stepOnce(); } throw new Error('étape introuvable'); }
async function finishSession() { for (let g = 0; g < 60; g++) if (!(await stepOnce())) return; }
async function freshDevice() { await ev(`localStorage.clear(); S = freshState(); save(); clock = () => Date.now(); go('home'); true`); await sleep(200); }
async function reload() { await send('Page.reload'); await waitFor(`typeof S !== 'undefined' && !!S && !!document.querySelector('#app').children.length`, 10000); await sleep(300); }

try {
  ws = new WebSocket(await connect());
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } else handlers.forEach(h => h(d)); };
  await new Promise(r => ws.onopen = r);
  await send('Page.enable'); await send('Runtime.enable');
  handlers.push(d => { if (d.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true }); });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await serve(ROOT);
  await send('Page.navigate', { url: URL0 });
  ok(await waitFor(`!!document.querySelector('#startcard')`), 'Appareil neuf : carte « Par où commencer ? »');
  ok(await waitFor(`document.body.innerText.includes('Prêt hors ligne')`, 15000), 'Cache hors ligne prêt (suivi.js et diagnostic.json compris)');
  ok(await ev(`C.meta.diagnostic.length === 10 && C.meta.diagnostic.every(id => C.q[id]?.diag && C.meta.skills[C.q[id].skill])`), 'Diagnostic : 10 questions, chacune reliée à une compétence existante');

  // ---------- Banque : une variante réelle ou une carte de remplacement pour chaque compétence ----------
  const bank = await ev(`(() => { const out = { none: [], card: [] }; for (const sk of Object.keys(C.meta.skills)) { const v = variantOrCard(sk); if (!v) out.none.push(sk); else if (v.replace) out.card.push(sk); } return out; })()`);
  ok(bank.none.length === 0, `Chaque compétence a une variante ou une carte de remplacement (cartes seules : ${bank.card.join(', ') || 'aucune'})`);
  ok(await ev(`Object.keys(F.skills).every(sk => { const v = variantOrCard(sk); return v && !v.replace && !C.q[v.id].guided; })`), 'Chaque compétence des fondations a une vraie variante non guidée');
  ok(await ev(`(() => { const p = path('p1'); const ahead = p.steps.slice(pathPos('p1')); return Object.keys(C.meta.skills).every(sk => !ahead.includes(pickVariant(sk))); })()`), 'Ancien filtrage conservé : aucune variante prise dans la suite d’un parcours');
  ok(await ev(`JSON.stringify(recommend()) === JSON.stringify(recommend()) && JSON.stringify(buildDaily(15)) === JSON.stringify(buildDaily(15)) && pickVariant('f-frac-add') === pickVariant('f-frac-add')`), 'Recommandation, séance et variante déterministes à données identiques');

  // ---------- Choix de départ lisible sur un petit écran ----------
  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 667, deviceScaleFactor: 2, mobile: true }); await sleep(300);
  const sc = await ev(`(() => { const c = document.querySelector('#startcard'); c.scrollIntoView({ block: 'center' }); const r = c.getBoundingClientRect(); const b = ['#start-act', '#start-diag', '#start-map'].map(s => document.querySelector(s).getBoundingClientRect()); return { h: r.height, inView: b.every(x => x.top >= 0 && x.bottom <= innerHeight), w: document.documentElement.scrollWidth }; })()`);
  ok(sc.h <= 330 && sc.inView && sc.w <= 375, `375 × 667 : les deux choix et la carte tiennent dans l’écran (carte ${Math.round(sc.h)} px)`);
  await shot('depart-375x667');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }); await sleep(200);
  await click('#start-map');
  ok(await ev(`document.querySelectorAll('[data-lesson]').length === 42`), 'Carte librement accessible avant tout choix : 42 activités');
  await click('#fback'); await click('#tabs button[data-tab="home"]');

  // ============ PARCOURS 1 : débutant — diagnostic interrompu, résultat provisoire, découverte des bases ============
  await click('#start-diag');
  let c = await cur(); ok(c.mode === 'diag' && c.id === 'dg-01-signes', 'Diagnostic lancé depuis l’accueil');
  await shot('diag-q1');
  await click('#block');
  ok((await fb()).includes('point à travailler') && await ev(`S.diag.results['dg-01-signes'] === 'bloque'`), '« Je bloque » noté comme tel');
  await click('#cont'); await click('#skip');
  ok(await ev(`S.diag.results['dg-02-priorites'] === 'passe'`), '« Passer » noté comme question passée');
  await click('#cont');
  await click(`#stage .opt[data-k="0"]`); // choix en cours sur dg-03, non validé
  await click('#quit');
  ok((await body()).includes('Reprendre'), 'Diagnostic interrompu : place gardée sur l’accueil');
  await reload();
  ok(await ev(`S.session?.mode === 'diag' && S.session.items[S.session.idx].id === 'dg-03-fractions-egales' && S.session.cur?.vals?.k === 0`), 'Après rechargement : même question, même choix en cours');
  await click('#go');
  await click('#dstop');
  ok(await waitFor(`!!document.querySelector('#diagres')`), 'Arrêt volontaire : résultat affiché');
  let txt = await ev(`document.querySelector('#diagres').textContent`);
  ok(txt.includes('provisoire') && txt.includes('Commence par') && txt.includes('Pourquoi') && await ev(`S.diag.rec === 'a1-signes' && S.diag.provisional`), 'Trop peu de réponses : résultat provisoire, départ = nombres signés, raison donnée');
  ok(txt.includes('Tu pourras ensuite'), 'Le résultat annonce la marche suivante');
  let a = await ev(`S.attempts.filter(a => a.d)`);
  ok(a.length === 2 && a.find(x => x.q === 'dg-01-signes').x === 'block' && a.find(x => x.q === 'dg-02-priorites').x === 'pass', 'Tentatives du diagnostic stockées : je bloque ≠ passée');
  ok(await ev(`skillInfo('f-num-compare').state === 'new' && skillInfo('f-num-priority').state === 'new'`), 'Le diagnostic ne juge aucune compétence');
  await shot('diag-resultat-provisoire');
  await click('#dstart');
  c = await cur(); ok(c.mode === 'lesson:a1-signes', 'Débutant : « Commencer » ouvre l’activité des nombres signés');
  const before = await ev(`S.attempts.length`);
  const exId = await ev(`'a1-signes#' + F.lessons['a1-signes'].steps.find(s => s.type === 'explore').id`);
  await playUntil(x => x.id === exId);
  await click('#stage [data-a="1"]'); await click('#stage [data-a="0"]'); await click('#stage [data-a="0"]');
  ok(await ev(`S.attempts.length === ${before} && S.fond.explore['a1-signes'] >= 3 && skillInfo('f-num-compare').state === 'new'`), 'Manipulations comptées à part, aucune tentative ni jugement');
  await finishSession();
  ok(await waitFor(`!!S.fond.done['a1-signes'] && S.firstDone`), 'Activité finie et enregistrée');
  await click('#home');
  ok(await waitFor(`!!document.querySelector('#reco')`), 'Accueil : carte « Ta prochaine marche »');
  txt = await ev(`document.querySelector('#reco').textContent`);
  ok(txt.includes('Soustraire') && txt.includes('Pourquoi') && txt.includes('marche suivante'), 'Prochaine marche : soustraction, avec la raison');
  const st1 = await stored();
  ok(st1.v === 2 && st1.fond.done['a1-signes'] && st1.diag.rec === 'a1-signes' && st1.fond.explore['a1-signes'] >= 3, 'Preuve de stockage : version 2, activité faite, point de départ, manipulations');
  await reload();
  ok(await ev(`document.querySelector('#reco')?.innerText.includes('Soustraire')`), 'Après rechargement : même recommandation');
  await shot('parcours1-accueil');

  // ============ PARCOURS 2 : fractions acquises → directement vers l'algèbre ============
  await freshDevice();
  await click('#start-diag');
  const wrong = { 'dg-07-substitution': '59' };
  for (let k = 0; k < 10; k++) { c = await cur(); await answerQ(c, wrong[c.id]); await click('#cont'); }
  ok(await waitFor(`!!document.querySelector('#diagres')`), 'Diagnostic complet : résultat affiché');
  txt = await ev(`document.querySelector('#diagres').textContent`);
  ok(await ev(`S.diag.rec === 'b1-expr' && !S.diag.provisional`) && txt.includes('passe à l’algèbre') && txt.includes('Remplacer'), 'Fractions et bases justes, substitution fausse : départ en algèbre (b1-expr), raison « passe à l’algèbre »');
  ok(await ev(`Object.keys(F.skills).every(sk => skillInfo(sk).state === 'new') && S.attempts.filter(a => a.d).length === 10`), '10 réponses gardées, aucune compétence validée par le diagnostic');
  await shot('parcours2-resultat');
  await click('#dstart');
  c = await cur(); ok(c.mode === 'lesson:b1-expr', 'Algèbre : l’activité b1-expr démarre sans passer par les fractions');
  await stepOnce(); await stepOnce();
  await click('#quit');
  ok((await body()).includes('Reprendre'), 'Activité d’algèbre interrompue : reprise proposée sur l’accueil');
  await reload(); await click('#fond-start');
  ok((await cur()).mode === 'lesson:b1-expr' && (await cur()).idx === 2, 'Reprise de l’activité à la même étape');
  await finishSession(); await click('#home');
  ok(await ev(`document.querySelector('#reco')?.innerText.includes('Remplacer')`), 'Ensuite : la substitution (marche qui avait été ratée)');
  ok((await stored()).fond.done['b1-expr'] && !(await stored()).fond.done['a2-equiv'], 'Preuve de stockage : b1-expr faite, fractions non imposées');

  // ============ PARCOURS 3 : indice ≠ valeur, détour, variante, retour à la somme ============
  await freshDevice();
  await ev(`go('fond')`); await click('[data-lesson="b3-sigma"]');
  c = await playUntil(x => x.id === 'f.b3-sigma.t');
  await answerQ(c, '3');
  ok((await fb()).includes('indices') && await ev(`!!document.querySelector('#detour')`) && (await fb()).includes('Distinguer indice et valeur'), 'Σ répondu « 3 » (somme des indices) : détour proposé vers « indice et valeur »');
  await shot('parcours3-detour-propose');
  await click('#detour');
  c = await cur(); ok(c.id === 'f.b3-indice.carte' && c.block === 'detour', 'Détour 1/3 : carte (modèle) « indice ou valeur »');
  await click('#ok');
  c = await cur();
  ok(c.block === 'detour' && c.q.skill === 'f-idx-value' && c.q.lesson !== 'b3-sigma' && !c.q.guided, `Détour 2/3 : variante indépendante d’une autre leçon (${c.id})`);
  const varId = c.id;
  await reload(); await click('#fond-start');
  c = await cur(); ok(c.id === varId && c.block === 'detour', 'Rechargement pendant la variante : la même variante revient');
  await answerQ(c); await click('#cont');
  c = await cur(); ok(c.id === 'f.b3-sigma.t' && c.back, 'Détour 3/3 : retour au problème de départ');
  await answerQ(c); await click('#cont');
  ok(await waitFor(`!!S.fond.done['b3-sigma']`), 'Somme réussie au retour : activité terminée');
  a = await ev(`S.attempts.filter(a => ['f.b3-sigma.t', ${JSON.stringify(varId)}].includes(a.q))`);
  ok(a.length === 3 && a[0].ok === false && a[0].dt === 'f-idx-value' && a[0].tr === '3' && a[1].q === varId && a[1].ok && !a[1].help && a[2].ok && a[2].help && a[2].back === 1,
    'Preuve de stockage : erreur avec signal (piège « 3 »), variante sans aide, retour réussi « avec aide »');
  ok(await ev(`skillInfo('f-sigma-sum').state === 'review' && dueSkills().every(d => d.p !== 0)`), 'Même jour : la somme est « à revoir », pas encore proposée');
  const tomorrow = await ev(`(() => { clock = () => Date.now() + 864e5; const r = recommend(); const it = buildDaily(15); clock = () => Date.now(); return { r, first: it[0] }; })()`);
  ok(tomorrow.r.kind === 'skill' && tomorrow.r.sk === 'f-sigma-sum' && tomorrow.r.reason.includes('hier'), `Lendemain : obstacle proposé en premier (« ${tomorrow.r.reason} »)`);
  ok(tomorrow.first.block === 'erreurs' && tomorrow.first.variantOf === 'f-sigma-sum' && tomorrow.first.id !== 'f.b3-sigma.t', `Lendemain : la séance commence par une variante sans aide (${tomorrow.first.id})`);

  // Détour depuis l'ancien parcours Statistics (même signal explicite)
  await freshDevice();
  await ev(`S.firstDone = true; S.pathPos.p1 = path('p1').steps.indexOf('p1-num-2-4'); S.settings.focus = 'cours'; S.settings.duration = 5; save(); render(); true`);
  await click('#go'); c = await playUntil(x => x.id === 'p1-num-2-4');
  await answerQ(c, '9');
  ok(await ev(`!!document.querySelector('#detour')`) && (await fb()).includes('indice'), 'Parcours Statistics : « 9 » (2 + 3 + 4) propose le même détour');
  await click('#detour'); await stepOnce(); await stepOnce();
  c = await cur(); ok(c.id === 'p1-num-2-4' && c.back, 'Retour à la somme du parcours après le détour');
  await ev(`S.session = null; save(); true`);

  // ---------- Erreur sans signal : détour sur la même compétence ----------
  await freshDevice(); await ev(`go('fond')`); await click('[data-lesson="a2-somme"]');
  c = await playUntil(x => x.id === 'f.a2-somme.t'); await answerQ(c, '5/7');
  ok((await fb()).includes('revoir le modèle') && await ev(`!!document.querySelector('#detour')`), 'Erreur non étiquetée : détour proposé sur la même compétence (carte + variante + retour)');
  await click('#detour'); c = await cur(); ok(c.id === 'f.a2-somme.carte', 'Carte de la leçon en premier');
  await ev(`S.session = null; save(); true`);

  // ---------- Double appui ----------
  await freshDevice(); await ev(`go('fond')`); await click('[data-lesson="a2-equiv"]');
  c = await playUntil(x => x.kind === 'q' && x.q.type === 'choice');
  await click(`#stage .opt[data-k="${c.q.answer}"]`);
  const nA = await ev(`S.attempts.length`);
  await doubleTap('#check');
  ok(await ev(`S.attempts.length === ${nA + 1} && S.session.idx === ${c.idx}`), 'Double appui sur Valider : une seule tentative, on reste sur la question');
  await doubleTap('#cont');
  ok(await ev(`S.session.idx === ${c.idx + 1}`), 'Double appui sur Continuer : on avance d’un seul élément');
  await ev(`S.session = null; save(); true`);

  // ---------- Maîtrise durable et frontières de date (heure locale) ----------
  const D = await ev(`(() => {
    const T = (d, h, m) => new Date(2026, 11, d, h, m).getTime();
    const mk = (q, t, o = {}) => ({ t, q, s: 'f-frac-equiv', ok: true, help: false, ctx: 'fond', ...o });
    const st = list => { S.attempts = list; return skillInfo('f-frac-equiv').state; };
    const r = {
      minuit: st([mk('f.a2-equiv.t', T(2, 23, 50)), mk('f.a2-equiv.r1', T(3, 0, 10))]),
      lendemain: st([mk('f.a2-equiv.t', T(2, 20, 0)), mk('f.a2-equiv.r1', T(3, 8, 30))]),
      memeJour: st([mk('f.a2-equiv.t', T(2, 8, 0)), mk('f.a2-equiv.r1', T(2, 21, 0))]),
      memeExo: st([mk('f.a2-equiv.t', T(2, 8, 0)), mk('f.a2-equiv.t', T(4, 8, 0))]),
      aide: st([mk('f.a2-equiv.t', T(2, 8, 0)), mk('f.a2-equiv.r1', T(4, 8, 0), { help: true })]),
      diag: st([mk('dg-03-fractions-egales', T(2, 8, 0), { ctx: 'diag', d: 1 }), mk('f.a2-equiv.r1', T(4, 8, 0))]),
      guide: st([mk('f.a2-equiv.s3', T(2, 8, 0), { g: 1 }), mk('f.a2-equiv.r1', T(4, 8, 0))]),
    };
    S.attempts = [mk('f.a2-equiv.t', T(2, 22, 0))];
    const due = at => { clock = () => at; const x = dueSkills().find(d => d.sk === 'f-frac-equiv'); clock = () => Date.now(); return !!x; };
    r.due2359 = due(T(2, 23, 59)); r.due0001 = due(T(3, 0, 1));
    S.attempts.push(mk('f.a2-equiv.r1', T(3, 9, 0)));
    r.gap = reviewPlan('f-frac-equiv'); r.due5 = due(T(5, 12, 0)); r.due6 = due(T(6, 0, 5));
    S.attempts = [mk('f.a2-equiv.t', T(2, 9, 0), { ok: false })]; r.err = reviewPlan('f-frac-equiv').due;
    S.attempts = []; return r; })()`);
  ok(D.minuit !== 'mastered', '23 h 50 puis 0 h 10 : deux dates mais pas un vrai « autre jour » → pas acquis');
  ok(D.lendemain === 'mastered', '20 h puis 8 h 30 le lendemain, deux exercices différents sans aide → acquis');
  ok(D.memeJour !== 'mastered' && D.memeExo !== 'mastered' && D.aide !== 'mastered', 'Même jour, même exercice, ou avec aide → pas acquis');
  ok(D.diag !== 'mastered' && D.guide !== 'mastered', 'Une réponse de diagnostic ou une étape guidée ne compte pas');
  ok(!D.due2359 && D.due0001, 'Première révision dès le lendemain : pas à 23 h 59, oui à 0 h 01');
  ok(D.gap.gap === 3 && D.gap.due === '2026-12-06' && !D.due5 && D.due6, 'Deux jours de réussite → révision 3 jours après (06/12), pas avant');
  ok(D.err === '2026-12-03', 'Après une erreur : révision le lendemain');

  // ---------- Séances 5 / 15 / 30 : bases d'abord, pont de cours à l'approche d'une date ----------
  await freshDevice();
  const P = await ev(`(() => { S.firstDone = true; S.fond.done['a1-signes'] = { at: Date.now() };
    const sum = items => { const L = new Set(); let m = 0; for (const it of items) { if (it.les) { if (!L.has(it.les)) { L.add(it.les); m += F.lessons[it.les].minutes; } } else m += itemMin(it); } return Math.round(m * 10) / 10; };
    const first = items => items.find(it => it.block !== 'erreurs' && it.block !== 'echauffement');
    const run = () => [5, 15, 30].map(d => { const it = buildDaily(d); const f = first(it);
      return { d, min: sum(it), first: f?.les ? 'fond' : f?.block, les: !!f?.les, pont: it.filter(x => x.block === 'pont').length, cours: it.filter(x => ['parcours', 'pont'].includes(x.block)).length,
        basesMin: sum(it.filter(x => x.les || ['bases', 'echauffement'].includes(x.block))), pontMin: sum(it.filter(x => x.block === 'pont')) }; });
    const out = { none: run() };
    S.settings.exams = [{ date: addDays(dayKey(), 5), label: 'Partiel Stats' }]; out.soon = run();
    S.settings.exams = [{ date: addDays(dayKey(), 14), label: 'Partiel Stats' }]; out.j14 = buildDaily(5).some(x => x.block === 'pont');
    S.settings.exams = [{ date: addDays(dayKey(), 15), label: 'Partiel Stats' }]; out.j15 = buildDaily(5).some(x => x.block === 'pont');
    S.settings.exams = [{ date: addDays(dayKey(), 5), label: 'Partiel Stats' }];
    S.settings.focus = 'bases'; out.bases = buildDaily(15).filter(x => ['parcours', 'pont'].includes(x.block)).length;
    S.settings.focus = 'cours'; out.cours = buildDaily(15).filter(x => x.les || x.block === 'bases').length;
    S.settings.focus = 'mix'; save(); return out; })()`);
  ok(P.none.every(x => x.min <= x.d + 1.5), `Durées respectées sans examen : ${P.none.map(x => x.d + ' → ' + x.min + ' min').join(', ')}`);
  ok(P.none.every(x => x.les && x.pont === 0), 'Sans examen : chaque séance commence par une activité des fondations, aucun pont');
  ok(P.none[0].cours === 0, 'Séance de 5 min sans examen : uniquement des bases');
  ok(P.soon.every(x => x.pont >= 1 && ['fond', 'bases'].includes(x.first) && x.basesMin >= x.pontMin - 1), `Examen dans 5 jours : bases d’abord puis pont de cours (bases/pont en min : ${P.soon.map(x => x.basesMin + '/' + x.pontMin).join(', ')})`);
  ok(P.soon[0].pont === 1, 'Séance de 5 min avec examen : un seul pas vers le cours');
  ok(P.soon.every(x => x.min <= x.d + 1.5), `Durées respectées avec examen : ${P.soon.map(x => x.d + ' → ' + x.min + ' min').join(', ')}`);
  ok(P.j14 && !P.j15, 'Frontière : pont à J-14, pas à J-15 (dates locales)');
  ok(P.bases === 0 && P.cours === 0, 'Choix « Bases » : pas de cours ; choix « Cours » : pas de bases');
  await ev(`render(); true`);
  await click('.dur button[data-d="15"]');
  txt = await ev(`document.querySelector('.hero').innerText`);
  ok(txt.includes('Pont vers ton examen') && txt.includes('Fondations :') && txt.includes('Partiel Stats'), 'Accueil : l’aperçu montre l’activité des fondations et le pont vers « Partiel Stats »');
  await click('.focus button[data-focus="cours"]'); ok(await ev(`S.settings.focus === 'cours' && !document.querySelector('.hero').innerText.includes('Fondations :')`), 'Bouton « Cours » : séance de cours');
  await click('.focus button[data-focus="mix"]');
  await shot('seance-15-pont');

  // ---------- Séance du jour interrompue puis reprise ----------
  await click('#go');
  c = await playUntil(x => x.kind === 'q' && x.q?.type === 'number');
  await typeKeys('12');
  const at = await ev(`S.session.idx`);
  await click('#quit'); await reload();
  ok((await body()).includes(`Reprendre · ${at + 1}/`), 'Séance du jour interrompue : « Reprendre » à la bonne place');
  await click('#go');
  ok(await ev(`S.session.idx === ${at} && S.session.cur.vals.f[0] === '12' && document.querySelector('#stage .field').textContent === '12'`), 'Reprise : même question, saisie en cours conservée');
  await ev(`S.session = null; save(); true`);

  // ---------- Import d'une ancienne sauvegarde (v0.4.0, données v1) ----------
  const old = {
    app: 'declic-maths', exported: '2026-12-01T20:00:00.000Z', data: {
      v: 1, created: 1764500000000, seen: { 'p1-q-x2': 2 }, flashSeen: {}, pathPos: { p1: 3, bases: 12 },
      attempts: [
        { t: 1764540000000, q: 'd-frac-1', s: 'fractions', ok: true, help: false, ctx: 'diag' },
        { t: 1764541000000, q: 'p1-q-x2', s: 'idx-read', ok: true, help: false, ctx: 'parcours' },
        { t: 1764627000000, q: 'pool-idx-1', s: 'idx-read', ok: true, help: false, ctx: 'erreurs' },
        { t: 1764628000000, q: 'f.a2-equiv.t', s: 'f-frac-equiv', ok: false, help: false, ctx: 'fond' }],
      days: { '2026-11-30': { items: 9, sec: 400, sessions: 1 }, '2026-12-01': { items: 4, sec: 200, sessions: 1 } },
      diag: { idx: 8, results: { 'pool-en-1': 'ok', 'd-frac-1': 'ok', 'd-sign-1': 'bloque' }, done: true },
      videos: {}, videoOfDay: null, settings: { duration: 15, exams: [{ date: '2026-12-14', label: 'Partiel Stats' }, { date: '2027-01-11', label: 'Finals' }] },
      firstDone: true, lastExport: null, fond: { done: { 'a1-signes': { at: 1764628500000, results: { clean: 3, help: 0, fail: 0 } } }, pred: {} }, parked: null,
      session: { id: 1764629000000, mode: 'daily', duration: 15, idx: 1, started: 1764629000000, results: { clean: 1, help: 0, fail: 0 },
        items: [{ id: 'p1-lesson-indice', kind: 'q', block: 'parcours', pathId: 'p1', pathIdx: 0 }, { id: 'p1-q-x2', kind: 'q', block: 'parcours', pathId: 'p1', pathIdx: 1 }],
        cur: { key: '1:p1-q-x2', tries: 0, hint: false, steps: 0, solved: false, failed: false, shown: 1764629100000, vals: { k: 1 } } } } };
  await freshDevice();
  const keep = await ev(`localStorage.getItem('declic-maths')`);
  for (const [label, str] of [['JSON illisible', '{pas du json'], ['version plus récente', JSON.stringify({ ...old, data: { ...old.data, v: 99 } })], ['tentatives manquantes', JSON.stringify({ ...old, data: { ...old.data, attempts: undefined } })], ['autre appli', JSON.stringify({ app: 'autre', data: old.data })]]) {
    const r = await ev(`(() => { const r = checkImport(${JSON.stringify(str)}); importString(${JSON.stringify(str)}); return { err: r.err, same: localStorage.getItem('declic-maths') === ${JSON.stringify(keep)} }; })()`);
    ok(r.err && r.same, `Import refusé (${label}) avec un message explicite, progression intacte`);
  }
  ok((await ev(`checkImport(${JSON.stringify(JSON.stringify({ ...old, data: { ...old.data, v: 99 } }))}).err`)).includes('plus récente'), 'Message « version plus récente » affiché pour une sauvegarde v99');
  await ev(`go('more')`); await ev(`document.querySelector('#paste').closest('details').open = true; document.querySelector('#paste').value = ${JSON.stringify(JSON.stringify(old))}; true`);
  await click('#pasteok');
  ok(await waitFor(`S.v === 2 && S.attempts.length === 4`), 'Ancienne sauvegarde importée par le bouton (confirmation acceptée)');
  const m = await ev(`({ S: JSON.parse(JSON.stringify(S)), backup: !!localStorage.getItem('declic-maths-avant-import'), twice: JSON.stringify(migrate(JSON.parse(JSON.stringify(S)))) === JSON.stringify(S) })`);
  ok(JSON.stringify(m.S.attempts.map(a => a.t)) === JSON.stringify(old.data.attempts.map(a => a.t)), 'Migration : horodatages des tentatives inchangés');
  ok(JSON.stringify(m.S.days) === JSON.stringify(old.data.days) && JSON.stringify(m.S.settings.exams) === JSON.stringify(old.data.settings.exams), 'Migration : jours et dates d’examen locaux inchangés');
  ok(JSON.stringify(m.S.pathPos) === JSON.stringify(old.data.pathPos) && m.S.fond.done['a1-signes'] && m.S.settings.duration === 15 && m.S.firstDone, 'Migration : parcours, activités faites, durée conservés');
  ok(m.S.attempts[0].d === 1 && m.S.diagV1?.results['d-sign-1'] === 'bloque' && m.S.diag.idx === 0 && !m.S.diag.done, 'Ancien diagnostic gardé à part (consultable), nouveau diagnostic disponible');
  ok(m.twice && m.backup, 'Migration répétable ; copie de la progression précédente gardée');
  ok(await ev(`evidence('f-idx-value').length === 2 && evidence('f-frac-equiv').length === 1`), 'Preuves de l’ancien fil reprises seulement par correspondance documentée (idx-read → indice/valeur)');
  await click('#tabs button[data-tab="home"]');
  ok((await body()).includes('Reprendre · 2/2'), 'Séance ancienne interrompue : reprise proposée');
  await click('#go');
  ok(await ev(`S.session.items[S.session.idx].id === 'p1-q-x2' && document.querySelector('#stage .opt.sel')?.dataset.k === '1'`), 'Séance ancienne reprise à la question près, choix en cours conservé');
  await ev(`S.session = null; save(); go('progress'); true`);
  const evid = await ev(`[...document.querySelectorAll('.evid')].map(e => e.textContent)`);
  ok(evid.includes('2 sans aide') && evid.includes('1 erreur'), `Progrès : preuves classées par compétence (${evid.join(' | ')})`);

  // ---------- Hors ligne : relancer l'appli serveur coupé ----------
  await freshDevice();
  await stopServer();
  await reload();
  ok(await waitFor(`!!document.querySelector('#startcard')`, 8000), 'Serveur coupé : l’appli démarre (hors ligne)');
  ok(await ev(`C.meta.diagnostic.length === 10 && typeof recommend === 'function'`), 'Hors ligne : diagnostic et suivi chargés depuis le cache');
  await click('#start-diag'); c = await cur(); await answerQ(c); await click('#cont');
  ok(await ev(`S.diag.results['dg-01-signes'] === 'ok'`) && (await stored()).diag.results['dg-01-signes'] === 'ok', 'Hors ligne : réponse du diagnostic enregistrée');
  await click('#quit'); await reload();
  ok((await body()).includes('Reprendre'), 'Hors ligne : relancé, la reprise est proposée');
  await shot('hors-ligne');
} catch (e) {
  fail++; console.log('✗ ERREUR', e.message, (e.stack || '').split('\n').slice(1, 3).join(' '));
} finally {
  console.log(`\n${pass} réussi(s), ${fail} échec(s). Captures : ${TMP}`);
  chrome.kill(); await stopServer();
  process.exit(fail ? 1 : 0);
}

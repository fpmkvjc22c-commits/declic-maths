// Test de bout en bout du lot 5 des fondations (ponts C1 Statistics, C2 Foundations, C3 Linear Algebra I : 12 leçons) dans Chrome sans fenêtre.
// Profil neuf : trois trajets complets des bases jusqu'à chaque cours, contrôles ciblés (conventions, pièges, manipulations), 320 px, hors ligne.
// Usage : node scripts/e2e-lot5.mjs [dossier-temporaire]   (captures d'écran écrites dans ce dossier)
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TMP = process.argv[2] || mkdtempSync(join(tmpdir(), 'declic-lot5-'));
const PORT = +(process.env.E2E_PORT || 8771), DBG = +(process.env.E2E_DBG || 9338), URL0 = `http://127.0.0.1:${PORT}/`;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (cond, label) => { cond ? pass++ : fail++; console.log(cond ? '✓' : '✗', label); };

let server = null;
function serve(dir) { server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: dir, stdio: 'ignore' }); return sleep(700); }
function stopServer() { if (server) { server.kill(); server = null; } return sleep(400); }
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${join(TMP, 'profil')}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });
let ws, seq = 0; const pending = new Map(); const handlers = [];
async function connect() {
  for (let k = 0; k < 40; k++) { try { const l = await (await fetch(`http://127.0.0.1:${DBG}/json/list`)).json(); const p = l.find(t => t.type === 'page'); if (p) return p.webSocketDebuggerUrl; } catch {} await sleep(250); }
  throw new Error('Chrome introuvable');
}
const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
async function ev(expr) { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; }
async function waitFor(expr, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { try { if (await ev(expr)) return true; } catch {} await sleep(150); } return false; }
async function click(sel, text) {
  const pt = await ev(`(() => { const els = [...document.querySelectorAll(${JSON.stringify(sel)})].filter(e => ${text ? `e.textContent.includes(${JSON.stringify(text)})` : 'true'} && (e.offsetParent !== null || e instanceof SVGElement));
    const e = els[0]; if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!pt) throw new Error('élément introuvable : ' + sel + (text ? ' « ' + text + ' »' : ''));
  await sleep(240); // lot 4 : pas de clic dans les 200 ms qui suivent un affichage (garde anti double appui)
  for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
  await sleep(240); // lot 4 : au-delà de la garde anti double appui (200 ms)
}
async function press(key) { // vraie touche clavier
  const codes = { Enter: 13, ArrowLeft: 37, ArrowRight: 39, Tab: 9, Backspace: 8 };
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: codes[key], ...(key === 'Enter' ? { text: '\r' } : {}) });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: codes[key] });
  await sleep(150);
}
const cur = () => ev(`(() => { const s = S.session; if (!s) return null; const it = s.items[s.idx]; return it ? { id: it.id, kind: it.kind, idx: s.idx, n: s.items.length, q: C.q[it.id] || null, mode: s.mode } : null; })()`);
const fb = () => ev(`document.querySelector('#fb')?.innerText || ''`);
let WIDTH = 390;
const noOverflow = () => ev(`document.documentElement.scrollWidth <= ${WIDTH}`);
let shotN = 0;
async function shot(name) { const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); const f = join(TMP, `${String(++shotN).padStart(2, '0')}-${name}.png`); writeFileSync(f, Buffer.from(r.data, 'base64')); return f; }
async function typeKeys(str) { for (const ch of String(str)) await click(`#dock [data-key="${ch === '.' ? ',' : ch}"]`); }
async function clearField() { for (let k = 0; k < 10 && await ev(`!!S.session.cur.vals.f[0]`); k++) await click('#dock [data-key="del"]'); }
async function answerQ(c) { // bonne réponse, avec de vrais clics ou touches
  const q = c.q;
  if (q.type === 'choice') await click(`#stage .opt[data-k="${q.answer}"]`);
  if (q.type === 'rows') for (const i of q.answer) await click(`#stage tbody tr[data-i="${i}"]`);
  if (q.type === 'number') { await clearField(); await typeKeys(q.answer.replace('-', '')); if (q.answer.startsWith('-')) await click('#dock [data-key="-"]'); }
  if (q.type === 'place') { const d = await ev(`Math.round((fNum(C.q[${JSON.stringify(c.id)}].answer) - S.session.cur.vals.pos) * C.q[${JSON.stringify(c.id)}].model.den)`); for (let k = 0; k < Math.abs(d); k++) await press(d > 0 ? 'ArrowRight' : 'ArrowLeft'); }
  await click('#check');
}
const overflow = []; const shots = new Set();
async function stepOnce() { // traite l'élément en cours de l'activité (bonne réponse, vrais clics)
  const c = await cur(); if (!c || !c.mode.startsWith('lesson:')) return false;
  if (!(await noOverflow())) overflow.push(`${c.id} (${WIDTH} px)`);
  if (c.kind === 'fstep') {
    const st = await ev(`(() => { const [l, s] = ${JSON.stringify(c.id)}.split('#'); return s === 'intro' ? { type: 'intro' } : F.lessons[l].steps.find(x => x.id === s); })()`);
    if (st.type === 'predict') await click(`#stage .opt[data-k="${st.expect}"]`);
    if (st.type === 'explore') {
      const path = await ev(`(() => { const [l, s] = ${JSON.stringify(c.id)}.split('#'); const st = F.lessons[l].steps.find(x => x.id === s); let fr = [{ st: S.session.cur?.fs?.st || fDerive(JSON.parse(JSON.stringify(st.model))), p: [] }];
        if (S.session.cur?.fs?.done) return [];
        for (let d = 0; d < 6; d++) { const nx = []; for (const n of fr) for (let k = 0; k < st.actions.length; k++) { const r = fApply(n.st, st.actions[k]); if (r.refuse) continue; if (fx(st.goal, r.st)) return [...n.p, k]; nx.push({ st: r.st, p: [...n.p, k] }); } fr = nx; } return null; })()`);
      for (const k of path) await click(`#stage [data-a="${k}"]`);
      if (!(await noOverflow())) overflow.push(`${c.id} après manipulation`);
      if (!shots.has(c.id)) { shots.add(c.id); await shot(c.id.replace('#', '-')); }
    }
    await click('#ok');
  } else { await answerQ(c); await click('#cont'); }
  return true;
}
async function playUntil(id) { for (let g = 0; g < 30; g++) { const c = await cur(); if (!c || c.id === id) return c; await stepOnce(); } throw new Error('étape introuvable : ' + id); }
async function finishLesson() { for (let g = 0; g < 40; g++) if (!(await stepOnce())) return; }
async function openLesson(lid) { await ev(`go('fond')`); await click(`[data-lesson="${lid}"]`); }
async function retype(str) { await clearField(); await typeKeys(str); await click('#check'); }
const svgText = () => ev(`[...document.querySelectorAll('#stage .fmodel svg')].map(s => s.getAttribute('aria-label') + ' ' + s.textContent).join(' ')`);
const done = lid => waitFor(`document.body.innerText.includes('Activité terminée') && !!S.fond.done[${JSON.stringify(lid)}]`);

async function typeReal(str) { // vraies touches clavier (chiffres, virgule, signe moins)
  for (const ch of String(str)) { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch }); await sleep(60); }
}
const focusEl = sel => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.focus(); return document.activeElement === e; })()`);
const activeText = () => ev(`document.activeElement?.textContent || ''`);

const say = () => ev(`document.querySelector('#fsay')?.innerText || ''`);
const fbAll = () => ev(`document.querySelector('#fb')?.textContent || ''`);
const exploreId = lid => ev(`'${lid}#' + F.lessons['${lid}'].steps.find(s => s.type === 'explore').id`);
const COURSES = { Statistics: 'C1', Foundations: 'C2', 'Linear Algebra I': 'C3' };

try {
  ws = new WebSocket(await connect());
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } else handlers.forEach(h => h(d)); };
  await new Promise(r => ws.onopen = r);
  await send('Page.enable'); await send('Runtime.enable');
  handlers.push(d => { if (d.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true }); });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await serve(ROOT);
  await send('Page.navigate', { url: URL0 });
  ok(await waitFor(`!!document.querySelector('#start-act')`), 'Profil neuf : accueil « Par où commencer ? »');
  ok(await waitFor(`document.body.innerText.includes('Prêt hors ligne')`, 15000), 'Cache hors ligne prêt');

  // 1. Structure : 15 ponts (dont 3 « deux variables » ajoutés le 08/12), 42 activités, prérequis, transfert + 2 variantes
  const ids = await ev(`F.modules.filter(m => /^C/.test(m.id)).flatMap(m => m.lessons.map(L => L.id))`);
  ok(ids.length === 15 && await ev(`F.order.length === 42`), `15 ponts (${ids.join(', ')}) → 42 activités en tout`);
  ok(await ev(`F.modules.find(x => x.id === 'C1').lessons.length === 7 && ['C2', 'C3'].every(m => F.modules.find(x => x.id === m).lessons.length === 4)`), '7 leçons pour Statistics, 4 pour les deux autres cours');
  ok(await ev(`${JSON.stringify(ids)}.every(id => { const L = F.lessons[id]; return L.bridge && L.prereq.length && L.prereq.every(p => F.lessons[p]) && C.q['f.' + id + '.t'] && C.q['f.' + id + '.r1'] && C.q['f.' + id + '.r2'] && !C.q['f.' + id + '.t'].guided; })`), 'Chaque pont : cours relié, prérequis existants, transfert autonome et 2 variantes de révision');

  // 2. Trois trajets complets, des bases jusqu'au cours, sur la carte (vrais clics, profil neuf)
  for (const [course, mod] of Object.entries(COURSES)) {
    const cs = await ev(`F.modules.find(m => m.id === '${mod}').lessons.map(L => L.id)`);
    const path = await ev(`(() => { const out = new Set(); const add = id => { (F.lessons[id].prereq || []).forEach(add); out.add(id); }; ${JSON.stringify(cs)}.forEach(add); return F.order.filter(id => out.has(id)); })()`);
    const firstC = cs[0];
    ok(!(await ev(`lessonReady('${firstC}')`)) || (await ev(`F.lessons['${firstC}'].prereq.every(p => S.fond.done[p])`)), `${course} : « ${firstC} » attend ses prérequis tant qu’ils ne sont pas faits`);
    const played = [];
    for (const lid of path) {
      if (await ev(`!!S.fond.done['${lid}']`)) continue;
      if (lid.startsWith('c')) ok(await ev(`lessonReady('${lid}')`), `${course} : prérequis de ${lid} faits avant de l’ouvrir (${await ev(`F.lessons['${lid}'].prereq.join(', ')`)})`);
      await openLesson(lid);
      if (lid.startsWith('c')) { const intro = await ev(`document.querySelector('#stage').innerText`); ok(intro.includes('Pont vers ' + course) && intro.includes('S’appuie sur') && intro.includes('✓'), `${lid} : objectif avec le pont vers ${course} et ses prérequis cochés`); }
      await finishLesson(); ok(await done(lid), `${course} : ${lid} jouée de bout en bout`); played.push(lid);
    }
    ok(await ev(`${JSON.stringify(cs)}.every(id => S.fond.done[id])`), `Trajet ${course} complet : ${played.join(' → ')}`);
  }
  ok(overflow.length === 0, `Aucun débordement à 390 px${overflow.length ? ' — ' + overflow.slice(0, 5) : ''}`);

  // 3. Carte du programme : chaque pont est accessible depuis son chapitre
  await ev(`go('path')`);
  const chips = await ev(`[...document.querySelectorAll('.fbr [data-flesson]')].map(b => b.dataset.flesson)`);
  ok(ids.every(id => chips.includes(id)), `Carte du programme : les 15 ponts sous leur chapitre (${chips.length} boutons)`);
  ok(await ev(`[...document.querySelectorAll('.fbr [data-flesson]')].every(b => b.classList.contains('ok'))`), 'Ponts cochés ✓ sur la carte après les trajets');
  await shot('carte-programme-ponts');
  await click('.fbr [data-flesson="c3-systeme"]'); ok(await ev(`S.session.mode === 'lesson:c3-systeme'`), 'Un bouton de la carte ouvre le pont');
  await click('#quit');

  // 4. Contrôles ciblés
  // 4a. Moyenne pondérée : point d'équilibre, puis « diviser par le nombre de lignes »
  await openLesson('c1-ponderee'); await playUntil(await exploreId('c1-ponderee'));
  await click('#stage [data-a="0"]'); await click('#stage [data-a="0"]');
  ok((await fb()).includes('penche à droite') && (await say()).includes('gauche : 2') && (await say()).includes('droite : 4'), 'Pivot en 6 : « ça penche à droite » (2 contre 4)');
  await click('#stage [data-a="1"]');
  ok((await say()).includes('6,333') && await ev(`S.session.cur.fs.done`), 'Pivot en 19/3 : écarts égaux, équilibre atteint');
  await shot('c1-ponderee-equilibre');
  await playUntil('f.c1-ponderee.s4'); await typeKeys('40'); await click('#check');
  ok((await fb()).includes('nombre de lignes') && await ev(`!!document.querySelector('#detour')`), 'Moyenne : 40 → « tu as divisé par le nombre de lignes » + détour vers « bon nombre de termes »');
  await retype('12'); ok(await ev(`!!document.querySelector('.fb.ok')`), 'Moyenne 12 acceptée');
  await click('#cont'); await finishLesson();

  // 4b. Médiane : la valeur extrême s'éloigne
  await openLesson('c1-mediane'); await playUntil(await exploreId('c1-mediane'));
  await click('#stage [data-a="0"]'); await click('#stage [data-a="0"]');
  ok((await say()).includes('moyenne 7') && (await say()).includes('médiane 5') && (await svgText()).includes('médiane 5'), '7 → 17 : moyenne 7, médiane 5 (repères dessinés)');
  await shot('c1-mediane-extreme');
  await playUntil('f.c1-mediane.s4'); await typeKeys('23/2'); await click('#check');
  ok((await fb()).includes('non triée'), 'Médiane : 23/2 → « liste non triée »');
  await retype('8,5'); ok(await ev(`!!document.querySelector('.fb.ok')`), 'Médiane 8,5 acceptée');
  await click('#cont'); await finishLesson();

  // 4c. Variance : convention écrite dans la consigne et dans la correction ; n − 1 refusé avec explication
  await openLesson('c1-dispersion'); await playUntil(await exploreId('c1-dispersion'));
  for (let k = 0; k < 3; k++) await click('#stage [data-a="0"]');
  ok((await say()).includes('n = 3') && (await say()).includes('10,667'), 'Série 1, 5, 9 : variance « en divisant par n = 3 » = 10,667');
  await shot('c1-dispersion-ecarts');
  await playUntil('f.c1-dispersion.t');
  ok((await ev(`document.querySelector('#stage').innerText`)).includes('on divise par n'), 'Transfert : la consigne annonce la division par n');
  await typeKeys('26/3'); await click('#check');
  ok((await fb()).includes('n − 1') && (await fb()).includes('n = 4'), 'Variance 26/3 → « c’est l’autre convention, divise par n = 4 »');
  await retype('6,5');
  ok(await ev(`!!document.querySelector('.fb.ok')`) && (await fbAll()).includes('division par n = 4'), 'Variance 6,5 acceptée ; la correction rappelle « division par n = 4 »');
  await click('#cont');

  // 4d. Foundations : construire un sous-ensemble, tester un « pour tout »
  await openLesson('c2-ensembles'); await playUntil(await exploreId('c2-ensembles'));
  await click('#stage [data-a="2"]'); ok((await fb()).includes('impair'), 'Ensemble : prendre 3 → « un seul élément hors de P suffit »');
  await click('#stage [data-a="6"]'); await click('#stage [data-a="1"]'); await click('#stage [data-a="5"]');
  ok((await say()).includes('{2, 6}') && (await say()).includes('⊂ P') && await ev(`S.session.cur.fs.done`), 'B = {2, 6} ⊂ P');
  await shot('c2-ensembles'); await click('#quit');
  await openLesson('c2-quantif'); await playUntil(await exploreId('c2-quantif'));
  for (let k = 0; k < 3; k++) await click('#stage [data-a="0"]');
  ok((await say()).includes('x = 0') && (await say()).includes('✗') && await ev(`S.session.cur.fs.done`), '« pour tout x, x² > 0 » : contre-exemple x = 0 trouvé');
  await click('#quit');

  // 4e. Linear Algebra : copie de flèche, coefficient négatif, ligne 3 refusée, point sur une seule droite
  await openLesson('c3-vecteur'); await playUntil(await exploreId('c3-vecteur'));
  ok((await svgText()).includes('flèche copie de (3 ; −1) à (6 ; 1)'), 'Vecteur : flèche dessinée et annoncée (de (3 ; −1) à (6 ; 1))');
  for (const k of [0, 0, 0, 3]) await click(`#stage [data-a="${k}"]`);
  ok((await say()).includes('arrive en (3 ; 2)') && await ev(`S.session.cur.fs.done`), 'Copie glissée à l’origine : arrivée (3 ; 2) = composantes');
  await shot('c3-vecteur'); await click('#quit');
  await openLesson('c3-combinaison'); await playUntil(await exploreId('c3-combinaison'));
  await click('#stage [data-a="0"]'); await click('#stage [data-a="0"]');
  ok((await fb()).includes('seul') && (await say()).includes('(4 ; 2)'), 'a = 2, b = 0 : arrivée (4 ; 2), retour « il manque −v »');
  await click('#stage [data-a="3"]');
  ok((await say()).includes('(5 ; 1)') && await ev(`S.session.cur.fs.done`), 'b = −1 : cible (5 ; 1) atteinte avec un coefficient négatif');
  await shot('c3-combinaison'); await click('#quit');
  await openLesson('c3-matrice'); await playUntil(await exploreId('c3-matrice'));
  await click('#stage [data-a="0"]'); await click('#stage [data-a="0"]');
  ok((await fb()).includes('que 2 lignes'), 'Matrice 2 × 3 : « ligne 3 » refusée, « A n’a que 2 lignes »');
  await click('#stage [data-a="2"]'); await click('#stage [data-a="2"]');
  ok((await say()).includes('= 4') && await ev(`!!document.querySelector('.mtab td.hit') && S.session.cur.fs.done`), 'a₂₃ = 4 mis en avant');
  await shot('c3-matrice');
  await playUntil('f.c3-matrice.s5'); await typeKeys('14'); await click('#check');
  ok((await fb()).includes('−3'), 'Produit : 14 → « 3 × (−1) = −3 »');
  await retype('8'); await click('#cont'); await click('#quit');
  await openLesson('c3-systeme'); await playUntil(await exploreId('c3-systeme'));
  for (const k of [0, 0, 0]) await click(`#stage [data-a="${k}"]`);
  ok((await fb()).includes('seulement') && (await say()).includes('x + y = 5 ✓'), 'Point (4 ; 1) : sur une seule droite, retour ciblé');
  await click('#stage [data-a="1"]'); await click('#stage [data-a="2"]');
  ok((await say()).includes('x − y = 1 ✓') && await ev(`S.session.cur.fs.done`), '(3 ; 2) vérifie les deux équations');
  await shot('c3-systeme'); await click('#quit');

  // 5. Petit écran 320 px : les 15 ponts rejoués, contrôle des débordements et des dessins
  WIDTH = 320; await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 2, mobile: true });
  const svgOut = [];
  for (const lid of ids) {
    await openLesson(lid);
    for (let g = 0; g < 40; g++) {
      const bad = await ev(`[...document.querySelectorAll('#stage .fmodel svg')].some(s => { const b = s.getBBox(), v = s.viewBox.baseVal; return b.x < -1 || b.x + b.width > v.width + 1 || b.y + b.height > v.height + 1; })`);
      if (bad) svgOut.push((await cur())?.id);
      if (!(await stepOnce())) break;
    }
  }
  ok(overflow.length === 0, `Aucun débordement de l’écran à 320 px sur les 15 ponts${overflow.length ? ' — ' + overflow.slice(0, 5) : ''}`);
  ok(svgOut.length === 0, `Aucun dessin qui sort de son cadre à 320 px${svgOut.length ? ' — ' + [...new Set(svgOut)].slice(0, 6) : ''}`);
  await openLesson('c1-dispersion'); await playUntil(await exploreId('c1-dispersion')); await shot('320-dispersion');
  await openLesson('c3-matrice'); await playUntil('c3-matrice#s3'); await shot('320-produit');
  WIDTH = 390; await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

  // 6. Hors connexion : ponts en cache, manipulation et variantes de révision
  await ev(`go('home')`); await stopServer();
  await send('Page.reload'); await waitFor(`!!document.querySelector('#go')`, 8000);
  ok(await ev(`document.body.innerText.includes('Prêt hors ligne') && F.order.length === 42`), 'Serveur coupé : 42 activités chargées depuis le cache');
  await openLesson('c3-combinaison'); await playUntil(await exploreId('c3-combinaison')); await click('#stage [data-a="0"]');
  ok(await ev(`S.session.cur.fs.st.a === 1`), 'Hors ligne : le coefficient a se règle');
  await click('#quit'); await click('#tabs [data-tab="progress"]');
  for (const sk of ['f-stat-spread', 'f-logic-proof', 'f-sys-check']) {
    const n0 = await ev(`S.attempts.length`);
    await click(`[data-train="${sk}"]`); const c = await cur();
    ok(c.q && c.q.skill === sk && !c.q.guided, `Variante hors ligne de ${sk} (${c.id})`);
    await answerQ(c);
    ok(await ev(`!!document.querySelector('.fb.ok') && S.attempts.length === ${n0 + 1}`), `Réponse enregistrée hors ligne (${c.id})`);
    await click('#quit'); await click('#tabs [data-tab="progress"]');
  }
} catch (e) { fail++; console.log('✗ ERREUR', e.message); }
finally {
  console.log(`\nCaptures : ${TMP}\n${pass} réussis, ${fail} échoué(s).`);
  try { ws?.close(); } catch {}
  chrome.kill(); await stopServer();
  process.exit(fail ? 1 : 0);
}

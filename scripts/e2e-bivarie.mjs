// Test de bout en bout des 3 activités « deux variables » (c1-covariance, c1-correlation, c1-causalite, ajoutées le 08/12/2026) dans Chrome sans fenêtre.
// Profil neuf : prérequis joués par vrais clics, manipulations et pièges ciblés, carte du programme, 320 px, hors ligne. Ports : E2E_PORT / E2E_DBG.
// Usage : node scripts/e2e-bivarie.mjs [dossier-temporaire]   (captures d'écran écrites dans ce dossier)
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TMP = process.argv[2] || mkdtempSync(join(tmpdir(), 'declic-bivarie-'));
const PORT = +(process.env.E2E_PORT || 8772), DBG = +(process.env.E2E_DBG || 9339), URL0 = `http://127.0.0.1:${PORT}/`;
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

try {
  ws = new WebSocket(await connect());
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } else handlers.forEach(h => h(d)); };
  await new Promise(r => ws.onopen = r);
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await serve(ROOT);
  await send('Page.navigate', { url: URL0 });
  ok(await waitFor(`!!document.querySelector('#start-act')`), 'Profil neuf : accueil');
  ok(await waitFor(`document.body.innerText.includes('Prêt hors ligne')`, 15000), 'Cache hors ligne prêt');

  // 1. Structure
  const NEW = ['c1-covariance', 'c1-correlation', 'c1-causalite'];
  ok(await ev(`${JSON.stringify(NEW)}.every(id => F.lessons[id] && F.lessons[id].bridge.chapter === 'stat-bivarie' && C.q['f.' + id + '.t'] && C.q['f.' + id + '.r1'] && C.q['f.' + id + '.r2'])`), 'Trois activités « deux variables » reliées au chapitre Statistiques à deux variables, transfert + 2 variantes');
  ok(!(await ev(`lessonReady('c1-covariance')`)), 'c1-covariance attend ses prérequis sur un profil neuf');

  // 2. Trajet complet jusqu'à c1-causalite (vrais clics)
  const path = await ev(`(() => { const out = new Set(); const add = id => { (F.lessons[id].prereq || []).forEach(add); out.add(id); }; add('c1-causalite'); return F.order.filter(id => out.has(id)); })()`);
  for (const lid of path) {
    if (NEW.includes(lid)) break;
    await openLesson(lid); await finishLesson(); ok(await done(lid), `Prérequis ${lid} joué`);
  }
  // 2a. Covariance : produit d'écarts et pièges
  ok(await ev(`lessonReady('c1-covariance')`), 'c1-covariance ouverte une fois les prérequis faits');
  await openLesson('c1-covariance');
  const intro = await ev(`document.querySelector('#stage').innerText`);
  ok(intro.includes('Pont vers Statistics') && intro.includes('Statistiques à deux variables'), 'Objectif : pont vers Statistics · Statistiques à deux variables');
  await playUntil(await exploreId('c1-covariance'));
  ok((await say()).includes('produit : +4'), 'Point M(5 ; 13) : produit des écarts +4');
  await click('#stage [data-a="0"]'); await click('#stage [data-a="0"]');
  ok((await fb()).includes('un des écarts vaut 0'), 'M sur la droite x̄ = 3 : « un des écarts vaut 0 »');
  await click('#stage [data-a="0"]');
  ok((await say()).includes('produit : −2') && await ev(`S.session.cur.fs.done`), 'M(2 ; 13) : produit −2, but atteint');
  await shot('c1-covariance-quadrants');
  await playUntil('f.c1-covariance.s5'); await typeKeys('4'); await click('#check');
  ok((await fb()).includes('signe'), 'Produit 4 au lieu de −4 : retour sur le signe');
  await clearField(); await typeKeys('4'); await click('#dock [data-key="-"]'); await click('#check');
  ok(await ev(`!!document.querySelector('.fb.ok')`), 'Produit −4 accepté');
  await click('#cont');
  await playUntil('f.c1-covariance.t');
  ok((await ev(`document.querySelector('#stage').innerText`)).includes('on divise par n'), 'Transfert : la consigne annonce la division par n');
  await typeKeys('4'); await click('#check');
  ok((await fb()).includes('n − 1'), 'Covariance 4 → « tu as divisé par n − 1 »');
  await retype('3,2'); ok(await ev(`!!document.querySelector('.fb.ok')`), 'Covariance 3,2 acceptée');
  await click('#cont'); await finishLesson(); ok(await done('c1-covariance'), 'c1-covariance terminée');

  // 2b. Corrélation : un point isolé fait chuter r
  await openLesson('c1-correlation'); await playUntil(await exploreId('c1-correlation'));
  ok((await say()).includes('r ≈ 1'), 'Cinq points alignés : r ≈ 1');
  for (let k = 0; k < 4; k++) await click('#stage [data-a="0"]');
  ok((await say()).includes('0,24') && await ev(`S.session.cur.fs.done`), 'M(5 ; 2) : r ≈ 0,24, but atteint');
  await shot('c1-correlation-point-isole');
  await playUntil('f.c1-correlation.s4'); await typeKeys('6/7'); await click('#check');
  ok((await fb()).includes('produit des écarts-types'), 'r = 6/7 → « produit, pas somme »');
  await retype('0,6'); ok(await ev(`!!document.querySelector('.fb.ok')`), 'r = 0,6 accepté');
  await click('#cont');
  await playUntil('f.c1-correlation.t'); await typeKeys('0,8'); await click('#check');
  ok((await fb()).includes('signe'), 'r = 0,8 au lieu de −0,8 : retour sur le signe');
  await clearField(); await typeKeys('0,8'); await click('#dock [data-key="-"]'); await click('#check');
  ok(await ev(`!!document.querySelector('.fb.ok')`), 'r = −0,8 accepté');
  await click('#cont'); await finishLesson(); ok(await done('c1-correlation'), 'c1-correlation terminée');

  // 2c. Causalité
  await openLesson('c1-causalite'); await finishLesson(); ok(await done('c1-causalite'), 'c1-causalite terminée');
  ok(overflow.length === 0, `Aucun débordement à 390 px${overflow.length ? ' — ' + overflow.slice(0, 5) : ''}`);

  // 3. Carte du programme
  await ev(`go('path')`);
  const chips = await ev(`[...document.querySelectorAll('.fbr [data-flesson]')].map(b => b.dataset.flesson)`);
  ok(NEW.every(id => chips.includes(id)), 'Carte du programme : les 3 activités sous « Statistiques à deux variables »');
  await shot('carte-deux-variables');

  // 4. 320 px
  WIDTH = 320; await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 700, deviceScaleFactor: 2, mobile: true });
  for (const lid of NEW) { await openLesson(lid); await finishLesson(); }
  ok(overflow.length === 0, `Aucun débordement à 320 px${overflow.length ? ' — ' + overflow.slice(0, 5) : ''}`);

  // 5. Hors ligne
  WIDTH = 390; await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await stopServer(); await send('Page.reload', { ignoreCache: false });
  ok(await waitFor(`document.body.innerText.includes('Prêt hors ligne') && F.order.length === 42`, 15000), 'Serveur coupé : 42 activités chargées depuis le cache');
  await openLesson('c1-correlation'); ok(await waitFor(`S.session?.mode === 'lesson:c1-correlation'`), 'Hors ligne : c1-correlation s’ouvre');
} catch (e) { fail++; console.log('✗ Erreur :', e.message); }
finally { try { await stopServer(); } catch {} chrome.kill(); }
console.log(`\nCaptures : ${TMP}\n${pass} réussis, ${fail} échoué(s).`);
process.exit(fail ? 1 : 0);

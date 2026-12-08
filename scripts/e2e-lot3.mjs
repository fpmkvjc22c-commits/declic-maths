// Test de bout en bout du lot 3 des fondations (B1 algèbre, B2 graphiques, B3 langage : 13 leçons) dans Chrome sans fenêtre,
// 390 px puis 320 px, contrôles clavier, hors ligne. Usage : node scripts/e2e-lot3.mjs [dossier-temporaire]   (captures d'écran écrites dans ce dossier)
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TMP = process.argv[2] || mkdtempSync(join(tmpdir(), 'declic-lot3-'));
const PORT = +(process.env.E2E_PORT || 8769), URL0 = `http://127.0.0.1:${PORT}/`;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (cond, label) => { cond ? pass++ : fail++; console.log(cond ? '✓' : '✗', label); };

let server = null;
function serve(dir) { server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: dir, stdio: 'ignore' }); return sleep(700); }
function stopServer() { if (server) { server.kill(); server = null; } return sleep(400); }
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=9336', `--user-data-dir=${join(TMP, 'profil')}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });
let ws, seq = 0; const pending = new Map(); const handlers = [];
async function connect() {
  for (let k = 0; k < 40; k++) { try { const l = await (await fetch('http://127.0.0.1:9336/json/list')).json(); const p = l.find(t => t.type === 'page'); if (p) return p.webSocketDebuggerUrl; } catch {} await sleep(250); }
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
const B = ['B1', 'B2', 'B3'];
const lot3 = () => ev(`F.modules.filter(m => ${JSON.stringify(B)}.includes(m.id)).flatMap(m => m.lessons.map(L => L.id))`);

try {
  ws = new WebSocket(await connect());
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } else handlers.forEach(h => h(d)); };
  await new Promise(r => ws.onopen = r);
  await send('Page.enable'); await send('Runtime.enable');
  handlers.push(d => { if (d.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true }); });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await serve(ROOT);
  await send('Page.navigate', { url: URL0 });
  ok(await waitFor(`!!document.querySelector('#start-act')`), 'Accueil : choix de départ avec une activité concrète (lot 4)');
  ok(await waitFor(`document.body.innerText.includes('Prêt hors ligne')`, 15000), 'Cache hors ligne prêt');

  // 1. Structure du lot 3
  const ids = await lot3();
  ok(ids.length === 13, `13 micro-leçons dans B1–B3 (${ids.join(', ')})`);
  ok(await ev(`F.modules.find(m => m.id === 'B1').lessons.length === 5 && F.modules.find(m => m.id === 'B2').lessons.length === 4 && F.modules.find(m => m.id === 'B3').lessons.length === 4`), 'Répartition 5 algèbre · 4 graphiques · 4 langage');
  ok(ids.includes('b1-balance') && ids.includes('b3-sigma'), 'Les deux pilotes font partie du lot');
  ok(await ev(`F.order.length === 42`), '42 activités en tout (14 socle + 13 lot 3 + 15 ponts)');

  // 2. Repère : axe qui ne part pas de 0
  await openLesson('b2-axes'); await playUntil('b2-axes#s2');
  ok((await ev(`document.querySelector('#fsay').innerText`)).includes('2 graduation'), 'Axe de 90 à 100 : 4 € = 2 graduations');
  ok((await svgText()).includes('prix (€)') && (await svgText()).includes('mois'), 'Noms et unités des axes affichés et annoncés');
  await click('#stage [data-a="0"]');
  ok((await ev(`document.querySelector('#fsay').innerText`)).includes('0,2 graduation') && !!(await ev(`document.querySelector('.fb.ok')`)), 'Axe à partir de 0 : 0,2 graduation, révélation');
  await shot('b2-axes-manip');
  await playUntil('f.b2-axes.s4'); await typeKeys('160'); await click('#check');
  ok((await fb()).includes('étiquette la plus proche'), 'Graduation sans étiquette : 160 → retour ciblé');
  await retype('140'); ok(await ev(`!!document.querySelector('.fb.ok')`), '140 € accepté');
  await click('#cont'); await finishLesson(); ok(await done('b2-axes'), 'Fin de B2 axes');

  // 3. Tableau → point : mauvais point posé, puis bon point ; clavier
  await openLesson('b2-point'); await playUntil('b2-point#s2');
  await click('#stage [data-a="2"]'); await click('#stage [data-a="2"]'); await click('#stage [data-a="4"]');
  ok((await fb()).includes('ne dit pas « 3 h → 15 € »'), 'Point (1 ; 15) posé : retour « durée en horizontal »');
  await click('#freset');
  ok(await focusEl('#stage [data-a="0"]'), 'Clavier : focus sur « → 1 h de plus »');
  await press('Enter'); await press('Enter');
  ok(await ev(`S.session.cur.fs.st.px === 3`), 'Clavier : Entrée deux fois → curseur à 3 h');
  await press('Tab'); await press('Tab');
  ok((await activeText()).includes('↑ 5 €'), 'Clavier : Tab mène au bouton « ↑ 5 € »');
  for (let k = 0; k < 2; k++) await press('Enter');
  await press('Tab'); await press('Tab'); await press('Enter');
  ok(await ev(`S.session.cur.fs.done && S.session.cur.fs.st.points.some(p => p.x === 3 && p.y === 15)`), 'Clavier : point (3 ; 15) posé, manipulation réussie');
  await shot('b2-point-manip');
  await playUntil('f.b2-point.s4');
  ok(await focusEl('#stage .opt[data-k="1"]'), 'Clavier : focus sur une option du QCM');
  await press('Enter'); await focusEl('#check'); await press('Enter');
  ok((await fb()).includes('inversé'), 'QCM au clavier : « 20 h → 4 € » → retour « inversé »');
  await focusEl('#stage .opt[data-k="0"]'); await press('Enter'); await focusEl('#check'); await press('Enter');
  ok(await ev(`!!document.querySelector('.fb.ok')`), 'QCM au clavier : bonne réponse acceptée');
  await click('#cont'); await playUntil('f.b2-point.s5');
  await typeReal('15'); await press('Enter');
  ok((await fb()).includes('graduations horizontales'), 'Saisie au clavier 15 + Entrée : retour « axes inversés »');
  await press('Backspace'); await press('Backspace'); await typeReal('20'); await press('Enter');
  ok(await ev(`!!document.querySelector('.fb.ok')`), 'Saisie au clavier 20 + Entrée acceptée');
  await click('#cont'); const c3 = await cur(); ok(c3.id === 'f.b2-point.t' && (await svgText()).includes('−2'), 'Transfert : point M sous l’axe (−2 °C)');
  await finishLesson(); ok(await done('b2-point'), 'Fin de B2 tableau → point');

  // 4. Taux : +4 € casse la ligne ; transfert négatif
  await openLesson('b2-taux'); await playUntil('b2-taux#s2');
  await click('#stage [data-a="1"]');
  ok((await fb()).includes('chaque km ajoute 2 €'), '+4 € par km : retour ciblé');
  await click('#freset'); for (let k = 0; k < 5; k++) await click('#stage [data-a="0"]');
  ok((await ev(`document.querySelector('#fsay').innerText`)).includes('5 km → 14 €') && (await fb()).includes('4 + 5 × 2'), '5 km → 14 € : départ + taux × x');
  await shot('b2-taux-manip');
  await playUntil('f.b2-taux.s4'); await typeKeys('24'); await click('#check');
  ok((await fb()).includes('sur 3 mois'), 'Taux : 24 → retour « divise par 3 »');
  await retype('8'); await click('#cont');
  await typeKeys('23'); await click('#check'); ok((await fb()).includes('un mois'), 'Départ : 23 → retour « recule de 2 mois »');
  await retype('15'); await click('#cont');
  await typeKeys('3'); await click('#check'); ok((await fb()).includes('négatif'), 'Transfert : 3 → retour « le taux est négatif »');
  ok(await ev(`!!document.querySelector('#en')`), 'Consigne type examen en anglais avec aide en français');
  await click('#dock [data-key="-"]'); await click('#check'); ok(await ev(`!!document.querySelector('.fb.ok')`), '−3 accepté');
  await click('#cont'); await finishLesson(); ok(await done('b2-taux'), 'Fin de B2 taux');

  // 5. Fonction : test de la droite verticale
  await openLesson('b2-fonction'); await playUntil('b2-fonction#s2');
  await click('#stage [data-a="1"]');
  ok((await fb()).includes('même sortie (2)'), 'Droite en x = 5 : « même sortie, c’est permis »');
  for (let k = 0; k < 2; k++) await click('#stage [data-a="1"]');
  ok(await ev(`document.querySelectorAll('#stage .pl-pt.on').length === 2 && !!document.querySelector('.fb.ok')`), 'Droite en x = 3 : deux points allumés, pas une fonction');
  await shot('b2-fonction-manip');
  await playUntil('f.b2-fonction.s4'); await click('#stage .opt[data-k="1"]'); await click('#check');
  ok((await fb()).includes('deux sorties'), 'Tableau non fonction : retour « une entrée, deux sorties »');
  await click('#stage .opt[data-k="0"]'); await click('#check'); await click('#cont');
  await finishLesson(); ok(await done('b2-fonction'), 'Fin de B2 fonction');

  // 6. Toutes les leçons du lot 3 jouées de bout en bout (bonnes réponses, vrais clics) à 390 px
  for (const lid of ids) if (!(await ev(`!!S.fond.done[${JSON.stringify(lid)}]`))) { await openLesson(lid); await finishLesson(); ok(await done(lid), `Leçon ${lid} jouée de bout en bout`); }
  ok(overflow.length === 0, `Aucun débordement à 390 px${overflow.length ? ' — ' + overflow.slice(0, 5) : ''}`);
  const thin = await ev(`Object.keys(F.skills).filter(sk => ${JSON.stringify(ids)}.includes(F.skills[sk].lesson)).filter(sk => Object.keys(C.q).filter(id => C.q[id].skill === sk && !C.q[id].guided).length < 2)`);
  ok(thin.length === 0, `Chaque compétence du lot 3 a au moins 2 variantes de révision${thin.length ? ' — manque : ' + thin : ''}`);

  // 7. Parcours Indices → Σ → moyenne relié au module Langage
  await ev(`go('path')`);
  const links = await ev(`[...document.querySelectorAll('.flinks [data-flesson]')].map(b => b.dataset.flesson)`);
  ok(JSON.stringify(links) === JSON.stringify(['b3-indice', 'b3-sigma', 'b3-moyenne', 'b3-enonce']), `Carte du parcours : bandeau des 4 activités de langage (${links})`);
  await click('[data-flesson="b3-moyenne"]');
  ok(await ev(`S.session.mode === 'lesson:b3-moyenne'`), 'Le bandeau ouvre l’activité');
  await finishLesson(); await click('#fpath');
  ok(await ev(`!!document.querySelector('[data-flesson="b3-moyenne"].ok')`), 'Fin d’activité → « Retour au parcours », activité cochée');
  await shot('parcours-lie');

  // 8. Petit écran 320 px : les 13 leçons rejouées, contrôle des débordements à chaque étape et des dessins
  WIDTH = 320; await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 2, mobile: true });
  const svgOut = [];
  for (const lid of ids) {
    await openLesson(lid);
    for (let g = 0; g < 40; g++) {
      const bad = await ev(`[...document.querySelectorAll('#stage .fmodel svg')].some(s => { const b = s.getBBox(), v = s.viewBox.baseVal; return b.x < -1 || b.x + b.width > v.width + 1; })`);
      if (bad) svgOut.push((await cur())?.id);
      if (!(await stepOnce())) break;
    }
  }
  ok(overflow.length === 0, `Aucun débordement de l’écran à 320 px sur les 13 leçons${overflow.length ? ' — ' + overflow.slice(0, 5) : ''}`);
  ok(svgOut.length === 0, `Aucun dessin qui sort de son cadre à 320 px${svgOut.length ? ' — ' + svgOut.slice(0, 5) : ''}`);
  await openLesson('b2-fonction'); await playUntil('b2-fonction#s2'); await shot('320-repere');
  await openLesson('b1-distrib'); await playUntil('b1-distrib#' + (await ev(`F.lessons['b1-distrib'].steps.find(s => s.type === 'explore').id`)));
  for (const k of (await ev(`(() => { const st = F.lessons['b1-distrib'].steps.find(s => s.type === 'explore'); return st.actions.map((a, k) => k); })()`))) { try { await click(`#stage [data-a="${k}"]`); } catch {} }
  ok(await noOverflow(), 'Modèle de surface à 320 px'); await shot('320-surface');
  WIDTH = 390; await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

  // 9. Hors connexion : lot 3 en cache, manipulation et variantes de révision
  await ev(`go('home')`); await stopServer();
  await send('Page.reload'); await waitFor(`!!document.querySelector('#go')`, 8000);
  ok(await ev(`document.body.innerText.includes('Prêt hors ligne') && F.order.length === 42`), 'Serveur coupé : 42 activités chargées depuis le cache');
  await openLesson('b2-fonction'); await playUntil('b2-fonction#s2'); await click('#stage [data-a="1"]');
  ok(await ev(`S.session.cur.fs.st.vx === 5`), 'Hors ligne : la droite verticale se déplace');
  await click('#quit'); await click('#tabs [data-tab="progress"]');
  for (const sk of ['f-func-test', 'f-rate', 'f-axes-step']) {
    const n0 = await ev(`S.attempts.length`);
    await click(`[data-train="${sk}"]`); const c = await cur();
    ok(c.q && c.q.skill === sk && !c.q.guided, `Variante hors ligne de ${sk} (${c.id})`);
    await answerQ(c);
    ok(await ev(`!!document.querySelector('.fb.ok') && S.attempts.length === ${n0 + 1}`), `Réponse enregistrée hors ligne (${c.q.answer})`);
    await click('#quit'); await click('#tabs [data-tab="progress"]');
  }
} catch (e) { fail++; console.log('✗ ERREUR', e.message); }
finally {
  console.log(`\nCaptures : ${TMP}\n${pass} réussis, ${fail} échoué(s).`);
  try { ws?.close(); } catch {}
  chrome.kill(); await stopServer();
  process.exit(fail ? 1 : 0);
}

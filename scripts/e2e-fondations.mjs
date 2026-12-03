// Test de bout en bout du pilote « Fondations interactives » dans Chrome sans fenêtre, format iPhone 390 px.
// Usage : node scripts/e2e-fondations.mjs [dossier-temporaire]   (captures d'écran écrites dans ce dossier)
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TMP = process.argv[2] || mkdtempSync(join(tmpdir(), 'declic-fond-'));
const PORT = 8767, URL0 = `http://127.0.0.1:${PORT}/`;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (cond, label) => { cond ? pass++ : fail++; console.log(cond ? '✓' : '✗', label); };

let server = null;
function serve(dir) { server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: dir, stdio: 'ignore' }); return sleep(700); }
function stopServer() { if (server) { server.kill(); server = null; } return sleep(400); }
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=9334', `--user-data-dir=${join(TMP, 'profil')}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });
let ws, seq = 0; const pending = new Map(); const handlers = [];
async function connect() {
  for (let k = 0; k < 40; k++) { try { const l = await (await fetch('http://127.0.0.1:9334/json/list')).json(); const p = l.find(t => t.type === 'page'); if (p) return p.webSocketDebuggerUrl; } catch {} await sleep(250); }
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
  const codes = { Enter: 13, ArrowLeft: 37, ArrowRight: 39, Tab: 9 };
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: codes[key], ...(key === 'Enter' ? { text: '\r' } : {}) });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: codes[key] });
  await sleep(150);
}
const cur = () => ev(`(() => { const s = S.session; if (!s) return null; const it = s.items[s.idx]; return it ? { id: it.id, kind: it.kind, idx: s.idx, n: s.items.length, q: C.q[it.id] || null, mode: s.mode } : null; })()`);
const fb = () => ev(`document.querySelector('#fb')?.innerText || ''`);
const noOverflow = () => ev(`document.documentElement.scrollWidth <= 390`);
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
const playUntil = id => finishLesson(id);
async function finishLesson(stopAt) { // termine l'activité en cours (étapes restantes, variantes ajoutées comprises), ou s'arrête sur l'étape stopAt
  for (let g = 0; g < 40; g++) {
    const c = await cur(); if (!c || !c.mode.startsWith('lesson:') || c.id === stopAt) return;
    if (c.kind === 'fstep') {
      const st = await ev(`(() => { const [l, s] = ${JSON.stringify(c.id)}.split('#'); return s === 'intro' ? { type: 'intro' } : F.lessons[l].steps.find(x => x.id === s); })()`);
      if (st.type === 'predict') await click(`#stage .opt[data-k="${st.expect}"]`);
      if (st.type === 'explore') { // cherche une suite de gestes avec le moteur réel, puis clique
        const path = await ev(`(() => { const [l, s] = ${JSON.stringify(c.id)}.split('#'); const st = F.lessons[l].steps.find(x => x.id === s); let fr = [{ st: S.session.cur?.fs?.st || fDerive(JSON.parse(JSON.stringify(st.model))), p: [] }];
          for (let d = 0; d < 6; d++) { const nx = []; for (const n of fr) for (let k = 0; k < st.actions.length; k++) { const r = fApply(n.st, st.actions[k]); if (r.refuse) continue; if (fx(st.goal, r.st)) return [...n.p, k]; nx.push({ st: r.st, p: [...n.p, k] }); } fr = nx; } return null; })()`);
        for (const k of path) await click(`#stage [data-a="${k}"]`);
      }
      await click('#ok');
    } else { await answerQ(c); await click('#cont'); }
  }
}

try {
  ws = new WebSocket(await connect());
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } else handlers.forEach(h => h(d)); };
  await new Promise(r => ws.onopen = r);
  await send('Page.enable'); await send('Runtime.enable');
  handlers.push(d => { if (d.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true }); });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await serve(ROOT);
  await send('Page.navigate', { url: URL0 });

  // 1. Appareil vierge : accès direct depuis l'accueil
  ok(await waitFor(`!!document.querySelector('#start-act')`), 'Accueil : choix de départ avec une activité concrète (lot 4)');
  ok(await waitFor(`document.body.innerText.includes('Prêt hors ligne')`, 15000), 'Cache hors ligne prêt (fond.js et fondations.json compris)');
  ok(await ev(`document.querySelector('#startcard').innerText.includes('Les nombres négatifs')`), 'Première activité proposée : porte d’entrée A1 (nombres négatifs)');
  ok(await noOverflow(), 'Accueil sans débordement à 390 px');
  await shot('accueil');

  // 2. Pilote A2 : prédiction, manipulation au clavier, erreur → indice, saisie incomplète, reprise
  await click('#start-map'); await click('[data-lesson="a2-equiv"]'); let c = await cur(); // lot 4 : carte libre depuis l'accueil neuf
  ok(c.id === 'a2-equiv#intro', 'Pilote A2 lancé depuis la liste des activités');
  await click('#ok');
  ok(await ev(`document.querySelector('#ok').disabled`), 'Prédiction : il faut choisir avant de continuer');
  await click('#stage .opt[data-k="0"]');
  ok((await fb()).includes('Prédiction notée'), 'Prédiction notée sans jugement');
  ok(await ev(`S.attempts.length === 0`), 'Une prédiction n’est pas comptée comme réponse');
  await click('#ok');
  ok(await ev(`document.querySelector('#ok').disabled && document.querySelector('#fsay').innerText.includes('2 parts colorées sur 3')`), 'Manipulation : état « 2 sur 3 » annoncé, Continuer bloqué');
  await ev(`document.querySelector('[data-a="0"]').focus()`); await press('Enter');
  ok(await ev(`S.session.cur.fs.st.parts === 6 && S.session.cur.fs.st.colored === 4`), 'Touche Entrée sur le bouton : 3 parts → 6, 2 colorées → 4');
  ok(await ev(`document.querySelector('#fsay').innerText.includes('4 parts colorées sur 6') && document.querySelector('.fmodel svg').getAttribute('aria-label').includes('6 parts égales, 4 colorées')`), 'Lecture accessible « 4 sur 6 » (texte et description de l’image)');
  ok((await fb()).includes('Tu avais prévu') && (await fb()).includes('autre chose'), 'Révélation de l’invariant, comparée à la prédiction');
  ok(await noOverflow(), 'Manipulation sans débordement à 390 px');
  await shot('a2-manipulation');
  await click('#ok'); c = await cur();
  ok(await ev(`document.querySelector('.fmodel svg').getAttribute('aria-label').includes('point 2/3, point 4/6')`), 'Droite graduée : 2/3 et 4/6 au même point');
  await click('#ok'); c = await cur(); ok(c.id === 'f.a2-equiv.s4', 'Question « pourquoi » (QCM)');
  await click('#stage .opt[data-k="0"]'); await click('#check');
  ok((await fb()).includes('Ajouter ne garde pas'), 'Erreur : retour ciblé sur « ajouter 2 »');
  await click('#h');
  ok(await ev(`!!document.querySelector('.fb.hint')`), 'Indice affiché');
  await click('#stage .opt[data-k="1"]'); await click('#check');
  ok(await ev(`(a => a.s === 'f-frac-equiv' && a.ok && a.help && a.g === 1)(S.attempts.at(-1))`), 'Réussite après indice : enregistrée « avec aide » et « guidée »');
  await click('#cont'); c = await cur(); ok(c.id === 'f.a2-equiv.s5', 'Saisie : 3/4 = ?/12');
  await typeKeys('3/'); await click('#check');
  ok((await fb()).includes('incomplète') && await ev(`S.session.cur.tries === 0`), 'Saisie « 3/ » : écriture incomplète signalée, pas comptée comme erreur');
  await clearField(); await typeKeys('3'); await click('#check');
  ok((await fb()).includes('3 fois plus petits') && await ev(`S.session.cur.tries === 1`), 'Réponse 3 : retour ciblé sur la taille des parts');
  ok(await ev(`!!document.querySelector('#dock [data-key="9"]')`), 'Après une erreur, le pavé reste disponible pour corriger');
  const before = await cur();
  await send('Page.reload'); await waitFor(`!!document.querySelector('#go')`);
  ok(await ev(`document.querySelector('#fond-start').textContent.includes('Reprendre') && document.querySelector('.fcard').textContent.includes('étape ${before.idx + 1}/${before.n}')`), 'Après rechargement : « Reprendre » à l’étape près');
  await click('#fond-start'); c = await cur();
  ok(c.id === before.id && await ev(`S.session.cur.tries === 1`), 'Même question, tentative déjà comptée');
  await clearField(); await typeKeys('9'); await click('#check');
  ok((await fb()).includes('coup de pouce'), '9 accepté (avec aide après l’erreur)');
  await click('#cont'); c = await cur(); ok(c.q?.type === 'place', 'Transfert : placer 3/5 sur une droite en dixièmes');
  for (let k = 0; k < 3; k++) await press('ArrowRight');
  await click('#check');
  ok((await fb()).includes('2 dixièmes'), 'Placé à 3/10 : retour sur la valeur d’une graduation');
  for (let k = 0; k < 3; k++) await press('ArrowRight');
  await click('#check');
  ok(await ev(`!!document.querySelector('.fb.ok') && S.attempts.at(-1).q === 'f.a2-equiv.t' && !S.attempts.at(-1).g`), 'Flèches du clavier : 6/10 accepté, transfert non guidé enregistré');
  await shot('a2-transfert');
  await click('#cont');
  ok(await ev(`S.session.items.some(i => i.later)`), 'Réussite avec aide → variante sans aide ajoutée');
  await finishLesson();
  ok(await waitFor(`document.body.innerText.includes('Activité terminée')`), 'Fin de l’activité A2');
  ok(await ev(`!!S.fond.done['a2-equiv'] && document.querySelector('#fnext')?.textContent.includes('Additionner des fractions')`), 'Activité marquée faite, suivante dans l’ordre proposée (A2 somme)');

  // 3. Pilote B1 : balance, geste d'un seul côté, geste refusé, reprise au milieu de la manipulation, mouvement réduit
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await click('#fall'); await click('[data-lesson="b1-balance"]'); await click('#ok'); await click('#ok');
  await click('#stage .opt[data-k="1"]'); await click('#ok');
  c = await cur(); ok(c.id === 'b1-balance#s3', 'Balance : manipulation');
  ok(await ev(`getComputedStyle(document.querySelector('.bl-beam')).transitionDuration === '0s'`), 'Mouvement réduit respecté (pas d’animation de la balance)');
  await click('#stage [data-a="0"]');
  ok((await fb()).includes('La balance penche') && await ev(`document.querySelector('#fsay').innerText.includes('≠')`), 'Retirer 3 à gauche seulement : la balance penche, « ≠ » affiché');
  await click('#freset');
  await click('#stage [data-a="3"]');
  ok((await fb()).includes('Impossible de faire deux groupes'), 'Partager trop tôt : geste refusé avec explication');
  await click('#stage [data-a="2"]');
  ok(await ev(`S.session.cur.fs.st.ru === 8 && document.querySelector('#fsay').innerText.includes('2x = 8')`), 'Retirer 3 des deux côtés : 2x = 8');
  await send('Page.reload'); await waitFor(`!!document.querySelector('#go')`); await click('#fond-start');
  ok(await ev(`S.session.cur.fs.st.ru === 8 && document.querySelector('#fsay').innerText.includes('2x = 8')`), 'Rechargé au milieu de la manipulation : état 2x = 8 retrouvé');
  await click('#stage [data-a="3"]');
  ok((await fb()).includes('Une boîte vaut 4') && (await fb()).includes('Bien vu'), 'x = 4 trouvé, prédiction juste reconnue');
  ok(await noOverflow(), 'Balance sans débordement à 390 px');
  await shot('b1-balance');
  await click('#ok'); await playUntil('f.b1-balance.s4'); c = await cur(); await answerQ(c); await click('#cont');
  c = await cur(); ok(c.id === 'f.b1-balance.t', 'Transfert : 3x − 5 = 16');
  await typeKeys('21'); await click('#check');
  ok((await fb()).includes('partager les deux côtés en 3'), 'Réponse 21 : retour « il reste à partager »');
  await click('#h');
  ok((await fb()).includes('même geste'), 'Indice : contrôler que les deux membres ont reçu le même geste');
  await send('Emulation.setEmulatedMedia', { features: [] });
  await finishLesson();
  ok(await waitFor(`document.body.innerText.includes('Activité terminée') && !!S.fond.done['b1-balance']`), 'Fin de l’activité B1');

  // 4. Pilote B3 depuis l'onglet Parcours
  await click('#home'); await click('#tabs [data-tab="path"]');
  ok(await ev(`document.querySelector('#fond-all')?.innerText.includes('2 faites')`), 'Parcours : accès aux fondations (2 faites)');
  ok(await ev(`document.body.innerText.includes('Indices → Σ → moyenne') && document.body.innerText.includes('Bases + intuition')`), 'Parcours d’origine toujours présents');
  await click('#fond-all'); await click('[data-lesson="b3-sigma"]');
  await playUntil('f.b3-sigma.s2'); // lot 3 : prédiction et manipulation ajoutées avant
  c = await cur(); ok(c.id === 'f.b3-sigma.s2', 'Σ : sélection des lignes');
  for (const i of [2, 3, 4]) await click(`#stage tbody tr[data-i="${i}"]`);
  await click('#check'); ok(await ev(`!!document.querySelector('.fb.ok')`), 'Lignes 2, 3, 4 sélectionnées');
  await shot('b3-lignes');
  await click('#cont');
  await click('#stage .opt[data-k="0"]'); await click('#check');
  ok((await fb()).includes('étiquettes des lignes'), '« 2 + 3 + 4 » : confusion indice/valeur expliquée');
  ok(await ev(`skillInfo('f-sigma-select').state !== 'new' && skillInfo('f-sigma-sum').state === 'new'`), 'Une étape réussie ne valide pas la suivante (compétences séparées)');
  await click('#stage .opt[data-k="1"]'); await click('#check'); await click('#cont');
  await playUntil('f.b3-sigma.s5'); // lot 3 : étape « valeurs répétées » ajoutée
  c = await cur(); ok(c.id === 'f.b3-sigma.s5', 'Moyenne des 3 valeurs');
  await typeKeys('4,67'); await click('#check');
  ok((await fb()).includes('valeur approchée') && await ev(`S.session.cur.tries === 0`), '4,67 : valeur approchée signalée, pas comptée comme erreur');
  await clearField(); await typeKeys('14/3'); await click('#check');
  ok(await ev(`!!document.querySelector('.fb.ok')`), '14/3 accepté');
  await click('#cont');
  await finishLesson();
  ok(await waitFor(`document.body.innerText.includes('Activité terminée') && !!S.fond.done['b3-sigma']`), 'Fin de l’activité B3');

  // 5. Séance en cours mise de côté puis retrouvée
  await click('#home'); await click('#go'); c = await cur(); const legacy = c.mode;
  await click('#quit'); await click('#fond-all'); await click('[data-lesson="b1-balance"]');
  ok(await ev(`S.parked && S.parked.mode === ${JSON.stringify(legacy)} && S.session.mode === 'lesson:b1-balance'`), 'Séance du jour mise de côté pendant une activité');
  await finishLesson();
  ok(await ev(`!!document.querySelector('#fresume') && S.session.mode === ${JSON.stringify(legacy)}`), 'Fin d’activité : « Reprendre ma séance » proposé');
  await click('#fresume'); c = await cur(); ok(c.mode === legacy, 'Séance du jour reprise là où elle était');
  await click('#quit');

  // 6. Hors connexion : serveur coupé, variante d'une compétence des fondations
  await stopServer();
  await send('Page.reload'); await waitFor(`!!document.querySelector('#go')`, 8000);
  ok(await ev(`document.body.innerText.includes('Prêt hors ligne') && !!F`), 'Serveur coupé : appli et fondations chargées depuis le cache');
  await click('#tabs [data-tab="progress"]');
  const n0 = await ev(`S.attempts.length`);
  await click('[data-train="f-sigma-sum"]'); c = await cur();
  ok(c.q && c.q.skill === 'f-sigma-sum' && !c.q.guided, `Variante hors ligne de « Calculer une somme Σ » (${c.id})`);
  await answerQ(c);
  ok(await ev(`!!document.querySelector('.fb.ok') && S.attempts.length === ${n0 + 1}`), 'Réponse enregistrée hors ligne');
  await click('#quit'); await click('#fond-all'); await click('[data-lesson="a2-equiv"]'); await click('#ok');
  ok(await ev(`!!document.querySelector('.fmodel svg')`), 'Activité interactive ouverte hors ligne');
  await send('Page.reload'); await waitFor(`!!document.querySelector('#go')`, 8000);
  ok(await ev(`S.attempts.length === ${n0 + 1} && fondCurrent() === 'a2-equiv'`), 'Progression gardée après réouverture hors ligne');
} catch (e) { fail++; console.log('✗ ERREUR', e.message); }
finally {
  console.log(`\nCaptures : ${TMP}\n${pass} réussis, ${fail} échoué(s).`);
  try { ws?.close(); } catch {}
  chrome.kill(); await stopServer();
  process.exit(fail ? 1 : 0);
}

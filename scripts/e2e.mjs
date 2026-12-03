// Test de bout en bout dans Chrome sans fenêtre, format iPhone 390 px.
// Usage : node scripts/e2e.mjs [dossier-temporaire]
// Lance son propre serveur, coupe le serveur pour tester le hors ligne, simule une mise à jour.
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TMP = process.argv[2] || mkdtempSync(join(tmpdir(), 'declic-e2e-'));
const PORT = 8766, URL0 = `http://127.0.0.1:${PORT}/`;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (cond, label) => { cond ? pass++ : fail++; console.log(cond ? '✓' : '✗', label); };

let server = null;
function serve(dir) { server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: dir, stdio: 'ignore' }); return sleep(700); }
function stopServer() { if (server) { server.kill(); server = null; } return sleep(400); }

const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=9333', `--user-data-dir=${join(TMP, 'profil')}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });
let ws, seq = 0; const pending = new Map(); const handlers = [];
async function connect() {
  for (let k = 0; k < 40; k++) { try { const r = await fetch('http://127.0.0.1:9333/json/list'); const l = await r.json(); const p = l.find(t => t.type === 'page'); if (p) return p.webSocketDebuggerUrl; } catch {} await sleep(250); }
  throw new Error('Chrome introuvable');
}
const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
async function ev(expr) { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; }
async function waitFor(expr, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { try { if (await ev(expr)) return true; } catch {} await sleep(150); } return false; }
async function click(sel, text) {
  const pt = await ev(`(() => { const els = [...document.querySelectorAll(${JSON.stringify(sel)})].filter(e => ${text ? `e.textContent.includes(${JSON.stringify(text)})` : 'true'} && e.offsetParent !== null);
    const e = els[0]; if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!pt) throw new Error('élément introuvable : ' + sel + (text ? ' « ' + text + ' »' : ''));
  await sleep(240); // lot 4 : pas de clic dans les 200 ms qui suivent un affichage (garde anti double appui)
  for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
  await sleep(240); // lot 4 : au-delà de la garde anti double appui (200 ms)
}
const cur = () => ev(`(() => { const s = S.session; if (!s) return null; const it = s.items[s.idx]; return it ? { id: it.id, kind: it.kind, idx: s.idx, n: s.items.length, q: C.q[it.id] || null, flash: C.flash.find(f => f.id === it.id) || null, variant: !!it.variant } : null; })()`);
async function typeKeys(str) { for (const ch of String(str)) await click(`#dock [data-key="${ch === '-' ? '-' : ch === '.' ? ',' : ch}"]`); }
const fmt = n => String(Math.round(n * 1e6) / 1e6).replace('.', ',');
async function answer(c, right = true) { // répond à l'élément courant avec de vrais clics
  if (c.kind === 'flash') { await click('#stage .opt', null); await click('#ok'); return; }
  const q = c.q;
  if (q.type === 'lesson' || q.type === 'video') return click('#ok');
  if (q.type === 'paper') { await click('#rev'); return click('#dock [data-r="ok"]'); }
  if (q.type === 'choice') await click(`#stage .opt[data-k="${right ? q.answer : (q.answer + 1) % q.options.length}"]`);
  if (q.type === 'rows') for (const i of (right ? q.answer : [q.answer[0]])) await click(`#stage tbody tr[data-i="${i}"]`);
  if (q.type === 'number') await typeKeys(fmt(right ? (q.fraction ? q.answer : q.answer) : q.answer + 1).replace(/^0,8333.*/, '5/6').replace(/^1,666667$/, '1,67'));
  if (q.type === 'terms') { const all = [...q.answers, right ? q.total : q.total + 1]; for (let k = 0; k < all.length; k++) { await typeKeys(String(all[k])); if (k < all.length - 1) await click('#dock [data-key="next"]'); } }
  await click('#check');
}

try {
  ws = new WebSocket(await connect());
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } else handlers.forEach(h => h(d)); };
  await new Promise(r => ws.onopen = r);
  await send('Page.enable'); await send('Runtime.enable');
  handlers.push(d => { if (d.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true }); });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
  await serve(ROOT);
  await send('Page.navigate', { url: URL0 });

  // 1. Chargement et cache
  ok(await waitFor(`!!document.querySelector('#startcard')`), 'Accueil chargé, choix de départ présent (lot 4)');
  ok(await waitFor(`document.body.innerText.includes('Prêt hors ligne')`, 15000), '« Prêt hors ligne » affiché une fois le contenu en cache');
  ok(await ev(`!!document.querySelector('#start-act') && !!document.querySelector('#start-diag')`), 'Premier lancement : activité concrète ou point de départ');
  ok(await ev(`document.documentElement.scrollWidth <= 390`), 'Pas de débordement horizontal à 390 px (accueil)');

  // 2. Première séance (Indices → Σ, lancée directement : depuis le lot 4 elle n'est plus sur l'accueil d'un appareil neuf)
  await ev(`startSession('first'); true`);
  let c = await cur(); ok(c && c.id === 'p1-lesson-indice', 'Séance démarrée sur la leçon des indices');
  await answer(c); c = await cur();
  ok(c.id === 'p1-q-x2', 'Question x₂');
  await click('#stage .opt[data-k="0"]'); await click('#check');
  ok(await ev(`document.querySelector('.fb.ko')?.innerText.includes('numéro de la case')`), 'Erreur « 2 » : message ciblé sur le piège');
  await click('#h');
  ok(await ev(`!!document.querySelector('.fb.hint')`), 'Indice affiché');
  await click('#stage .opt[data-k="2"]'); await click('#check');
  ok(await ev(`document.querySelector('.fb.ok')?.innerText.includes('coup de pouce')`), 'Réussite après indice comptée « avec aide »');
  ok(await ev(`S.session.items.some(i => i.later)`), 'Variante sans indice programmée plus tard dans la séance');
  await click('#cont');

  // 3. Lignes, puis termes faux → correction en étapes → variante
  c = await cur(); await answer(c); await click('#cont');
  c = await cur(); await answer(c); // leçon Σ
  c = await cur(); ok(c.id === 'p1-terms-1-3', 'Développement terme à terme');
  await answer(c, false);
  ok(await ev(`!!document.querySelector('.fb.ko') && !!document.querySelector('.field.bad')`), 'Total faux : case fausse signalée');
  await click('#corr');
  while (await ev(`!!document.querySelector('#more')`)) await click('#more');
  ok(await ev(`document.querySelectorAll('.steps li').length === 3`), 'Correction complète en 3 étapes');
  await click('#var'); c = await cur();
  ok(c.variant && c.q.skill === 'sigma-expand' && c.id !== 'p1-terms-1-3', `Variante sur la même compétence (${c.id})`);
  ok(await ev(`document.documentElement.scrollWidth <= 390`), 'Pas de débordement horizontal (question avec clavier)');

  // 4. Reprise après fermeture
  const before = await cur();
  await send('Page.reload'); await waitFor(`!!document.querySelector('#go')`);
  ok(await ev(`document.querySelector('#go').textContent.includes('Reprendre · ${before.idx + 1}/${before.n}')`), 'Après fermeture : « Reprendre » à la question près');
  await click('#go'); c = await cur(); ok(c.id === before.id, 'Même question après reprise');

  // 5. Finir la séance
  for (let g = 0; g < 30 && (c = await cur()); g++) { await answer(c); if (await ev(`!!document.querySelector('#cont')`)) await click('#cont'); }
  ok(await waitFor(`document.body.innerText.includes('Premier déclic')`), 'Fin de la première séance');
  const att = await ev(`S.attempts.length`);
  ok(att >= 5, `${att} réponses enregistrées`);
  ok(await ev(`S.attempts.some(a => a.s === 'sigma-expand' && !a.ok)`) && await ev(`skillInfo('sigma-expand').state !== 'mastered'`), 'Un seul succès ne compte pas comme maîtrise');

  // 6. Diagnostic facultatif et interrompable
  await click('#dgo'); c = await cur(); ok(c && c.id === 'dg-01-signes', 'Diagnostic lancé (banque du lot 4)');
  await click('#block'); ok(await ev(`S.diag.results['dg-01-signes'] === 'bloque'`), '« Je bloque » enregistré');
  await click('#cont'); await click('#quit');
  ok(await ev(`document.querySelector('#go').textContent.includes('Reprendre')`), 'Diagnostic interrompu, reprise proposée');

  // 7. Hors ligne : on coupe le serveur
  await stopServer();
  await send('Page.reload'); await waitFor(`!!document.querySelector('#go')`, 8000);
  ok(await ev(`!!document.querySelector('#go') && document.body.innerText.includes('Prêt hors ligne')`), 'Serveur coupé : l’appli s’ouvre depuis le cache');
  const attPre = await ev(`S.attempts.length`);
  await click('#go'); c = await cur(); await answer(c);
  const attOff = await ev(`S.attempts.length`);
  ok(attOff === attPre + 1, `Réponse enregistrée hors ligne (${c.id})`);
  await send('Page.reload'); await waitFor(`!!document.querySelector('#go')`, 8000);
  ok(await ev(`S.attempts.length`) === attOff, 'Progression gardée après réouverture hors ligne');
  ok(await ev(`fetch('content/questions.json').then(r => r.ok)`), 'Contenu servi hors ligne');

  // 8. Mise à jour sans perte
  const NEW = join(TMP, 'v2'); cpSync(ROOT, NEW, { recursive: true, filter: s => !s.includes('/prive') && !s.includes('/.git') });
  writeFileSync(join(NEW, 'sw.js'), readFileSync(join(NEW, 'sw.js'), 'utf8').replace(/declic-maths-v[\d.]+/, 'declic-maths-v-test-maj'));
  await serve(NEW);
  await ev(`navigator.serviceWorker.getRegistration().then(r => r.update())`);
  ok(await waitFor(`!!document.querySelector('#upd')`, 15000), 'Bandeau « Nouvelle version prête »');
  await click('#upd'); await sleep(1500); await waitFor(`!!document.querySelector('#go')`);
  ok(await ev(`caches.keys().then(k => k.includes('declic-maths-v-test-maj') && k.filter(x => x.startsWith('declic-maths-')).length === 1)`), 'Nouveau cache actif, ancien supprimé');
  ok(await ev(`S.attempts.length`) === attOff, 'Progression intacte après mise à jour');

  // 9. Export / import
  const dump = await ev(`exportString()`);
  await ev(`localStorage.clear(); S = freshState(); save(); true`);
  ok(await ev(`S.attempts.length`) === 0, 'Progression effacée (simulation nouvel appareil)');
  await ev(`importString(${JSON.stringify(dump)}); true`); await sleep(300);
  ok(await ev(`S.attempts.length`) === attOff, 'Import : progression restaurée');
  await ev(`importString('{"pas":"bon"}'); true`);
  ok(await ev(`S.attempts.length`) === attOff, 'Import d’un mauvais fichier refusé sans perte');
} catch (e) { fail++; console.log('✗ ERREUR', e.message); }
finally {
  console.log(`\n${pass} réussis, ${fail} échoué(s).`);
  try { ws?.close(); } catch {}
  chrome.kill(); await stopServer();
  process.exit(fail ? 1 : 0);
}

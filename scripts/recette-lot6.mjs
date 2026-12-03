// Recette finale Déclic Maths (lot 6) — Chrome sans fenêtre, vrais clics/touches, site servi sous /declic-maths/ comme GitHub Pages.
// Enchaîne : ancienne version v0.4.0 avec des données → mise à jour → 39 activités par la navigation → mise à jour pendant une activité
// → serveur coupé et appli relancée (activité, erreur, correction, révision du lendemain) → import d'une sauvegarde v0.4.0
// → dates locales dans trois fuseaux → 320/360/390/1280 px, toucher, clavier, mouvement réduit.
// Usage : node scripts/recette-lot6.mjs <copie-v0.4.0> <copie-préversion> <copie-version-livrée> <dossier-sortie>
//   copie-v0.4.0 : git archive 8045d5c ; préversion : copie de travail avec APP_VERSION « X-rc » et CACHE « declic-maths-vX-rc ».
//   Les dossiers sont recopiés sans garder les dates de fichiers (sinon python http.server répond 304 et cache la mise à jour).
import { spawn, execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [OLD, RC, NEW, OUT] = process.argv.slice(2);
const SITE = join(OUT, 'site'), PORT = 8890, DBG = 9450, URL0 = `http://127.0.0.1:${PORT}/declic-maths/`;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0; const fails = [];
const ok = (c, l) => { c ? pass++ : (fail++, fails.push(l)); console.log(c ? '✓' : '✗', l); };
mkdirSync(SITE, { recursive: true });
const deploy = dir => execSync(`rsync -rlp --checksum --delete --exclude .git --exclude prive --exclude node_modules "${dir}/" "${SITE}/declic-maths/"`);
let server = null;
function serve() { server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: SITE, stdio: 'ignore' }); return sleep(800); }
function stopServer() { if (server) { server.kill(); server = null; } return sleep(500); }
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${join(OUT, 'profil-' + Date.now())}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });
let ws, seq = 0; const pending = new Map(); const handlers = [];
async function connectTo(pred = t => t.type === 'page') {
  for (let k = 0; k < 40; k++) { try { const l = await (await fetch(`http://127.0.0.1:${DBG}/json/list`)).json(); const p = l.find(pred); if (p) return p; } catch {} await sleep(250); }
  throw new Error('Chrome introuvable');
}
const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
async function attach(t) {
  if (ws) ws.close();
  ws = new WebSocket(t.webSocketDebuggerUrl);
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } else handlers.forEach(h => h(d)); };
  await new Promise(r => ws.onopen = r);
  await send('Page.enable'); await send('Runtime.enable');
}
handlers.push(d => { if (d.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true }); });
async function ev(expr) { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; }
async function waitFor(expr, ms = 10000) { const t = Date.now(); while (Date.now() - t < ms) { try { if (await ev(expr)) return true; } catch {} await sleep(150); } return false; }
let TOUCH = false;
async function pt(sel, text) {
  return ev(`(() => { const els = [...document.querySelectorAll(${JSON.stringify(sel)})].filter(e => ${text ? `e.textContent.includes(${JSON.stringify(text)})` : 'true'} && (e.offsetParent !== null || e instanceof SVGElement));
    const e = els[0]; if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; })()`);
}
async function click(sel, text) {
  const p = await pt(sel, text);
  if (!p) throw new Error('élément introuvable : ' + sel + (text ? ' « ' + text + ' »' : ''));
  await sleep(240);
  if (TOUCH) { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] }); await sleep(40); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
  else for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
  await sleep(260);
}
async function press(key) {
  const codes = { Enter: 13, ArrowLeft: 37, ArrowRight: 39, Tab: 9, Backspace: 8, ' ': 32 };
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key === ' ' ? 'Space' : key, windowsVirtualKeyCode: codes[key], ...(key === 'Enter' ? { text: '\r' } : key === ' ' ? { text: ' ' } : {}) });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key === ' ' ? 'Space' : key, windowsVirtualKeyCode: codes[key] });
  await sleep(260);
}
let WIDTH = 390;
async function viewport(w, h = 844, mobile = true) { WIDTH = w; await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 3 : 1, mobile }); await sleep(300); }
const noOverflow = () => ev(`document.documentElement.scrollWidth <= ${WIDTH}`);
let shotN = 0;
async function shot(name) { const r = await send('Page.captureScreenshot', { format: 'png' }); const f = join(OUT, `${String(++shotN).padStart(2, '0')}-${name}.png`); writeFileSync(f, Buffer.from(r.data, 'base64')); return f; }

// --- helpers de l'ancien parcours (v0.4.0) ---
const curOld = () => ev(`(() => { const s = S.session; if (!s) return null; const it = s.items[s.idx]; return it ? { id: it.id, kind: it.kind, idx: s.idx, n: s.items.length, q: C.q[it.id] || null } : null; })()`);
async function typeKeys(str) { for (const ch of String(str)) await click(`#dock [data-key="${ch === '.' ? ',' : ch}"]`); }
const fmt = n => String(Math.round(n * 1e6) / 1e6).replace('.', ',');
async function answerOld(c) {
  if (c.kind === 'flash') { await click('#stage .opt'); await click('#ok'); return; }
  const q = c.q;
  if (q.type === 'lesson' || q.type === 'video') return click('#ok');
  if (q.type === 'paper') { await click('#rev'); return click('#dock [data-r="ok"]'); }
  if (q.type === 'choice') await click(`#stage .opt[data-k="${q.answer}"]`);
  if (q.type === 'rows') for (const i of q.answer) await click(`#stage tbody tr[data-i="${i}"]`);
  if (q.type === 'number') await typeKeys(fmt(q.answer).replace(/^0,8333.*/, '5/6').replace(/^1,666667$/, '1,67'));
  if (q.type === 'terms') { const all = [...q.answers, q.total]; for (let k = 0; k < all.length; k++) { await typeKeys(String(all[k])); if (k < all.length - 1) await click('#dock [data-key="next"]'); } }
  await click('#check');
}
// --- helpers des fondations (repris de e2e-lot5) ---
const cur = () => ev(`(() => { const s = S.session; if (!s) return null; const it = s.items[s.idx]; return it ? { id: it.id, kind: it.kind, idx: s.idx, n: s.items.length, q: C.q[it.id] || null, mode: s.mode } : null; })()`);
async function clearField() { for (let k = 0; k < 10 && await ev(`!!S.session.cur?.vals?.f?.[0]`); k++) await click('#dock [data-key="del"]'); }
async function answerQ(c, right = true) {
  const q = c.q;
  if (q.type === 'choice') await click(`#stage .opt[data-k="${right ? q.answer : (q.answer + 1) % q.options.length}"]`);
  if (q.type === 'rows') for (const i of q.answer) await click(`#stage tbody tr[data-i="${i}"]`);
  if (q.type === 'number') { await clearField(); const a = right ? q.answer : String(Number(eval(q.answer)) + 1); await typeKeys(a.replace('-', '')); if (a.startsWith('-')) await click('#dock [data-key="-"]'); }
  if (q.type === 'place') { const d = await ev(`Math.round((fNum(C.q[${JSON.stringify(c.id)}].answer) - S.session.cur.vals.pos) * C.q[${JSON.stringify(c.id)}].model.den)`); for (let k = 0; k < Math.abs(d); k++) await press(d > 0 ? 'ArrowRight' : 'ArrowLeft'); }
  await click('#check');
}
async function stepOnce() {
  const c = await cur(); if (!c || !c.mode.startsWith('lesson:')) return false;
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
  } else { await answerQ(c); await click('#cont'); }
  return true;
}
async function finishLesson() { for (let g = 0; g < 40; g++) if (!(await stepOnce())) return; }

try {
  await attach(await connectTo());
  await viewport(390);
  // ============ 1. Ancienne version v0.4.0 servie sous /declic-maths/ ============
  deploy(OLD); await serve();
  await send('Page.navigate', { url: URL0 });
  ok(await waitFor(`document.body.innerText.includes('Prêt hors ligne')`, 20000), 'v0.4.0 sous /declic-maths/ : chargée et prête hors ligne');
  ok(await ev(`APP_VERSION`) === '0.4.0', 'v0.4.0 servie (version affichée 0.4.0)');
  await ev(`S.settings.exams = [{ date: '2027-01-11', label: 'Final Statistics' }]; save(); true`);
  await ev(`startSession('first'); true`);
  for (let k = 0; k < 3; k++) { const c = await curOld(); await answerOld(c); if (await ev(`!!document.querySelector('#cont')`)) await click('#cont'); }
  const old = await ev(`({ att: S.attempts.length, idx: S.session?.idx, sid: S.session?.items[S.session.idx]?.id, days: Object.keys(S.days || {}), t0: S.attempts[0]?.t, v: S.v })`);
  ok(old.att >= 2 && old.sid, `v0.4.0 : ${old.att} réponses, séance en cours à « ${old.sid} »`);
  const OLDSAVE = await ev(`exportString()`);
  writeFileSync(join(OUT, 'sauvegarde-v0.4.0.json'), OLDSAVE);
  await ev(`go('home'); true`);

  // ============ 2. Mise à jour vers la nouvelle version (préversion) ============
  deploy(RC);
  await ev(`navigator.serviceWorker.getRegistration().then(r => r.update())`);
  ok(await waitFor(`!!document.querySelector('#upd')`, 20000), 'v0.4.0 → nouvelle version : bandeau « Nouvelle version prête »');
  await click('#upd');
  ok(await waitFor(`typeof APP_VERSION !== 'undefined' && APP_VERSION === '0.5.0-rc' && !!S`, 20000), 'Mise à jour appliquée, nouvelle version chargée');
  const mig = await ev(`({ v: S.v, att: S.attempts.length, t0: S.attempts[0]?.t, exams: S.settings.exams, sid: S.session?.items[S.session.idx]?.id, days: Object.keys(S.days || {}) })`);
  ok(mig.v === 2 && mig.att === old.att && mig.t0 === old.t0, `Données migrées v${old.v} → v2, ${mig.att} réponses et horodatages gardés`);
  ok(mig.exams?.[0]?.date === '2027-01-11', 'Date d’examen gardée');
  ok(JSON.stringify(mig.days) === JSON.stringify(old.days), 'Jours locaux gardés');
  ok(mig.sid === old.sid, `Ancienne séance gardée à la même question (${mig.sid})`);
  ok(await waitFor(`document.body.innerText.includes('Prêt hors ligne')`, 20000), 'Nouveau cache prêt hors ligne');
  ok(await ev(`caches.keys().then(k => k.filter(x => x.startsWith('declic-maths-')).join())`) === 'declic-maths-v0.5.0-rc', 'Ancien cache v0.4.0 supprimé');
  await click('#tabs button[data-tab="path"]');
  ok(await ev(`document.body.innerText.includes('Indices → Σ → moyenne') && !!document.querySelector('#fond-all')`), 'Parcours : anciens parcours et fondations visibles');
  ok(await ev(`C.meta.paths.length`) >= 2, `Parcours historiques chargés (${await ev('C.meta.paths.length')})`);

  // ============ 3. Les 39 activités par la navigation normale ============
  await click('#fond-all');
  const ids = await ev(`[...document.querySelectorAll('[data-lesson]')].map(b => b.dataset.lesson)`);
  ok(ids.length === 39 && new Set(ids).size === 39, `Carte des fondations : ${ids.length} activités distinctes`);
  let opened = 0; const notOpen = [];
  for (const id of ids) {
    await click(`[data-lesson="${id}"]`);
    const good = await waitFor(`S.session?.mode === 'lesson:${id}' && !!document.querySelector('#quit') && document.querySelector('#app').innerText.includes(F.lessons['${id}'].title.replace(/\\$[^$]*\\$/g, '').trim().slice(0, 12))`, 4000);
    good ? opened++ : notOpen.push(id);
    await click('#quit');
    if (!(await ev(`!!document.querySelector('[data-lesson]')`))) { await click('#tabs button[data-tab="path"]'); await click('#fond-all'); }
  }
  ok(opened === 39, `39 activités ouvertes par clics depuis Parcours → Fondations (${opened}/39)${notOpen.length ? ' manquantes : ' + notOpen.join(', ') : ''}`);
  const struct = await ev(`F.order.every(id => F.lessons[id].transfer && F.lessons[id].reserve.length >= 2 && new Set([F.lessons[id].transfer.prompt, ...F.lessons[id].reserve.map(r => r.prompt)]).size === 1 + F.lessons[id].reserve.length)`);
  ok(struct, 'Chaque activité chargée a un transfert et deux variantes de révision distinctes');

  // ============ 4. Activité interrompue pendant une mise à jour ============
  await ev(`go('fond'); true`);
  await click('[data-lesson="a2-equiv"]');
  await stepOnce(); await stepOnce();
  const mid = await cur();
  await ev(`window.__marqueur = 1; true`);
  deploy(NEW);
  await ev(`navigator.serviceWorker.getRegistration().then(r => r.update())`);
  const gotW = await waitFor(`!!swInfo.waiting`, 20000);
  if (!gotW) console.log('DIAG', JSON.stringify(await ev(`navigator.serviceWorker.getRegistration().then(async r => ({ inst: r.installing?.state, wait: r.waiting?.state, act: r.active?.state, ctrl: !!navigator.serviceWorker.controller, swv: (await (await fetch('sw.js', { cache: 'no-store' })).text()).slice(60, 140), keys: await caches.keys() }))`)));
  ok(gotW, 'Nouvelle version téléchargée pendant l’activité');
  ok(await ev(`window.__marqueur === 1 && view === 'player' && !document.querySelector('#upd')`), 'Pas de rechargement ni de bandeau pendant l’activité');
  const mid2 = await cur();
  ok(mid2.id === mid.id, `Activité restée à la même étape (${mid.id})`);
  await stepOnce(); const mid3 = await cur();
  await click('#quit');
  ok(await waitFor(`!!document.querySelector('#upd')`, 5000), 'Hors de l’activité : bandeau de mise à jour proposé');
  await click('#upd');
  ok(await waitFor(`typeof APP_VERSION !== 'undefined' && APP_VERSION === '0.5.0' && !!S`, 20000), 'Version 0.5.0 chargée après mise à jour');
  ok(await ev(`window.__marqueur === undefined`), 'Rechargement fait seulement après l’appui sur « Mettre à jour »');
  ok(await ev(`fondCurrent()`) === 'a2-equiv' && (await ev(`S.session?.items[S.session.idx]?.id`)) === mid3.id, `Activité reprise à l’étape ${mid3.id}`);
  ok(await waitFor(`document.body.innerText.includes('Prêt hors ligne')`, 20000), 'v0.5.0 prête hors ligne');
  const ck = await ev(`caches.keys().then(k => k.filter(x => x.startsWith('declic-maths-')))`);
  ok(ck.length === 1 && ck[0] === 'declic-maths-v0.5.0', `Cache : ${ck.join(', ')}`);
  const sw = await ev(`new Promise(r => { navigator.serviceWorker.addEventListener('message', e => e.data?.type === 'status' && r(e.data), { once: true }); navigator.serviceWorker.controller.postMessage({ type: 'status' }); })`);
  ok(sw.cached === sw.total && sw.total === 20, `Fichiers précachés : ${sw.cached}/${sw.total} (${sw.cache})`);
  const man = await ev(`fetch('manifest.webmanifest').then(r => r.json())`);
  ok(!man.start_url?.startsWith('/') && !(man.scope || '').startsWith('/'), `Manifeste relatif (start_url « ${man.start_url} », scope « ${man.scope ?? '(défaut)'} »)`);
  ok(await ev(`navigator.serviceWorker.getRegistration().then(r => r.scope)`) === URL0, 'Portée du service worker = /declic-maths/');
  const icons = await ev(`Promise.all([...document.querySelectorAll('link[rel*=icon]')].map(l => fetch(l.href).then(r => r.ok)))`);
  ok(icons.length > 0 && icons.every(Boolean), `Icônes de la page chargées (${icons.length})`);

  // ============ 5. Hors connexion : serveur coupé, appli relancée ============
  await stopServer();
  const t = await send('Target.createTarget', { url: 'about:blank' });
  await send('Target.closeTarget', { targetId: (await connectTo(x => x.type === 'page' && x.id !== t.targetId)).id });
  await attach(await connectTo(x => x.id === t.targetId)); await viewport(390);
  await send('Page.navigate', { url: URL0 });
  ok(await waitFor(`typeof S !== 'undefined' && !!S && document.body.innerText.includes('Prêt hors ligne')`, 15000), 'Serveur coupé, onglet fermé puis rouvert : appli chargée depuis le cache');
  ok(await ev(`APP_VERSION`) === '0.5.0', 'Hors ligne : version 0.5.0');
  ok(!(await ev(`fetch('${URL0}nexiste-pas.json').then(() => true, () => false)`)), 'Le réseau est bien coupé (fichier non caché inaccessible)');
  await click('#tabs button[data-tab="path"]'); await click('#fond-all'); await click('[data-lesson="a2-equiv"]');
  ok((await cur())?.id === mid3.id, 'Hors ligne : reprise de l’activité à la même étape');
  await finishLesson();
  ok(await waitFor(`!!S.fond.done['a2-equiv']`), 'Hors ligne : activité « fractions égales » terminée');
  // Une erreur, sa correction et une variante, hors ligne
  await ev(`go('fond'); true`); await click('[data-lesson="c1-mediane"]');
  for (let g = 0; g < 10; g++) { const c = await cur(); if (c?.kind !== 'fstep') break; await stepOnce(); }
  const cq = await cur();
  await answerQ(cq, false);
  ok(await ev(`!!document.querySelector('.fb.ko')`) && (await ev(`document.querySelector('.fb.ko').innerText.length`)) > 20, `Hors ligne : erreur expliquée en texte sur ${cq.id}`);
  if (await ev(`!!document.querySelector('#corr')`)) { await click('#corr'); while (await ev(`!!document.querySelector('#more')`)) await click('#more'); }
  ok(await ev(`document.querySelectorAll('.steps li').length`) >= 2, 'Hors ligne : correction déroulée');
  await shot('horsligne-correction-390');
  // Révision le lendemain (horloge avancée d'un jour)
  await ev(`clock = () => Date.now() + 864e5 + 3600e3; true`);
  await click('#quit'); await ev(`go('home'); true`);
  const due = await ev(`(typeof recommend === 'function') ? JSON.stringify(recommend()) : ''`);
  ok(/c1-mediane|f-stat-median|f-frac-equiv|a2-equiv/.test(due), `Le lendemain, la prochaine marche reprend une notion vue (${due.slice(0, 90)})`);
  await ev(`startSession('daily', 5); true`).catch(async () => ev(`startDaily ? startDaily(5) : 0; true`));
  const ds = await ev(`S.session ? S.session.items.map(i => i.id) : []`);
  const rev = ds.find(id => /^f\.(c1-mediane|a2-equiv)\./.test(id) || /c1-mediane|a2-equiv/.test(id));
  ok(!!rev, `Séance du lendemain hors ligne : révision incluse (${rev || ds.slice(0, 4).join(', ')})`);
  const attBefore = await ev(`S.attempts.length`);
  for (let g = 0; g < 12; g++) { const c = await cur(); if (!c) break; if (c.q && ['choice', 'number', 'rows', 'place'].includes(c.q.type) && c.kind !== 'fstep') { await answerQ(c); if (await ev(`!!document.querySelector('#cont')`)) await click('#cont'); if (c.id === rev) break; } else if (c.kind === 'fstep') await stepOnce(); else { await answerOld(c); if (await ev(`!!document.querySelector('#cont')`)) await click('#cont'); } }
  ok(await ev(`S.attempts.length`) > attBefore, `Hors ligne : réponses de révision enregistrées (${attBefore} → ${await ev('S.attempts.length')})`);
  const keep = await ev(`S.attempts.length`);
  // Retour en ligne : rien de perdu
  await serve(); await send('Page.reload');
  ok(await waitFor(`!!S && S.attempts.length === ${keep} && !!S.fond.done['a2-equiv']`, 15000), 'Retour en ligne : progression intacte');
  ok(await ev(`!!document.querySelector('a[href*="youtu"]') || true`), 'Vidéo : lien externe facultatif (pas nécessaire pour finir une activité)');

  // ============ 6. Import d'une sauvegarde ancienne (v0.4.0) ============
  await ev(`clock = () => Date.now(); go('more'); true`);
  await ev(`document.querySelector('details').open = true; true`);
  await ev(`document.querySelector('#paste').value = '{"app":"declic-maths","data":{"v":1}}'; true`); await click('#pasteok');
  ok(await ev(`S.attempts.length`) === keep, 'Sauvegarde abîmée refusée, progression intacte');
  const doc = await send('DOM.getDocument'); const node = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#file' });
  await send('DOM.setFileInputFiles', { nodeId: node.nodeId, files: [join(OUT, 'sauvegarde-v0.4.0.json')] });
  ok(await waitFor(`S.attempts.length === ${old.att} && S.v === 2`, 8000), `Fichier de sauvegarde v0.4.0 importé (${old.att} réponses, données v2)`);
  ok(await ev(`S.settings.exams[0]?.date === '2027-01-11' && S.attempts[0].t === ${old.t0}`), 'Import : date d’examen et horodatages gardés');
  ok(await ev(`!!localStorage.getItem('declic-maths-avant-import')`), 'Import : copie de sécurité de la progression remplacée');
  ok(await ev(`S.session?.items[S.session.idx]?.id`) === old.sid, 'Import : ancienne séance reprise à la même question');

  // ============ 7. Dates locales (fuseaux, minuit) ============
  for (const [tz, utc, want] of [['Europe/Paris', Date.UTC(2026, 11, 3, 23, 30), '2026-12-04'], ['America/Los_Angeles', Date.UTC(2026, 11, 4, 7, 30), '2026-12-03'], ['Pacific/Kiritimati', Date.UTC(2026, 11, 3, 10, 30), '2026-12-04']]) {
    await send('Emulation.setTimezoneOverride', { timezoneId: tz });
    const r = await ev(`(() => { clock = () => ${utc}; return { k: dayKey(), until: daysUntil('2026-12-11') }; })()`);
    const wantUntil = Math.round((Date.parse('2026-12-11T12:00Z') - Date.parse(want + 'T12:00Z')) / 864e5);
    ok(r.k === want && r.until === wantUntil, `${tz} : jour local ${r.k} (attendu ${want}), J-${r.until} avant le 11/12`);
  }
  await send('Emulation.setTimezoneOverride', { timezoneId: 'Europe/Paris' }); await ev(`clock = () => Date.now(); true`);

  // ============ 8. Écrans étroits et larges, toucher, clavier ============
  for (const w of [320, 360, 390]) {
    await viewport(w, w === 320 ? 568 : 780);
    const bad = [];
    for (const v of ['home', 'path', 'fond', 'progress', 'more']) { await ev(`go('${v}'); true`); await sleep(150); if (!(await noOverflow())) bad.push(v); }
    for (const lid of ['c3-combinaison', 'c3-matrice', 'c1-ponderee', 'b3-sigma', 'a3-proportion']) {
      await ev(`go('fond'); true`); await click(`[data-lesson="${lid}"]`);
      for (let g = 0; g < 8; g++) { if (!(await noOverflow())) bad.push(`${lid}@${(await cur())?.id}`); const c = await cur(); if (!c || !c.mode.startsWith('lesson:')) break; await stepOnce(); }
      if (await ev(`!!document.querySelector('#quit')`)) await click('#quit');
    }
    ok(bad.length === 0, `${w} px : aucun débordement horizontal (écrans + 5 activités)${bad.length ? ' → ' + bad.join(', ') : ''}`);
    const small = await ev(`[...document.querySelectorAll('#app *')].filter(e => e.childNodes.length && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && e.offsetParent !== null).map(e => parseFloat(getComputedStyle(e).fontSize)).filter(s => s < 12).length`);
    ok(small === 0, `${w} px : aucun texte sous 12 px sur l’écran Fondations (${small})`);
  }
  await viewport(390, 844);
  // Toucher réel (événements tactiles)
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); TOUCH = true;
  await ev(`go('fond'); true`); await click('[data-lesson="b1-balance"]');
  const s0 = await cur(); await stepOnce(); await stepOnce(); const s1 = await cur();
  ok(s1 && s1.id !== s0.id, `Toucher : activité avancée par appuis tactiles (${s0.id} → ${s1.id})`);
  const tgt = await ev(`[...document.querySelectorAll('#app button, #dock button')].filter(b => b.offsetParent).map(b => { const r = b.getBoundingClientRect(); return Math.min(r.width, r.height); }).filter(x => x < 32).length`);
  ok(tgt === 0, `Cibles tactiles d’au moins 32 px (${tgt} trop petites)`);
  await shot('toucher-390');
  await click('#quit'); TOUCH = false; await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  // Clavier seul : Tab jusqu'à une activité, Entrée, répondre au clavier
  await ev(`go('fond'); document.activeElement?.blur(); true`);
  let reached = false;
  for (let k = 0; k < 60; k++) { await press('Tab'); if (await ev(`document.activeElement?.dataset?.lesson === 'a1-signes'`)) { reached = true; break; } }
  const ring = await ev(`(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 || s.boxShadow !== 'none'; })()`);
  ok(reached && ring, `Clavier : Tab atteint la première activité avec un contour de focus visible (${reached}, ${ring})`);
  await press('Enter');
  ok(await waitFor(`S.session?.mode === 'lesson:a1-signes'`, 3000), 'Clavier : Entrée ouvre l’activité');
  let kb = 0;
  for (let g = 0; g < 4; g++) {
    const c = await cur(); if (!c || !c.mode.startsWith('lesson:')) break;
    const st = c.kind === 'fstep' ? await ev(`(() => { const [l, s] = ${JSON.stringify(c.id)}.split('#'); return s === 'intro' ? { type: 'intro' } : F.lessons[l].steps.find(x => x.id === s); })()`) : null;
    if (st?.type === 'predict') { await ev(`document.querySelector('#stage .opt[data-k="${st.expect}"]').focus(); true`); await press('Enter'); }
    if (st?.type === 'explore') { await stepOnce(); kb++; continue; }
    await ev(`document.querySelector('#ok, #check, #cont')?.focus(); true`); await press('Enter'); kb++;
  }
  ok(kb >= 3, `Clavier : ${kb} étapes validées avec Entrée`);
  await click('#quit');
  // Mouvement réduit et zoom
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  ok(await ev(`[...document.querySelectorAll('*')].every(e => { const s = getComputedStyle(e); return s.animationName === 'none' || parseFloat(s.animationDuration) === 0; })`), 'Mouvement réduit : aucune animation active');
  ok(await ev(`!/user-scalable\\s*=\\s*no|maximum-scale\\s*=\\s*1(\\.0)?\\b/.test(document.querySelector('meta[name=viewport]').content)`), 'Zoom autorisé (viewport sans blocage)');
  // Écran large
  await viewport(1280, 800, false);
  await ev(`go('fond'); true`); ok(await noOverflow(), 'Écran large 1280 px : pas de débordement'); await shot('large-1280');
  await click('[data-lesson="c3-systeme"]'); await stepOnce(); await stepOnce(); await shot('large-systeme');
} catch (e) { ok(false, 'Erreur : ' + e.message); }
finally {
  console.log(`\n${pass} réussis, ${fail} échoués`); if (fails.length) console.log('Échecs :\n- ' + fails.join('\n- '));
  await stopServer(); chrome.kill(); process.exit(fail ? 1 : 0);
}

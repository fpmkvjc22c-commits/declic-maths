// Test de bout en bout du lot 2 des fondations (A1, A2, A3 : 14 leçons) dans Chrome sans fenêtre, 390 px puis 320 px.
// Usage : node scripts/e2e-lot2.mjs [dossier-temporaire]   (captures d'écran écrites dans ce dossier)
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TMP = process.argv[2] || mkdtempSync(join(tmpdir(), 'declic-lot2-'));
const PORT = 8768, URL0 = `http://127.0.0.1:${PORT}/`;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (cond, label) => { cond ? pass++ : fail++; console.log(cond ? '✓' : '✗', label); };

let server = null;
function serve(dir) { server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: dir, stdio: 'ignore' }); return sleep(700); }
function stopServer() { if (server) { server.kill(); server = null; } return sleep(400); }
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=9335', `--user-data-dir=${join(TMP, 'profil')}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });
let ws, seq = 0; const pending = new Map(); const handlers = [];
async function connect() {
  for (let k = 0; k < 40; k++) { try { const l = await (await fetch('http://127.0.0.1:9335/json/list')).json(); const p = l.find(t => t.type === 'page'); if (p) return p.webSocketDebuggerUrl; } catch {} await sleep(250); }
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

try {
  ws = new WebSocket(await connect());
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } else handlers.forEach(h => h(d)); };
  await new Promise(r => ws.onopen = r);
  await send('Page.enable'); await send('Runtime.enable');
  handlers.push(d => { if (d.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true }); });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await serve(ROOT);
  await send('Page.navigate', { url: URL0 });

  // 1. Appareil vierge : la porte d'entrée est A1
  ok(await waitFor(`!!document.querySelector('#start-act')`), 'Accueil : choix de départ avec une activité concrète (lot 4)');
  ok(await waitFor(`document.body.innerText.includes('Prêt hors ligne')`, 15000), 'Cache hors ligne prêt');
  ok(await ev(`document.querySelector('#startcard').innerText.includes('Les nombres négatifs')`), 'Première activité proposée : A1 nombres négatifs');
  ok(await ev(`F.order.length === 39 && ['A1', 'A2', 'A3'].every(m => F.modules.find(x => x.id === m)) && F.modules.filter(m => /^A/.test(m.id)).reduce((n, m) => n + m.lessons.length, 0) === 14`), '14 leçons dans le socle A1–A3 (39 activités en tout depuis le lot 5)');

  // 2. A1 signes : manipulation dans le mauvais sens, comparaison, placement de décimaux négatifs
  await click('#start-act'); await click('#ok');
  await click('#stage .opt[data-k="0"]'); await click('#ok');
  ok((await ev(`document.querySelector('#fsay').innerText`)).includes('−5 °C'), 'Droite des températures : départ à −5 °C');
  await click('#stage [data-a="1"]');
  ok((await fb()).includes('Tu descends') && (await svgText()).includes('position actuelle −6'), 'Descendre : retour « plus froid », position −6 annoncée');
  await click('#freset'); for (let k = 0; k < 3; k++) await click('#stage [data-a="0"]');
  ok((await fb()).includes('le plus à droite') && (await fb()).includes('autre chose'), '−2 atteint : règle « le plus à droite », prédiction fausse reconnue');
  await shot('a1-signes-manip');
  await click('#ok'); await click('#ok');
  await click('#stage .opt[data-k="0"]'); await click('#check');
  ok((await fb()).includes('plus froid à −7'), 'QCM « −7 > −3 » : retour ciblé');
  await click('#stage .opt[data-k="1"]'); await click('#check'); await click('#cont');
  let c = await cur(); ok(c.q?.type === 'place' && c.q.answer === '-3/2', 'Placer −1,5 (graduations de 0,5)');
  await press('ArrowLeft'); await click('#check');
  ok((await fb()).includes('Tu es à −0,5'), 'Placé à −0,5 : retour sur la valeur d’une graduation');
  await press('ArrowLeft'); await press('ArrowLeft'); await click('#check');
  ok(await ev(`!!document.querySelector('.fb.ok')`), '−1,5 accepté');
  await click('#cont'); c = await cur(); ok(c.id === 'f.a1-signes.t', 'Transfert : placer −0,4 en dixièmes');
  for (let k = 0; k < 4; k++) await press('ArrowRight'); await click('#check');
  ok((await fb()).includes('Tu es à +0,4'), 'Placé à +0,4 : retour sur le signe');
  for (let k = 0; k < 8; k++) await press('ArrowLeft'); await click('#check');
  ok(await ev(`!!document.querySelector('.fb.ok')`), '−0,4 accepté');
  await click('#cont'); await finishLesson();
  ok(await done('a1-signes'), 'Fin de A1 signes');

  // 3. A1 soustraction : sauts affichés, saisie du signe et d'un décimal au pavé
  ok(await ev(`document.querySelector('#fnext')?.textContent.includes('Soustraire')`), 'Activité suivante : A1 soustraction');
  await click('#fnext'); await playUntil('a1-soustraction#s2');
  await click('#stage [data-a="1"]');
  ok(await ev(`document.querySelectorAll('#stage .nl-hop').length === 1 && document.querySelector('#fsay').innerText.includes('= −5')`), 'Saut de −5 dessiné, déplacement total −5 annoncé');
  await playUntil('f.a1-soustraction.s5');
  await typeKeys('7'); await click('#check');
  ok((await fb()).includes('mauvais côté') && await ev(`S.session.cur.tries === 1`), '−3 − 4 saisi « 7 » : retour « bonne distance, mauvais côté »');
  await clearField(); await click('#dock [data-key="-"]'); await typeKeys('7,0'); await click('#check');
  ok(await ev(`!!document.querySelector('.fb.ok') && document.querySelector('#stage .field').textContent === '−7,0'`), 'Signe puis décimal au pavé : « −7,0 » accepté');
  await click('#cont'); await finishLesson();
  ok(await done('a1-soustraction'), 'Fin de A1 soustraction');

  // 4. A1 paquets et priorités : manipulations refusées, retours ciblés
  await openLesson('a1-groupes'); await playUntil('a1-groupes#s2');
  await click('#stage [data-a="1"]');
  ok((await fb()).includes('ne se rangent pas en paquets de 5'), 'Paquets de 5 : geste refusé avec explication');
  await click('#stage [data-a="2"]');
  ok((await ev(`document.querySelector('#fsay').innerText`)).includes('4 paquets de 6') && (await svgText()).includes('4 paquets de 6 jetons'), '4 paquets de 6 : multiplication et division lues sur la même image');
  await playUntil('f.a1-groupes.s5'); await typeKeys('13/4'); await click('#check');
  ok((await fb()).includes('dernière opération'), 'Ordre des opérations inverses : retour ciblé');
  await finishLesson(); ok(await done('a1-groupes'), 'Fin de A1 paquets');
  await openLesson('a1-priorites'); await playUntil('a1-priorites#s2');
  await click('#stage [data-a="0"]');
  ok((await fb()).includes('7 articles'), '3 + 4 d’abord : retour « il faudrait des parenthèses »');
  await playUntil('f.a1-priorites.s3'); await typeKeys('18'); await click('#check');
  ok((await fb()).includes('parenthèses'), 'Parenthèses oubliées : retour ciblé');
  await finishLesson(); ok(await done('a1-priorites'), 'Fin de A1 priorités');

  // 5. A2 : droite au-delà de 1, somme (fractions égales acceptées, irréductible exigée), produit, division
  await openLesson('a2-droite'); await playUntil('a2-droite#s2');
  for (let k = 0; k < 5; k++) await click('#stage [data-a="0"]');
  ok((await ev(`document.querySelector('#fsay').innerText`)).replace(/\s/g, '').includes('=1+') && (await fb()).includes('1,25'), '5 quarts = 1 + 1 quart, 1,25 révélé');
  await playUntil('f.a2-droite.s4');
  for (let k = 0; k < 3; k++) await press('ArrowRight'); await click('#check');
  ok((await fb()).includes('avant 1'), '7/4 placé à 3/4 : retour « dépasse 1 »');
  for (let k = 0; k < 4; k++) await press('ArrowRight'); await click('#check');
  ok(await ev(`!!document.querySelector('.fb.ok')`), '7/4 accepté');
  await click('#cont'); await finishLesson(); ok(await done('a2-droite'), 'Fin de A2 droite');

  await openLesson('a2-somme'); await playUntil('a2-somme#s2');
  await click('#stage [data-a="0"]');
  ok((await svgText()).includes('tailles différentes'), 'Demis en 2, tiers inchangés : pas encore de total');
  await click('#freset'); await click('#stage [data-a="1"]'); await click('#stage [data-a="2"]');
  ok((await svgText()).includes('ensemble 5 parts sur 6') && (await fb()).includes('plus petit que'), 'Sixièmes : 3 + 2 = 5 parts sur 6, faux résultat 2/5 démonté');
  await shot('a2-somme-manip');
  await playUntil('f.a2-somme.s4'); await typeKeys('22/30'); await click('#check');
  ok(await ev(`!!document.querySelector('.fb.ok')`), 'Fraction égale 22/30 acceptée pour 11/15');
  await click('#cont'); await playUntil('f.a2-somme.t');
  ok(await ev(`C.q['f.a2-somme.t'].src === 'b-ca-fractions-01'`), 'Transfert réemployé de Tilt (b-ca-fractions-01)');
  await typeKeys('22/24'); await click('#check');
  ok((await fb()).includes('irréductible') && await ev(`S.session.cur.tries === 0`), '22/24 : bonne valeur, simplification demandée, pas comptée comme erreur');
  await retype('3/7'); ok((await fb()).includes('dénominateur commun'), '3/7 : retour Tilt « dénominateur commun »');
  await retype('11/12'); ok(await ev(`!!document.querySelector('.fb.ok')`), '11/12 accepté');
  await click('#cont'); await finishLesson(); ok(await done('a2-somme'), 'Fin de A2 somme');

  await openLesson('a2-produit'); await playUntil('a2-produit#s2');
  await click('#stage [data-a="1"]');
  ok((await fb()).includes('Coupe d’abord'), 'Garder 3 bandes avant de couper : geste refusé');
  await click('#stage [data-a="0"]'); await click('#stage [data-a="1"]');
  ok((await svgText()).includes('6 cases colorées sur 12') && (await fb()).includes('moins que'), 'Couper en 4 puis garder 3 bandes : 6 carrés sur 12, « moins que 2/3 »');
  await shot('a2-produit-manip');
  await finishLesson(); ok(await done('a2-produit'), 'Fin de A2 produit');

  await openLesson('a2-division'); await playUntil('f.a2-division.s4');
  await typeKeys('2/3'); await click('#check');
  ok((await fb()).includes('prend un tiers de 2'), '2 ÷ 1/3 saisi 2/3 : retour « on compte les portions »');
  await retype('6'); ok(await ev(`!!document.querySelector('.fb.ok')`), '6 accepté');
  await click('#cont'); await finishLesson(); ok(await done('a2-division'), 'Fin de A2 division');

  // 6. A3 : écritures, taux unitaire, proportionnalité, référence, évolutions successives (le 96 €)
  await openLesson('a3-ecritures'); await playUntil('f.a3-ecritures.s5');
  await typeKeys('0,6'); await click('#check'); ok((await fb()).includes('60 %'), '6 % saisi 0,6 : retour « c’est 60 % »');
  await retype('0,06'); ok(await ev(`!!document.querySelector('.fb.ok')`), '0,06 accepté (décimal à la virgule)');
  await click('#cont'); await playUntil('f.a3-ecritures.t');
  await typeKeys('0,375'); await click('#check'); ok((await fb()).includes('proportion'), '3/8 saisi 0,375 : retour Tilt « multiplier par 100 »');
  await retype('37,5'); ok(await ev(`!!document.querySelector('.fb.ok')`), '37,5 accepté');
  await click('#cont'); await finishLesson(); ok(await done('a3-ecritures'), 'Fin de A3 écritures');

  await openLesson('a3-unitaire'); await playUntil('a3-unitaire#s2');
  await click('#stage [data-a="2"]');
  ok((await fb()).includes('prix au kilo a changé') && await ev(`!!document.querySelector('#stage .dl-link.tilt')`), 'Ajouter 2 kg et 2 € : trait penché et retour ciblé');
  await click('#freset'); await click('#stage [data-a="0"]'); await click('#stage [data-a="1"]');
  ok(await ev(`!document.querySelector('#stage .dl-link.tilt')`) && (await fb()).includes('12,50'), '÷ 3 puis × 5 : traits verticaux, 12,50 €');
  await shot('a3-unitaire-manip');
  await playUntil('f.a3-unitaire.s3'); await typeKeys('1,8'); await click('#check');
  ok(await ev(`!!document.querySelector('.fb.ok')`), '1,8 € le litre accepté');
  await click('#cont'); await finishLesson(); ok(await done('a3-unitaire'), 'Fin de A3 taux unitaire');

  await openLesson('a3-proportion'); await playUntil('a3-proportion#s2');
  await click('#stage [data-a="0"]'); const vA = await ev(`document.querySelectorAll('#stage .dl-link.tilt').length`);
  await click('#stage [data-a="1"]'); const vB = await ev(`document.querySelectorAll('#stage .dl-link.tilt').length`);
  ok(vA === 0 && vB === 3, `Taxi A : traits verticaux ; taxi B : ${vB} traits penchés`);
  await finishLesson(); ok(await done('a3-proportion'), 'Fin de A3 proportionnalité');

  await openLesson('a3-reference'); await playUntil('f.a3-reference.s3');
  await typeKeys('4,76'); await click('#check');
  ok((await fb()).includes('valeur d’arrivée'), '4,76 (écart ÷ arrivée, arrondi) : retour « la référence est le départ »');
  await retype('5'); ok(await ev(`!!document.querySelector('.fb.ok')`), '5 % accepté');
  await click('#cont'); await finishLesson(); ok(await done('a3-reference'), 'Fin de A3 référence');

  await openLesson('a3-successives'); await click('#ok'); await click('#stage .opt[data-k="0"]'); await click('#ok');
  await click('#stage [data-a="0"]');
  ok((await ev(`document.querySelector('#fsay').innerText`)).includes('Prix : 80'), '−20 % : 80 €');
  await send('Page.reload'); await waitFor(`!!document.querySelector('#go')`); await click('#fond-start');
  ok(await ev(`S.session.cur.fs.st.v === 80`), 'Rechargé au milieu : 80 € retrouvés');
  await click('#stage [data-a="1"]');
  const say96 = await ev(`document.querySelector('#fsay').innerText`); const t96 = await svgText();
  ok(say96.includes('Prix : 96') && say96.includes('porté sur 80 €, pas sur 100 €') && t96.includes('−20 €') && t96.includes('+16 €'), '+20 % : 96 €, écarts −20 € puis +16 € affichés');
  ok((await fb()).includes('100 × 0,8 × 1,2 = 96') && (await fb()).includes('autre chose'), 'Révélation 100 × 0,8 × 1,2 = 96, prédiction « s’annulent » corrigée');
  await shot('a3-successives-96');
  await playUntil('f.a3-successives.t'); await typeKeys('25'); await click('#check');
  ok((await fb()).includes('signe'), 'Transfert −25 saisi 25 : retour automatique sur le signe');
  await click('#dock [data-key="-"]'); await click('#check');
  ok(await ev(`!!document.querySelector('.fb.ok')`), '−25 accepté après ±');
  await click('#cont'); await finishLesson(); ok(await done('a3-successives'), 'Fin de A3 évolutions successives');

  await openLesson('a2-equiv'); await finishLesson(); ok(await done('a2-equiv'), 'Pilote A2 fractions égales toujours jouable de bout en bout');

  // 7. Bilan : 14 leçons du socle faites, 2 variantes de révision au moins par compétence
  ok(await ev(`F.modules.filter(m => /^A/.test(m.id)).flatMap(m => m.lessons).every(L => S.fond.done[L.id])`), 'Les 14 leçons A1–A3 sont marquées faites');
  const thin = await ev(`Object.keys(F.skills).filter(sk => /^f-(num|frac|prop|pct)/.test(sk)).filter(sk => Object.keys(C.q).filter(id => C.q[id].skill === sk && !C.q[id].guided).length < 2)`);
  ok(thin.length === 0, `Chaque compétence du socle a au moins 2 exercices de révision${thin.length ? ' — manque : ' + thin : ''}`);
  ok(overflow.length === 0, `Aucun débordement à 390 px sur toutes les étapes jouées${overflow.length ? ' — ' + overflow.slice(0, 5) : ''}`);

  // 8. Petit écran 320 px : droites longues, barres, tableau de proportion, pavé
  WIDTH = 320; await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 2, mobile: true });
  await openLesson('a1-soustraction'); await playUntil('a1-soustraction#s2'); await click('#stage [data-a="1"]'); await click('#stage [data-a="0"]');
  ok(await noOverflow(), 'Droite −8…8 avec sauts : pas de débordement à 320 px'); await shot('320-sauts');
  await openLesson('a3-successives'); await playUntil('a3-successives#s2');
  for (const k of [0, 1, 1, 0]) await click(`#stage [data-a="${k}"]`);
  ok(await noOverflow() && await ev(`(() => { const s = document.querySelector('#stage .fmodel svg'), b = s.getBBox(); return b.x >= -1 && b.x + b.width <= 321; })()`), '5 barres et écarts : rien ne déborde ni du SVG ni de l’écran à 320 px'); await shot('320-barres');
  await openLesson('a3-proportion'); await playUntil('f.a3-proportion.s3');
  ok(await noOverflow(), 'Tableau de proportion à 5 colonnes : pas de débordement à 320 px'); await shot('320-tableau');
  await playUntil('f.a3-proportion.s4');
  ok(await noOverflow() && await ev(`!!document.querySelector('#dock [data-key="9"]')`), 'Question chiffrée et pavé à 320 px');
  await shot('320-pave');
  WIDTH = 390; await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

  // 9. Hors connexion : activité du lot 2 reprise, manipulation, variantes de révision
  await ev(`go('home')`);
  await stopServer();
  await send('Page.reload'); await waitFor(`!!document.querySelector('#go')`, 8000);
  ok(await ev(`document.body.innerText.includes('Prêt hors ligne') && F.order.length === 39`), 'Serveur coupé : appli et 39 activités chargées depuis le cache');
  ok(await ev(`fondCurrent() === 'a3-proportion' && document.querySelector('#fond-start').textContent.includes('Reprendre')`), 'Hors ligne : l’activité en cours est proposée à la reprise');
  await openLesson('a3-unitaire'); await playUntil('a3-unitaire#s2'); await click('#stage [data-a="0"]');
  ok(await ev(`S.session.cur.fs.st.a === 1`), 'Hors ligne : manipulation de la double droite');
  await send('Page.reload'); await waitFor(`!!document.querySelector('#go')`, 8000); await click('#fond-start');
  ok(await ev(`S.session.cur.fs.st.a === 1 && S.session.cur.fs.st.b === 2.5`), 'Hors ligne, après réouverture : 1 kg ↔ 2,50 € retrouvé');
  await click('#quit'); await click('#tabs [data-tab="progress"]');
  for (const sk of ['f-num-move', 'f-num-move', 'f-pct-successive', 'f-frac-add']) {
    const n0 = await ev(`S.attempts.length`);
    await click(`[data-train="${sk}"]`);
    if (await ev(`!!S.session.cur?.solved`)) { ok(await ev(`!!document.querySelector('#cont')`), `Lot 4 : l’entraînement quitté de ${sk} est repris là où il était (bouton Continuer)`); await click('#cont'); }
    c = await cur();
    ok(c.q && c.q.skill === sk && !c.q.guided, `Variante hors ligne de ${sk} (${c.id})`);
    await answerQ(c);
    ok(await ev(`!!document.querySelector('.fb.ok') && S.attempts.length === ${n0 + 1}`), `Réponse saisie au pavé et enregistrée hors ligne (${c.q.answer})`);
    await click('#quit'); await click('#tabs [data-tab="progress"]');
  }
} catch (e) { fail++; console.log('✗ ERREUR', e.message); }
finally {
  console.log(`\nCaptures : ${TMP}\n${pass} réussis, ${fail} échoué(s).`);
  try { ws?.close(); } catch {}
  chrome.kill(); await stopServer();
  process.exit(fail ? 1 : 0);
}

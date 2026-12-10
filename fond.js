'use strict';
/* Déclic Maths — fondations interactives : modèles manipulables, étapes typées, nombres exacts.
   Le contenu vit dans content/fondations.json. Ce fichier ne touche pas au DOM au chargement :
   scripts/check-fondations.mjs le charge dans Node pour rejouer les manipulations. */

let F = null; // { modules, lessons: {id: leçon}, order: [ids], start }
const F_ROLE = { objectif: 'Objectif', comprendre: 'Comprendre', predire: 'Prédire', manipuler: 'Manipuler', relier: 'Relier',
  ecrire: 'Écrire', pratiquer: 'S’entraîner', transferer: 'Transférer', reviser: 'Réviser' };
const F_GRADED = ['choice', 'number', 'rows', 'place'];

/* ---------- Nombres exacts ---------- */
const fGcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
function fRat(n, d = 1) { if (d < 0) { n = -n; d = -d; } const g = fGcd(n, d); return { n: n / g, d: d / g }; }
/* Lit « −3 », « 0,25 », « 0.25 », « 2/4 ». Renvoie { n, d, form, reduced } ou { err: 'vide' | 'incomplet' | 'zero' | 'format' }. */
function fParse(str) {
  const s = String(str ?? '').replace(/\s/g, '').replace(/[−–]/g, '-').replace(/,/g, '.');
  if (!s) return { err: 'vide' };
  let m = /^([-+]?\d+)\/([-+]?\d+)$/.exec(s);
  if (m) { const n = +m[1], d = +m[2]; if (d === 0) return { err: 'zero' }; return { ...fRat(n, d), form: 'frac', reduced: fGcd(n, d) === 1 && d > 0 }; }
  m = /^([-+]?)(\d*)\.?(\d*)$/.exec(s);
  if (m && (m[2] || m[3])) { const k = m[3].length; const r = fRat(+(m[1] + (m[2] || '0') + m[3]), 10 ** k); return { ...r, form: k ? 'dec' : 'int', reduced: true }; }
  if (/^[-+]?[\d.]*\/?$|^\/\d+$|^[-+]?\d*\.?\d*\/[-+]?$/.test(s)) return { err: 'incomplet' };
  return { err: 'format' };
}
const fVal = r => r.n / r.d;
const fEqR = (a, b) => a.n * b.d === b.n * a.d;
const fStr = r => r.d === 1 ? String(r.n) : `${r.n}/${r.d}`;
/* Vérifie une saisie pour une question à réponse exacte. Une saisie illisible ou une bonne valeur sous une forme
   non demandée renvoie { input: message } : ce n'est pas compté comme une erreur de compétence. */
function fCheckNumber(q, str) {
  const r = fParse(str);
  if (r.err) return { input: { vide: 'Écris une réponse.', incomplet: 'Écriture incomplète : termine ton nombre (par exemple 3/4 ou 0,75).', zero: 'Division par zéro : un dénominateur ne peut pas valoir 0.', format: 'Je n’arrive pas à lire ce nombre. Utilise les chiffres, la virgule, − et /.' }[r.err] };
  const want = fParse(q.answer);
  const val = fVal(r);
  if (fEqR(r, want)) {
    if (q.accept === 'irreducible' && !(r.form === 'int' || (r.form === 'frac' && r.reduced) || (r.form === 'dec' && r.d === 1)))
      return { input: 'C’est la bonne valeur, mais la consigne demande la fraction irréductible : simplifie-la.', val };
    if (q.accept === 'fraction' && r.form === 'dec') return { input: 'Bonne valeur : écris-la sous forme de fraction.', val };
    return { ok: true, val };
  }
  if (r.form === 'dec' && want.d !== 1 && Math.abs(val - fVal(want)) < 0.01) return { input: 'Presque : c’est une valeur approchée. Donne la valeur exacte, en fraction.', val };
  return { ok: false, val };
}

/* ---------- Petites expressions du contenu (actions, buts, textes) ---------- */
const fFnCache = {};
/* Nombre affiché à la française : virgule, vrai signe moins, 3 décimales au plus ; sign = true ajoute « + ». */
function fFmt(v, sign = false) {
  if (typeof v !== 'number') return v;
  const r = Math.round(v * 1000) / 1000;
  return (r < 0 ? '−' : sign && r > 0 ? '+' : '') + String(Math.abs(r)).replace('.', ',');
}
function fx(expr, st) {
  const f = fFnCache[expr] ||= new Function('s', 'fmt', `with (s) { return (${expr}); }`);
  return f(st, fFmt);
}
const fTpl = (tpl, st) => String(tpl || '').replace(/\[\[(.+?)\]\]/g, (_, e) => fx(e, st));
function fSide(x, u) { const t = []; if (x) t.push(x === 1 ? 'x' : `${x}x`); if (u) t.push(String(u)); return t.join(' + ') || '0'; }
const fEv = (v, m) => typeof v === 'string' ? fx(v, m) : v; // lot 5 : un champ texte est une expression du modèle
function fDerive(m) { // champs calculés à partir de l'état d'un modèle
  if (m.kind === 'plane') { m.arw = (m.arrows || []).map(a => ({ label: a.label, cls: a.cls || '', x: fEv(a.x, m), y: fEv(a.y, m), dx: fEv(a.dx, m), dy: fEv(a.dy, m) }));
    m.lns = (m.lines || []).map(l => ({ label: l.label, cls: l.cls || '', a: fEv(l.a, m), b: fEv(l.b, m), c: fEv(l.c, m) })); }
  if (m.kind === 'numline') { m.pts = (m.points || []).map(p => p.e != null ? { label: p.label, v: fx(p.e, m) } : p); m.mks = (m.marks || []).map(k => ({ label: k.label, v: fEv(k.v, m) })); }
  if (m.kind === 'plane') { const pts = m.points || []; m.vhits = m.vx == null ? 0 : pts.filter(p => p.x === m.vx).length; m.n = pts.length;
    const c = m.px != null ? pts.find(p => p.x === m.px && p.y === m.py) : null; m.on = c ? (c.label || 'oui') : ''; }
  if (m.kind === 'balance') { m.bal = m.lx * m.x + m.lu === m.rx * m.x + m.ru; m.eq = `${fSide(m.lx, m.lu)} ${m.bal ? '=' : '≠'} ${fSide(m.rx, m.ru)}`; }
  return m;
}
/* Applique une action { do: {champ: expression}, guard, refuse } à une copie de l'état. Renvoie { st } ou { refuse }. */
function fApply(st, a) {
  if (a.guard && !fx(a.guard, st)) return { refuse: a.refuse || 'Ce geste n’est pas possible ici.' };
  const next = JSON.parse(JSON.stringify(st));
  for (const [k, e] of Object.entries(a.do || {})) next[k] = typeof e === 'string' ? fx(e, st) : e;
  return { st: fDerive(next) };
}
const fNum = v => typeof v === 'string' ? fVal(fParse(v)) : v;

/* ---------- Rendu des modèles (SVG) ---------- */
const fEsc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function fModel(m, opt = {}) {
  if (!m) return '';
  if (m.kind === 'table') return typeof tableHtml === 'function' ? tableHtml(m) : '';
  const R = typeof rich === 'function' ? rich : fEsc;
  if (m.kind === 'expr') return `<div class="fmodel fexpr" role="group" aria-label="Calcul">${(m.lines || []).map(l => `<div>${R(l)}</div>`).join('')}</div>`;
  if (m.kind === 'mat') return fMat(m);
  if (m.kind === 'ratio') return `<div class="fmodel"><table class="tbl ratio">${m.rows.map(r => `<tr><th scope="row">${fEsc(r[0])}</th>${r.slice(1).map(v => `<td>${fFmt(v)}</td>`).join('')}</tr>`).join('')}</table></div>`;
  const r = { fracbar: fFracbar, balance: fBalance, numline: fNumline, grid: fGrid, fracadd: fFracadd, dline: fDline, bars: fBars, area: fArea, plane: fPlane }[m.kind];
  return r ? `<div class="fmodel">${r(fDerive(JSON.parse(JSON.stringify(m))), opt)}</div>` : '';
}
function fFracbar(m) {
  const W = 300, X = 10, H = 34; const bars = [];
  if (m.ref) bars.push({ ...m.ref, ref: true });
  bars.push({ parts: m.parts, colored: m.colored, label: m.label });
  const out = bars.map((b, j) => {
    const y = 8 + j * 64; const w = W / b.parts;
    const cells = Array.from({ length: b.parts }, (_, k) => `<rect class="fb-cell ${k < b.colored ? 'on' : ''} ${b.ref ? 'ref' : ''}" x="${X + k * w}" y="${y}" width="${w}" height="${H}"/>`).join('');
    return `${cells}<rect class="fb-frame" x="${X}" y="${y}" width="${W}" height="${H}"/>
      <text class="fb-lab" x="${X}" y="${y + H + 18}">${b.label ? fEsc(b.label) + ' : ' : ''}${b.colored} sur ${b.parts}</text>`;
  }).join('');
  const lab = bars.map(b => `${b.label ? b.label + ', ' : ''}barre coupée en ${b.parts} parts égales, ${b.colored} colorées`).join(' ; ');
  return `<svg viewBox="0 0 320 ${bars.length * 64 + 4}" role="img" aria-label="${fEsc(lab)}">${out}</svg>`;
}
function fNumline(m, opt = {}) {
  const min = fNum(m.min), max = fNum(m.max), den = m.den || 1; const X0 = 22, W = 276;
  const moving = Array.isArray(m.hops); /* place réservée au-dessus pour les sauts */ const mks = m.mks || [];
  const Y = moving ? 76 : 58, VH = (moving ? 114 : 96) + (mks.length ? 14 + 16 * mks.length : 0);
  const x = v => X0 + (v - min) / (max - min) * W;
  const every = max - min > 12 ? 2 : 1; // droite longue : une étiquette sur deux, pour rester lisible sur téléphone
  const ticks = []; for (let k = Math.round(min * den); k <= Math.round(max * den); k++) ticks.push(k);
  const tk = ticks.map(k => { const v = k / den, big = k % den === 0, lab = big && (v / every) % 1 === 0;
    return `<line class="nl-tick ${big ? 'big' : ''}" x1="${x(v)}" x2="${x(v)}" y1="${Y - (big ? 9 : 6)}" y2="${Y + (big ? 9 : 6)}"/>${lab ? `<text class="nl-lab" x="${x(v)}" y="${Y + 26}">${v < 0 ? '−' + -v : v}</text>` : ''}${opt.place ? `<rect class="nl-hit" data-v="${k}" x="${x(v) - W / ticks.length / 2}" y="${Y - 30}" width="${W / ticks.length}" height="60"/>` : ''}`; }).join('');
  const hops = (m.hops || []).map(([a, b, l]) => { const xa = x(fNum(a)), xb = x(fNum(b)), h = 12 + Math.min(26, Math.abs(xb - xa) * .35), d = xb > xa ? -1 : 1;
    return `<path class="nl-hop" d="M${xa} ${Y - 7} Q${(xa + xb) / 2} ${Y - 7 - 2 * h} ${xb} ${Y - 7}"/><path class="nl-hop-h" d="M${xb} ${Y - 7} l${d * 6} -6 M${xb} ${Y - 7} l${d * 1} -8"/>${l ? `<text class="nl-hop-l" x="${(xa + xb) / 2}" y="${Y - 11 - h}">${fEsc(l)}</text>` : ''}`; }).join('');
  const at = m.at != null ? `<circle class="nl-at" cx="${x(fNum(m.at))}" cy="${Y}" r="8"/>` : '';
  const seen = {};
  const pts = (m.pts || m.points || []).map(p => { const v = fNum(p.v); const n = seen[v.toFixed(6)] = (seen[v.toFixed(6)] || 0) + 1;
    return `<circle class="nl-pt" cx="${x(v)}" cy="${Y}" r="6"/><text class="nl-pl" x="${x(v)}" y="${Y - 16 - (n - 1) * 17}">${fEsc(p.label || '')}</text>`; }).join('');
  const marks = mks.map((k, i) => `<path class="nl-mk2" d="M${x(k.v)} ${Y + 31} l-6 9 h12 z"/><text class="nl-ml" x="${x(k.v)}" y="${Y + 54 + 16 * i}">${fEsc(k.label)} ${fFmt(k.v)}</text>`).join('');
  const mk = opt.marker != null ? `<g class="nl-mk"><path d="M${x(opt.marker)} ${Y - 4} l-8 -14 h16 z"/><text class="nl-pl" x="${x(opt.marker)}" y="${Y - 24}">?</text></g>` : '';
  const lab = `Droite graduée de ${fFmt(min)} à ${fFmt(max)}${den > 1 ? `, une graduation = 1/${den}` : ''}${(m.pts || m.points || []).map(p => `, point ${p.label}`).join('')}${mks.map(k => `, ${k.label} ${fFmt(k.v)}`).join('')}${m.at != null ? `, position actuelle ${fFmt(fNum(m.at))}` : ''}${m.hops?.length ? `, ${m.hops.length} saut(s)` : ''}${opt.marker != null ? `, repère sur la graduation ${Math.round((opt.marker - min) * den)} après ${fFmt(min)}` : ''}`;
  return `<svg viewBox="0 0 320 ${VH}" role="img" aria-label="${fEsc(lab)}"><line class="nl-axis" x1="${X0 - 8}" x2="${X0 + W + 8}" y1="${Y}" y2="${Y}"/>${tk}${hops}${pts}${at}${mk}${marks}</svg>`;
}
function fBalance(m) {
  const wl = m.lx * m.x + m.lu, wr = m.rx * m.x + m.ru;
  const ang = Math.max(-8, Math.min(8, (wr - wl) * 1.2));
  const pan = (cx, nx, nu) => {
    const items = []; let k = 0;
    for (let j = 0; j < nx; j++, k++) items.push({ box: true, k });
    for (let j = 0; j < nu; j++, k++) items.push({ k });
    return items.map(({ box, k }) => { const col = k % 5, row = Math.floor(k / 5); const px = cx - 52 + col * 22, py = 62 - row * 22;
      return box ? `<g class="bl-box"><rect x="${px}" y="${py}" width="20" height="20" rx="4"/><text x="${px + 10}" y="${py + 15}">x</text></g>` : `<circle class="bl-unit" cx="${px + 10}" cy="${py + 10}" r="7"/>`; }).join('');
  };
  const lab = `Balance ${m.bal ? 'équilibrée' : 'qui penche'} : à gauche ${m.lx} boîte(s) et ${m.lu} unité(s), à droite ${m.rx} boîte(s) et ${m.ru} unité(s)`;
  return `<svg viewBox="0 0 320 150" role="img" aria-label="${fEsc(lab)}">
    <path class="bl-foot" d="M160 92 l-16 40 h32 z"/>
    <g class="bl-beam" style="transform: rotate(${ang}deg)">
      <rect class="bl-bar" x="20" y="86" width="280" height="6" rx="3"/>${pan(84, m.lx, m.lu)}${pan(244, m.rx, m.ru)}</g>
    <text class="bl-sign" x="160" y="146">${m.bal ? '=' : '≠'}</text></svg>`;
}

/* Quadrillage : fraction d'une fraction (sc colonnes × sr bandes gardées), carré de 100 (fill, colonne par colonne),
   ou jetons rangés en paquets (dots : rows paquets de cols jetons). */
function fGrid(m) {
  const R = m.rows, Cn = m.cols, sq = m.dots || m.fill != null;
  const cw = sq ? Math.min(280 / Cn, (m.fill != null ? 220 : 200) / R, 36) : 280 / Cn, ch = sq ? cw : 150 / R;
  const W = cw * Cn, H = ch * R, X = (320 - W) / 2, Y = 8; let out = '', on = 0;
  for (let r = 0; r < R; r++) {
    if (m.dots) out += `<rect class="gd-grp" x="${X + 1}" y="${Y + r * ch + 2}" width="${W - 2}" height="${ch - 4}" rx="${Math.min(10, ch / 3)}"/>`;
    for (let c = 0; c < Cn; c++) {
      if (m.dots) { out += `<circle class="gd-dot" cx="${X + (c + .5) * cw}" cy="${Y + (r + .5) * ch}" r="${Math.min(cw, ch) * .3}"/>`; continue; }
      const k = m.fill != null ? (c * R + r < m.fill ? 'on' : '') : c < m.sc ? (r < m.sr ? 'on' : 'half') : '';
      if (k === 'on') on++;
      out += `<rect class="gd-cell ${k}" x="${X + c * cw}" y="${Y + r * ch}" width="${cw}" height="${ch}"/>`;
    }
  }
  if (!m.dots) out += `<rect class="gd-frame" x="${X}" y="${Y}" width="${W}" height="${H}"/>`;
  const lab = m.dots ? (R === 1 ? `${Cn} jetons en ligne` : `${R} paquets de ${Cn} jetons`) : `Rectangle coupé en ${Cn} colonnes et ${R} bandes, ${on} cases colorées sur ${R * Cn}`;
  return `<svg viewBox="0 0 320 ${H + 16}" role="img" aria-label="${fEsc(lab)}">${out}</svg>`;
}
/* Deux fractions à additionner : an/ad et bn/bd. Quand les parts ont la même taille, une 3e barre les réunit. */
function fFracadd(m) {
  const W = 300, X = 10, H = 30;
  const bar = (y, parts, cells, label) => { const w = W / parts;
    return `${Array.from({ length: parts }, (_, k) => `<rect class="fb-cell ${cells(k)}" x="${X + k * w}" y="${y}" width="${w}" height="${H}"/>`).join('')}<rect class="fb-frame" x="${X}" y="${y}" width="${W}" height="${H}"/><text class="fb-lab" x="${X}" y="${y + H + 16}">${fEsc(label)}</text>`; };
  const same = m.ad === m.bd;
  let out = bar(6, m.ad, k => k < m.an ? 'on' : '', `${m.la} : ${m.an} part${m.an > 1 ? 's' : ''} de 1/${m.ad}`)
    + bar(60, m.bd, k => k < m.bn ? 'b' : '', `${m.lb} : ${m.bn} part${m.bn > 1 ? 's' : ''} de 1/${m.bd}`);
  out += same ? bar(114, m.ad, k => k < m.an ? 'on' : k < m.an + m.bn ? 'b' : '', `ensemble : ${m.an + m.bn} parts de 1/${m.ad}`)
    : `<text class="fb-lab" x="${X}" y="136">Parts de tailles différentes : pas encore de total.</text>`;
  const lab = `${m.la} découpé en ${m.ad} parts dont ${m.an} colorées ; ${m.lb} découpé en ${m.bd} parts dont ${m.bn} colorées${same ? ` ; ensemble ${m.an + m.bn} parts sur ${m.ad}` : ' ; parts de tailles différentes'}`;
  return `<svg viewBox="0 0 320 ${same ? 166 : 146}" role="img" aria-label="${fEsc(lab)}">${out}</svg>`;
}
/* Double droite graduée : en haut une quantité, en bas une autre. Un trait vertical = même rapport que l'échelle. */
function fDline(m) {
  const X0 = 36, W = 268, Yt = 36, Yb = 98; const xt = v => X0 + v / m.tmax * W, xb = v => X0 + v / m.bmax * W;
  const n = m.tmax <= 12 ? m.tmax : 0; let tk = '';
  for (let k = 0; k <= n; k++) tk += `<line class="nl-tick" x1="${xt(k)}" x2="${xt(k)}" y1="${Yt - 5}" y2="${Yt + 5}"/><line class="nl-tick" x1="${xb(k * m.bmax / m.tmax)}" x2="${xb(k * m.bmax / m.tmax)}" y1="${Yb - 5}" y2="${Yb + 5}"/>`;
  const pairs = (m.pairs || []).map(([a, b], i, all) => { const ok = Math.abs(xt(a) - xb(b)) < .5, last = i === all.length - 1;
    return `<line class="dl-link ${ok ? '' : 'tilt'} ${last ? 'last' : ''}" x1="${xt(a)}" y1="${Yt}" x2="${xb(b)}" y2="${Yb}"/><circle class="dl-pt" cx="${xt(a)}" cy="${Yt}" r="5"/><circle class="dl-pt" cx="${xb(b)}" cy="${Yb}" r="5"/>
      <text class="dl-lab" x="${xt(a)}" y="${Yt - 12}">${fFmt(a)}</text><text class="dl-lab" x="${xb(b)}" y="${Yb + 22}">${fFmt(b)}</text>`; }).join('');
  const lab = `Double droite : ${m.top} en haut (0 à ${m.tmax}), ${m.bot} en bas (0 à ${fFmt(m.bmax)})${(m.pairs || []).map(([a, b]) => `, ${fFmt(a)} ${m.top} ↔ ${fFmt(b)} ${m.bot}${Math.abs(xt(a) - xb(b)) < .5 ? ' (trait vertical)' : ' (trait penché)'}`).join('')}`;
  return `<svg viewBox="0 0 320 132" role="img" aria-label="${fEsc(lab)}"><text class="dl-unit" x="4" y="${Yt + 4}">${fEsc(m.top)}</text><text class="dl-unit" x="4" y="${Yb + 4}">${fEsc(m.bot)}</text>
    <line class="nl-axis" x1="${X0}" x2="${X0 + W}" y1="${Yt}" y2="${Yt}"/><line class="nl-axis" x1="${X0}" x2="${X0 + W}" y1="${Yb}" y2="${Yb}"/>${tk}${pairs}</svg>`;
}
/* Barres horizontales (prix successifs) : part = portion « ancienne » de la barre, hi = barre de référence,
   ref = trait pointillé, deltas = écart avec la barre précédente. */
function fBars(m) {
  const X0 = 70, W = 130, rowH = 34, Y0 = 12, u = m.unit ? ' ' + m.unit : ''; const items = m.items || [];
  const x = v => v / m.max * W;
  const out = items.map((it, i) => { const y = Y0 + i * rowH, w = x(it.v), p = it.part != null ? x(it.part) : w;
    const d = m.deltas && i > 0 ? ` (${fFmt(it.v - items[i - 1].v, true)}${u})` : '';
    return `<text class="br-lab" x="${X0 - 6}" y="${y + 18}">${fEsc(it.label)}</text><rect class="br ${i === m.hi ? 'hi' : ''}" x="${X0}" y="${y + 3}" width="${p}" height="${rowH - 10}" rx="4"/>${w > p ? `<rect class="br-x" x="${X0 + p}" y="${y + 3}" width="${w - p}" height="${rowH - 10}"/>` : ''}
      <text class="br-val" x="${X0 + Math.max(w, m.ref ? x(m.ref) : 0) + 6}" y="${y + 18}">${fFmt(it.v)}${u}${d}${i === m.hi ? ' · réf.' : ''}</text>`; }).join('');
  const H = Y0 + items.length * rowH;
  const ref = m.ref ? `<line class="br-ref" x1="${X0 + x(m.ref)}" x2="${X0 + x(m.ref)}" y1="${Y0 - 6}" y2="${H}"/><text class="br-rl" x="${X0 + x(m.ref)}" y="${H + 14}">${fFmt(m.ref)}${u}</text>` : '';
  const lab = items.map((it, i) => `${it.label} : ${fFmt(it.v)}${u}${m.deltas && i > 0 ? ` (${fFmt(it.v - items[i - 1].v, true)}${u})` : ''}${i === m.hi ? ', référence' : ''}`).join(' ; ');
  return `<svg viewBox="0 0 320 ${H + (m.ref ? 22 : 6)}" role="img" aria-label="${fEsc(lab)}">${out}${ref}</svg>`;
}

/* Modèle de surface (distributivité) : un rectangle de hauteur h, de largeur parts[0] + parts[1] + …
   split = traits entre les parts, show = aire de chaque morceau écrite dedans (p.area, sinon « h × p »). */
function fArea(m) {
  const tot = m.parts.reduce((a, p) => a + p.v, 0), X0 = 46, W = 250, Y0 = 26, H = Math.min(130, Math.max(60, m.h.v / tot * W));
  let x = X0, out = '';
  m.parts.forEach((p, i) => { const w = p.v / tot * W;
    out += `<rect class="ar-cell ${m.split ? 'p' + (i % 3) : ''}" x="${x}" y="${Y0}" width="${w}" height="${H}"/>`;
    if (m.split) out += `<text class="ar-top" x="${x + w / 2}" y="${Y0 - 8}">${fEsc(p.label)}</text>`;
    if (m.split && m.show) out += `<text class="ar-in" x="${x + w / 2}" y="${Y0 + H / 2 + 5}">${fEsc(p.area || `${m.h.label} × ${p.label}`)}</text>`;
    x += w; });
  if (!m.split) out += `<text class="ar-top" x="${X0 + W / 2}" y="${Y0 - 8}">${fEsc(m.parts.map(p => p.label).join(' + '))}</text>`;
  if (m.split) { x = X0; m.parts.slice(0, -1).forEach(p => { x += p.v / tot * W; out += `<line class="ar-cut" x1="${x}" x2="${x}" y1="${Y0 - 2}" y2="${Y0 + H + 2}"/>`; }); }
  out += `<rect class="gd-frame" x="${X0}" y="${Y0}" width="${W}" height="${H}"/><text class="ar-side" x="${X0 - 8}" y="${Y0 + H / 2 + 5}">${fEsc(m.h.label)}</text>`;
  const lab = `Rectangle de hauteur ${m.h.label} et de largeur ${m.parts.map(p => p.label).join(' + ')}${m.split ? `, coupé en ${m.parts.length} morceaux${m.show ? ' d’aires ' + m.parts.map(p => p.area || `${m.h.label} × ${p.label}`).join(' et ') : ''}` : ''}`;
  return `<svg viewBox="0 0 320 ${Y0 + H + 10}" role="img" aria-label="${fEsc(lab)}">${out}</svg>`;
}
/* Repère : axes gradués (xstep, ystep), noms d'axes avec unité (xname, yname), points {x, y, label},
   seg = points reliés dans l'ordre des x, curseur (px, py), droite verticale de test (vx), hl = étiquette mise en avant. */
function fPlane(m) {
  const X0 = 44, Yt = 22, W = 254, H = 170, Yb = Yt + H;
  const sx = v => X0 + (v - m.xmin) / (m.xmax - m.xmin) * W, sy = v => Yb - (v - m.ymin) / (m.ymax - m.ymin) * H;
  const nx = Math.round((m.xmax - m.xmin) / m.xstep), ny = Math.round((m.ymax - m.ymin) / m.ystep);
  const ex = nx > 10 ? 2 : 1, ey = ny > 10 ? 2 : 1; let g = '';
  for (let k = 0; k <= nx; k++) { const v = m.xmin + k * m.xstep, X = sx(v);
    g += `<line class="pl-grid" x1="${X}" x2="${X}" y1="${Yt}" y2="${Yb}"/>${k % ex === 0 ? `<text class="nl-lab pl-sm" x="${X}" y="${Yb + 16}">${fFmt(v)}</text>` : ''}`; }
  for (let k = 0; k <= ny; k++) { const v = m.ymin + k * m.ystep, Y = sy(v);
    g += `<line class="pl-grid" x1="${X0}" x2="${X0 + W}" y1="${Y}" y2="${Y}"/>${k % ey === 0 ? `<text class="pl-yl" x="${X0 - 6}" y="${Y + 4}">${fFmt(v)}</text>` : ''}`; }
  const ax = m.xmin <= 0 && 0 <= m.xmax ? sx(0) : X0, ay = m.ymin <= 0 && 0 <= m.ymax ? sy(0) : Yb;
  g += `<line class="nl-axis" x1="${X0}" x2="${X0 + W + 8}" y1="${ay}" y2="${ay}"/><path class="pl-arr" d="M${X0 + W + 8} ${ay} l-7 -4 v8 z"/>`
    + `<line class="nl-axis" x1="${ax}" x2="${ax}" y1="${Yb}" y2="${Yt - 10}"/><path class="pl-arr" d="M${ax} ${Yt - 10} l-4 7 h8 z"/>`;
  if (m.xname) g += `<text class="pl-name" x="${X0 + W}" y="${Yb + 32}" text-anchor="end">${fEsc(m.xname)} →</text>`;
  if (m.yname) g += `<text class="pl-name" x="${X0 - 38}" y="${Yt - 12}">↑ ${fEsc(m.yname)}</text>`;
  for (const l of m.lns || []) { // droite a·x + b·y = c, coupée au cadre
    const c = []; const add = (X, Y) => { if (X >= m.xmin - 1e-9 && X <= m.xmax + 1e-9 && Y >= m.ymin - 1e-9 && Y <= m.ymax + 1e-9) c.push([X, Y]); };
    if (l.b) { add(m.xmin, (l.c - l.a * m.xmin) / l.b); add(m.xmax, (l.c - l.a * m.xmax) / l.b); }
    if (l.a) { add((l.c - l.b * m.ymin) / l.a, m.ymin); add((l.c - l.b * m.ymax) / l.a, m.ymax); }
    c.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    if (c.length >= 2) { const [p, q] = [c[0], c[c.length - 1]]; g += `<line class="pl-line ${l.cls}" x1="${sx(p[0])}" y1="${sy(p[1])}" x2="${sx(q[0])}" y2="${sy(q[1])}"/>${l.label ? `<text class="pl-pl ${l.cls}" x="${Math.min(sx(q[0]), X0 + W - 4) - 4}" y="${sy(q[1]) + (q[1] > (m.ymin + m.ymax) / 2 ? 16 : -6)}" text-anchor="end">${fEsc(l.label)}</text>` : ''}`; }
  }
  for (const a of m.arw || []) { if (!a.dx && !a.dy) continue; // flèche de (x ; y) à (x + dx ; y + dy)
    const x1 = sx(a.x), y1 = sy(a.y), x2 = sx(a.x + a.dx), y2 = sy(a.y + a.dy), t = Math.atan2(y2 - y1, x2 - x1), h = 10;
    const hd = `M${x2} ${y2} L${x2 - h * Math.cos(t - .45)} ${y2 - h * Math.sin(t - .45)} L${x2 - h * Math.cos(t + .45)} ${y2 - h * Math.sin(t + .45)} z`;
    g += `<line class="pl-vec ${a.cls}" x1="${x1}" y1="${y1}" x2="${x2 - 6 * Math.cos(t)}" y2="${y2 - 6 * Math.sin(t)}"/><path class="pl-vh ${a.cls}" d="${hd}"/>${a.label ? `<text class="pl-pl ${a.cls}" x="${(x1 + x2) / 2 + 7}" y="${(y1 + y2) / 2 - 7}">${fEsc(a.label)}</text>` : ''}`; }
  const pts = (m.points || []).slice();
  if (m.seg && pts.length > 1) { const s = pts.slice().sort((a, b) => a.x - b.x); g += `<polyline class="pl-seg" points="${s.map(p => `${sx(p.x)},${sy(p.y)}`).join(' ')}"/>`; }
  if (m.vx != null) g += `<line class="pl-vx" x1="${sx(m.vx)}" x2="${sx(m.vx)}" y1="${Yt - 6}" y2="${Yb}"/>`;
  g += pts.map(p => { const on = (m.vx != null && p.x === m.vx) || (m.hl && p.label === m.hl);
    return `<circle class="pl-pt ${on ? 'on' : ''}" cx="${sx(p.x)}" cy="${sy(p.y)}" r="${on ? 7 : 5.5}"/>${p.label ? `<text class="pl-pl" x="${sx(p.x) + 8}" y="${sy(p.y) - 8}">${fEsc(p.label)}</text>` : ''}`; }).join('');
  if (m.px != null && m.py != null) g += `<line class="pl-guide" x1="${sx(m.px)}" x2="${sx(m.px)}" y1="${sy(m.py)}" y2="${ay}"/><line class="pl-guide" x1="${ax}" x2="${sx(m.px)}" y1="${sy(m.py)}" y2="${sy(m.py)}"/><circle class="nl-at" cx="${sx(m.px)}" cy="${sy(m.py)}" r="7"/>`;
  const P = (x, y) => `(${fFmt(x)} ; ${fFmt(y)})`;
  const lab = `Repère : axe horizontal${m.xname ? ' « ' + m.xname + ' »' : ''} de ${fFmt(m.xmin)} à ${fFmt(m.xmax)}, une graduation = ${fFmt(m.xstep)} ; axe vertical${m.yname ? ' « ' + m.yname + ' »' : ''} de ${fFmt(m.ymin)} à ${fFmt(m.ymax)}, une graduation = ${fFmt(m.ystep)}`
    + pts.map(p => `, point ${p.label ? p.label + ' ' : ''}${P(p.x, p.y)}`).join('') + (m.seg ? ', points reliés' : '')
    + (m.arw || []).filter(a => a.dx || a.dy).map(a => `, flèche ${a.label ? a.label + ' ' : ''}de ${P(a.x, a.y)} à ${P(a.x + a.dx, a.y + a.dy)}`).join('')
    + (m.lns || []).map(l => `, droite ${l.label || ''}`).join('')
    + (m.px != null && m.py != null ? `, curseur en ${P(m.px, m.py)}` : '') + (m.vx != null ? `, droite verticale x = ${fFmt(m.vx)} qui touche ${m.vhits} point(s)` : '');
  return `<svg viewBox="0 0 320 ${Yb + 40}" role="img" aria-label="${fEsc(lab)}">${g}</svg>`;
}
/* Matrice (lot 5) : name, rows (tableau de lignes), hr/hc = ligne/colonne mise en avant (à partir de 1), x = vecteur colonne à droite. */
function fMat(m) {
  const cell = (v, i, j) => `<td class="${i === m.hr ? 'hr' : ''} ${j === m.hc ? 'hc' : ''} ${i === m.hr && j === m.hc ? 'hit' : ''}">${fFmt(v)}</td>`;
  const tab = (rows, f) => `<table class="mtab">${rows.map((r, i) => `<tr>${r.map((v, j) => f(v, i + 1, j + 1)).join('')}</tr>`).join('')}</table>`;
  const lab = `Matrice ${m.name || ''} de ${m.rows.length} ligne(s) et ${m.rows[0].length} colonne(s) : ${m.rows.map((r, i) => `ligne ${i + 1} : ${r.map(v => fFmt(v)).join(', ')}`).join(' ; ')}${m.hr ? `, ligne ${m.hr} en avant` : ''}${m.hc ? `, colonne ${m.hc} en avant` : ''}${m.x ? ` ; multipliée par le vecteur colonne ${m.x.map(v => fFmt(v)).join(', ')}` : ''}`;
  return `<div class="fmodel fmat" role="img" aria-label="${fEsc(lab)}">${m.name ? `<span class="mname">${fEsc(m.name)} =</span>` : ''}${tab(m.rows, cell)}${m.x ? `<span class="mname">×</span>${tab(m.x.map(v => [v]), v => `<td>${fFmt(v)}</td>`)}` : ''}</div>`;
}

/* Retours automatiques pour une réponse exacte fausse, quand aucun piège écrit ne correspond exactement :
   piège proche (saisie arrondie), bon nombre au signe près, virgule décalée (×10, ×100, ×1000). */
function fAutoTrap(q, val) {
  if (val == null || q.answer == null) return null;
  for (const [k, msg] of Object.entries(q.traps || {})) { const t = fParse(k); if (!t.err && Math.abs(val - fVal(t)) <= Math.max(1e-6, Math.abs(fVal(t)) * .005)) return msg; }
  const a = fVal(fParse(q.answer)); if (!a) return null;
  const close = (x, y) => Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(y));
  if (close(val, -a)) return q.type === 'place' ? 'Bonne distance à 0, mauvais côté : le signe dit de quel côté de 0 se placer.' : 'Bonne valeur au signe près : vérifie le sens (avancer ou reculer, hausse ou baisse).';
  for (const f of [10, 100, 1000]) if (close(val, a * f) || close(val, a / f))
    return `Les bons chiffres, mais ta réponse est ${f} fois trop ${Math.abs(val) > Math.abs(a) ? 'grande' : 'petite'} : vérifie la virgule avec un ordre de grandeur.`;
  return null;
}

/* ---------- Chargement du contenu ---------- */
function fondRegister(data) {
  F = { modules: data.modules, lessons: {}, order: [], start: data.start, skills: data.skills };
  for (const mod of data.modules) {
    C.meta.areas['f-' + mod.id] = 'Fondations · ' + mod.title;
    for (const L of mod.lessons) {
      L.module = mod.id; F.lessons[L.id] = L; F.order.push(L.id);
      C.q[`f.${L.id}.carte`] = { type: 'lesson', skill: L.skills[0], title: L.title, intuition: L.card.intuition, body: L.card.body };
      const reg = (x, id, guided) => { const q = { ...x, guided, lesson: L.id };
        if (q.type === 'number' || q.type === 'place') q.exact = true;
        C.q[id] = q; };
      L.steps.forEach(st => { if (F_GRADED.includes(st.type)) reg(st, `f.${L.id}.${st.id}`, true); });
      reg({ ...L.transfer, role: 'transferer' }, `f.${L.id}.t`, false);
      L.reserve.forEach((x, k) => reg({ ...x, role: 'reviser' }, `f.${L.id}.r${k + 1}`, false));
    }
  }
  for (const [sk, m] of Object.entries(data.skills)) {
    const L = F.lessons[m.lesson];
    C.meta.skills[sk] = { title: m.title, area: 'f-' + L.module, lesson: `f.${L.id}.carte` };
  }
}
function fondItems(lid) {
  const L = F.lessons[lid];
  const items = [{ id: `${lid}#intro`, kind: 'fstep', block: 'fond', role: 'objectif' }];
  L.steps.forEach(st => items.push(F_GRADED.includes(st.type)
    ? { id: `f.${lid}.${st.id}`, kind: 'q', block: 'fond', role: st.role }
    : { id: `${lid}#${st.id}`, kind: 'fstep', block: 'fond', role: st.role }));
  items.push({ id: `f.${lid}.t`, kind: 'q', block: 'fond', role: 'transferer' });
  return items;
}
const fondNext = () => F && (F.order.find(id => !S.fond.done[id]) || F.order[0]);
const fondCurrent = () => { const s = S.session; return s && s.mode.startsWith('lesson:') && s.idx < s.items.length ? s.mode.slice(7) : null; };
function startLesson(lid) {
  const s = S.session;
  if (s && s.mode === 'lesson:' + lid && s.idx < s.items.length) return go('player');
  if (s && s.idx < s.items.length && !s.mode.startsWith('lesson:')) S.parked = s; // séance du jour mise de côté
  S.session = { id: Date.now(), mode: 'lesson:' + lid, duration: F.lessons[lid].minutes, items: fondItems(lid), idx: 0, cur: null, started: Date.now(), results: { clean: 0, help: 0, fail: 0 } };
  save(); go('player');
}

/* ---------- Lecteur : étapes non notées (objectif, lecture, prédiction, manipulation) ---------- */
function playFStep(stage, it) {
  const s = S.session, cur = s.cur; const [lid, sid] = it.id.split('#'); const L = F.lessons[lid];
  if (!L) { s.idx++; return render(); }
  const okBtn = (label = 'Continuer →', dis = false) => { dock(`<button class="btn yellow" id="ok" ${dis ? 'disabled' : ''}>${label}</button>`); $('#ok').onclick = () => next(); };
  if (sid === 'intro') {
    const n = L.steps.length + 1;
    const pre = (L.prereq || []).filter(p => F.lessons[p]).map(p => `« ${rich(F.lessons[p].title)} »${S.fond.done[p] ? ' ✓' : ''}`);
    stage.innerHTML = `<div class="card lesson fintro"><div class="eyebrow">Objectif · environ ${L.minutes} min · ${n} étapes</div><h3 style="font-size:22px">${rich(L.title)}</h3><p>${rich(L.goal)}</p>${fBridge(L)}
      ${pre.length ? `<p class="small muted"><b>S’appuie sur :</b> ${pre.join(', ')}</p>` : ''}
      <p class="small muted">Tu manipules d’abord, la règle vient ensuite. Tu peux fermer à tout moment : ta place est gardée.</p></div>`;
    return okBtn('C’est parti →');
  }
  const st = L.steps.find(x => x.id === sid);
  if (st.type === 'read') {
    stage.innerHTML = `<div class="card lesson">${st.title ? `<h3 style="font-size:20px">${rich(st.title)}</h3>` : ''}${fModel(st.model)}<div class="body">${rich(st.body)}</div></div>`;
    return okBtn();
  }
  if (st.type === 'predict') {
    const key = `${lid}#${sid}`; const chosen = S.fond.pred[key];
    stage.innerHTML = `<div class="qtitle">${rich(st.prompt)}</div>${fModel(st.model)}<div class="opts">${st.options.map((o, k) => `<button class="opt ${chosen === k ? 'sel' : ''}" data-k="${k}">${rich(o)}</button>`).join('')}</div>
      <div id="fb">${chosen != null ? `<div class="fb hint"><h4>Prédiction notée</h4>${rich(st.after || 'Vérifie maintenant.')}</div>` : ''}</div>`;
    okBtn('Vérifier ma prédiction →', chosen == null);
    $$('#stage .opt').forEach(b => b.onclick = () => { S.fond.pred[key] = +b.dataset.k; save(); render(); });
    return;
  }
  if (st.type === 'explore') {
    if (!cur.fs) cur.fs = { st: fDerive(JSON.parse(JSON.stringify(st.model))), done: false, note: '' };
    const fs = cur.fs;
    const draw = () => {
      $('#fm').innerHTML = fModel(fs.st);
      $('#fsay').innerHTML = rich(fTpl(st.say, fs.st));
      const pred = st.recall != null ? S.fond.pred[`${lid}#${st.recall}`] : null; const pst = st.recall && L.steps.find(x => x.id === st.recall);
      $('#fb').innerHTML = fs.done ? `<div class="fb ok"><h4>✓ C’est ça</h4>${rich(st.reveal)}${pst && pred != null ? `<p class="small" style="margin-top:8px">Tu avais prévu : « ${rich(pst.options[pred])} ». ${pred === pst.expect ? 'Bien vu.' : 'La manipulation montre autre chose : se tromper en prévoyant aide à retenir.'}</p>` : ''}</div>`
        : fs.note ? `<div class="fb ko"><div>${rich(fs.note)}</div></div>` : fs.hint ? pimHint('', `<b>Indice :</b> ${rich(st.hint)}`) : '';
      $('#ok').disabled = !fs.done;
    };
    stage.innerHTML = `<div class="qtitle">${rich(st.prompt)}</div><div id="fm"></div><p class="fsay" id="fsay" aria-live="polite"></p>
      <div class="fact">${st.actions.map((a, k) => `<button class="opt" data-a="${k}">${rich(a.label)}</button>`).join('')}</div><div id="fb" aria-live="polite"></div>`;
    dock(`<div class="aux"><button id="freset">↺ Recommencer</button><button id="fhint">${pimIcon()} Un indice ?</button></div><button class="btn yellow" id="ok" disabled>Continuer →</button>`);
    $('#ok').onclick = () => next();
    $('#freset').onclick = () => { fs.st = fDerive(JSON.parse(JSON.stringify(st.model))); fs.note = ''; save(); draw(); };
    $('#fhint').onclick = () => { fs.hint = true; fs.note = ''; save(); draw(); };
    $$('#stage [data-a]').forEach(b => b.onclick = () => {
      const r = fApply(fs.st, st.actions[+b.dataset.a]);
      if (r.refuse) { fs.note = r.refuse; save(); return draw(); }
      fs.st = r.st; fs.note = (st.checks || []).find(c => fx(c.if, fs.st))?.msg || '';
      S.fond.explore[lid] = (S.fond.explore[lid] || 0) + 1; // manipulation : comptée, jamais jugée (aucune tentative)
      if (!fs.done && fx(st.goal, fs.st)) fs.done = true;
      save(); draw();
    });
    draw();
  }
}

/* ---------- Question « placer sur la droite » (notée) ---------- */
function fPlaceDraw(q, cur) {
  const box = $('#place'); if (!box) return;
  box.innerHTML = fModel(q.model, { marker: cur.vals.pos, place: true });
  $$('#place .nl-hit').forEach(r => r.onclick = () => { if (cur.solved) return; cur.vals.pos = +r.dataset.v / (q.model.den || 1); fPlaceDraw(q, cur); save(); });
}
function fPlaceMove(q, cur, dir) {
  if (cur.solved) return;
  const den = q.model.den || 1, min = fNum(q.model.min), max = fNum(q.model.max);
  cur.vals.pos = Math.max(min, Math.min(max, Math.round((cur.vals.pos + dir / den) * den) / den));
  fPlaceDraw(q, cur); save();
}

/* ---------- Pont vers un cours (lot 5) : chapitre de la carte du programme et état du rattachement ---------- */
const F_BRIDGE = { manuel: 'notion présente dans le manuel du cours, à confirmer avec le prof', a_confirmer: 'rattachement à confirmer' };
const fBridge = L => L.bridge ? `<p class="small fbridge">🌉 <b>Pont vers ${fEsc(L.bridge.course)}</b> · ${fEsc(L.bridge.title)} — ${F_BRIDGE[L.bridge.status] || 'à confirmer'}</p>` : '';
/* Chapitre de la carte du programme → activités qui y mènent (boutons). */
function fondBridgeChips(chId) {
  const ids = F ? F.order.filter(id => F.lessons[id].bridge?.chapter === chId) : []; if (!ids.length) return '';
  return `<div class="row wrap fbr">${ids.map(id => `<button class="chip ${S.fond.done[id] ? 'ok' : 'line'}" data-flesson="${id}">${S.fond.done[id] ? '✓ ' : '◆ '}${rich(F.lessons[id].title)}</button>`).join('')}</div>`;
}

/* ---------- Écrans : accueil, parcours, liste des activités ---------- */
function fondStatus(lid) {
  if (fondCurrent() === lid) return ['blue', 'En cours'];
  if (S.fond.done[lid]) return ['ok', 'Faite ✓'];
  return ['line', `≈ ${F.lessons[lid].minutes} min`];
}
function fondHomeCard() {
  if (!F) return '';
  const curL = fondCurrent();
  if (!curL && typeof recommend === 'function') {
    if (!S.firstDone) return '';
    const r = recommend(); if (!r) return '';
    return `<h2>◆ Ta prochaine marche</h2>
    <div class="card fcard" id="reco"><div class="eyebrow">${r.kind === 'lesson' ? 'Activité' : 'Révision'} · environ ${r.min} min</div><h3>${rich(r.title)}</h3><p class="small reason"><b>Pourquoi :</b> ${esc(r.reason)}</p>
      <div class="btns two"><button class="btn yellow small" id="reco-go">Commencer →</button><button class="btn ghost small" id="fond-all">Toute la carte</button></div></div>`;
  }
  const L = F.lessons[curL || fondNext()];
  const s = S.session;
  return `<h2>◆ Fondations interactives</h2>
    <div class="card fcard"><div class="eyebrow">${curL ? `En cours · étape ${s.idx + 1}/${s.items.length}` : `Activité · environ ${L.minutes} min`}</div><h3>${rich(L.title)}</h3><div class="sub small muted">${rich(L.goal)}</div>
      <div class="btns two"><button class="btn yellow small" id="fond-start">${curL ? 'Reprendre' : 'Commencer'} →</button><button class="btn ghost small" id="fond-all">Toutes les activités</button></div></div>`;
}
function fondBind() {
  document.querySelectorAll('[data-flesson]').forEach(b => b.onclick = () => startLesson(b.dataset.flesson));
  if ($('#fond-start')) $('#fond-start').onclick = () => startLesson(fondCurrent() || fondNext());
  if ($('#reco-go')) $('#reco-go').onclick = () => startRecommended();
  if ($('#fond-all')) $('#fond-all').onclick = () => go('fond');
}
function fondPathCard() {
  if (!F) return '';
  const done = F.order.filter(id => S.fond.done[id]).length;
  return `<button class="li fpath" id="fond-all"><div><b>◆ Fondations interactives</b><div class="meta">${F.order.length} activités à manipuler · ${done} faite${done > 1 ? 's' : ''}</div></div><span class="chip yellow">Ouvrir →</span></button>`;
}
function viewFond(app) {
  app.innerHTML = `<button class="link small" id="fback">← Parcours</button><h1>Fondations</h1>
    <p class="muted">Des activités courtes : tu prévois, tu manipules, puis tu écris la règle et tu la réutilises seul. Choisis ton point d’entrée.</p>
    <div class="cols">${F.modules.map(mod => `<div class="card"><h3>${esc(mod.title)}</h3><div class="small muted" style="margin-bottom:8px">${esc(mod.group || '')}</div>
      ${mod.lessons.map(L => { const [c, t] = fondStatus(L.id); const ex = S.fond.explore?.[L.id]; return `<button class="li" data-lesson="${L.id}"><div><b>${rich(L.title)}</b><div class="meta">${L.bridge ? `🌉 ${esc(L.bridge.course)} · ` : ''}${rich(L.goal)}${ex ? ` · ${ex} manipulation${ex > 1 ? 's' : ''} (non notées)` : ''}</div></div><span class="chip ${c}">${t}</span></button>`; }).join('')}</div>`).join('')}</div>`;
  $('#fback').onclick = () => go('path');
  $$('[data-lesson]').forEach(b => b.onclick = () => startLesson(b.dataset.lesson));
}
/* Parcours relié à des activités (« fond » dans content/meta.json) : bandeau d'activités à manipuler en appui. */
const fondPathOf = lid => F && C.meta.paths.find(p => (p.fond || []).includes(lid));
function fondLinks(p) {
  const ids = (p.fond || []).filter(id => F && F.lessons[id]); if (!ids.length) return '';
  return `<div class="flinks"><div class="small muted">◆ À manipuler en appui de ce parcours :</div><div class="row wrap">${ids.map(id => { const [c] = fondStatus(id);
    return `<button class="chip ${c === 'ok' ? 'ok' : 'line'}" data-flesson="${id}">${c === 'ok' ? '✓ ' : ''}${rich(F.lessons[id].title)}</button>`; }).join('')}</div></div>`;
}
let fNextId = null;
const fondAfter = lid => { const k = F.order.indexOf(lid); return [...F.order.slice(k + 1), ...F.order.slice(0, k)].find(id => !S.fond.done[id]); };
function fondEndExtra(lid) {
  const L = F.lessons[lid]; const nx = fNextId = fondAfter(lid);
  const parked = S.session && !S.session.mode.startsWith('lesson:');
  return `<div class="card" style="text-align:left"><h3>Objectif de l’activité</h3><p>${rich(L.goal)}</p>
    <div class="btns">${parked ? `<button class="btn yellow" id="fresume">Reprendre ma séance · ${S.session.idx + 1}/${S.session.items.length}</button>` : ''}
    ${fondPathOf(lid) ? `<button class="btn ghost" id="fpath">Retour au parcours « ${esc(fondPathOf(lid).title)} »</button>` : ''}
    ${nx ? `<button class="btn ${parked ? 'ghost' : 'yellow'}" id="fnext">Activité suivante : ${rich(F.lessons[nx].title)}</button>` : ''}
    <button class="btn ghost" id="fall">Toutes les activités</button></div></div>`;
}
function fondBindEnd() {
  const nx = fNextId;
  if ($('#fnext')) $('#fnext').onclick = () => startLesson(nx);
  if ($('#fall')) $('#fall').onclick = () => go('fond');
  if ($('#fresume')) $('#fresume').onclick = () => go('player');
  if ($('#fpath')) $('#fpath').onclick = () => go('path');
}

if (typeof module !== 'undefined') module.exports = { fParse, fCheckNumber, fApply, fDerive, fx, fTpl, fModel, fRat, fEqR, fVal, fFmt, fAutoTrap };

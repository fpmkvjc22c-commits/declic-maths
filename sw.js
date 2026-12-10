/* Déclic Maths — cache hors ligne. Changer CACHE à chaque version publiée. */
const CACHE = 'declic-maths-v0.7.0';
const FONTS = 'declic-fonts-v2'; // polices Google (Bricolage Grotesque, Figtree), gardées pour le hors-ligne
const ASSETS = [
  './', 'index.html', 'styles.css', 'app.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'content/meta.json', 'content/questions.json', 'content/cartes.json', 'content/flash.json',
  'content/videos.json', 'content/programme.json', 'content/bases.json', 'content/visuels.json',
  'fond.js', 'content/fondations.json', 'suivi.js', 'content/diagnostic.json'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' })))));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => (k.startsWith('declic-maths-') && k !== CACHE) || (k.startsWith('declic-fonts-') && k !== FONTS)).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  const host = new URL(req.url).hostname;
  if (req.method === 'GET' && (host === 'fonts.googleapis.com' || host === 'fonts.gstatic.com')) {
    e.respondWith(caches.open(FONTS).then(async c => (await c.match(req)) || fetch(req).then(res => { if (res.ok || res.type === 'opaque') c.put(req, res.clone()); return res; })));
    return;
  }
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') c.put(req, res.clone());
      return res;
    } catch (err) {
      if (req.mode === 'navigate') return (await c.match('index.html')) || Response.error();
      throw err;
    }
  }));
});
self.addEventListener('message', async e => {
  if (e.data?.type === 'skipWaiting') return self.skipWaiting();
  if (e.data?.type === 'status') {
    const c = await caches.open(CACHE);
    let cached = 0;
    for (const u of ASSETS) if (await c.match(u)) cached++;
    e.source?.postMessage({ type: 'status', cached, total: ASSETS.length, cache: CACHE });
  }
});

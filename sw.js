/* Offline cache. Same-origin files only: payments and API calls always go to the network. */
const VERSION = 'pit-8f140b421c-flat';
const CORE = ['./', 'index.html', 'app.js', 'tools-extra.js', 'premium.js', 'wordconv.js', 'config.js', 'web.js', 'manifest.webmanifest',
  'pdf.min.js', 'pdf.worker.min.js', 'pdf-lib.min.js', 'icon-192.png', 'favicon-32.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async cache => {
    const hit = await cache.match(r, { ignoreSearch: r.mode === 'navigate' });
    const net = fetch(r).then(res => { if (res.ok) cache.put(r, res.clone()); return res; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }                          // instant from cache, refresh in background
    return (await net) || (r.mode === 'navigate' ? cache.match('index.html') : Response.error());
  }));
});

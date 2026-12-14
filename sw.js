/* Offline cache when served over http(s): newest files when online, cached copy when offline. Cloud calls are never cached. */
const CACHE = 'fmes-2.0.1';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'css/font.css', 'css/style.css', ...['core', 'config', 'db', 'sync', 'schema', 'calc', 'charts', 'ui', 'reports', 'export', 'backup', 'demo', 'views', 'app'].map(n => `js/${n}.js`)];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});

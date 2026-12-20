/* Moonz service worker — app shell offline + stale-while-revalidate for static assets.
   Keep this file next to index.html on the host (e.g. GitHub Pages). Bump VERSION to force a refresh. */
const VERSION = 'moonz-v1';
const SHELL = VERSION + '-shell', RUNTIME = VERSION + '-rt';
const SHELL_URLS = ['./', './index.html'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_URLS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => !k.startsWith(VERSION)).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const swr = async (req, cacheName) => {
  const cache = await caches.open(cacheName), hit = await cache.match(req);
  const net = fetch(req).then(r => { if(r && (r.ok || r.type === 'opaque')) cache.put(req, r.clone()); return r; }).catch(() => hit);
  return hit || net;
};

self.addEventListener('fetch', e => {
  const req = e.request;
  if(req.method !== 'GET') return;                       // API calls are POST -> never touched
  const url = new URL(req.url);
  if(url.hostname === 'script.google.com' || url.hostname.endsWith('googleusercontent.com') && url.pathname.includes('/macros/')) return;
  // page navigations: network first, fall back to the cached shell when offline
  if(req.mode === 'navigate'){
    e.respondWith(fetch(req).then(r => { const c = r.clone(); caches.open(SHELL).then(ch => ch.put('./index.html', c)); return r; })
      .catch(() => caches.match('./index.html').then(r => r || caches.match('./'))));
    return;
  }
  // fonts, Drive thumbnails, map tiles/libs and same-origin files: stale-while-revalidate
  const ok = url.origin === location.origin || /(^|\.)(gstatic\.com|googleapis\.com|drive\.google\.com|lh3\.googleusercontent\.com|unpkg\.com|openstreetmap\.org)$/.test(url.hostname);
  if(ok) e.respondWith(swr(req, RUNTIME));
});

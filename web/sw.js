/* Moonz service worker — instant open: the app shell and photos are served from the device, then refreshed in the background.
   Bump VERSION to force every device to drop its old copies. The Apps Script API (POST) is never touched. */
const VERSION = 'moonz-v10';
const SHELL = 'shell-' + VERSION, RUNTIME = 'rt-' + VERSION, IMG = 'img-v1';
const SHELL_KEY = new URL('./index.html', self.registration.scope).href;
const IMG_HOSTS = ['drive.google.com', 'lh3.googleusercontent.com', 'drive.usercontent.google.com'];
const LIB_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'unpkg.com', 'cdnjs.cloudflare.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(async c => {
    await c.add(new Request(SHELL_KEY, { cache: 'reload' })).catch(() => {});
    await Promise.all(['manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'].map(f => c.add(new Request(new URL(f, self.registration.scope).href, { cache: 'reload' })).catch(() => {})));
  }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== SHELL && k !== RUNTIME && k !== IMG).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const trim = async (name, max) => { const c = await caches.open(name), ks = await c.keys(); for(let i = 0; i < ks.length - max; i++) await c.delete(ks[i]); };

self.addEventListener('fetch', e => {
  const req = e.request; if(req.method !== 'GET') return;
  const url = new URL(req.url);

  // 1) the page itself: open from the device at once, refresh the copy for next time
  if(req.mode === 'navigate'){
    e.respondWith((async () => {
      const c = await caches.open(SHELL), hit = await c.match(SHELL_KEY);
      const net = fetch(SHELL_KEY, { cache: 'no-cache' }).then(r => { if(r && r.ok) c.put(SHELL_KEY, r.clone()); return r; }).catch(() => null);
      if(hit && !hit.redirected){ e.waitUntil(net); return hit; }
      return (await net) || fetch(req).catch(() => new Response('Offline', { status: 503 }));
    })());
    return;
  }

  // 2) product / slider / category photos: cache first (they rarely change; new uploads get new ids)
  if(IMG_HOSTS.includes(url.hostname)){
    e.respondWith((async () => {
      const c = await caches.open(IMG), hit = await c.match(req);
      if(hit) return hit;
      try{ const r = await fetch(req); if(r && (r.ok || r.type === 'opaque')){ c.put(req, r.clone()); e.waitUntil(trim(IMG, 400)); } return r; }
      catch(err){ return hit || Response.error(); }
    })());
    return;
  }

  // 3) fonts / libraries / same-origin files: stale-while-revalidate
  if(LIB_HOSTS.includes(url.hostname) || url.origin === location.origin){
    e.respondWith((async () => {
      const c = await caches.open(RUNTIME), hit = await c.match(req);
      const net = fetch(req).then(r => { if(r && (r.ok || r.type === 'opaque')) c.put(req, r.clone()); return r; }).catch(() => null);
      if(hit){ e.waitUntil(net); return hit; }
      return (await net) || Response.error();
    })());
  }
  // everything else (script.google.com API…) goes straight to the network
});

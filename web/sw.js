/* Moonz service worker — instant open: the app shell and photos are served from the device, then refreshed in the background.
   Bump VERSION to force every device to drop its old copies. The Apps Script API (POST) is never touched. */
const VERSION = 'moonz-v61';
const SHELL = 'shell-' + VERSION, RUNTIME = 'rt-' + VERSION, IMG = 'img-v1', CFG = 'cfg-v1';   // CFG: the API address, saved by the page (used by the push receipt below)
const SHELL_KEY = new URL('./index.html', self.registration.scope).href;
const IMG_HOSTS = ['drive.google.com', 'lh3.googleusercontent.com', 'drive.usercontent.google.com'];
const LIB_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'unpkg.com', 'cdnjs.cloudflare.com', 'www.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(async c => {
    await c.add(new Request(SHELL_KEY, { cache: 'reload' })).catch(() => {});
    await Promise.all(['manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'badge-96.png', 'emoji.webp'].map(f => c.add(new Request(new URL(f, self.registration.scope).href, { cache: 'reload' })).catch(() => {})));
  }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== SHELL && k !== RUNTIME && k !== IMG && k !== CFG).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const trim = async (name, max) => { const c = await caches.open(name), ks = await c.keys(); for(let i = 0; i < ks.length - max; i++) await c.delete(ks[i]); };

self.addEventListener('fetch', e => {
  const req = e.request; if(req.method !== 'GET') return;
  const url = new URL(req.url);

  // share pages (p/…, c/…) carry their own preview tags: never answer them with the app shell
  if(/\/[pc]\/[^/]*$/.test(url.pathname) && url.origin === location.origin) return;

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

/* ---------- Push notifications (Firebase Cloud Messaging, web push) ----------
   The server sends DATA-ONLY messages { title, body, url, tag }, so we draw the notification ourselves (works with the app closed).
   If the app is open and visible we hand the message to the page (toast + refresh) instead of notifying. */
// chat message received while the app is closed -> tells the server, so the sender sees ✓✓
async function sendAck(ack){
  try{
    const r = await (await caches.open(CFG)).match('https://cfg.local/api'), api = r && await r.text();
    if(api) await fetch(api, { method: 'POST', credentials: 'omit', body: JSON.stringify({ action: 'chatAck', ack }) });
  }catch(err){}
}
self.addEventListener('push', e => {
  let acked = null; const delivered = ack => { acked = sendAck(ack); };
  let j = {}; try{ j = e.data ? e.data.json() : {}; }catch(err){}
  const d = Object.assign({}, j.notification || {}, j.data || {});
  e.waitUntil((async () => {
    const wins = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    if(wins.some(c => c.visibilityState === 'visible')){ wins.forEach(c => c.postMessage({ type: 'moonz-push', data: d })); return; }
    if(d.ack) delivered(d.ack);
    const scope = self.registration.scope;
    const o = { body: d.body || '', icon: scope + 'icon-192.png', badge: scope + 'badge-96.png', dir: 'auto', vibrate: [200, 100, 200], data: { url: d.url || '#/' } };
    if(d.tag){ o.tag = d.tag; o.renotify = true; }
    await self.registration.showNotification(d.title || 'Moonz', o);
    await acked;
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const hash = (e.notification.data && e.notification.data.url) || '#/';
  e.waitUntil((async () => {
    const scope = self.registration.scope;
    const wins = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    const w = wins.find(c => c.url.indexOf(scope) === 0) || wins[0];
    if(w){ try{ await w.focus(); }catch(err){} w.postMessage({ type: 'moonz-nav', hash }); return; }
    await clients.openWindow(scope + hash);
  })());
});

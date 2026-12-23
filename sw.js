// MASTER TOOL service worker: makes the app open fast and work offline after the first visit.
// Files are only cached in the browser. No PDF is ever stored here.
const CACHE = 'pdfai-v101';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== 'pdfai-share').map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method === 'POST' && new URL(req.url).pathname.endsWith('/share-target')) {
    // Files sent with the phone's Share menu: keep them in the browser for a moment, then open the app.
    e.respondWith((async () => {
      try {
        const fd = await req.formData(); const files = fd.getAll('files').filter((f) => f && f.name);
        const c = await caches.open('pdfai-share'); for (const k of await c.keys()) await c.delete(k);
        let i = 0; for (const f of files.slice(0, 20)) await c.put('/_shared/' + (i++), new Response(f, { headers: { 'x-name': encodeURIComponent(f.name), 'content-type': f.type || 'application/octet-stream' } }));
      } catch (err) { /* open the app anyway */ }
      return Response.redirect(new URL('./#shared', self.registration.scope).href, 303);
    })());
    return;
  }
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Never touch the AI server, Firebase, Google sign-in or other live services.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/__/') || url.pathname.startsWith('/__native/')) return;
  if (url.origin !== location.origin && !/(^|\.)cdnjs\.cloudflare\.com$|(^|\.)cdn\.jsdelivr\.net$/.test(url.hostname)) return;
  if (req.mode === 'navigate') {
    // Page: try the network first so updates arrive, fall back to the saved copy when offline.
    e.respondWith(
      fetch(req).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put('index.html', copy)); return r; })
        .catch(() => caches.match('index.html').then((m) => m || caches.match('./')))
    );
    return;
  }
  // Everything else (libraries, icons): saved copy first, update in the background.
  e.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req).then((r) => { if (r && (r.ok || r.type === 'opaque')) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return r; }).catch(() => hit);
      return hit || net;
    })
  );
});

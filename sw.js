// Poultry Vision offline cache.
// CI replaces CACHE's "pv-v1" with the commit id, so each deploy gets a fresh
// cache and the old one is deleted on activate.
// Page loads (navigations): network first (3 s limit), cache as fallback.
// Everything else in scope (app code, CanvasKit, LiteRT WASM, models, fonts):
// cache first, saved on first fetch. index.html loads the app only after this
// worker controls the page, so the first visit fills the cache.
const CACHE = 'pv-949b369d';
const NAV_TIMEOUT_MS = 3000;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.add(self.registration.scope);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

// Saving to the offline cache is best effort: if it fails (for example, the
// phone's storage is full) the file is still served from the network.
const save = (event, cache, req, res) => {
  if (res.ok) event.waitUntil(cache.put(req, res.clone()).catch(() => {}));
};

const timeout = (ms) => new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return;

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await Promise.race([fetch(req), timeout(NAV_TIMEOUT_MS)]);
        save(event, cache, req, res);
        return res;
      } catch (_) {
        return (await cache.match(req, { ignoreSearch: true })) ||
          (await cache.match(self.registration.scope)) ||
          Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(req);
    save(event, cache, req, res);
    return res;
  })());
});

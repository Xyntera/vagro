/* #207: the only thing this service worker does is show a friendly page when a page load fails
   because the network is gone. It deliberately caches nothing but that page: no app, no CSS, no
   JS, no assets, no API responses. A navigation that succeeds is returned straight from the
   network, untouched and uncached, so a deploy can never leave a player on a stale page. */
const OFFLINE_URL = '/offline.html';
const CACHE = 'vagro-offline-v1';

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.add(new Request(OFFLINE_URL, { cache: 'reload' })))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  if (req.mode !== 'navigate') return; /* assets, API calls and websockets are never intercepted */
  event.respondWith((async () => {
    try {
      return await fetch(req); /* a successful load comes straight from the network and is never stored */
    } catch (_) {
      const cached = await caches.match(OFFLINE_URL);
      if (cached) return cached;
      return new Response('<!doctype html><meta name="viewport" content="width=device-width"><p>The world needs a connection. <a href="/play">Try again</a></p>', {
        status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }
  })());
});

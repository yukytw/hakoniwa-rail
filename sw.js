/* Hakoniwa Rail PWA Service Worker */
const CACHE_NAME = 'hakoniwa-rail-v6';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/enaga_atlas.webp',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(CORE_ASSETS);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => k.startsWith('hakoniwa-rail-') && k !== CACHE_NAME)
        .map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Navigation requests (index.html): network-first, fallback to cache when offline
  if (req.mode === 'navigate' || (url.origin === self.location.origin && (url.pathname.endsWith('/') || url.pathname.endsWith('/index.html')))) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const netRes = await fetch(req);
        if (netRes && netRes.ok) {
          cache.put('./index.html', netRes.clone()).catch(() => {});
        }
        return netRes;
      } catch (_) {
        const cached = await cache.match('./index.html') || await cache.match('./');
        if (cached) return cached;
        throw _;
      }
    })());
    return;
  }

  // Same-origin static assets: stale-while-revalidate
  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(req, { ignoreSearch: false }) || await cache.match(req.url);
      const netPromise = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            cache.put(req, res.clone()).catch(() => {});
          }
          return res;
        })
        .catch(() => null);
      if (cached) {
        event.waitUntil(netPromise);
        return cached;
      }
      const netRes = await netPromise;
      if (netRes) return netRes;
      return new Response('', { status: 504, statusText: 'Offline' });
    })());
  }
});

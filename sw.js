/* Hakoniwa Rail PWA Service Worker */
const CACHE_NAME = 'hakoniwa-rail-v3';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/icon.svg'
];
const EXTERNAL_ASSETS = [
  'https://www.gstatic.com/antigravity/web/dev/tailwindcss.min.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(CORE_ASSETS);
    // Best-effort cache for Tailwind CDN so offline mode retains full styling
    await Promise.allSettled(
      EXTERNAL_ASSETS.map(async (url) => {
        try {
          const req = new Request(url, { mode: 'no-cors' });
          const res = await fetch(req);
          if (res) await cache.put(url, res);
        } catch (_) {}
      })
    );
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

  // Same-origin static assets & cached Tailwind CDN: stale-while-revalidate
  const isSameOrigin = url.origin === self.location.origin;
  const isTailwindCdn = EXTERNAL_ASSETS.includes(req.url);
  if (isSameOrigin || isTailwindCdn) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(req, { ignoreSearch: false }) || await cache.match(req.url);
      const netPromise = fetch(isTailwindCdn ? new Request(req.url, { mode: 'no-cors' }) : req)
        .then((res) => {
          if (res && (res.ok || res.type === 'opaque')) {
            cache.put(isTailwindCdn ? req.url : req, res.clone()).catch(() => {});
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

const SHELL_CACHE = 'travel-ledger-shell-v14';
const RUNTIME_CACHE = 'travel-ledger-runtime-v1';

const PRECACHE_URLS = [
  './',
  './index.html',
  './styles.css?v=14',
  './ledger-math.js?v=14',
  './fx.js?v=14',
  './manifest.json',
  './github_icon_180x180.PNG',
  './pwa-192x192.png',
  './pwa-512x512.png',
  './pwa-maskable-512x512.png'
];

const BYPASS_HOSTS = new Set([
  'open.er-api.com',
  'api.open-meteo.com',
  'www.gstatic.com',
  'gc.zgo.at'
]);

const RUNTIME_ASSET_HOSTS = new Set([
  'fonts.googleapis.com',
  'fonts.gstatic.com'
]);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE_URLS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== SHELL_CACHE && key !== RUNTIME_CACHE)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (BYPASS_HOSTS.has(url.hostname)) return;

  // Navigation requests: network-first for fresh updates, fall back offline to cached shell
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put('./index.html', copy));
          }
          return response;
        })
        .catch(() =>
          caches.open(SHELL_CACHE).then((cache) =>
            cache.match('./index.html').then((cached) => cached || cache.match('./'))
          )
        )
    );
    return;
  }

  // Same-origin code assets (.js/.css/.json): network-first so HTML and JS never drift out of sync
  if (url.origin === self.location.origin) {
    const isCodeAsset = /\.(?:js|css|json)$/i.test(url.pathname);
    if (isCodeAsset) {
      event.respondWith(
        fetch(request)
          .then((response) => {
            if (response && response.ok) {
              const copy = response.clone();
              caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() =>
            caches.open(SHELL_CACHE).then((cache) => cache.match(request))
          )
      );
      return;
    }

    // Static images/icons: cache-first with background refresh
    event.respondWith(
      caches.open(SHELL_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          const networkFetch = fetch(request)
            .then((response) => {
              if (response && response.ok) {
                cache.put(request, response.clone());
              }
              return response;
            })
            .catch(() => cached);

          return cached || networkFetch;
        })
      )
    );
    return;
  }

  // External font assets: cache-first for offline resilience
  if (RUNTIME_ASSET_HOSTS.has(url.hostname)) {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request).then((response) => {
            if (response && (response.ok || response.type === 'opaque')) {
              cache.put(request, response.clone());
            }
            return response;
          });
        })
      )
    );
  }
});

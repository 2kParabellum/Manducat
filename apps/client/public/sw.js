// Service worker: the game works offline and starts from the cache when the network is slow.
// - The page (navigation): network first, so a new version arrives on the next online start;
//   offline or after NAV_TIMEOUT_MS the cached copy is used.
// - Other files of the app (scripts, styles, icons): cache first, refreshed in the background.
// - Other sites (the GitHub API for game records) are not touched.
// Bump VERSION to drop old caches when the cached file set changes shape.
const VERSION = 'v1';
const CACHE = `manducat-${VERSION}`;
const NAV_TIMEOUT_MS = 3500;
const PRECACHE = ['./', './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('manducat-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') event.respondWith(page(req, event));
  else event.respondWith(asset(req, event));
});

/** Network first with a timeout; the app shell is always kept under './'. */
async function page(req, event) {
  const cache = await caches.open(CACHE);
  const network = fetch(req).then(res => {
    if (res.ok) event.waitUntil(cache.put('./', res.clone()));
    return res;
  });
  const timeout = new Promise(resolve => setTimeout(resolve, NAV_TIMEOUT_MS));
  try {
    const res = await Promise.race([network, timeout]);
    if (res) return res;
  } catch { /* offline: fall through to the cache */ }
  const cached = await cache.match('./');
  return cached ?? network;
}

/** Cache first, refreshed in the background (stale-while-revalidate). */
async function asset(req, event) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(req, { ignoreSearch: true });
  const network = fetch(req).then(res => {
    if (res.ok) event.waitUntil(cache.put(req, res.clone()));
    return res;
  });
  if (cached) {
    event.waitUntil(network.catch(() => undefined));
    return cached;
  }
  return network;
}

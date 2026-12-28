// Lets FogWalk open without a connection. The build fills in the two constants.
const VERSION = '622aa61edcdf';
const FILES = ["./","apple-touch-icon.png","assets/areas-qlOcU8Or.json","assets/geo-I4GUMD8M.js","assets/index-0LZzIaob.js","assets/index-D6ywQInw.css","assets/maplibre-gl-worker-nLUNR9hF.js","assets/readex-pro-arabic-wght-normal-LoHbcz4b.woff2","assets/readex-pro-extra-wght-normal-JsUKGgvO.woff2","assets/readex-pro-latin-ext-wght-normal-Da-_oUXL.woff2","assets/readex-pro-latin-wght-normal-BY5WbiuT.woff2","assets/readex-pro-vietnamese-wght-normal-Bh14xh0l.woff2","assets/sim-DntU8LAD.js","icon-192.png","icon-512.png","icon-maskable.png","manifest.webmanifest"];
const SHELL = `fogwalk-shell-${VERSION}`;
const TILES = 'fogwalk-tiles-1';
const MAX_TILES = 1200;
const MAP_HOST = 'tiles.openfreemap.org';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('fogwalk-') && k !== SHELL && k !== TILES) await caches.delete(k);
    await self.clients.claim();
  })());
});
// A new version waits until the person agrees, so an update can never interrupt a walk.
self.addEventListener('message', (e) => { if (e.data === 'update') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (request.mode === 'navigate' && url.href.startsWith(self.registration.scope)) {
    e.respondWith(fromShell('./', request));
  } else if (url.origin === self.location.origin) {
    e.respondWith(fromShell(request, request));
  } else if (url.host === MAP_HOST) {
    // Tiles, fonts and icons never change at one address; the lists that point to them do.
    const fixed = /\.(pbf|png)$/.test(url.pathname);
    e.respondWith(fixed ? cacheFirst(e) : networkFirst(e));
  }
});

async function fromShell(key, request) {
  const shell = await caches.open(SHELL);
  return (await shell.match(key, { ignoreSearch: true, ignoreVary: true })) ?? fetch(request);
}
async function cacheFirst(e) {
  const hit = await caches.match(e.request, { cacheName: TILES, ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(e.request);
  if (res.ok) e.waitUntil(keep(e.request, res.clone()));
  return res;
}
async function networkFirst(e) {
  try {
    const res = await fetch(e.request, { signal: AbortSignal.timeout(8000) });
    if (res.ok) e.waitUntil(keep(e.request, res.clone()));
    return res;
  } catch (err) {
    const hit = await caches.match(e.request, { cacheName: TILES, ignoreVary: true });
    if (hit) return hit;
    throw err;
  }
}
let puts = 0;
async function keep(request, res) {
  try {
    const c = await caches.open(TILES);
    await c.put(request, res);
    if (++puts % 50 === 0) {
      const keys = await c.keys();
      // Oldest first, but the map's own lists are always kept.
      const old = keys.filter((k) => k.url.endsWith('.pbf') && k.url.includes('/planet/'));
      for (const k of old.slice(0, Math.max(0, keys.length - MAX_TILES))) await c.delete(k);
    }
  } catch { /* storage is full: the map still works online */ }
}

// Service worker: makes the app work offline.
// The app files are saved on first visit; satellite data is served from the
// saved copy instantly and refreshed in the background when online.
const VERSION = "satscope-v1"; // the GitHub workflow replaces this with the commit id
const SHELL = `shell-${VERSION}`;
const DATA = "satscope-data";
const FILES = [
  "./", "index.html", "manifest.webmanifest", "css/style.css",
  "js/app.js", "js/orbit.js", "js/catalog.js", "js/worker.js",
  "lib/d3-array.min.js", "lib/d3-geo.min.js", "lib/topojson-client.min.js",
  "lib/satellite.min.js", "lib/countries-110m.json",
  "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    await (await caches.open(SHELL)).addAll(FILES);
    // Save the satellite data too, so the very next launch works offline. If the network
    // drops here the install fails, the old version keeps working, and it is tried again later.
    const url = new URL("data/gp.json", self.registration.scope).toString();
    const res = await fetch(url, { cache: "no-store" });
    if (res.ok) {
      const data = await caches.open(DATA);
      await data.put(url, res);
      await data.delete(new URL("data/sats.json", self.registration.scope).toString()); // old format
    }
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("shell-") && k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});

const isData = (url) => url.pathname.endsWith("/data/gp.json") || url.hostname === "celestrak.org";
const dataKey = (url) => {
  const u = new URL(url);
  u.searchParams.delete("fresh"); u.searchParams.delete("_");
  return u.toString();
};

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (isData(url)) {
    const key = dataKey(req.url);
    const forceFresh = url.searchParams.has("fresh") || url.searchParams.has("_");
    e.respondWith((async () => {
      const cache = await caches.open(DATA);
      const cached = await cache.match(key);
      const network = fetch(req, { cache: "no-store" }).then(async (res) => {
        if (res.ok) {
          const old = cached ? cached.headers.get("last-modified") || cached.headers.get("etag") : null;
          await cache.put(key, res.clone());
          const now = res.headers.get("last-modified") || res.headers.get("etag");
          if (cached && !forceFresh && old !== now) notify();
        }
        return res;
      });
      if (cached && !forceFresh) {
        e.waitUntil(network.catch(() => {}));
        return cached;
      }
      try { return await network; } catch (err) {
        if (cached) return cached;
        throw err;
      }
    })());
    return;
  }

  if (url.origin === location.origin) {
    // App files: saved copy first, fall back to network.
    e.respondWith(
      caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) caches.open(SHELL).then((c) => c.put(req, res.clone()));
        return res;
      }).catch(() => caches.match("index.html")))
    );
  }
});

async function notify() {
  for (const c of await self.clients.matchAll()) c.postMessage({ type: "data-updated" });
}

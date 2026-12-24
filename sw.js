// Keeps the driver page and its libraries on the phone, so the page still
// opens (and photos/PDFs still work) with no signal or after a reload, while
// an updated page is picked up on the first load with signal.
// Map tiles are not stored; they just appear when there's signal.
// The number at the foot of the page (index.html) is this one: change both together.
const CACHE = "driver-page-v32";
const ASSETS = [
  "./",
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css",
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js",
  "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const isPage = req.mode === "navigate";
  // The lettering (Google Fonts) is saved the first time it loads, so it still shows offline.
  const isFont = /^https:\/\/(fonts\.(googleapis|gstatic)\.com|(api|cdn)\.fontshare\.com)\//.test(req.url);
  const isAsset = isFont || ASSETS.some((a) => a.startsWith("http") && req.url === a);
  if (!isPage && !isAsset) return; // map tiles etc: normal network
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const key = isPage ? new URL("./", self.registration.scope).href : req;
      const cached = await cache.match(key);
      // Libraries: the saved copy straight away (they never change), so they aren't
      // downloaded again on every open.
      if (!isPage && cached) return cached;
      // The page skips the browser's 10-minute HTTP cache (GitHub Pages) so an update shows on the next open.
      const fresh = (isPage ? fetch(req.url, { cache: "no-cache" }) : fetch(req)).then((res) => {
        if (res.ok || res.type === "opaque") cache.put(key, res.clone());
        return res.ok || !cached ? res : cached; // a server error page doesn't replace the saved copy
      });
      if (!cached) return fresh;
      // The page itself: the latest version when there's signal, so an update shows on
      // the first reload; the saved copy if the network fails or takes over 4 seconds.
      const slow = new Promise((res) => setTimeout(() => res(cached), 4000));
      return Promise.race([fresh.catch(() => cached), slow]);
    }),
  );
});

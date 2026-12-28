const STATIC_CACHE = "eca-static-v37";
const PAGE_CACHE = "eca-pages-v37";
const PRECACHE_URLS = [
  "/logo.jpg",
  "/logo-cbt.png",
  "/hero/aspirant-circle.webp",
  "/manifest.json",
  "/favicon.ico",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== STATIC_CACHE && k !== PAGE_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

function fetchWithTimeout(request, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    fetch(request)
      .then((res) => {
        clearTimeout(timer);
        resolve(res);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept payment, auth, admin, or live CBT HTML pages so latest version ALWAYS loads
  if (
    url.pathname.startsWith("/api/razorpay") ||
    url.pathname.startsWith("/api/payment") ||
    url.pathname.startsWith("/api/trigger-sync") ||
    url.pathname.startsWith("/admin") ||
    url.pathname.startsWith("/test-series/live-cbt") ||
    url.searchParams.has("_rsc")
  ) {
    return;
  }

  // 1. Static immutable assets (JS/CSS chunks, images, fonts): Cache-First + Background Revalidate
  const isStaticAsset =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/hero/") ||
    url.pathname.startsWith("/covers/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/logo.jpg" ||
    url.pathname === "/favicon.ico" ||
    url.pathname === "/manifest.json";

  if (isStaticAsset) {
    event.respondWith(
      caches.open(STATIC_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          const networkFetch = fetch(req)
            .then((res) => {
              if (res && res.ok) cache.put(req, res.clone());
              return res;
            })
            .catch(() => cached);
          return cached || networkFetch;
        })
      )
    );
    return;
  }

  // 2. HTML navigations & read-only content APIs: Network-First with 5.5s timeout -> Cache fallback
  const isCacheableApi =
    url.pathname.startsWith("/api/current-affairs") ||
    url.pathname.startsWith("/api/test-series-programs") ||
    url.pathname.startsWith("/api/daily-pdf-sync") ||
    url.pathname.startsWith("/api/daily-test-data") ||
    url.pathname.startsWith("/api/ncert-books");

  if (req.mode === "navigate" || isCacheableApi) {
    event.respondWith(
      caches.open(PAGE_CACHE).then((cache) =>
        fetchWithTimeout(req, 5500)
          .then((res) => {
            if (res && res.ok) cache.put(req, res.clone());
            return res;
          })
          .catch(() =>
            cache.match(req).then((cached) => cached || fetch(req))
          )
      )
    );
  }
});

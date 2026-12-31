const STATIC_CACHE = "eca-static-v38";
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
            .filter((k) => k !== STATIC_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  // NEVER intercept HTML page navigations (eliminates Chrome/Android ERR_FAILED on slow networks & SSR cold starts)
  if (req.mode === "navigate") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // NEVER intercept APIs, RSC payloads, auth, payments, admin, or CBT routes
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/admin") ||
    url.pathname.startsWith("/test-series/live-cbt") ||
    url.pathname.startsWith("/daily-practice-test/live-cbt") ||
    url.searchParams.has("_rsc")
  ) {
    return;
  }

  // Only cache immutable static assets (JS/CSS chunks, images, fonts, icons)
  const isStaticAsset =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/hero/") ||
    url.pathname.startsWith("/covers/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/logo.jpg" ||
    url.pathname === "/logo-cbt.png" ||
    url.pathname === "/favicon.ico" ||
    url.pathname === "/manifest.json";

  if (!isStaticAsset) return;

  event.respondWith(
    caches.open(STATIC_CACHE).then((cache) =>
      cache.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.ok) {
            cache.put(req, res.clone()).catch(() => {});
          }
          return res;
        });
      })
    )
  );
});

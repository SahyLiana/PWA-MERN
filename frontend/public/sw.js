const CACHE_NAME = "finance-static-v1";
const DYNAMIC_DATA_CACHE = "finance-data-v1";

const assetsToCache = [
  "/",
  "/offline.html",
  "/favicon.svg",
  "/icons.svg",
  // Note: Vite bundles JSX into JS in production,
  // so caching raw /src/App.jsx here isn't needed!
];

// 1. Install Event (Static Cache) - non-fatal: each asset cached independently
self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(
        assetsToCache.map((url) =>
          fetch(url)
            .then((res) => (res.ok ? cache.put(url, res) : Promise.reject(new Error(`Not ok: ${url}`))))
            .catch((err) => console.warn("[SW] Failed to cache", url, err)),
        ),
      );
    }),
  );
  self.skipWaiting();
});

// 2. Activate Event (Clean up old cache)
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME && key !== DYNAMIC_DATA_CACHE) {
            return caches.delete(key);
          }
        }),
      );
    }),
  );
  self.clients.claim();
});

// Network requests can take a while to fail when truly offline (the OS/browser
// has to notice the interface is down before the fetch() promise rejects).
// Racing against a short timeout means offline.html shows up in ~3s instead of
// however long that detection takes — no manual refresh needed.
const NAVIGATE_TIMEOUT_MS = 3000;

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

// 3. Intercept Requests (Fetch Event)
self.addEventListener("fetch", (e) => {
  const requestUrl = new URL(e.request.url);

  // A. Express API Requests (Network-First) — GET only.
  if (requestUrl.pathname.includes("/api/")) {
    // Cache.put() throws for non-GET requests. Mutating calls (e.g. POST
    // /api/transactions) go straight to the network unintercepted; the app
    // itself handles offline failures by queueing in IndexedDB.
    if (e.request.method !== "GET") {
      return;
    }

    e.respondWith(
      fetch(e.request)
        .then((networkResponse) => {
          return caches.open(DYNAMIC_DATA_CACHE).then((cache) => {
            cache.put(e.request, networkResponse.clone());
            return networkResponse;
          });
        })
        .catch(() => {
          return caches.match(e.request);
        }),
    );
    return;
  }

  // B. Page Navigations / HTML Requests (Network-First -> Offline Fallback)
  if (e.request.mode === "navigate") {
    e.respondWith(
      (async () => {
        try {
          const networkResponse = await withTimeout(
            fetch(e.request),
            NAVIGATE_TIMEOUT_MS,
          );
          const clone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(e.request, clone)).catch(() => {});
          return networkResponse;
        } catch {
          // Network failed or timed out (offline)! Serve offline.html
          const cached = await caches.match("/offline.html");
          return (
            cached ||
            new Response(
              "<h1>Offline</h1><p>You are offline and offline.html is not in cache.</p>",
              { headers: { "Content-Type": "text/html; charset=utf-8" } },
            )
          );
        }
      })(),
    );
    return;
  }

  // C. Static UI Assets: JS, CSS, Images (Cache-First)
  e.respondWith(
    caches.match(e.request).then((cachedResponse) => {
      return cachedResponse || fetch(e.request);
    }),
  );
});

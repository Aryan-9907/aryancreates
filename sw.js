/* ==========================================================================
   ARYANCREATES — SERVICE WORKER
   Keeps a small copy of the site on the visitor's device so the offline screen
   can appear even on a cold load. Pages use network-first, static files use
   stale-while-revalidate.

   IMPORTANT: change CACHE_VERSION whenever the site is deployed so returning
   visitors receive the new files.
   ========================================================================== */

const CACHE_VERSION = "v1";
const CACHE_NAME = "aryancreates-" + CACHE_VERSION;
const OFFLINE_URL = "/offline.html";

// Small, stable files that make the offline experience work.
const PRECACHE_URLS = [
  "/",
  OFFLINE_URL,
  "/css/theme.css",
  "/css/global.css",
  "/css/animations.css",
  "/js/theme.js",
  "/js/navigation.js",
  "/js/main.js",
  "/assets/icons/favicon.svg"
];

/* Install: cache the shell. Individual failures must not block installation. */
self.addEventListener("install", function (event) {
  event.waitUntil(
    (async function () {
      const cache = await caches.open(CACHE_NAME);
      await Promise.allSettled(
        PRECACHE_URLS.map(function (url) {
          return cache.add(new Request(url, { cache: "reload" }));
        })
      );
      await self.skipWaiting();
    })()
  );
});

/* Activate: remove caches from older versions and take control immediately. */
self.addEventListener("activate", function (event) {
  event.waitUntil(
    (async function () {
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames
          .filter(function (name) {
            return name.indexOf("aryancreates-") === 0 && name !== CACHE_NAME;
          })
          .map(function (name) {
            return caches.delete(name);
          })
      );
      await self.clients.claim();
    })()
  );
});

/* Fetch: only handle same-origin GET requests. */
self.addEventListener("fetch", function (event) {
  const request = event.request;

  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request));
  } else {
    event.respondWith(staleWhileRevalidate(request, event));
  }
});

/* Pages: try the network first, then the cache, then the offline screen. */
async function networkFirstPage(request) {
  const cache = await caches.open(CACHE_NAME);

  try {
    const response = await fetch(request);

    if (response && response.ok) {
      cache.put(request, response.clone());
    }

    return response;
  } catch (error) {
    const cachedPage = await cache.match(request, { ignoreSearch: true });

    if (cachedPage) {
      return cachedPage;
    }

    const offlinePage = await cache.match(OFFLINE_URL);

    if (offlinePage) {
      return offlinePage;
    }

    return new Response("You are offline and this page is not cached yet.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" }
    });
  }
}

/* Assets: serve the cached copy immediately and refresh it in the background. */
async function staleWhileRevalidate(request, event) {
  const cache = await caches.open(CACHE_NAME);
  const cachedResponse = await cache.match(request);

  const networkResponse = fetch(request)
    .then(function (response) {
      if (response && response.ok) {
        cache.put(request, response.clone());
      }
      return response;
    })
    .catch(function () {
      return null;
    });

  if (cachedResponse) {
    event.waitUntil(networkResponse);
    return cachedResponse;
  }

  const freshResponse = await networkResponse;

  return (
    freshResponse ||
    new Response("", {
      status: 504,
      statusText: "Offline"
    })
  );
}

// Newsconseen OS — Service Worker
// Cache only the public shell and versioned static assets. Offline writes
// belong to the authenticated workspace, never to an origin-wide worker.
const APP_CACHE = "newsconseen-app-v2";

// Static assets to pre-cache on install
const STATIC_ASSETS = [
  "/",
  "/Desktop",
  "/index.html",
  "/src/main.jsx",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(APP_CACHE).then((cache) => {
      // Pre-cache what we can; ignore failures for dynamic paths
      return cache.addAll(STATIC_ASSETS).catch(() => {});
    })
  );
  self.skipWaiting();
});

// ── Activate ─────────────────────────────────────────────────────────────────
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter(k => k === "newsconseen-data-v1" || k === "newsconseen-app-v1")
          .map(k => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

// ── Fetch strategy ────────────────────────────────────────────────────────────
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== "GET" || url.origin !== self.location.origin || request.headers.has("Authorization") || url.pathname.startsWith("/api/")) return;

  // Navigation requests: network-first, fall back to cached index.html
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() =>
        caches.match("/index.html").then(r => r || caches.match("/"))
      )
    );
    return;
  }

  // Static assets: cache-first
  if (url.pathname.startsWith("/assets/") && !url.search && ["script", "style", "font", "image"].includes(request.destination)) {
    event.respondWith(cacheFirst(request, APP_CACHE));
  }
});

// ── Strategies ────────────────────────────────────────────────────────────────
async function cacheFirst(request, cacheName) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(cacheName);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    return new Response("Offline", { status: 503 });
  }
}

// Push notifications
self.addEventListener("push", (event) => {
  let data = { title: "Newsconseen", body: "You have a new notification.", appId: "system" };
  try { data = { ...data, ...event.data.json() }; } catch {}

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body:    data.body,
      icon:    "https://placehold.co/192x192/0a0f1e/10b981?text=N",
      badge:   "https://placehold.co/96x96/0a0f1e/10b981?text=N",
      tag:     data.appId || "system",
      data:    { url: "/Desktop", appId: data.appId },
      vibrate: [200, 100, 200],
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || "/Desktop";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const existing = clients.find(c => c.url.includes("/Desktop"));
      if (existing) return existing.focus();
      return self.clients.openWindow(targetUrl);
    })
  );
});

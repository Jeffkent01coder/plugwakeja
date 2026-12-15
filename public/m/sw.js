// Plug wa Keja app: keeps the app screens, styles, place names and viewed photos on the phone,
// so the app opens fast on slow connections and still shows something when offline.
// Account data, messages and search results always come fresh from the network.
const V = "pwk-app-v18";
const SHELL = ["/m/", "/m/app.css?v=12", "/m/app.js?v=17", "/img/logo-coast.svg", "/img/favicon-coast.svg", "/img/marketplace/rent.jpg", "/img/marketplace/buy.jpg", "/img/marketplace/land.jpg", "/img/marketplace/commercial.jpg", "/img/marketplace/bnb.jpg", "/img/marketplace/agents.jpg", "/img/marketplace/movers.jpg"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("pwk-app-") && k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  // Screens: network first, fall back to the saved shell.
  if (r.mode === "navigate" && u.pathname.startsWith("/m")) {
    e.respondWith(fetch(r).catch(() => caches.match("/m/")));
    return;
  }
  // Static files, photos and place names: cache first, refresh in the background.
  if (/^\/m\/.+\.(css|js)$|^\/img\/|^\/photo\/\d+$|^\/m\/api\/locations$/.test(u.pathname)) {
    e.respondWith(caches.open(V).then((c) => c.match(r).then((hit) => {
      const net = fetch(r).then((res) => { if (res.ok) c.put(r, res.clone()); return res; }).catch(() => hit);
      return hit || net;
    })));
    return;
  }
  // Public listing data: network first, saved copy when offline. Never cache account data.
  if (/^\/m\/api\/(search|listing\/\d+|cards)$/.test(u.pathname)) {
    e.respondWith(fetch(r).then((res) => { if (res.ok && !u.pathname.includes("/listing/")) caches.open(V).then((c) => c.put(r, res.clone())); return res; }).catch(() => caches.match(r).then((h) => h || new Response(JSON.stringify({ error: "offline", items: [], total: 0 }), { headers: { "content-type": "application/json" } }))));
  }
});

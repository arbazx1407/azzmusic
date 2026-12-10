/* Azz Music offline service worker */
var C = "azzmusic-v17";
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(C).then(function (c) {
    return c.addAll(["./", "index.html", "manifest.webmanifest", "icon-192.png", "bg-feathers.jpg"]);
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== C; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
function storeCache(req, res) {
  try { caches.open(C).then(function (c) { c.put(req, res.clone()).catch(function () {}); }).catch(function () {}); } catch (x) {}
}
self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET") return;
  if (e.request.mode === "navigate") {
    e.respondWith(fetch(e.request).then(function (r) {
      if (r && r.ok) storeCache(e.request, r);
      return r;
    }).catch(function () {
      return caches.match(e.request).then(function (h) { return h || caches.match("index.html"); });
    }));
    return;
  }
  e.respondWith(caches.match(e.request).then(function (hit) {
    if (hit) {
      fetch(e.request).then(function (r) { if (r && r.ok) storeCache(e.request, r); }).catch(function () {});
      return hit;
    }
    return fetch(e.request).then(function (r) {
      if (r && r.ok) storeCache(e.request, r);
      return r;
    }).catch(function () { return new Response("offline", { status: 503, statusText: "offline" }); });
  });
});

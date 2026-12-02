// بوابة المتدرّب — Service Worker
// الواجهة تُعرض فوراً من الذاكرة ثم تُحدَّث في الخلفية. لا يخزّن أي طلب لقاعدة البيانات.
const CACHE = "trainee-v1";
const FONTS = "trainee-fonts-v1";
const SHELL = ["./", "./index.html", "./manifest.json", "./img/logo.png", "./icon-192.png", "./icon-512.png"];
const CDN = /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net)\//;
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== FONTS).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const req = e.request; if (req.method !== "GET") return;
  if (CDN.test(req.url)) {
    e.respondWith(caches.open(FONTS).then(c => c.match(req).then(hit => hit || fetch(req).then(r => { if (r.ok || r.type === "opaque") c.put(req, r.clone()); return r; }))));
    return;
  }
  const url = new URL(req.url);
  if (url.origin !== location.origin || req.headers.has("range") || /\.mp4$/.test(url.pathname)) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(req, { ignoreSearch: req.mode === "navigate" }).then(hit => {
    const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit || caches.match("./index.html"));
    return hit || net;
  })));
});

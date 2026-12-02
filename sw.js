// بوابة المتدرّب — Service Worker
// الصفحات (index.html وteach.html) تُجلب من الشبكة أولاً حتى يظهر كل تحديث فوراً، والنسخة المحفوظة احتياط عند انقطاع الإنترنت.
// لا يخزّن أي طلب لقاعدة البيانات.
const CACHE = "trainee-v18";
const FONTS = "trainee-fonts-v1";
const SHELL = ["./img/logo.png", "./icon-192.png", "./icon-512.png", "./manifest.json"];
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
  const page = req.mode === "navigate" || /\.html$|\/$/.test(url.pathname) || /\/sw\.js$/.test(url.pathname);
  if (page) {
    e.respondWith(fetch(req, { cache: "no-store" }).then(r => { if (r.ok) caches.open(CACHE).then(c => c.put(req, r.clone())); return r; })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(h => h || caches.match("./index.html"))));
    return;
  }
  e.respondWith(caches.open(CACHE).then(c => c.match(req).then(hit => hit || fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }))));
});

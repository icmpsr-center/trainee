// بوابة المتدرّب — Service Worker
// الصفحات (index.html وteach.html) تُجلب من الشبكة أولاً حتى يظهر كل تحديث فوراً، والنسخة المحفوظة احتياط عند انقطاع الإنترنت.
// لا يخزّن أي طلب لقاعدة البيانات.
const CACHE = "trainee-v25";
const FONTS = "trainee-fonts-v1";
// صور ووسائط التخزين بأسماء فريدة: تُحفظ في الجهاز عند أول تحميل، بالذاكرة نفسها التي تستعملها منصة المحاضر (النطاق نفسه)
const MEDIA = "smart-trainer-media-v1";
const MEDIA_RX = /^https:\/\/(?:[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public|pub-[a-f0-9]+\.r2\.dev)\/[^?#]*\d{10,}[^/?#]*\.(mp4|webm|mov|mp3|wav|m4a|ogg|png|jpe?g|webp|gif|svg|glb|pdf)$/i;
const MEDIA_MAX = 150e6;
async function media(req) {
  const url = req.url, c = await caches.open(MEDIA), hit = await c.match(url), range = req.headers.get("range");
  if (hit) {
    if (!range) return hit;
    const blob = await hit.blob(), n = blob.size, m = /bytes=(\d*)-(\d*)/.exec(range) || [];
    let a = m[1] === "" || m[1] == null ? null : +m[1], b = m[2] === "" || m[2] == null ? null : +m[2];
    if (a == null) { a = Math.max(0, n - (b || 0)); b = n - 1; } else if (b == null || b >= n) b = n - 1;
    if (a >= n) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${n}` } });
    return new Response(blob.slice(a, b + 1), { status: 206, headers: { "Content-Type": hit.headers.get("content-type") || blob.type || "application/octet-stream", "Content-Range": `bytes ${a}-${b}/${n}`, "Content-Length": String(b - a + 1), "Accept-Ranges": "bytes" } });
  }
  // أول تحميل: الطلب الكامل (أو من بدايته) يُنزَّل مرة واحدة ويُحفظ نسخة منه أثناء عرضه؛ أي جزء آخر يُطلب من الشبكة كالمعتاد
  if (range && !/^bytes=0-$/.test(range)) return fetch(req);
  let r; try { r = await fetch(url, { mode: "cors", credentials: "omit" }); } catch (_) { return fetch(req); }
  const len = +(r.headers.get("content-length") || 0);
  if (r.status === 200 && len > 0 && len <= MEDIA_MAX) c.put(url, r.clone()).catch(() => {});
  return r;
}
const SHELL = ["./img/logo.png", "./icon-192.png", "./icon-512.png", "./manifest.json"];
const CDN = /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net)\//;
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("trainee-") && k !== CACHE && k !== FONTS).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const req = e.request; if (req.method !== "GET") return;
  if (MEDIA_RX.test(req.url) && req.mode !== "navigate") { e.respondWith(media(req).catch(() => fetch(req))); return; }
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

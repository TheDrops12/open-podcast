// Guarda la app en el dispositivo: después de la primera vez abre sin internet. Cada versión usa su propia copia.
const CACHE = "app-f4cec7a516f0", FILES = ["./", "app.webmanifest", "audio.js", "clean.bin", "clean.js", "editor.js", "eq.js", "i18n.js", "icon-180.png", "icon-192.png", "icon-512.png", "library.js", "licencias.txt", "local.js", "models.js", "perfiles/adobe.json", "perfiles/podcast.json", "player.js", "style.css", "updates.js", "web.css", "worker.js"];
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" }))))); });
self.addEventListener("activate", e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k.startsWith("app-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method === "GET" && new URL(e.request.url).origin === location.origin)
    e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});

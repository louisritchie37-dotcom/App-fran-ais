// Réseau d'abord, copie locale si on est hors ligne. Les appels à Supabase ne sont pas mis en cache.
const CACHE = "francais-v3", SHELL = ["./", "style.css", "config.js", "app.js", "content/contenu.json", "version.json", "vendor/supabase.js", "vendor/ts-fsrs.js", "vendor/figtree.woff2", "manifest.webmanifest", "icons/192.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith("francais-") && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  // Les lectures audio partielles (Safari) passent directement par le réseau.
  if (e.request.method !== "GET" || u.origin !== location.origin || e.request.headers.has("range")) return;
  const audio = u.pathname.endsWith(".mp3"), get = () => fetch(e.request.url, audio ? {} : { cache: "no-cache" }).then(r => { if (r.status === 200 && !u.search) { const c = r.clone(); e.waitUntil(caches.open(CACHE).then(x => x.put(e.request.url, c))); } return r; });
  const kept = () => caches.match(e.request.url, { ignoreSearch: true });
  // Audio : copie locale d'abord. Le reste : réseau d'abord, pour recevoir les mises à jour.
  e.respondWith(audio ? kept().then(r => r || get()) : get().catch(kept));
});
self.addEventListener("push", e => {
  let m = {}; try { m = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(m.title || "C'est l'heure de ton français", { body: m.body || "Es hora de tu sesión de francés.", icon: "icons/192.png", tag: "rappel", lang: "fr" }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(l => l.length ? l[0].focus() : clients.openWindow(self.registration.scope)));
});

// Réseau d'abord, copie locale si on est hors ligne. Les appels à Supabase ne sont pas mis en cache.
const CACHE = "francais-v2", SHELL = ["./", "style.css", "config.js", "app.js", "content/contenu.json", "vendor/supabase.js", "vendor/ts-fsrs.js", "vendor/figtree.woff2", "manifest.webmanifest", "icons/192.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith("francais-") && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(CACHE).then(x => x.put(e.request, c))); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});

self.addEventListener("push", e => {
  let m = {}; try { m = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(m.title || "C'est l'heure de ton français", { body: m.body || "Es hora de tu sesión de francés.", icon: "icons/192.png", tag: "rappel", lang: "fr" }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(l => l.length ? l[0].focus() : clients.openWindow(self.registration.scope)));
});

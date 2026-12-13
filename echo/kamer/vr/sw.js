// Service worker van Echokamer VR: de app, three.js, het pakket en alle stemmen offline.
const KERN = "ek-kern-v7", STEMMEN = "ek-stemmen-v1";
const BESTANDEN = ["/kamer/vr/", "/kamer/vr/app.js", "/kamer/vr/kern.js", "/kamer/vr/lib/three.module.js", "/kamer/vr/lib/three.core.js",
  "/kamer/vr/pakket.json", "/kamer/werker.js",
  "/kamer/vr/beeld/spreken.jpg", "/kamer/vr/beeld/dwalen.jpg", "/kamer/vr/beeld/luisteren.jpg"];

self.addEventListener("install", e => { e.waitUntil(caches.open(KERN).then(c => c.addAll(BESTANDEN)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("ek-") && k !== KERN && k !== STEMMEN).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  if (u.pathname.startsWith("/kamer/clip/")) {                 // stemmen veranderen nooit: eerst de cache
    e.respondWith(caches.open(STEMMEN).then(async c => {
      const hit = await c.match(u.pathname);
      if (hit) return hit;
      const r = await fetch(e.request);
      if (r.ok) c.put(u.pathname, r.clone());
      return r;
    }));
    return;
  }
  if (u.pathname.startsWith("/kamer/vr/") || u.pathname === "/kamer/werker.js") {   // eerst het net, anders de cache
    e.respondWith(fetch(e.request).then(r => {
      if (r.ok) { const k = r.clone(); caches.open(KERN).then(c => c.put(u.pathname, k)); }
      return r;
    }).catch(() => caches.match(u.pathname, { ignoreSearch: true })));
  }
});

// alle stemmen alvast bewaren, vier tegelijk, met voortgang naar de pagina
let bezig = false;
self.addEventListener("message", e => {
  if (e.data?.soort !== "bewaar" || bezig) return;
  bezig = true;
  const ids = e.data.ids, bron = e.source;
  e.waitUntil((async () => {
    const c = await caches.open(STEMMEN);
    const al = new Set((await c.keys()).map(r => new URL(r.url).pathname));
    const nodig = ids.filter(id => !al.has(`/kamer/clip/${id}`));
    let klaar = ids.length - nodig.length;
    const meld = () => bron?.postMessage({ soort: "voortgang", klaar, totaal: ids.length });
    meld();
    let i = 0;
    await Promise.all([0, 1, 2, 3].map(async () => {
      while (i < nodig.length) {
        const p = `/kamer/clip/${nodig[i++]}`;
        try { const r = await fetch(p); if (r.ok) await c.put(p, r); } catch {}
        klaar++; if (klaar % 25 === 0 || klaar === ids.length) meld();
      }
    }));
    meld(); bezig = false;
  })());
});

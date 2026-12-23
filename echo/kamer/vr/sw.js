// Service worker van Echokamer VR: de app, three.js, het pakket en alle stemmen offline.
const KERN = "ek-kern-v43", STEMMEN = "ek-stemmen-v1";
const START = new URL("./", location).pathname;           // /kamer/vr/ of /kamer/lab/ (de speeltuin)
const BESTANDEN = [START, "/kamer/vr/app.js", "/kamer/vr/kern.js", "/kamer/vr/match.js", "/kamer/vr/spelen.js", "/kamer/vr/staat.js", "/kamer/vr/zaal.js", "/kamer/vr/spreken.js", "/kamer/vr/kist.js",
  "/kamer/vr/scenes/katheder.js", "/kamer/vr/scenes/archief.js", "/kamer/vr/scenes/luisteren.js", "/kamer/vr/scenes/ontwijk.js", "/kamer/vr/scenes/aanzet.js", "/kamer/vr/scenes/zomer.js", "/kamer/vr/scenes/klok.js", "/kamer/vr/scenes/scoren.js",
  "/kamer/vr/verteller.js", "/kamer/vr/carriere.js", "/kamer/vr/spoor.js", "/kamer/vr/regie.js", "/kamer/vr/echo.js", "/kamer/vr/scenes/hart.js", "/kamer/vr/scenes/voorlezen.js", "/kamer/vr/scenes/meezeggen.js", "/kamer/vr/telefoon.js", "/kamer/vr/lobby.js", "/kamer/vr/lib/geist.ttf", "/kamer/vr/lib/three.module.js", "/kamer/vr/lib/three.core.js",
  "/kamer/vr/pakket.json", "/kamer/werker.js",
  "/kamer/vr/beeld/spreken.jpg", "/kamer/vr/beeld/dwalen.jpg", "/kamer/vr/beeld/luisteren.jpg", "/kamer/vr/beeld/ontwijk.jpg", "/kamer/vr/beeld/aanzet.jpg", "/kamer/vr/beeld/zomer.jpg",
  "/kamer/vr/geluid/zaal.mp3", "/kamer/vr/geluid/dwalen.mp3", "/kamer/vr/geluid/spanning.mp3", "/kamer/vr/geluid/suis.mp3", "/kamer/vr/geluid/vonk.mp3", "/kamer/vr/geluid/hamer.mp3"];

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
  if (u.pathname.startsWith("/kamer/vr/") || u.pathname.startsWith("/kamer/verteller/") || u.pathname === START || u.pathname === "/kamer/werker.js") {   // eerst het net, anders de cache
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

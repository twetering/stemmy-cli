// DE TAFEL — de podcast-versie van Echokamer VR. Je zit midden aan een ronde tafel; om je heen zinnen
// uit drie jaar AI Report en POM. Vier vormen:
//   gesprek   het gesprek dat nooit plaatsvond: elke zin roept de volgende op (buren in betekenis), jij stuurt
//   wanneer   een tijdspel (zoals Hitster): leg elke zin op de goede plek in je tijdlijn op tafel
//   puzzel    een verhaal in vijf stukken ligt door elkaar: luister en leg ze op volgorde
//   gevoel    alle zinnen als sterren, getrokken naar zes polen (hoe een machine de podcast leest)
// Motor: /kamer/vr/kern.js (zelfde als Echokamer VR). Pakket en clips: echo/tafel/bouw.py.
import {
  THREE, $, klok, wacht, kies, schud, datum, V, scene, camera, rig, renderer, U, puls, lijnMateriaal, lijnen, poly,
  cirkel, stippenMateriaal, tekstVlak, schrijf, kijkNaar, actief, audio, laad, speel, stilte, klank, Paneel, rij,
  menu, toonMenu, verbergMenu, hintTekst, toonHints, naam, naamStijl, verbergNamen, groot, zegGroot, kaart, toonKaart,
  knoppen3d, invoer, tril, plaats, kijkOmlaag, bril, uitBril, voorJe, hoofd, bron, SERIF,
} from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";

bron.clip = id => `/tafel/clip/${id}`; bron.galm = 1.2; bron.ruis = .03;     // een studio: droger dan de Kamer
let pakket = null, modus = null, bezig = 0;
const zin = id => pakket.zinnen[id];
const label = id => `${zin(id).bron} · ${datum(zin(id).datum, { day: "numeric", month: "short", year: "numeric" })}`;
const kort = (t, n) => t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : t;
function fnv(t) { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; }
const POOLKLEUR = { grappig: "#7fe3c4", fel: "#ff6b5b", kwetsbaar: "#7fb4ff", verwonderd: "#c9b6ff", ironisch: "#e8d35a", voorspelling: "#ff9f43" };
const POOLNAAM = { voorspelling: "voorspellend" };

// ═════════════════════════════════════════════════════════════════════
//  de studio: een ronde tafel om je heen, acht stoelen met microfoons, panelen aan de wand
// ═════════════════════════════════════════════════════════════════════
const H = .74, BINNEN = 1.05, BUITEN = 1.65, STOEL_R = 2.25, N = 8;
const stoelen = [];
const opTafel = (hoek, r = 1.33, hoger = .02) => V(Math.sin(hoek) * r, H + hoger, -Math.cos(hoek) * r);
function bouwStudio() {
  const s = [], fijn = [];
  for (const r of [BINNEN, BUITEN]) { poly(cirkel(V(), r, H, 120), s); poly(cirkel(V(), r, H - .05, 120), fijn); }
  for (let i = 0; i < N; i++) { const a = (i + .5) / N * Math.PI * 2, r = (BINNEN + BUITEN) / 2; poly([[Math.sin(a) * r, 0, -Math.cos(a) * r], [Math.sin(a) * r, H - .05, -Math.cos(a) * r]], fijn); }
  for (let i = 0; i < N; i++) {
    const a = i / N * Math.PI * 2, x = Math.sin(a), z = -Math.cos(a), tx = -z, tz = x;
    stoelen.push({ pos: V(x * STOEL_R, 1.18, z * STOEL_R), hoek: a, i });
    const rug = STOEL_R + .3, zit = STOEL_R;
    poly([[x * rug - tx * .24, .45, z * rug - tz * .24], [x * rug - tx * .24, 1.02, z * rug - tz * .24], [x * rug + tx * .24, 1.02, z * rug + tz * .24], [x * rug + tx * .24, .45, z * rug + tz * .24]], s);
    poly([[x * (zit - .22) - tx * .24, .45, z * (zit - .22) - tz * .24], [x * (zit + .3) - tx * .24, .45, z * (zit + .3) - tz * .24], [x * (zit + .3) + tx * .24, .45, z * (zit + .3) + tz * .24], [x * (zit - .22) + tx * .24, .45, z * (zit - .22) + tz * .24], [x * (zit - .22) - tx * .24, .45, z * (zit - .22) - tz * .24]], fijn);
    const voet = BUITEN - .08, kop = STOEL_R - .42;              // microfoonarm vanaf de tafel naar de mond
    const arm = []; for (let k = 0; k <= 10; k++) { const t = k / 10; arm.push([x * (voet + (kop - voet) * t) + tx * .18 * (1 - t), H + .42 * Math.sin(t * Math.PI / 2), z * (voet + (kop - voet) * t) + tz * .18 * (1 - t)]); }
    poly(arm, s); poly(cirkel(V(x * kop, 0, z * kop), .035, H + .42, 14), s);
  }
  for (let i = 0; i < 18; i++) {                                // akoestische panelen rondom
    const a0 = i / 18 * Math.PI * 2 + .04, a1 = (i + 1) / 18 * Math.PI * 2 - .04, R = 6.8;
    const p = (a, y) => [Math.sin(a) * R, y, -Math.cos(a) * R];
    poly([p(a0, .5), p(a0, 2.9), p(a1, 2.9), p(a1, .5), p(a0, .5)], fijn);
  }
  poly(cirkel(V(), 6.8, 0, 90), fijn); poly(cirkel(V(), 6.8, 3.6, 90), fijn);
  poly(cirkel(V(), 1.35, 2.7, 60), s); poly(cirkel(V(), 1.25, 2.7, 60), fijn);       // lampring boven de tafel
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2; poly([[Math.sin(a) * 1.35, 2.7, -Math.cos(a) * 1.35], [Math.sin(a) * 1.35, 3.6, -Math.cos(a) * 1.35]], fijn); }
  poly(cirkel(V(), .4, .005, 40), fijn);
  const g = new THREE.Group();
  g.add(lijnen(s, lijnMateriaal(0xefe8dc, 1)), lijnen(fijn, lijnMateriaal(0xb9b2a6, .5)));
  return g;
}
const studio = bouwStudio(); scene.add(studio);
const stoelVan = (id, niet = -1) => { const z = zin(id); let k = fnv(z.item + z.spk) % N; if (k === niet) k = (k + 1) % N; return stoelen[k]; };

// ondertitels: een regel onder je blik die je hoofd rustig volgt
const onder = tekstVlak(1.5, .3, 1024); scene.add(onder);
let onderTot = 0, ondertitels = true;
function ondertitel(tekst, sec) {
  if (!ondertitels) return;
  schrijf(onder, [{ tekst, grootte: 40, serif: true, max: 3, marge: 1.25 }], { achter: "rgba(5,5,6,.55)", rond: 22 });
  onder.material.opacity = .95; onderTot = klok() + sec; onder.position.copy(voorJe(1.7, -.42));
}
function zinKaart(id, extra = "", pos = null, sec = 10) {
  const z = zin(id);
  toonKaart([
    { tekst: label(id).toUpperCase(), grootte: 28, spatie: 3, na: 4 },
    { tekst: z.titel || "", grootte: 24, kleur: "#8d867a", max: 2, na: 12 },
    { tekst: `“${z.tekst}”`, grootte: 32, serif: true, max: 6, marge: 1.35, na: 10 },
    ...(extra ? [{ tekst: extra, grootte: 24, kleur: "#7fe3c4", spatie: 2 }] : []),
  ], pos, sec);
}
function gelezen(id) {
  const t = pakket.polen.map((p, i) => [POOLNAAM[p] || p, zin(id).s[i]]).filter(([, v]) => v >= .45).sort((a, b) => b[1] - a[1]).slice(0, 3);
  return t.length ? "gelezen als " + t.map(([p, v]) => `${p} ${Math.round(v * 100)}%`).join(" · ") : "gelezen als: gewoon gesprek";
}
const keuze = new Paneel(1.0, .66, 1024);
function toonKeuze() { keuze.m.position.copy(voorJe(1.2, -.18)); kijkNaar(keuze.m); keuze.m.scale.setScalar(renderer.xr.isPresenting ? .85 : 1); keuze.m.visible = true; }

// ═════════════════════════════════════════════════════════════════════
//  I · GESPREK — het gesprek dat nooit plaatsvond
// ═════════════════════════════════════════════════════════════════════
const GS = {
  richting: null, laatsteOp: new Map(), beurten: 0,
  begin() { this.kies(); },
  kies() {
    const opties = schud(pakket.tafel.slice(0, 180)).slice(0, 4);
    keuze.zet([{ tekst: "WAAR BEGINT HET GESPREK?", grootte: 30, spatie: 8, na: 4 }, { tekst: "elke zin roept de volgende op, uit een andere aflevering", grootte: 24, kleur: "#8d867a", serif: true, stijl: "italic" }],
      [...opties.map((id, i) => ({ tekst: `“${kort(zin(id).tekst, 92)}”`, italic: true, grootte: 29, x: 40, y: 140 + i * 112, w: 944, h: 100, actie: () => this.praat(id) })),
        { tekst: "VERRAS ME", x: 312, y: 600, w: 400, h: 70, grootte: 26, vol: true, actie: () => this.praat(kies(pakket.tafel)) }]);
    toonKeuze();
  },
  menuRij: () => [["grappig", "GRAPPIGER"], ["fel", "FELLER"], ["kwetsbaar", "KWETSBAARDER"], ["voorspelling", "TOEKOMST"]]
    .map(([p, t]) => ({ tekst: t, grootte: 26, gekozen: GS.richting === p, actie: () => { GS.richting = GS.richting === p ? null : p; bouwMenu(); } })),
  menuRij2: () => [{ tekst: "NIEUW BEGIN", actie: () => { verbergMenu(); ++bezig; stilte(); GS.kies(); } }, { tekst: "STILTE", actie: () => { ++bezig; stilte(); } }],
  async praat(startId) {
    keuze.m.visible = false; audio(); stilte(); const mijn = ++bezig;
    const gebruikt = new Set(); let cur = startId, vorige = -1;
    for (this.beurten = 0; this.beurten < 18 && cur; this.beurten++) {
      gebruikt.add(cur);
      const buf = await laad(cur).catch(() => null);
      if (mijn !== bezig) return;
      if (buf) {
        const st = stoelVan(cur, vorige); vorige = st.i; this.laatsteOp.set(st.i, cur);
        speel(buf, st.pos, { soort: "gesprek", nat: .22 });
        puls(st.pos, 1.3); puls(st.pos, .5, .35);
        naam(st.pos, label(cur), buf.duration + .6);
        ondertitel(zin(cur).tekst, buf.duration + .4);
        await wacht(buf.duration * 1000 + 260 + Math.random() * 260);
        if (mijn !== bezig) return;
      }
      cur = this.volgende(cur, gebruikt);
    }
    if (mijn === bezig) { await wacht(900); this.kies(); }
  },
  volgende(cur, gebruikt) {
    const item = zin(cur).item;
    let kand = (pakket.buren[cur] || []).filter(id => !gebruikt.has(id) && zin(id).item !== item);
    if (!kand.length) kand = schud(pakket.tafel).filter(id => !gebruikt.has(id)).slice(0, 5);
    if (!kand.length) return null;
    if (this.richting) { const k = pakket.polen.indexOf(this.richting); return kand.map((id, r) => [id, zin(id).s[k] * 1.4 - r * .05]).sort((a, b) => b[1] - a[1])[0][0]; }
    return kies(kand.slice(0, 3));
  },
  // een stoel aanwijzen: die krijgt het woord, en het gesprek gaat daar verder
  klik(ray) {
    for (const st of stoelen) if (ray.ray.distanceToPoint(st.pos) < .4 && this.laatsteOp.has(st.i)) { this.praat(this.laatsteOp.get(st.i)); return true; }
    return false;
  },
  stop() { stilte(); keuze.m.visible = false; },
};

// ═════════════════════════════════════════════════════════════════════
//  II · WANNEER? — leg elke zin op de goede plek in je tijdlijn (acht goed = gewonnen, drie fout = uit)
// ═════════════════════════════════════════════════════════════════════
const STAPEL = V(0, H + .32, -1.33);
const stapelM = new THREE.Mesh(new THREE.TorusGeometry(.1, .008, 8, 40), new THREE.MeshBasicMaterial({ color: 0xefe8dc, transparent: true, opacity: .7 }));
stapelM.position.copy(STAPEL); stapelM.visible = false; scene.add(stapelM);
const W = {
  lijn: [], stapel: [], huidig: null, fouten: 0, kaarten: [], gaten: [], klaar: false, wachtOp: false,
  begin() { this.nieuwSpel(); },
  menuRij: () => [{ tekst: "▶ NOG EENS HOREN", vol: true, actie: () => W.speelHuidig() }, { tekst: "NIEUW SPEL", actie: () => { verbergMenu(); W.nieuwSpel(); } }],
  nieuwSpel() {
    this.opruimen(); stilte(); ++bezig;
    this.stapel = schud(pakket.wanneer); this.lijn = [this.stapel.pop()]; this.fouten = 0; this.klaar = false;
    stapelM.visible = true; this.teken(); this.volgende();
  },
  opruimen() {
    for (const m of [...this.kaarten, ...this.gaten]) scene.remove(m);
    this.kaarten = []; this.gaten = [];
    for (let i = knoppen3d.length - 1; i >= 0; i--) if (knoppen3d[i].tafel) knoppen3d.splice(i, 1);
  },
  hoek: (k, n) => { const b = Math.min(2.6, .45 + .32 * n); return -b / 2 + (k + .5) / n * b; },   // een boog voor je: links oud, rechts nieuw
  teken() {
    this.opruimen();
    const n = this.lijn.length, plekken = 2 * n + 1;
    this.lijn.forEach((id, i) => {
      const m = tekstVlak(.3, .17, 512), z = zin(id);
      schrijf(m, [{ tekst: datum(z.datum, { month: "short", year: "numeric" }), grootte: 70, serif: true, na: 2 }, { tekst: z.bron, grootte: 30, kleur: "#8d867a", spatie: 3 }], { achter: "rgba(14,15,17,.92)", rond: 26 });
      m.material.opacity = 1; m.position.copy(opTafel(this.hoek(2 * i + 1, plekken), 1.33, .14)); kijkNaar(m);
      m.userData.id = id; scene.add(m); this.kaarten.push(m);
    });
    for (let k = 0; k <= n; k++) {
      const g = new THREE.Mesh(new THREE.TorusGeometry(.05, .007, 8, 28), new THREE.MeshBasicMaterial({ color: 0x7fe3c4, transparent: true, opacity: .8 }));
      g.position.copy(opTafel(this.hoek(2 * k, plekken), 1.33, .05)); g.rotation.x = -Math.PI / 2; g.userData.k = k;
      scene.add(g); this.gaten.push(g);
      knoppen3d.push({ pos: g.position, r: .075, obj: g, tafel: true, actie: () => this.leg(k) });
    }
  },
  volgende() {
    if (this.lijn.length >= 8 || this.fouten >= 3 || !this.stapel.length) return this.einde();
    this.huidig = this.stapel.pop(); this.wachtOp = true;
    zegGroot("wanneer?", `leg de zin in een groen gat · ${this.lijn.length} op tafel · nog ${3 - this.fouten} fout`, V(0, 2.3, -3.2));
    this.speelHuidig();
  },
  speelHuidig() {
    if (!this.huidig) return;
    audio(); stilte("vraag");
    laad(this.huidig).then(buf => { speel(buf, STAPEL, { soort: "vraag", nat: .2, ref: 1.2 }); puls(STAPEL, 1.4); }).catch(() => {});
  },
  klik(ray) {
    if (ray.ray.distanceToPoint(STAPEL) < .16) { this.speelHuidig(); return true; }
    let best = null;
    for (const g of this.gaten) { const d = ray.ray.distanceToPoint(g.position); if (d < .1 && (!best || d < best[0])) best = [d, g.userData.k]; }
    if (best) { this.leg(best[1]); return true; }
    return false;
  },
  async leg(k) {
    if (!this.wachtOp) return;
    this.wachtOp = false; stilte("vraag");
    const id = this.huidig, d = zin(id).datum, voor = this.lijn[k - 1], na = this.lijn[k];
    const goed = (!voor || zin(voor).datum <= d) && (!na || d <= zin(na).datum);
    const pos = this.gaten[k].position.clone();
    klank(pos, goed ? "ding" : "fout"); tril(null, goed ? .5 : 1, goed ? 60 : 200); puls(pos, goed ? 2 : .8);
    if (goed) { this.lijn.splice(k, 0, id); this.teken(); }
    else this.fouten++;
    const echt = datum(d, { day: "numeric", month: "long", year: "numeric" });
    zinKaart(id, goed ? `goed · ${echt}` : `mis · dit was ${echt}`, voorJe(1.1, -.05), 6);
    groot.material.opacity = 0;
    await wacht(goed ? 3200 : 4200);
    this.volgende();
  },
  einde() {
    this.klaar = true; stapelM.visible = false;
    const gewonnen = this.lijn.length >= 8;
    zegGroot(gewonnen ? "gewonnen" : "uit", `${this.lijn.length} zinnen op de goede plek`, V(0, 2.3, -3.2));
    keuze.zet([{ tekst: gewonnen ? "ACHT OP EEN RIJ" : "DRIE KEER MIS", grootte: 34, spatie: 8, na: 8 },
      { tekst: `van ${datum(zin(this.lijn[0]).datum, { month: "long", year: "numeric" })} tot ${datum(zin(this.lijn.at(-1)).datum, { month: "long", year: "numeric" })}`, grootte: 30, serif: true, kleur: "#c9c2b6" }],
      [{ tekst: "NOG EEN KEER", x: 262, y: 320, w: 500, h: 96, grootte: 32, vol: true, actie: () => { keuze.m.visible = false; this.nieuwSpel(); } }]);
    toonKeuze();
  },
  stop() { stilte(); this.opruimen(); stapelM.visible = false; keuze.m.visible = false; this.huidig = null; },
};

// ═════════════════════════════════════════════════════════════════════
//  III · PUZZEL — vijf stukken van één verhaal, door elkaar op tafel
// ═════════════════════════════════════════════════════════════════════
const PZ = {
  n: Math.floor(Math.random() * 99), ids: [], stukken: [], vakken: [], gekozen: null, bufs: [],
  begin() { this.nieuw(); },
  menuRij: () => [{ tekst: "▶ SPEEL DE VAKKEN AF", vol: true, actie: () => PZ.afspelen(false) }, { tekst: "VOLGENDE PUZZEL", actie: () => { verbergMenu(); PZ.nieuw(); } }],
  opruimen() {
    for (const s of [...this.stukken, ...this.vakken]) scene.remove(s.m);
    this.stukken = []; this.vakken = []; this.gekozen = null;
  },
  async nieuw() {
    this.opruimen(); stilte(); const mijn = ++bezig; audio();
    this.n = (this.n + 1) % pakket.puzzels.length; this.ids = pakket.puzzels[this.n];
    this.bufs = await Promise.all(this.ids.map(id => laad(id).catch(() => null)));
    if (mijn !== bezig) return;
    this.ids.forEach((id, i) => {                     // vijf vakken voor je, genummerd
      const m = tekstVlak(.2, .1, 256); schrijf(m, [{ tekst: String(i + 1), grootte: 70, serif: true, kleur: "#8d867a" }], { achter: "rgba(127,227,196,.10)", rond: 20 });
      m.material.opacity = 1; m.position.copy(opTafel(-.62 + i * .31, 1.3, .015)); m.rotation.x = -Math.PI / 2; m.rotation.z = -(-.62 + i * .31);
      scene.add(m); this.vakken.push({ m, i, stuk: null, pos: m.position.clone() });
    });
    schud(this.ids.map((id, i) => i)).forEach((i, k) => {    // de stukken: links en rechts naast je, door elkaar
      const hoek = (k % 2 ? 1 : -1) * (1.25 + Math.floor(k / 2) * .38);
      const m = tekstVlak(.26, .11, 512); scene.add(m);
      const s = { m, i, id: this.ids[i], thuis: opTafel(hoek, 1.32, .09), vak: null };
      m.position.copy(s.thuis); this.stukken.push(s); this.tekenStuk(s);
    });
    zegGroot("puzzel", `${zin(this.ids[0]).bron} · ${kort(zin(this.ids[0]).titel || "", 60)}`, V(0, 2.3, -3.2));
    setTimeout(() => { if (mijn === bezig) groot.material.opacity = 0; }, 4500);
  },
  // elk stuk toont zijn eigen golfvorm: zo herken je het terug
  tekenStuk(s, kleur) {
    const { c, ctx, tex } = s.m.userData, b = this.bufs[s.i];
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = s === this.gekozen ? "rgba(127,227,196,.28)" : "rgba(14,15,17,.92)";
    ctx.strokeStyle = kleur || (s === this.gekozen ? "#7fe3c4" : "rgba(239,232,220,.35)"); ctx.lineWidth = 6;
    ctx.beginPath(); ctx.roundRect(4, 4, c.width - 8, c.height - 8, 24); ctx.fill(); ctx.stroke();
    if (b) {
      const d = b.getChannelData(0), n = 70, stap = Math.floor(d.length / n);
      ctx.fillStyle = kleur || "#efe8dc";
      for (let i = 0; i < n; i++) { let m = 0; for (let j = i * stap; j < (i + 1) * stap; j += 8) m = Math.max(m, Math.abs(d[j])); const h = Math.max(3, m * c.height * .7); ctx.fillRect(30 + i * (c.width - 60) / n, c.height / 2 - h / 2, (c.width - 60) / n * .6, h); }
    }
    tex.needsUpdate = true; s.m.material.opacity = 1; kijkNaar(s.m);
  },
  klik(ray) {
    let best = null;
    for (const s of this.stukken) { const d = ray.ray.distanceToPoint(s.m.position); if (d < .13 && (!best || d < best[0])) best = [d, "stuk", s]; }
    for (const v of this.vakken) { const d = ray.ray.distanceToPoint(v.pos); if (d < .12 && (!best || d < best[0] - .02)) best = [d, "vak", v]; }
    if (!best) return false;
    if (best[1] === "stuk") this.pak(best[2]); else if (this.gekozen) this.leg(this.gekozen, best[2]); else if (best[2].stuk) this.pak(best[2].stuk);
    return true;
  },
  pak(s) {
    audio(); const oud = this.gekozen; this.gekozen = s;
    if (oud) this.tekenStuk(oud); this.tekenStuk(s);
    stilte("stuk"); if (this.bufs[s.i]) { speel(this.bufs[s.i], s.m.position, { soort: "stuk", nat: .15, ref: 1.2 }); puls(s.m.position, 1.2); }
    ondertitel(zin(s.id).tekst, (this.bufs[s.i]?.duration || 3) + .3);
  },
  leg(s, v) {
    const ander = v.stuk;
    if (s.vak) s.vak.stuk = null;
    if (ander && ander !== s) { if (s.vak) { s.vak.stuk = ander; ander.vak = s.vak; ander.m.position.copy(s.vak.pos).add(V(0, .07, 0)); } else { ander.vak = null; ander.m.position.copy(ander.thuis); } this.tekenStuk(ander); }
    v.stuk = s; s.vak = v; s.m.position.copy(v.pos).add(V(0, .07, 0));
    this.gekozen = null; this.tekenStuk(s); klank(v.pos, "knop", .6); puls(v.pos, .6);
    if (this.vakken.every(x => x.stuk)) setTimeout(() => this.afspelen(true), 500);
  },
  async afspelen(controle) {
    audio(); stilte(); const mijn = ++bezig;
    for (const v of this.vakken) {
      if (!v.stuk) continue;
      const b = this.bufs[v.stuk.i]; if (!b) continue;
      speel(b, v.pos.clone().add(V(0, .4, 0)), { soort: "stuk", nat: .2 }); puls(v.pos, 1.1);
      ondertitel(zin(v.stuk.id).tekst, b.duration + .2);
      await wacht(b.duration * 1000 + 120);
      if (mijn !== bezig) return;
    }
    if (!controle) return;
    const fout = this.vakken.filter(v => v.stuk.i !== v.i);
    if (!fout.length) {
      klank(V(0, 1.2, -1.3), "ding"); tril(null, .6, 120); kern.groot.material.opacity = 0; for (const v of this.vakken) { this.tekenStuk(v.stuk, "#7fe3c4"); puls(v.pos, 2); }
      toonKaart([{ tekst: label(this.ids[0]).toUpperCase(), grootte: 28, spatie: 3, na: 4 }, { tekst: zin(this.ids[0]).titel || "", grootte: 24, kleur: "#8d867a", max: 2, na: 12 },
        { tekst: this.ids.map(id => zin(id).tekst).join(" "), grootte: 27, serif: true, max: 9, marge: 1.3, na: 8 }, { tekst: "opgelost · B/Y → volgende puzzel", grootte: 24, kleur: "#7fe3c4" }], voorJe(1.15, -.05), 14);
    } else {
      klank(V(0, 1.2, -1.3), "fout"); tril(null, 1, 200);
      for (const v of fout) this.tekenStuk(v.stuk, "#ff6b5b");
      zegGroot(`${5 - fout.length} van 5`, "de rode stukken liggen nog verkeerd", V(0, 2.3, -3.2));
    }
  },
  stop() { stilte(); this.opruimen(); },
};

// ═════════════════════════════════════════════════════════════════════
//  IV · GEVOEL — de tafel verdwijnt; alle zinnen als sterren tussen zes polen
// ═════════════════════════════════════════════════════════════════════
let punten = null, puntIds = [], puntPos = [], polen = [];
function bouwGevoel() {
  puntIds = Object.keys(pakket.zinnen);
  const R = 7.5, anker = pakket.polen.map((p, i) => { const a = i / pakket.polen.length * Math.PI * 2; return V(Math.sin(a), 0, -Math.cos(a)); });
  const pos = [], kl = [], gr = [];
  for (const id of puntIds) {
    const s = zin(id).s, h = fnv(id), v = V(); let som = 0, best = 0;
    s.forEach((x, k) => { const y = Math.max(0, x - .12); v.addScaledVector(anker[k], y); som += y; if (x > s[best]) best = k; });
    const wolk = .8 + 3 * Math.max(0, .35 - som);      // wie nergens uitspringt: een losse wolk in het midden
    v.multiplyScalar(R / (som + .2)); v.x += ((h % 100) / 100 - .5) * wolk; v.z += (((h >> 8) % 100) / 100 - .5) * wolk;
    v.y = .9 + Math.min(1, (zin(id).c || 0) / 4) * 2 + (((h >> 16) % 100) / 100 - .5) * .4;
    puntPos.push(v); pos.push(v.x, v.y, v.z);
    const k = new THREE.Color(s[best] >= .4 ? POOLKLEUR[pakket.polen[best]] : "#8a857c"); kl.push(k.r, k.g, k.b); gr.push(.09 + (zin(id).c || 0) / 40);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aKleur", new THREE.Float32BufferAttribute(kl, 3));
  g.setAttribute("aGrootte", new THREE.Float32BufferAttribute(gr, 1));
  punten = new THREE.Points(g, stippenMateriaal(.2)); punten.visible = false; scene.add(punten);
  pakket.polen.forEach((p, k) => {
    const m = tekstVlak(3.4, .62, 1024), ids = puntIds.filter(id => { const s = zin(id).s; return s[k] >= .5 && s[k] === Math.max(...s); });
    schrijf(m, [{ tekst: POOLNAAM[p] || p, grootte: 82, serif: true, stijl: "italic", kleur: POOLKLEUR[p] }, { tekst: `${ids.length} zinnen`, grootte: 26, kleur: "#8d867a", spatie: 4 }]);
    m.position.copy(anker[k]).multiplyScalar(R + 1.2).add(V(0, 2.6, 0)); m.visible = false; scene.add(m);
    polen.push({ m, pos: m.position.clone(), ids });
  });
}
const GV = {
  tik0: 0, baken0: 0, laatst: new Map(),
  begin() { punten.visible = true; for (const p of polen) p.m.visible = true; plaats(V(0, 0, 0), polen[0].pos); },
  menuRij: () => [{ tekst: "◎ NAAR HET MIDDEN", actie: () => plaats(V(0, 0, 0), polen[0].pos) }],
  tik(nu) {
    const p = hoofd();
    for (const l of polen) { const d = l.pos.distanceTo(p); l.m.material.opacity = THREE.MathUtils.clamp(1.15 - d / 26, .25, .9); l.m.scale.setScalar(THREE.MathUtils.clamp(d / 9, .55, 1.7)); kijkNaar(l.m); }
    if (!kern.ac) return;
    if (nu - this.tik0 > .25) {
      this.tik0 = nu;
      const dichtbij = [];
      for (let i = 0; i < puntPos.length; i++) { const d = puntPos[i].distanceToSquared(p); if (d < 3.2 * 3.2) dichtbij.push([d, i]); }
      dichtbij.sort((a, b) => a[0] - b[0]);
      if ([...actief].filter(v => v.soort === "fluister").length < 3)
        for (const [, i] of dichtbij.slice(0, 6)) {
          const id = puntIds[i];
          if (nu - (this.laatst.get(id) || -99) < 12 || Math.random() > .3) continue;
          this.laatst.set(id, nu);
          laad(id).then(buf => { if (modus !== "gevoel") return; speel(buf, puntPos[i], { soort: "fluister", gain: .9, ref: .9, rolloff: 1.5, nat: .2 }); puls(puntPos[i], .9); naam(puntPos[i], label(id), 2); }).catch(() => {});
          break;
        }
    }
    if (nu - this.baken0 > 2.8) {
      this.baken0 = nu;
      const ver = polen.filter(l => l.ids.length && l.pos.distanceTo(p) > 5); if (!ver.length) return;
      const l = kies(ver), id = kies(l.ids);
      laad(id).then(buf => { if (modus === "gevoel") { speel(buf, l.pos, { soort: "baken", gain: .55, filter: 2400, ref: 3.5, rolloff: .7, nat: 1 }); puls(l.pos, .7); } }).catch(() => {});
    }
  },
  klik(ray) {
    ray.params.Points.threshold = .28;
    const hit = ray.intersectObject(punten)[0]; if (!hit) return false;
    const id = puntIds[hit.index], pos = puntPos[hit.index];
    laad(id).then(buf => { stilte("koor"); speel(buf, pos, { soort: "koor", gain: 1.3, nat: .2, ref: 1.4 }); puls(pos, 1.8); }).catch(() => {});
    zinKaart(id, gelezen(id));
    return true;
  },
  stop() { stilte(); punten.visible = false; for (const p of polen) p.m.visible = false; },
};

// ═════════════════════════════════════════════════════════════════════
//  menu, hints, starten
// ═════════════════════════════════════════════════════════════════════
const MODI = { gesprek: GS, wanneer: W, puzzel: PZ, gevoel: GV };
const UITLEG = { gesprek: "het gesprek dat nooit plaatsvond", wanneer: "wanneer werd dit gezegd?", puzzel: "leg het verhaal op volgorde", gevoel: "zo leest een machine een podcast" };
const HINTS = {
  gesprek: { left: ["Y · menu: stuur het gesprek", "knijp · tik met je stok"], right: ["trigger · kies, of wijs een stoel aan", "B · menu"] },
  wanneer: { left: ["Y · menu", "links = oud · rechts = nieuw"], right: ["trigger · leg de zin in een gat", "trigger op de ring · nog eens"] },
  puzzel: { left: ["Y · menu", "stukken liggen links en rechts"], right: ["trigger · pak een stuk (je hoort het)", "trigger · leg het in een vak"] },
  gevoel: { left: ["stick · lopen", "Y · menu"], right: ["trigger · luister naar een ster", "stick · draai · op en neer"] },
};
function bouwMenu() {
  if (!modus) return;
  const m = MODI[modus], k = [];
  k.push(...rij(Object.keys(MODI).map(x => ({ tekst: x.toUpperCase(), grootte: 26, gekozen: modus === x, actie: () => start(x) })), 140, 92));
  if (m.menuRij) k.push(...rij(m.menuRij(), 256, 92));
  if (m.menuRij2) k.push(...rij(m.menuRij2(), 372, 92));
  k.push(...rij([{ tekst: "⟲ OPNIEUW", actie: () => start(modus) }, { tekst: "◼ NAAR DE LOBBY", actie: () => stoppen() }], 488, 92));
  k.push(...rij([{ tekst: ondertitels ? "ONDERTITELS AAN" : "ONDERTITELS UIT", grootte: 24, dim: !ondertitels, actie: () => { ondertitels = !ondertitels; if (!ondertitels) onder.material.opacity = 0; bouwMenu(); } }], 610, 80));
  menu.zet([{ tekst: "DE TAFEL", grootte: 30, spatie: 12, na: 0 }, { tekst: UITLEG[modus], grootte: 26, kleur: "#8d867a", serif: true, stijl: "italic" }], k);
}
invoer.menu = () => { bouwMenu(); toonMenu(); };
invoer.kies = (ray, c) => MODI[modus]?.klik?.(ray, c);
invoer.stok = pos => { audio(); klank(pos, "tik"); puls(pos, 1.3); };
invoer.spreek = () => {};
invoer.terug = () => stoppen();
invoer.tik = (nu, dt) => {
  MODI[modus]?.tik?.(nu, dt);
  if (onder.material.opacity) {          // ondertitel volgt je blik, rustig
    onder.position.lerp(voorJe(1.7, -.42), Math.min(1, dt * 2.5)); kijkNaar(onder);
    if (nu > onderTot) onder.material.opacity = Math.max(0, onder.material.opacity - dt * 2);
  }
  if (stapelM.visible) { kijkNaar(stapelM); stapelM.scale.setScalar(1 + .08 * Math.sin(nu * 3)); }
};
async function start(m) {
  audio();
  if (modus) MODI[modus].stop?.();
  modus = m; ++bezig;
  kaart.material.opacity = 0; groot.material.opacity = 0; onder.material.opacity = 0; verbergMenu(); verbergNamen(); keuze.m.visible = false;
  const zitten = m !== "gevoel";
  studio.visible = zitten; U.uBasis.value = zitten ? .05 : 0;
  invoer.lopen = !zitten; invoer.vliegen = !zitten; invoer.stralen = true;
  naamStijl.schaal = zitten ? .8 : .55; naamStijl.serif = true;
  if (zitten) { plaats(V(0, 0, 0), V(0, 0, -1)); kijkOmlaag(-.18); }
  Object.assign(hintTekst, HINTS[m]); toonHints(22);
  await MODI[m].begin();
}
async function betreden(m) {
  if (!pakket) return;
  $("lobby").hidden = true;
  await bril(stoppen);
  start(m);
}
function stoppen() {
  if (modus) MODI[modus].stop?.();
  modus = null; ++bezig; $("lobby").hidden = false; uitBril();
}
for (const b of document.querySelectorAll("[data-modus]")) b.addEventListener("click", () => betreden(b.dataset.modus));

async function laden() {
  try { pakket = await (await fetch("/tafel/pakket.json")).json(); }
  catch { $("stand").textContent = "Het pakket kon niet laden. Ben je online geweest op deze bril?"; return; }
  bouwGevoel();
  const ids = Object.keys(pakket.zinnen), n = ids.length;
  const jaren = ids.map(id => zin(id).datum.slice(0, 4)).sort();
  $("stand").innerHTML = `<b>${n}</b> zinnen · ${jaren[0]}–${jaren.at(-1)} · <b>${pakket.puzzels.length}</b> puzzels`;
  if (!("serviceWorker" in navigator)) return;
  const reg = await navigator.serviceWorker.register("/tafel/sw.js", { scope: "/tafel/" }).catch(() => null);
  if (!reg) return;
  await navigator.serviceWorker.ready;
  navigator.serviceWorker.addEventListener("message", e => {
    const d = e.data; if (d?.soort !== "voortgang") return;
    $("stand").innerHTML = `<b>${n}</b> zinnen · offline: <b>${d.klaar}</b> / ${d.totaal}` + (d.klaar >= d.totaal ? " · klaar, werkt nu ook zonder internet" : "");
  });
  (navigator.serviceWorker.controller || reg.active)?.postMessage({ soort: "bewaar", ids });
}
laden();
window.tafel = { pakket: () => pakket, start, betreden, GS, W, PZ, GV, kern };

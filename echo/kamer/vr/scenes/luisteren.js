// LUISTEREN en HERKENNEN: 150 figuren in het donker; zoek de stem, of: links of rechts?
import {
  THREE, klok, wacht, kies, schud, kaal, V, scene, camera, renderer, U, puls, lijnMateriaal, lijnen, tekstVlak,
  schrijf, kijkNaar, actief, audio, laad, zetPanner, speel, stilte, klank, Paneel, verbergMenu, hintTekst, toonHints,
  naam, groot, kaart, invoer, tril, plaats, voorJe, hoofd, controllers, stof, stofWeg,
} from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";
import { stemmen, staat, partijVan, _q, isWoord, _p, _f, _u } from "/kamer/vr/staat.js";
import {
  fnv, lrVan, partijZetels, C, figurenReset, partijPlek, figuren, lrKleur, RUST, zetels, zaal, figuurOp, wijsStraal,
  lampje,
} from "/kamer/vr/zaal.js";
import { K } from "/kamer/vr/scenes/katheder.js";
import { telefoon, koorKies } from "/kamer/vr/regie.js";

// het blok: een hele zin (één woord zegt te weinig om over na te denken); het vlag-woord in goud
const blok = tekstVlak(.9, .44, 1024); blok.visible = false; blok.material.opacity = 1; scene.add(blok);
// geen tekst: je hoort de zin, het blok is alleen iets om door te klieven (drie lijnen, als regels zonder woorden)
function schrijfBlok(tekst, woord = "") {
  const { c, ctx, tex } = blok.userData, W = c.width, H = c.height;
  ctx.clearRect(0, 0, W, H);
  // een zachte gloed in het midden, en drie regels van stof (je hoort de zin; je ziet alleen dat er iets gezegd wordt)
  const gl = ctx.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, W * .48);
  gl.addColorStop(0, "rgba(120,140,190,.16)"); gl.addColorStop(1, "rgba(120,140,190,0)"); ctx.fillStyle = gl; ctx.fillRect(0, 0, W, H);
  let zaad = fnv(tekst);
  const r = () => ((zaad = (zaad * 1103515245 + 12345) >>> 0) % 1000) / 1000;
  ctx.shadowColor = "rgba(230,236,251,.9)"; ctx.shadowBlur = 8;
  for (let k = 0; k < 3; k++) {
    const y = H / 2 + (k - 1) * 62, l = (k === 2 ? .5 : .82) * (W - 320) * (.8 + r() * .2);
    for (let x = 160; x < 160 + l; x += 7 + r() * 9) { const a = .25 + .65 * Math.pow(r(), 2); ctx.fillStyle = `rgba(230,236,251,${a})`; ctx.beginPath(); ctx.arc(x, y + (r() - .5) * 5, 1.4 + r() * 2.4, 0, Math.PI * 2); ctx.fill(); }
  }
  if (woord) { ctx.shadowColor = "rgba(232,200,122,1)"; ctx.shadowBlur = 18; ctx.fillStyle = "rgba(240,212,140,.95)"; ctx.beginPath(); ctx.arc(W - 150, H / 2 - 62, 7, 0, Math.PI * 2); ctx.fill(); }
  ctx.shadowBlur = 14; ctx.font = `100 130px ${kern.SANS}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(226,119,95,1)"; ctx.fillStyle = "rgba(236,140,118,.75)"; ctx.fillText("‹", 60, H / 2 - 6);
  ctx.shadowColor = "rgba(111,158,232,1)"; ctx.fillStyle = "rgba(140,180,240,.75)"; ctx.fillText("›", W - 60, H / 2 - 6);
  ctx.shadowBlur = 0;
  tex.needsUpdate = true;
}
// de geest: een lichtende hand die voordoet hoe je het blok doorklieft
const geest = new THREE.Group();
geest.add(new THREE.Mesh(new THREE.SphereGeometry(.035, 16, 12), new THREE.MeshBasicMaterial({ color: 0xefe8dc, transparent: true, opacity: .8 })));
geest.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(0, 0, 0), V(0, .45, -.12)]), new THREE.LineBasicMaterial({ color: 0xefe8dc, transparent: true, opacity: .8 })));
geest.visible = false; scene.add(geest);
const pijl = tekstVlak(.6, .16, 512); scene.add(pijl);

// wat er op je afkomt: een zin uit het archief, of (versie 3) iemand die zegt dat iets 'geen luxe' is
const ding = id => {
  const s = stemmen()[id]; if (s) return { clip: "z" + s.zin.id, tekst: s.zin.tekst, woord: s.woord, w0: s.zin.w0, w1: s.zin.w1, p: partijVan(s), lr: lrVan(id) };
  const x = staat.pakket.spel.items[id]; return { clip: id, tekst: x.zin, woord: "", w0: 0, w1: x.duur, p: x.partij, lr: staat.pakket.lr[x.partij] ?? 0 };
};
const eigenScene = () => G.opt?.direct === "lr" || G.opt?.dag;       // dan meldt links-of-rechts zich klaar
const heeftZinnen = () => Object.values(stemmen()).some(s => s.zin);
const Spel = {
  aan: false, rondes: [], i: 0, uitslag: [], stand: null, rechts: V(1, 0, 0), vooruit: V(0, 0, -1), lijn: null,
  start(opt = {}) {
    const n = opt.rondes || 12;
    const paren = staat.pakket.vlag?.paren || [];
    const verwacht = id => { const w = stemmen()[id].woord, p = paren.find(x => x.includes(w)); return p ? (p[0] === w ? -1 : 1) : 0; };
    const pool = Object.keys(stemmen()).filter(id => stemmen()[id].zin && Math.abs(lrVan(id) ?? 0) >= .25 && partijZetels[partijVan(stemmen()[id])]);
    const verrassend = schud(pool.filter(id => Math.sign(lrVan(id)) !== verwacht(id))), gewoon = schud(pool.filter(id => Math.sign(lrVan(id)) === verwacht(id)));
    const v = verrassend.slice(0, Math.ceil(n / 2));
    this.rondes = schud([...v, ...gewoon.slice(0, n - v.length)]);
    this.luxe = [];
    if (opt.luxe) {        // zes partijen, één mal: om en om van links en rechts, en geen partij twee keer
      const kant = { "-1": [], 1: [] }, al = new Set();
      for (const id of koorKies(staat.pakket, "luxe", null, 9)) { const d = ding(id); if (!d.p || !partijZetels[d.p] || al.has(d.p)) continue; al.add(d.p); (kant[Math.sign(d.lr) || 1]).push(id); }
      for (let k = 0; k < 9; k++) { const id = kant[k % 2 ? 1 : -1].shift(); if (id) this.luxe.push(id); }
      this.rondes.push(...this.luxe.slice(0, opt.luxe));
    }
    if (!this.rondes.length) { if (eigenScene()) setTimeout(() => { if (staat.modus === "gehoor") staat.DEEL.klaar("gehoor"); }, 1500); return; }   // geen zinnen: niets te herkennen
    audio(); stilte(); G.actief = false; intro.m.visible = false; ++staat.bezig; verbergMenu(); kaart.material.opacity = 0;
    plaats(V(0, 0, -4.4), C); U.uBasis.value = .03; figurenReset(true);
    this.aan = true; this.i = 0; this.uitslag = [];
    invoer.lopen = false; invoer.draaien = false; Object.assign(hintTekst, staat.HINTS.spel); toonHints(12);
    for (const c of controllers) c.userData.straal.scale.z = .55;              // je straal wordt een kort zwaard
    this.richt(); this.demo();
  },
  richt() {
    camera.getWorldQuaternion(_q); this.vooruit = V(0, 0, -1).applyQuaternion(_q); this.vooruit.y = 0; this.vooruit.normalize();
    this.rechts = V(-this.vooruit.z, 0, this.vooruit.x);
  },
  // eerst voordoen: de geest klieft een voorbeeld naar links, dan naar rechts
  demo() {
    const h = hoofd(); this.richt();
    this.naar = h.clone().addScaledVector(this.vooruit, .72).setY(h.y - .14);
    schrijfBlok("zo klief je een zin"); blok.position.copy(this.naar); kijkNaar(blok); blok.material.opacity = 1; blok.visible = true;
    this.stand = "demo"; this.t0 = klok(); geest.visible = true;
  },
  demoTik(nu) {
    const t = nu - this.t0, gang = Math.floor(t / 2.2), f = (t % 2.2) / 1.3;
    if (gang >= 2) { geest.visible = false; pijl.material.opacity = 0; blok.visible = false; this.stand = null; const mijn = staat.bezig; setTimeout(() => { if (this.aan && mijn === staat.bezig) this.ronde(); }, 700); return; }
    const kant = gang === 0 ? -1 : 1, e = f < 1 ? (f < .5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2) : 1;
    geest.position.copy(this.naar).addScaledVector(this.rechts, -kant * .5 + kant * 1.0 * e).add(V(0, -.08, .12));
    geest.lookAt(hoofd());
    const geraakt = f > .5;
    blok.position.copy(this.naar).addScaledVector(this.rechts, geraakt ? kant * Math.min(1, (f - .5) * 2.2) * .5 : 0);
    blok.material.opacity = geraakt ? Math.max(.25, 1 - (f - .5) * 1.4) : 1;
    if (geraakt) {
      schrijf(pijl, [{ tekst: kant < 0 ? "‹  links" : "rechts  ›", grootte: 64, kleur: kant < 0 ? "#e2775f" : "#6f9ee8", spatie: 4 }]);
      pijl.position.copy(this.naar).addScaledVector(this.rechts, kant * .7).add(V(0, .32, 0)); kijkNaar(pijl); pijl.material.opacity = .95;
    } else pijl.material.opacity = 0;
  },
  async ronde() {
    if (!this.aan) return;
    if (this.i >= this.rondes.length) return this.einde();
    const id = this.rondes[this.i], s = ding(id), mijn = staat.bezig;
    groot.material.opacity = 0; schrijfBlok(s.tekst, s.woord);
    const h = hoofd(); this.richt();
    this.van = h.clone().addScaledVector(this.vooruit, 14).setY(h.y + .3); this.naar = h.clone().addScaledVector(this.vooruit, .72).setY(h.y - .14);
    this.id = id; this.t0 = klok(); this.duur = 3.2; this.stand = "komt"; this.stem = null;
    blok.position.copy(this.van); blok.material.opacity = 1; blok.visible = true;
    for (const c of controllers) c.userData.zij = [];
    const buf = await laad(s.clip).catch(() => null);
    if (mijn !== staat.bezig || !this.aan) return;
    if (!buf) { this.i++; return this.ronde(); }
    this.stem = speel(buf, blok.position, { soort: "spel", gain: 1.4, ref: 2, nat: .25 });          // de hele zin, recht voor je
  },
  tik(nu) {
    if (!this.aan) return;
    if (this.stand === "demo") return this.demoTik(nu);
    if (this.stand === "komt") {
      const f = Math.min(1, (nu - this.t0) / this.duur), e = 1 - Math.pow(1 - f, 3);
      blok.position.lerpVectors(this.van, this.naar, e); kijkNaar(blok);
      if (this.stem) zetPanner(this.stem.p, blok.position);        // recht voor je: je oren verraden niets
      if (f >= 1) this.stand = "wacht";
    }
    if (this.stand === "komt" || this.stand === "wacht") {
      if (this.stand === "wacht") blok.position.y = this.naar.y + Math.sin(nu * 2.2) * .02;
      this.zwaai(nu);
    }
    if (this.stand === "vliegt") {
      const f = Math.min(1, (nu - this.t1) / .45);
      blok.position.lerpVectors(this.weg0, this.weg1, f); blok.material.opacity = 1 - f;
      if (f >= 1) { blok.visible = false; this.stand = "toon"; this.toon(); }
    }
  },
  // kliven: de controller gaat dwars door het blok, van de ene kant naar de andere (een aanloop telt niet,
  // want die begint niet aan de overkant); of de stick ver opzij
  zwaai(nu) {
    for (const c of controllers) {
      if (!c.userData.bron) continue;
      const ax = c.userData.bron.gamepad?.axes;
      if (ax && ax.length >= 4 && Math.abs(ax[2]) > .85 && nu - this.t0 > .6) return this.kies(Math.sign(ax[2]), c);
      const rel = c.getWorldPosition(V()).sub(blok.position);
      const zij = rel.dot(this.rechts), diep = Math.abs(rel.dot(this.vooruit)), hoog = Math.abs(rel.y);
      const hist = c.userData.zij ||= [];
      hist.push([nu, zij]); while (hist.length && nu - hist[0][0] > .4) hist.shift();
      if (diep > .45 || hoog > .4 || Math.abs(zij) > .3) continue;
      for (const [, z0] of hist) {
        if (z0 <= -.22 && zij >= .05) return this.kies(1, c);
        if (z0 >= .22 && zij <= -.05) return this.kies(-1, c);
      }
    }
  },
  kies(kant, c = null) {
    if (!this.aan || (this.stand !== "komt" && this.stand !== "wacht")) return;
    tril(c, 1, 70);
    this.stand = "vliegt"; this.t1 = klok(); this.kant = kant;
    this.weg0 = blok.position.clone(); this.weg1 = blok.position.clone().addScaledVector(this.rechts, kant * 3.5).add(V(0, .5, 0));
    klank(blok.position, "tik", 1.3);
    if (this.stem) try { this.stem.bron.stop(); } catch {}
  },
  async toon() {
    const id = this.id, s = ding(id), { p, lr } = s, goed = Math.sign(lr) === this.kant, pos = partijPlek(p), mijn = staat.bezig;
    this.uitslag.push({ id, kant: this.kant, lr, goed });
    klank(pos, goed ? "ding" : "fout"); puls(pos, 2.8); puls(pos, 1.2, .4);
    for (const f of figuren) if (f.z.partij === p) { f.m.material.color.set(lrKleur(lr)); f.m.material.opacity = .75; }
    this.lijn = lijnen([...hoofd().add(V(0, -.35, 0)).toArray(), ...pos.toArray()], lijnMateriaal(goed ? 0x7fe3c4 : 0xff6b5b, .7)); scene.add(this.lijn);
    naam(pos.clone().add(V(0, .5, 0)), p, 3.6);
    const buf = await laad(s.clip).catch(() => null);
    let duur = 0;
    if (buf && this.aan && mijn === staat.bezig) {             // het stuk rond het woord nog eens, nu vanaf de partij
      const vanaf = Math.max(0, s.w0 - 1.6); duur = Math.min(buf.duration - vanaf, s.w1 - vanaf + 1.4);
      speel(buf, pos, { soort: "spel", vanaf, duur, gain: 1.7, ref: 3, rolloff: .6, nat: .35 });
    }
    await wacht(Math.max(3300, duur * 1000 + 900));
    if (this.lijn) { scene.remove(this.lijn); this.lijn = null; }
    for (const f of figuren) if (f.z.partij === p) { f.m.material.color.set(0xc9d4e0); f.m.material.opacity = RUST; }
    if (!this.aan || mijn !== staat.bezig) return;
    this.i++; this.ronde();
  },
  // alle 'geen luxe' nog eens, van links naar rechts door de zaal, steeds dichter op elkaar: je hoort de mal
  async mal() {
    const mijn = staat.bezig, rij = [...this.luxe].sort((a, b) => ding(a).lr - ding(b).lr);
    for (let k = 0; k < rij.length * 2; k++) {
      const d = ding(rij[k % rij.length]), buf = await laad(d.clip).catch(() => null); if (mijn !== staat.bezig || staat.modus !== "gehoor") return; if (!buf) continue;
      const pos = partijPlek(d.p); speel(buf, pos, { soort: "koor", gain: 1.4 - k * .06, ref: 3, rolloff: .6, nat: .35 }); puls(pos, 1.8);
      await wacht(Math.max(330, buf.duration * 1000 * (.8 - k * .08)));
    }
    await wacht(1800);
  },
  async einde() {
    this.stop(); kern.meet("einde", { spel: "lr" });
    if (this.luxe?.length) { figurenReset(true); await this.mal(); if (staat.modus !== "gehoor") return; }
    // de zaal in de kleuren van wat je hoorde, even, en dan weer kiezen
    for (const f of figuren) if (f.z.partij) { f.m.material.color.copy(lrKleur(staat.pakket.lr?.[f.z.partij])); f.m.material.opacity = .55; }
    for (const z of schud(zetels).slice(0, 30)) puls(z.pos, .8, Math.random() * 1.5);
    if (eigenScene()) { setTimeout(() => { if (staat.modus === "gehoor" && !Spel.aan) staat.DEEL.klaar("gehoor"); }, 3500); return; }   // Herkennen als eigen scène
    setTimeout(() => { if (staat.modus === "gehoor" && !Spel.aan) { figurenReset(true); G.keuze(); } }, 4000);
  },
  stop() {
    geest.visible = false; pijl.material.opacity = 0;
    for (const c of controllers) c.userData.straal.scale.z = 2.5;
    if (!this.aan && !blok.visible) return;
    this.aan = false; this.stand = null; blok.visible = false; stilte("spel");
    if (this.lijn) { scene.remove(this.lijn); this.lijn = null; }
    invoer.lopen = true; invoer.draaien = true; Object.assign(hintTekst, staat.HINTS[staat.modus] || {});
  },
};
addEventListener("keydown", e => {
  if (!Spel.aan || e.repeat) return;
  if (e.key === "ArrowLeft") Spel.kies(-1);
  if (e.key === "ArrowRight") Spel.kies(1);
});

const intro = new Paneel(.84, .5, 1024); intro.rand = false;          // alleen de knoppen, zwevend
const G = {
  doel: null, gevonden: 0, t0: 0, ronde: 0, babbel0: 0, herhaal: 0, actief: false, pool: [], missers: 0, wijst: null,
  // opt.direct: 'zoek' (meteen een ronde) | 'lr' (meteen links of rechts) · opt.vinden: na zoveel stemmen klaar · opt.rondes: voor links of rechts
  begin(opt = {}) {
    plaats(V(0, 0, -4.4), C);
    zaal.visible = true; U.uBasis.value = .03; this.actief = false; figurenReset(true);
    this.pool = Object.keys(stemmen()).filter(isWoord);
    this.opt = opt; this.gevonden = 0;
    if (opt.direct === "lr") return Spel.start(opt);
    if (opt.direct === "zoek" || opt.dag) return this.nieuweRonde();
    this.keuze();
  },
  // de eerste dag: van zoeken naar herkennen, in dezelfde zaal, met alleen een telefoontje ertussen
  async naarHerkennen() {
    const mijn = ++staat.bezig, geldig = () => staat.bezig === mijn && staat.modus === "gehoor";
    this.zoekWoordWeg(); lampje.material.opacity = 0; figurenReset(true); U.uBasis.value = 0;
    await wacht(900); if (!geldig()) return;
    await staat.VT?.bel(["c_herkennen"], geldig, { altijd: true, kort: true, licht: telefoon }); if (!geldig()) return;
    Spel.start({ rondes: 4, luxe: 4 });
  },
  keuze(eerste = "ZOEK DE STEM") {
    intro.zet([], [{ tekst: eerste, x: 60, y: 257, w: 440, h: 96, grootte: 30, vol: true, actie: () => this.nieuweRonde() },
      ...(heeftZinnen() ? [{ tekst: "LINKS OF RECHTS", x: 524, y: 257, w: 440, h: 96, grootte: 30, actie: () => Spel.start() }] : [])]);
    intro.m.position.copy(voorJe(1.1, -.1)); kijkNaar(intro.m); intro.m.visible = true; intro.m.scale.setScalar(renderer.xr.isPresenting ? .8 : 1);
  },
  menuRij: () => [{ tekst: "ZOEK DE STEM", gekozen: !Spel.aan, actie: () => { verbergMenu(); Spel.stop(); G.nieuweRonde(); } },
    ...(heeftZinnen() ? [{ tekst: "LINKS OF RECHTS", gekozen: Spel.aan, actie: () => { verbergMenu(); Spel.start(); } }] : [])],
  menuRij2: () => [{ tekst: "TOON DE ZAAL", actie: () => { verbergMenu(); for (const z of schud(zetels).slice(0, 12)) puls(z.pos, 1.2, Math.random() * .6); } }],
  nieuweRonde() {
    audio(); stilte(); Spel.stop(); stofWeg(); intro.m.visible = false; kaart.material.opacity = 0; groot.material.opacity = 0;
    const mijn = ++staat.bezig; this.ronde = mijn; this.missers = 0;
    figurenReset(true);
    const v = kies(staat.pakket.voorbeelden.filter(v => v.stemmen.length >= 2));
    const f = kies(figuren);
    this.doel = { woord: v.woord, id: kies(v.stemmen), zetel: f.z, figuur: f };
    this.uitzonderen = new Set(v.stemmen);
    this.actief = true; this.t0 = klok(); this.herhaal = klok() + 3;
    U.uBasis.value = 0;
    this.zoekWoordWeg();          // wat je zoekt hangt in de zaal: het waait samen en weer uiteen, langzaam, als een adem
    this.zoekwoord = stof(v.woord, voorJe(6.5, 1.9), { hoogte: .42, blijf: true, kap: false, gewicht: 200, spatie: .12, deeltjes: 4000, stofje: .1, kleur: 0xf1e3c2 });
  },
  straalLengte: 9,
  // de laser eindigt bij de geest waar je op mikt (alleen de rechterhand kiest; links wijst niet)
  mikpunt(ray, c) {
    if (c.userData.bron?.handedness === "left" && controllers.some(x => x.userData.bron?.handedness === "right")) return null;
    const f = figuurOp(ray, 3.5); if (!f) return null;
    const punt = f.g.getWorldPosition(new THREE.Vector3()).add(V(0, .42, 0));
    return { punt, afstand: punt.distanceTo(ray.origin) };
  },
  zoekWoordWeg() { if (this.zoekwoord) { scene.remove(this.zoekwoord); this.zoekwoord.geometry.dispose(); this.zoekwoord.material.dispose(); this.zoekwoord = null; } },
  tik(nu) {
    for (const f of figuren) {
      if (f.val > 0 && f.val < 1) { f.val = Math.min(1, f.val + .045); f.g.rotation.x = -1.45 * (1 - Math.pow(1 - f.val, 3)); }
      f.m.position.y = .26 + Math.sin(nu * .7 + f.fase) * .035;                // geesten staan nooit helemaal stil
      f.m.position.x = Math.sin(nu * .43 + f.fase * 1.7) * .025; f.m.rotation.z = Math.sin(nu * .31 + f.fase) * .05;
    }
    if (Spel.aan) return Spel.tik(nu);
    if (this.zoekwoord) { const a = (nu - this.t0) * .42; this.zoekwoord.userData.bij(this.actief ? .25 + .75 * Math.pow(.5 + .5 * Math.sin(a - 1.2), 1.4) : Math.max(0, this.zoekwoord.material.uniforms.uBij.value - .02)); }
    if (!this.actief || !kern.ac) return;
    // waar je naar wijst, licht een beetje op
    const w = figuurOp(wijsStraal(), 3.5);
    if (w !== this.wijst) {
      if (this.wijst && !this.wijst.uit) this.wijst.m.material.opacity = RUST;
      if (w) w.m.material.opacity = 1;
      this.wijst = w;
    }
    const ac = kern.ac;
    if (nu - this.babbel0 > .11) {                  // het geroezemoes: steeds iemand anders, overal
      this.babbel0 = nu;
      const n = [...actief].filter(v => v.soort === "babbel").length;
      if (n < 15) {
        const id = kies(this.pool);
        if (!this.uitzonderen.has(id)) {
          const z = kies(zetels);
          laad(id).then(buf => { if (this.actief) speel(buf, z.pos, { soort: "babbel", gain: .75, nat: .25, ref: 1.6 }); }).catch(() => {});
        }
      }
    }
    if (nu > this.herhaal) {                       // de doelstem: altijd van dezelfde plek
      this.herhaal = nu + 2.4 + Math.random() * 1.6;
      laad(this.doel.id).then(buf => { if (this.actief) speel(buf, this.doel.zetel.pos, { soort: "doel", gain: .95, nat: .25, ref: 1.6 }); }).catch(() => {});
    }
    camera.getWorldPosition(_p); camera.getWorldQuaternion(_q); _f.set(0, 0, -1).applyQuaternion(_q);
    for (const v of actief) {                     // aandacht: wie je aankijkt is helder en luid, de rest dof
      if (v.soort !== "babbel" && v.soort !== "doel") continue;
      const f = THREE.MathUtils.smoothstep(_u.copy(v.pos).sub(_p).normalize().dot(_f), .86, .985);
      v.g.gain.setTargetAtTime(v.basis * (.2 + 1.0 * f), ac.currentTime, .06);
      v.lp.frequency.setTargetAtTime(650 + 13000 * f * f, ac.currentTime, .06);
    }
  },
  klik(ray, c) {
    // in de bril telt alleen de zwaai (of de stick): wie bij het inzwaaien de trekker knijpt, wijst met de pols nog de andere kant op
    if (Spel.aan) { if (!renderer.xr.isPresenting) Spel.kies(Math.sign(ray.ray.direction.dot(Spel.rechts)) || 1, c); return true; }
    if (!this.actief) return false;
    const f = figuurOp(ray.ray, 5);
    if (f === this.doel.figuur) { kern.tril(c, 1, 160); this.vind(); return true; }
    this.missers++; kern.tril(c, .8, 90); kern.meet("spel", { wat: "mis" });
    if (f) { f.uit = true; f.val = .01; f.m.material.color.set(0xff5b4a); f.m.material.opacity = .6; klank(f.z.pos, "fout"); }
    else klank(ray.ray.origin.clone().addScaledVector(ray.ray.direction, 4), "mis");
    return true;
  },
  async vind() {
    this.actief = false; this.gevonden++; kern.meet("spel", { wat: "gevonden", missers: this.missers, sec: Math.round(klok() - this.t0) });
    const sec = Math.round(klok() - this.t0), mijn = ++staat.bezig, f = this.doel.figuur;
    for (const v of actief) if (v.soort === "babbel") v.g.gain.setTargetAtTime(0, kern.ac.currentTime, .25);
    U.uBasis.value = .03; klank(this.doel.zetel.pos, "ding"); kern.effect("vonk", this.doel.zetel.pos, 1);
    f.m.material.color.set(0xffd25a); f.m.material.opacity = 1;
    lampje.position.copy(f.z.pos).add(V(0, .55, 0)); kijkNaar(lampje); lampje.material.opacity = .95;
    puls(this.doel.zetel.pos, 3.5); puls(this.doel.zetel.pos, 1.5, .5);
    naam(this.doel.zetel.pos.clone().add(V(0, .3, 0)), kaal(stemmen()[this.doel.id]?.spreker), 6);
    const v = staat.pakket.voorbeelden.find(x => x.woord === this.doel.woord);
    await wacht(1200);
    if (mijn !== staat.bezig) return;
    stilte("babbel");
    await K.koor(this.doel.woord, v.stemmen, "", null);
    if (staat.bezig !== mijn + 1) return;
    if (this.opt?.vinden && this.gevonden >= this.opt.vinden) return this.opt.dag ? this.naarHerkennen() : staat.DEEL.klaar("gehoor");
    if (staat.VT && !staat.CAR?.aan) { await staat.VT.na("gehoor", this.gevonden); if (staat.bezig !== mijn + 1) return; }
    if (this.opt?.direct === "zoek") return this.nieuweRonde();
    this.keuze("VOLGENDE STEM");
  },
  stop() { this.actief = false; this.zoekWoordWeg(); Spel.stop(); stilte(); intro.m.visible = false; for (const f of figuren) f.g.visible = false; lampje.material.opacity = 0; },
};

export {
  Spel, intro, G,
};

// VOORLEZEN — je bent minister. Er is een tekst voor je gemaakt; je hoeft hem alleen maar voor te lezen.
//
// De autocue is van ons, geschreven in de zinnen die overal in passen: drieslagen, "geen dit, maar dat", toekomstbestendig.
// De zaal kent ze al. Bij de eerste regel zegt één Kamerlid het eind met je mee, daarna een paar, en elke keer eerder,
// tot jouw zin af is voordat jij er bent. Dat zijn echte fragmenten (koor.py, groep 'mal'): de Kamer maakt af wat in de mal past.
// Er zit één vraag tussen die je kent: waarom wilde je dit ooit? Het antwoord staat er al.
// Daarna loopt de tekst door zonder jou: het begin van je eigen zinnen, met steeds een ander eind erachter.
// Stop je zelf, dan valt er een stilte. Dat is de enige uitweg, en niemand wijst je erop. Anders houdt hij uit zichzelf op.
import {
  THREE, V, scene, U, wacht, klok, kies, schud, laad, speel, puls, stilte, plaats, kijkOmlaag, kanSpreken, begSpreken, eindSpreken,
  micNiveau, hoofd, stof,
} from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";
import * as spoor from "/kamer/vr/spoor.js";
import { maakEcho } from "/kamer/vr/echo.js";

// [het begin dat jij leest, soort eind (en welk), hoe ver je bent als de zaal invalt]
const REGELS = [
  ["We leven in een tijd van grote uitdagingen.", "toeval", /./, 1],
  ["Onze aanpak is robuust en slagvaardig,", "drieslag", /toekomst|haalbaar/, .9],
  ["Laat ik daar helder over zijn.", "eindpunt", /./, .75],
  ["Want het gaat niet om systemen.", "vertrouwen", /elkaar/, .6],
  ["Dat zijn we aan elkaar verplicht.", "generaties", /ook voor/i, .5],
  ["Waarom ik dit ooit wilde? Om te bouwen", "nederland", /./, .4],
];
const PER_WOORD = .36;

export function maakVoorlezen(X) {
  const E = maakEcho(X);
  const items = () => X.pakket().spel?.items || {}, mal = () => (X.pakket().spel?.groepen?.mal || []).filter(id => items()[id]);
  const plak = (kop, eind) => kop + " " + (/[.?!]$/.test(kop) ? eind[0].toUpperCase() : eind[0].toLowerCase()) + eind.slice(1);
  const netjes = t => { const s = t.replace(/\s+/g, " ").trim(); return /[.!?]$/.test(s) ? s : s + "."; };
  const VL = {
    fase: null, lopen: false, vliegen: false, stralen: false, koppen: [], praat: 0, laatst: 0, luistert: false,
    async begin(opt = {}) {
      const m = X.nieuw(), geldig = () => X.bezig() === m; this.opt = opt;
      X.toonZaal(); stilte(); X.figurenReset(true); plaats(V(0, 0, 0), X.C); kijkOmlaag(-.02); U.uBasis.value = .03; E.leeg();
      Object.assign(this, { fase: "intro", koppen: [], praat: 0, laatst: klok(), gehad: new Set() });
      const lijst = REGELS.map(([kop, soort, welk, op]) => { const id = kies(mal().filter(i => items()[i].soort === soort && welk.test(items()[i].zin))); return id && { kop, id, op }; }).filter(Boolean);
      if (!lijst.length) return X.klaar("voorlezen");
      for (const r of lijst) { laad(r.id).catch(() => {}); this.gehad.add(r.id); }
      await wacht(2600); if (!geldig()) return;
      this.luistert = kanSpreken() && !!await begSpreken({}); if (!geldig()) return;
      this.fase = "lezen";
      for (const [i, r] of lijst.entries()) { await this.regel(r, i, geldig); if (!geldig()) return; }
      return this.loopt(geldig);
    },
    // één regel: jij begint, de zaal maakt hem af
    async regel(r, i, geldig) {
      const buf = await laad(r.id).catch(() => null); if (!buf || !geldig()) return;
      this.cue(plak(r.kop, netjes(items()[r.id].zin))); this.praat = 0;
      const duur = r.kop.split(" ").length * PER_WOORD, t0 = klok();
      // je leest; ben je ver genoeg, dan vallen ze in. Zeg je niets, dan wacht de tekst even, en gaat dan door
      while (geldig() && this.praat < duur * r.op && klok() - t0 < (this.luistert ? 6 : duur + .5)) await wacht(50);
      if (!geldig()) return;
      const eigen = this.luistert && this.praat > .4 ? kern.staart(THREE.MathUtils.clamp(klok() - (this.begon || t0) + .25, .8, duur + 1.2)) : null;
      const x = { kop: r.kop, buf: eigen && spoor.onthoud("voorlezen", { eigen, tekst: r.kop, scene: "voorlezen" })?.buf };
      this.koppen.push(x);
      this.zaal(buf, 1 + i * 2);
      await wacht(buf.duration * 1000 + 350); if (!geldig()) return;
      this.cueWeg(); await wacht(350);
      kern.meet("spel", { wat: "voorlezen", regel: i, eigen: !!eigen });
    },
    // en dan leest hij door. Jouw begin, andermans eind: het archief maakt zelf nieuwe zinnen, steeds sneller
    async loopt(geldig) {
      this.fase = "loopt"; const t0 = klok(); this.laatst = t0;
      const koppen = this.koppen.some(k => k.buf) ? this.koppen.filter(k => k.buf) : this.koppen;
      const eind = [...schud(mal().filter(i => !this.gehad.has(i))), ...schud([...this.gehad])];
      let gestopt = false;
      for (let k = 0; k < eind.length && klok() - t0 < 46; k++) {
        const kop = koppen[k % koppen.length], buf = await laad(eind[k]).catch(() => null); if (!geldig()) return; if (!buf) continue;
        laad(eind[k + 1] || eind[0]).catch(() => {});
        const vlug = Math.max(.32, 1 - k * .07);
        this.cue(plak(kop.kop, netjes(items()[eind[k]].zin)));
        if (kop.buf) speel(kop.buf, hoofd().add(V(0, -.18, -.14)), { soort: "mijn", gain: 1, nat: .22, ref: 1 });          // jouw stem, uit jouw mond, zonder jou
        await wacht((kop.buf?.duration || .5) * 1000 * vlug * .9); if (!geldig()) return;
        this.zaal(buf, Math.min(9, 3 + k));
        await wacht(buf.duration * 1000 * vlug); if (!geldig()) return;
        this.cueWeg();
        if (this.luistert && k >= 3 && klok() - this.laatst > 6.5) { gestopt = true; break; }
      }
      kern.meet("spel", { wat: "voorlezen_einde", gestopt });
      return this.stiltevallen(geldig);
    },
    // midden in een zin. Honderdvijftig mensen kijken je aan
    async stiltevallen(geldig) {
      this.fase = "stil"; this.cueWeg(); stilte(); kern.sfeer(null); E.leeg();
      if (this.luistert) { this.luistert = false; eindSpreken().catch(() => {}); }
      for (const f of X.figuren) { f.g.visible = true; f.m.material.opacity = .6; }
      await E.niets(4.4, geldig); if (!geldig()) return;
      this.fase = "klaar"; X.klaar("voorlezen");
    },
    zaal(buf, n) { n = Math.max(1, Math.min(n, 26 - kern.actief.size)); for (const [i, f] of E.kies(n, f => f.z.pos.z < -1).entries()) { E.zetel(f, buf, { gain: n === 1 ? 1.4 : 1.25 / Math.sqrt(n) + .12, nat: .35, over: i * .07, licht: 1.4 }); } },
    // de autocue: van goudstof, tussen jou en de zaal, op ooghoogte
    cue(tekst) {
      this.cueWeg();
      const regels = [""]; for (const w of tekst.split(" ")) { const r = regels.at(-1); if (r && (r + " " + w).length > 26) regels.push(w); else regels[regels.length - 1] = r ? r + " " + w : w; }
      const h = hoofd(), H = .13, boven = V(h.x, h.y + .22, h.z - 2.6);
      this.cueStof = regels.map((r, i) => stof(r, boven.clone().add(V(0, -i * H * 1.4, 0)), { hoogte: H, blijf: true, kap: false, gewicht: 300, spatie: .03, deeltjes: 2600, stofje: .1, kleur: 0xf0d69a }));
      for (const c of this.cueStof) c.userData.bij(1);
    },
    cueWeg() { const cs = this.cueStof; if (!cs) return; this.cueStof = null; for (const c of cs) { c.userData.bij(0); setTimeout(() => { scene.remove(c); c.geometry.dispose(); c.material.dispose(); }, 1500); } },
    tik(nu, dt) {
      E.tik(nu);
      for (const f of X.figuren) { f.m.position.y = .26 + Math.sin(nu * .7 + f.fase) * .035; if (!E.gloei.has(f) && this.fase !== "stil" && this.fase !== "klaar" && this.fase) { f.g.visible = true; f.m.material.opacity += ((X.RUST ?? .3) * .8 - f.m.material.opacity) * Math.min(1, dt * 2); } }
      if (this.luistert && micNiveau() > .3) { if (this.praat === 0) this.begon = nu; this.praat += dt; this.laatst = nu; }
    },
    spreek(aan) { if (aan) kern.porMic(); },
    klik() {},
    stop() { this.fase = null; if (this.luistert) { this.luistert = false; eindSpreken().catch(() => {}); } this.cueWeg(); E.leeg(); stilte(); if (kern.ruis) kern.ruis.gain.setTargetAtTime(kern.bron.ruis, kern.ac.currentTime, .3); },
  };
  return VL;
}

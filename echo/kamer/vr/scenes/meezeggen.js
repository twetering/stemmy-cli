// VOORLEZEN — je bent minister, en je houdt weer een speech. Zelfde katheder, zelfde blad, zelfde gouden woorden als bij je
// maidenspeech. Alleen staat er nu niets in waar iemand tegen kan zijn, en de Kamer kent hem al.
//
//   1 · je leest een hele zin, en één Kamerlid zegt het eind na (op je blad, en in de zaal: zoals toen)
//   2 · op je blad staat alleen nog het begin. De Kamer maakt hem af: eerst als je klaar bent, dan steeds eerder, met steeds meer
//   3 · je bent bij de zin van toen: "Ik sta hier om één reden." Toen gaf de zaal je jouw zin terug. Nu praten ze eroverheen
// En dan het applaus. Harder dan de eerste keer.
//
// Alles wat goud is, is echt gezegd (koor.py, groep 'cliche'), door wie eronder zit. Wat jij leest is van ons: alleen het begin.
import {
  V, scene, U, wacht, klok, kies, schud, laad, speel, puls, stilte, plaats, kijkOmlaag, kijkNaar, kanSpreken, begSpreken, eindSpreken,
  micNiveau, klank, tekstVlak, schrijf, hoofd,
} from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";
import * as spoor from "/kamer/vr/spoor.js";
import { normT, lijkt } from "/kamer/vr/match.js";
import { maakEcho } from "/kamer/vr/echo.js";
import { lessenaar, blad, tekenBlad, vzZeg } from "/kamer/vr/scenes/katheder.js";
import { knop, lamp } from "/kamer/vr/zaal.js";

// kop = wat jij leest · soort = waarmee de Kamer hem afmaakt · n = met hoeveel · zaal = het goud hangt in de zaal, niet op je blad
// salvo = ieder zijn eigen eind · op = hoe ver je bent als ze invallen (1 = je kop is uit)
const REGELS = [
  { kop: "Dank u wel, voorzitter.", woord: "dank u wel voorzitter" },
  { kop: "Nederland", eind: "bevindt zich op een kantelpunt.", soort: "kruispunt" },
  { kop: "Dat is", eind: "geen toeval.", soort: "toeval", zaal: true },
  { kop: "Want er staat veel onder druk.", soort: "druk", n: 5, salvo: .95, op: .85 },
  { kop: "Daarom zoeken we", soort: "balans", n: 2, op: 1 },
  { kop: "En we houden", soort: "pols", n: 2, op: .9 },
  { kop: "Haalbaar,", soort: "drieslag", n: 2, op: .9 },
  { kop: "En wie is de ruggengraat van dit land?", soort: "rug", n: 5, salvo: .8, op: .8 },
  { kop: "Dit is een startpunt,", soort: "eindpunt", n: 1, op: .75 },
  { kop: "Met", soort: "stip", n: 3, op: .8 },
  { kop: "En dat doen we", soort: "stap", n: 4, op: .6 },
  { kop: "Niet alleen voor ons,", soort: "generaties", n: 4, op: .5 },
  { kop: "Want dat doen we", soort: "samen", n: 5, salvo: .55, op: .4 },
];
const PER_WOORD = .3;                 // rustig voorlezen: zoveel stem per woord (de stiltes ertussen tellen niet mee)
const woorden = t => normT(t).split(" ").filter(Boolean);
const netjes = t => { const s = t.replace(/\s+/g, " ").trim(); return s[0].toUpperCase() + s.slice(1) + (/[.!?]$/.test(s) ? "" : "."); };

export function maakVoorlezen(X) {
  const E = maakEcho(X);
  const items = () => X.pakket().spel?.items || {};
  const vanSoort = s => schud((X.pakket().spel?.groepen?.cliche || []).filter(id => items()[id]?.soort === s));
  // het goud: boven de zetel van wie het zegt; na een paar tellen stijgt het weg
  const goud = Array.from({ length: 14 }, () => { const m = tekstVlak(2.4, .42, 1024); m.renderOrder = 6; m.visible = false; m.material.opacity = 0; m.userData.goud = { doel: 0, weg: 0 }; scene.add(m); return m; });
  function hang(tekst, pos, sec) {
    const m = goud.find(m => !m.visible) || goud.reduce((a, b) => (a.userData.goud.weg < b.userData.goud.weg ? a : b)), h = hoofd();
    schrijf(m, [{ tekst, grootte: tekst.length > 26 ? 60 : tekst.length > 18 ? 78 : 96, serif: true, stijl: "italic", kleur: "#e8c87a", max: 2 }]);
    m.position.copy(pos).add(V(0, .8, 0)); m.scale.setScalar(Math.min(2, Math.max(.6, pos.distanceTo(h) / 6.5)));
    m.visible = true; m.material.opacity = 0; m.userData.goud = { doel: 1, weg: sec ? klok() + sec : Infinity, y: m.position.y };
    return m;
  }
  const wie = id => items()[id] || X.pakket().stemmen[id], zetel = id => X.zetelVan({ id, ...wie(id) });
  const VL = {
    fase: null, lopen: false, vliegen: false, stralen: false, luistert: false, S: null, praat: 0, stem: 0,
    async begin(opt = {}) {
      const m = X.nieuw(), geldig = () => X.bezig() === m; this.opt = opt;
      X.toonZaal(); stilte(); X.figurenReset(false); E.leeg(); plaats(V(0, 0, 0), X.C); kijkOmlaag(-.4); U.uBasis.value = .045;
      knop.visible = lamp.visible = true;
      lessenaar.m.position.set(-.07, 1.12, -.45); lessenaar.m.rotation.set(-1.22, 0, 0); lessenaar.zet([], []); lessenaar.m.visible = true;
      this.fase = "intro"; this.gehad = [];
      const bij = v => schud((X.pakket().voorbeelden.find(x => normT(x.woord) === v)?.stemmen || []));
      const regels = REGELS.map(r => ({ ...r, ids: (r.woord ? bij(r.woord) : vanSoort(r.soort)).slice(0, r.n || 1) })).filter(r => r.ids.length);
      if (regels.length < 6) return X.klaar("voorlezen");
      for (const r of regels) {
        r.delen = [{ t: r.kop + (r.eind ? " " : r.salvo || r.woord ? "" : (r.kop.endsWith(",") ? "\u00a0…" : "…")) }, ...(r.eind ? [{ t: r.eind, goud: true }] : [])];
        r.toks = woorden(r.kop + " " + (r.eind || "")); for (const id of r.ids) laad(id).catch(() => {});
      }
      await spoor.zorg(X.pakket()); if (!geldig()) return;
      const zin = spoor.zinTekst(10) || "Waarom?";
      this.S = { regels: [...regels, { delen: [{ t: "Ik sta hier om één reden." }], toks: woorden("Ik sta hier om één reden") }, { delen: [{ t: zin, goud: true }], toks: woorden(zin) },
        { delen: [{ t: "Dank u wel." }], toks: ["dank", "u", "wel"] }], i: -1, r: null, raak: new Set(), basis: 0, laatst: [], klaar: false };
      tekenBlad(this.S); blad.visible = true;
      await wacht(700); if (!geldig()) return;
      await vzZeg("woord", m); if (!geldig()) return;
      this.luistert = kanSpreken() && !!await begSpreken({ opDeel: t => this.volg(t) }); if (!geldig()) return;
      this.fase = "lezen"; const n = regels.length;
      for (const [i, r] of regels.entries()) { await this.regel(r, i, geldig); if (!geldig()) return; }
      await this.slot(n, geldig);
    },
    zet(i) { Object.assign(this.S, { i, r: this.S.regels[i], raak: new Set(), klaar: false, basis: this.S.laatst.length, t: klok() }); this.praat = 0; this.stem = 0; tekenBlad(this.S); },
    af() { const S = this.S; S.klaar = true; tekenBlad(S); },
    volg(tekst) {                 // welke woorden je al zei: die doven op je blad
      const S = this.S; if (!S) return; const w = woorden(tekst); S.laatst = w;
      if (!S.r || S.klaar || klok() - S.t < .7) { S.basis = w.length; return; }
      const nieuw = w.slice(Math.min(S.basis, w.length)), voor = S.raak.size;
      S.r.toks.forEach((t, k) => { if (!S.raak.has(k) && nieuw.some(x => lijkt(x, t))) S.raak.add(k); });
      if (S.raak.size !== voor) tekenBlad(S);
    },
    // wachten tot je ver genoeg bent. Zegt je niets, dan wacht de zaal even op je, en gaat dan door
    async lees(sec, heel, geldig) {
      const t0 = klok();
      while (geldig()) {
        const nu = klok(), stil = nu - (this.stem || nu);
        if (!this.luistert) { if (nu - t0 > sec + 1) return; }
        else if (heel ? (this.praat > sec * .6 && stil > .4) || (this.S.raak.size >= this.S.r.toks.length && stil > .25) : this.praat > sec) return;
        else if (nu - t0 > 7 && (!this.stem || stil > 1.5)) return;
        if (this.praat > sec * 1.5 + 1.2 || nu - t0 > 11) return;      // rumoer in de kamer: nooit blijven hangen
        await wacht(40);
      }
    },
    async regel(r, i, geldig) {
      this.zet(i);
      let hangt = null; if (r.zaal) { const p = zetel(r.ids[0]).pos; hangt = hang(netjes(r.eind), p); puls(p, 1.6); }
      const heel = !!(r.eind || r.woord), n = woorden(heel ? r.kop + " " + (r.eind || "") : r.kop).length;
      await this.lees(Math.max(.22, n * PER_WOORD * (r.op || 1)), heel, geldig); if (!geldig()) return;
      this.af(); this.gehad.push(...r.ids.filter(id => items()[id]));
      if (hangt) hangt.userData.goud.weg = klok() + .6;
      const uit = await this.kamer(r.ids, { tussen: r.salvo || .16, goud: r.salvo ? 9 : heel ? 0 : 1, gain: heel ? 1.5 : 1.45 }, geldig); if (!geldig()) return;
      kern.meet("spel", { wat: "voorlezen", regel: i, gezegd: this.praat > .3 });
      await wacht(uit * 1000 * (r.salvo ? .9 : .85) + (heel ? 250 : 120));
    },
    // de Kamer: een paar leden, elk vanaf de eigen zetel. Geeft terug hoe lang ze bezig zijn
    async kamer(ids, { tussen, goud: g = 0, gain = 1.4 }, geldig) {
      const bufs = await Promise.all(ids.map(id => laad(id).catch(() => null))); if (!geldig()) return 0;
      let over = 0, eind = 0, k = 0;
      for (const [i, buf] of bufs.entries()) {
        if (!buf) continue;
        const s = wie(ids[i]), z = zetel(ids[i]), f = X.figuren.find(f => f.z === z), o = { gain: gain / (1 + k * .12), nat: .3, over };
        if (f) E.zetel(f, buf, { ...o, licht: 1.5 }); else { speel(buf, z.pos, { soort: "koor", ref: 2.4, ...o }); puls(z.pos, 1.5, over); }
        if (k < g) setTimeout(() => { if (geldig()) hang(netjes(s.zin || s.woord), z.pos, buf.duration + 1.6); }, over * 1000);
        eind = Math.max(eind, over + buf.duration); over += typeof tussen === "function" ? tussen(k) : tussen; k++;
      }
      return eind;
    },
    // de zin waarvoor je hier kwam. Je krijgt hem er niet meer tussen
    async slot(n, geldig) {
      this.fase = "slot"; await wacht(700); if (!geldig()) return;
      this.zet(n); await this.lees(6 * PER_WOORD, true, geldig); if (!geldig()) return; this.af();
      await wacht(1100); if (!geldig()) return;               // even stil, net als toen
      this.zet(n + 1); await this.lees(.5, false, geldig); if (!geldig()) return;
      const alles = schud([...new Set([...vanSoort("slot"), ...vanSoort("slag"), ...vanSoort("rug2"), ...vanSoort("houvast"), ...vanSoort("slagvaardig"), ...vanSoort("keuzes"), ...vanSoort("meedoen")])]);
      const golf = [...alles, ...schud(this.gehad)].slice(0, 20);
      const S = this.S, dooft = setInterval(() => { if (!geldig() || this.S !== S) return clearInterval(dooft); for (let k = 0; k < S.r.toks.length; k++) if (!S.raak.has(k)) { S.raak.add(k); tekenBlad(S); break; } }, 420);
      for (const f of X.figuren) setTimeout(() => { if (geldig()) { f.g.visible = true; E.gloei.set(f, 1.3); } }, 400 + Math.random() * 5200);
      const duur = await this.kamer(golf, { tussen: k => Math.max(.16, .62 - k * .045), goud: 14, gain: 1.6 }, geldig); clearInterval(dooft); if (!geldig()) return;
      this.af(); kern.meet("spel", { wat: "voorlezen_zin", gezegd: this.praat > .3 });
      await wacht(duur * 1000 + 700); if (!geldig()) return;
      const [sta] = vanSoort("sta"); if (sta) { const d = await this.kamer([sta], { tussen: 0, goud: 1, gain: 1.9 }, geldig); await wacht(d * 1000 + 900); if (!geldig()) return; }
      this.zet(n + 2); await this.lees(3 * PER_WOORD, true, geldig); if (!geldig()) return; this.af();
      if (this.luistert) { this.luistert = false; eindSpreken().catch(() => {}); }
      await wacht(500); if (!geldig()) return; blad.visible = false;
      // het geroffel: twee keer zo lang en twee keer zo hard als bij je maidenspeech
      const leden = X.zetels.filter(z => z.soort === "lid");
      for (let k = 0; k < 280; k++) setTimeout(() => { if (!geldig()) return; const z = kies(leden); klank(z.pos, "bonk", .4 + Math.random() * .55); puls(z.pos, .5); }, k * 19 + Math.random() * 60);
      await wacht(6600); if (!geldig()) return;
      this.fase = "klaar"; X.klaar("voorlezen");
    },
    tik(nu, dt) {
      E.tik(nu);
      if (this.luistert && micNiveau() > .32 && this.S?.t && nu - this.S.t > .35) { this.praat += dt; this.stem = nu; }
      for (const m of goud) {
        if (!m.visible) continue; const g = m.userData.goud;
        if (nu > g.weg) { const f = Math.min(1, (nu - g.weg) / 2.2); m.position.y = g.y + f * .6; m.material.opacity = (1 - f) * .95; if (f >= 1) m.visible = false; }
        else m.material.opacity += (.92 - m.material.opacity) * Math.min(1, dt * 5);
        kijkNaar(m);
      }
    },
    spreek(aan) { if (aan) kern.porMic(); },
    klik() {},
    stop() {
      this.fase = null; this.S = null; if (this.luistert) { this.luistert = false; eindSpreken().catch(() => {}); }
      blad.visible = false; lessenaar.m.visible = false; knop.visible = lamp.visible = false; E.leeg(); stilte();
      for (const m of goud) { m.visible = false; m.material.opacity = 0; }
    },
  };
  return VL;
}

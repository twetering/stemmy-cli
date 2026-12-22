// ÉÉN ZIN — proef van het hart van versie 3 (speeltuin).
// De voorlichter belt: waarom wil je dit eigenlijk? Je geeft één zin. De zaal neemt hem over, in jouw eigen stem,
// eerst uit één zetel, dan uit een hele rij, dan van overal, tot alleen de tonen van de zaal over zijn. De hamer. Niets.
// Dan belt hij nog één keer. En uit die tonen komt je zin terug, tot je hem hoort zoals je hem zei.
import { V, klok, wacht, speel, zetPanner, puls, plaats, kijkOmlaag, U, stilte, invoer, kanSpreken, begSpreken, eindSpreken, micNiveau, hoofd, effect } from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";
import * as spoor from "/kamer/vr/spoor.js";
import { telefoon } from "/kamer/vr/regie.js";

const RUST = .05;

export function maakHart(X) {
  const H = {
    lopen: false, vliegen: false, stralen: false, golven: [], gloei: new Map(), fase: null, heel: null,
    async begin() {
      const m = X.nieuw(), geldig = () => X.bezig() === m; this.geldig = geldig;
      X.toonZaal(); stilte(); X.figurenReset(false); plaats(V(0, 0, 0), X.C); kijkOmlaag(-.04); U.uBasis.value = 0;
      this.golven = []; this.gloei.clear(); this.heel = null; spoor.wis(); this.fase = "vraag";
      await wacht(1600); if (!geldig()) return;
      const VT = X.VT();
      await VT?.bel(["hart_vraag"], geldig, { altijd: true, licht: telefoon, na: { hart_vraag: async () => {
        const r = await this.luister(geldig); if (!geldig()) return;
        const z = r && spoor.onthoud("zin", { ...r, scene: "hart" });
        if (!z) { await wacht(900); await spoor.leen(X.pakket()); }
        spoor.slijtage(); return z ? "hart_mooi" : "hart_zelf";
      } } });
      if (!geldig()) return;
      if (!spoor.zin()) await spoor.leen(X.pakket());           // voorlichter uit in het menu: dan een geleende zin
      const G = await spoor.slijtage(); if (!geldig()) return;
      if (!G) return X.klaar("hart");
      kern.meet("spel", { wat: "zin", geleend: !!spoor.zin().geleend });
      await wacht(1400); if (!geldig()) return;
      await this.heen(G, geldig); if (!geldig()) return;
      await this.hamer(geldig); if (!geldig()) return;
      this.fase = "terug";
      await VT?.bel(["hart_terug"], geldig, { altijd: true, licht: telefoon }); if (!geldig()) return;
      await wacht(900); if (!geldig()) return;
      await this.weer(G, geldig); if (!geldig()) return;
      this.fase = "klaar"; await wacht(3500); if (geldig()) X.klaar("hart");
    },

    // luisteren tot je uitgesproken bent: ruim, want over deze vraag denken mensen na (en ze haperen)
    async luister(geldig) {
      if (!kanSpreken()) { await wacht(2600); return null; }
      let tekst = "", tekstT = 0;
      if (!await begSpreken({ opDeel: t => { if (t !== tekst) { tekst = t; tekstT = klok(); } } })) return null;
      const t0 = klok(); let praat = 0, laatst = 0;
      while (geldig()) {
        await wacht(80); const nu = klok();
        if (micNiveau() > .4) { praat += .08; laatst = nu; }
        const begonnen = praat > .4 || tekst;
        if (!begonnen && nu - t0 > 10) break;
        if (begonnen && nu - laatst > 1.9 && nu - tekstT > 1.2) break;
        if (tekst && nu - tekstT > 3.2) break;                   // rumoerige kamer: er komen geen woorden meer bij
        if (nu - t0 > 20) break;
      }
      const r = await eindSpreken();
      return geldig() && r?.eigen ? r : null;
    },

    // een zetel zegt je na: licht, en een gestalte die even oplicht
    zetel(f, buf, o = {}) {
      const v = speel(buf, f.z.pos, { soort: "koor", ref: 2.4, nat: .35, ...o });
      setTimeout(() => { if (!kern.actief.has(v)) return; f.g.visible = true; this.gloei.set(f, 1); puls(f.z.pos, o.licht ?? 1.5); }, (o.over || 0) * 1000);
      return v;
    },
    kies(n, waar = () => true) {                                 // n gestalten, gespreid over de zaal
      const fs = X.figuren.filter(waar).sort((a, b) => a.z.f - b.z.f), uit = [];
      for (let i = 0; i < n; i++) uit.push(fs[Math.min(fs.length - 1, Math.floor((i + .25 + Math.random() * .5) / n * fs.length))]);
      return uit;
    },
    async uit(sec, geldig) { const e = klok() + sec; while (klok() < e && geldig()) await wacht(60); },

    async heen(G, geldig) {
      const heel = G[0].duration, d = Math.min(heel, 4.5);      // een lang antwoord klinkt één keer heel; daarna vallen de echo's erin
      this.fase = "echo"; kern.sfeer("zaal", .05);
      // 1 · één stem, recht voor je, ver weg. Het is de jouwe
      this.zetel(this.kies(1, f => f.z.pos.z < -13 && Math.abs(f.z.pos.x) < 2)[0], G[0], { gain: 1.5, nat: .12, licht: 2.6 });
      await this.uit(heel + .8, geldig); if (!geldig()) return;
      // 2 · links en rechts, net niet gelijk
      const [l] = this.kies(1, f => f.z.pos.x < -5), [r] = this.kies(1, f => f.z.pos.x > 5);
      this.zetel(l, G[1], { gain: 1, nat: .15 }); this.zetel(r, G[1], { gain: .95, nat: .15, over: .34 });
      await this.uit(d + .5, geldig); if (!geldig()) return;
      // 3 · de golf: je zin loopt van zetel naar zetel door het hoefijzer om je heen
      this.golf(G[2], 1, d + 1); this.golf(G[1], -1, d + 1, .45, .5);
      await this.uit(d + .7, geldig); if (!geldig()) return;
      // 4 · een fractie
      for (const [i, f] of this.kies(8).entries()) this.zetel(f, G[3], { gain: .62, over: i * .11, licht: 1.6 });
      await this.uit(d * .75 + .7, geldig); if (!geldig()) return;
      // 5 · de hele Kamer: 18 stemmen, en alle 150 zetels lichten op
      for (const [i, f] of this.kies(18).entries()) this.zetel(f, i % 3 ? G[4] : G[3], { gain: .42, over: i * .085, licht: 2 });
      for (const f of X.figuren) setTimeout(() => { if (geldig()) { f.g.visible = true; this.gloei.set(f, 1.1 + Math.random() * .5); } }, Math.random() * d * 900);
      await this.uit(d * .8, geldig); if (!geldig()) return;
      // 6 · alleen nog de toon, van boven, uit de zaal zelf
      for (const x of [-7, 0, 7]) speel(G[5], V(x, 6, -7.5 + Math.abs(x) * .4), { soort: "koor", gain: .75, ref: 5, nat: .9, over: Math.abs(x) * .03 });
      puls(V(0, 6, -7.5), 3.5); puls(V(0, 1, -7.5), 3, .5);
      await this.uit(d + 1.1, geldig);
    },
    golf(buf, richting, duur, gain = 1.3, over = 0) {
      const rij = X.figuren.filter(f => Math.abs(f.z.pos.y - X.figuren[0].z.pos.y - .84) < .1).sort((a, b) => a.z.f - b.z.f); if (!rij.length) return;
      if (richting < 0) rij.reverse();
      const v = speel(buf, rij[0].z.pos, { soort: "koor", gain, ref: 3, nat: .3, over });
      this.golven.push({ v, rij, t0: klok() + over, duur, i: -1 });
    },

    // de hamer, en dan écht niets: ook de ruis van de ruimte gaat uit
    async hamer(geldig) {
      this.fase = "hamer"; effect("hamer", V(0, 2.4, 2.6), 1.5); puls(V(0, 2.4, 2.6), 3.2);
      await wacht(260); if (!geldig()) return;
      stilte("koor"); this.gloei.clear(); for (const f of X.figuren) f.g.visible = false;
      kern.sfeer(null); await wacht(1500); if (!geldig()) return;
      const t = kern.ac.currentTime; kern.ruis.gain.setTargetAtTime(0, t, .25);
      await wacht(4200); if (!geldig()) return;
      kern.ruis.gain.setTargetAtTime(kern.bron.ruis, kern.ac.currentTime, 1.2);
    },

    // terug: van toon naar woorden naar jou. Elke keer dichterbij, tot je hem hoort zoals je hem zei
    async weer(G, geldig) {
      const d = Math.min(G[0].duration, 4.5); let vorige = null;
      const zwijg = () => vorige?.g.gain.setTargetAtTime(0, kern.ac.currentTime, .35);       // de vorige keer wijkt voor de volgende
      const stap = (buf, pos, o, licht) => { zwijg(); vorige = speel(buf, pos, { soort: "koor", ref: 3, ...o }); puls(pos, licht); };
      stap(G[5], V(0, 6, -9), { gain: .8, nat: .8, ref: 5 }, 2.4); await this.uit(d * .85, geldig); if (!geldig()) return;
      stap(G[3], V(-3, 3, -7), { gain: .9, nat: .5 }, 2); await this.uit(d * .9, geldig); if (!geldig()) return;
      stap(G[2], V(1.5, 1.8, -3.5), { gain: .9, nat: .12 }, 1.6); await this.uit(d + .5, geldig); if (!geldig()) return;
      zwijg(); await wacht(900); if (!geldig()) return;
      const h = hoofd(); telefoon.spreekt(this.heel = speel(G[0], h.clone().add(V(0, 0, -.35)), { soort: "koor", gain: .8, nat: 0, ref: .5 }));
      await this.uit(G[0].duration + .4, geldig);
    },

    tik(nu) {
      telefoon.tik();
      // het enige moment dat de hele zaal te zien is: zolang jij praat, licht hij op
      if (this.heel) U.uBasis.value += ((kern.actief.has(this.heel) ? .03 + telefoon.niveau() * .8 : 0) - U.uBasis.value) * .12;
      for (const g of this.golven) {
        const p = (nu - g.t0) / g.duur; if (p < 0) continue;
        if (p >= 1) { g.klaar = true; continue; }
        const x = p * (g.rij.length - 1), i = Math.floor(x), a = g.rij[i].z.pos, b = g.rij[Math.min(i + 1, g.rij.length - 1)].z.pos;
        zetPanner(g.v.p, a.clone().lerp(b, x - i));
        if (i !== g.i) { g.i = i; const f = g.rij[i]; f.g.visible = true; this.gloei.set(f, 1); if (i % 3 === 0) puls(f.z.pos, 1); }
      }
      if (this.golven.some(g => g.klaar)) this.golven = this.golven.filter(g => !g.klaar);
      for (const [f, w] of this.gloei) { const n = w * .985; f.m.material.opacity = Math.min(1, RUST + n); n < .02 ? (this.gloei.delete(f), f.g.visible = false) : this.gloei.set(f, n); }
    },
    spreek(aan) { if (aan) kern.porMic(); },
    klik() {},
    stop() {
      telefoon.einde(); if (kern.neemtOp()) eindSpreken();
      this.golven = []; this.gloei.clear(); X.figurenReset(false); stilte("koor"); invoer.stralen = true;
      if (kern.ruis) kern.ruis.gain.setTargetAtTime(kern.bron.ruis, kern.ac.currentTime, .3);
      spoor.wis();
    },
  };
  return H;
}

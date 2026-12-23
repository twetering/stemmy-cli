// DE ECHO — wat de zaal met jouw zin doet. Gedeeld door Eén zin, de maidenspeech, de val en het afscheid.
// Eerst uit één zetel, dan uit een hele rij, dan van overal, tot alleen de tonen van de zaal over zijn (heen).
// En aan het eind van de avond de andere kant op: van toon naar woorden naar jou (weer).
import { V, klok, wacht, speel, zetPanner, puls, U, stilte, hoofd, effect } from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";
import { telefoon } from "/kamer/vr/regie.js";

const RUST = .05;

export function maakEcho(X) {
  const E = {
    golven: [], gloei: new Map(), heel: null,
    leeg() { this.golven = []; this.gloei.clear(); this.heel = null; },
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

    async heen(G, geldig, { toon = true } = {}) {
      const heel = G[0].duration, d = Math.min(heel, 4.5);      // een lang antwoord klinkt één keer heel; daarna vallen de echo's erin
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
      if (!toon) return this.uit(d * .5, geldig);
      // 6 · alleen nog de toon, van boven, uit de zaal zelf
      this.toon(G);
      await this.uit(d + 1.1, geldig);
    },
    toon(G, gain = .75) {
      for (const x of [-7, 0, 7]) speel(G[5], V(x, 6, -7.5 + Math.abs(x) * .4), { soort: "koor", gain, ref: 5, nat: .9, over: Math.abs(x) * .03 });
      puls(V(0, 6, -7.5), 3.5); puls(V(0, 1, -7.5), 3, .5);
    },
    golf(buf, richting, duur, gain = 1.3, over = 0) {
      const rij = X.figuren.filter(f => Math.abs(f.z.pos.y - X.figuren[0].z.pos.y - .84) < .1).sort((a, b) => a.z.f - b.z.f); if (!rij.length) return;
      if (richting < 0) rij.reverse();
      const v = speel(buf, rij[0].z.pos, { soort: "koor", gain, ref: 3, nat: .3, over });
      this.golven.push({ v, rij, t0: klok() + over, duur, i: -1 });
    },

    // de hamer, en dan écht niets: ook de ruis van de ruimte gaat uit
    async hamer(geldig, sec = 4.2) {
      effect("hamer", V(0, 2.4, 2.6), 1.5); puls(V(0, 2.4, 2.6), 3.2);
      await wacht(260); if (!geldig()) return;
      stilte("koor"); this.gloei.clear(); for (const f of X.figuren) f.g.visible = false;
      kern.sfeer(null); await wacht(1500); if (!geldig()) return;
      await this.niets(sec, geldig);
    },
    async niets(sec, geldig) {
      kern.ruis.gain.setTargetAtTime(0, kern.ac.currentTime, .25);
      await wacht(sec * 1000);
      kern.ruis.gain.setTargetAtTime(kern.bron.ruis, kern.ac.currentTime, geldig() ? 1.2 : .3);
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
      const h = hoofd(); telefoon.spreekt(this.heel = speel(G.heel || G[0], h.clone().add(V(0, 0, -.35)), { soort: "koor", gain: .8, nat: 0, ref: .5 }));
      await this.uit((G.heel || G[0]).duration + .4, geldig);
    },

    tik(nu) {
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
  };
  return E;
}

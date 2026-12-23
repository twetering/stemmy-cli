// UITSTELLEN: stel elke eis uit tot na het zomerreces; na de zomer komt alles terug.
import {
  THREE, klok, wacht, kies, schud, V, scene, U, puls, lijnMateriaal, lijnen, kijkNaar, laad, stilte, klank, tril,
  plaats, kijkOmlaag, kanSpreken, hoofd, controllers, bevestig,
} from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";

export function maakKlok(X, kist) {
  const {
    nieuw, groep, it, lessen, knop, css, GOUD, mijn, micKort, oor, vlak, papier, klinkt, figurenRust, Z,
  } = kist;

  // ═════════════════════════════════════════════════════════════════
  //  IV · DE KLOK (Uitstellen)  jij bent minister, in het laatste vragenuur voor het zomerreces. Boven de zaal
  //  loopt een klok naar het reces. Kamerleden eisen toezeggingen (echte vragen); elke eis komt als een brief op je af
  //  en blijft voor je hangen, met een eigen tijd. Zeg een uitstelformule (of tik erop): de brief vliegt naar de zomer,
  //  achter in de zaal, op een stapel, en ergens zegt een echte minister het je na. Te laat: dan heb je het toegezegd,
  //  in de stem van een echte minister, en die brief blijft aan je hangen. De hamer: reces, stilte, zomer.
  //  Na de zomer komt alles terug, in één keer.
  // ═════════════════════════════════════════════════════════════════
  const UITSTEL = [
    { id: "zomer", zeg: "na de zomer", test: /zomer|reces/, labels: ["na de zomer", "voor het reces", "voor de zomer"] },
    { id: "brief", zeg: "ik stuur de Kamer een brief", test: /brief|informeren/, labels: ["een brief", "op korte termijn"] },
    { id: "onderzoek", zeg: "dat ga ik onderzoeken", test: /onderzo|uitzoek|zoek ik|zorgvuldig|kijken naar/, labels: ["onderzoek", "zorgvuldig"] },
    { id: "vooruit", zeg: "ik ga niet vooruitlopen", test: /vooruit/, labels: ["niet vooruitlopen"] },
    { id: "gesprek", zeg: "we zijn in gesprek", test: /gesprek|overleg/, labels: ["in gesprek"] },
    { id: "jaar", zeg: "volgend jaar", test: /volgend jaar|eind van het jaar|einde van het jaar|kwartaal|najaar|voorjaar|later/, labels: ["volgend jaar", "eind van het jaar", "kwartaal", "voorjaar/najaar"] },
  ];
  const KLOKDUUR = 75, KLOK_POS = V(0, 5.4, -11), STAPEL = V(0, 2.6, -12.2), RING = 1.6, RECES = Math.PI * 2 * 11 / 12;
  const klokG = new THREE.Group(); klokG.position.copy(KLOK_POS); klokG.visible = false; scene.add(klokG);
  {
    const ring = []; for (let i = 0; i < 64; i++) { const a = i / 64 * Math.PI * 2, b = (i + 1) / 64 * Math.PI * 2; ring.push(Math.sin(a) * RING, Math.cos(a) * RING, 0, Math.sin(b) * RING, Math.cos(b) * RING, 0); }
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, r0 = RING * (i % 3 ? .9 : .82); ring.push(Math.sin(a) * r0, Math.cos(a) * r0, 0, Math.sin(a) * RING, Math.cos(a) * RING, 0); }
    klokG.add(lijnen(ring, lijnMateriaal(0xd9dfef, 2.2)));
    const r = RING * .78; klokG.add(lijnen([Math.sin(RECES) * r, Math.cos(RECES) * r, 0, Math.sin(RECES) * RING * 1.08, Math.cos(RECES) * RING * 1.08, 0], lijnMateriaal(0xffd27a, 4)));
  }
  const wijzer = new THREE.Group(); wijzer.add(lijnen([0, -RING * .12, 0, 0, RING * .86, 0], lijnMateriaal(0xffd27a, 5))); klokG.add(wijzer);
  const KL = {
    fase: null, lopen: false, vliegen: false, stralen: true, brieven: [], stapel: [], vast: [],
    async begin(opt = {}) {
      const m = nieuw(); this.opt = opt; this.kort = (opt.duur || KLOKDUUR) <= 35;
      X.toonZaal(); stilte(); plaats(V(0, 0, 0), X.C); kijkOmlaag(-.08); U.uBasis.value = .035; X.figurenReset(true);
      this.kleur = X.zaalKleuren().map(c => c.clone());
      klokG.visible = true; klokG.lookAt(0, 1.6, 0); wijzer.rotation.z = 0;
      Object.assign(this, { fase: "intro", brieven: [], stapel: [], vast: [], t0: 0, volgende: 0, tik0: 0, gezegd: 0, uitgesteld: 0 });
      this.vragen = schud(groep("vraag")); this.vi = 0;
      for (const id of this.vragen.slice(0, 5)) laad(id).catch(() => {});
      this.per = {}; for (const id of groep("uitstel")) (this.per[it(id).label] ||= []).push(id);
      const h = hoofd(); this.basis = V(h.x, h.y, h.z);
      lessen.m.position.set(-.07, 1.12, -.45); lessen.m.rotation.set(-1.22, 0, 0); lessen.m.visible = true;
      lessen.zet([], UITSTEL.map((u, i) => knop(u.zeg, 30 + (i % 2) * 492, 40 + Math.floor(i / 2) * 205, 472, 170, () => this.uitstel(u, true),
        { grootte: u.zeg.length > 20 ? 34 : 40, neon: css(GOUD, 1) })));
      await wacht(1200); if (m !== mijn()) return;
      if (!kanSpreken()) await micKort();
      if (m !== mijn()) return;
      if (kanSpreken()) await oor.start(s => this.hoor(s), .26);
      this.fase = "uur"; this.t0 = klok(); this.volgende = klok() + 1.5;
    },
    // een eis: een Kamerlid vraagt, en de brief vliegt op je af
    async eis() {
      const vrij = X.figuren.filter(f => f.z.pos.z < -1.5 && !this.brieven.some(b => b.fig === f));
      const f = kies(vrij.length ? vrij : X.figuren), id = this.vragen[this.vi++ % Math.max(1, this.vragen.length)];
      if (!f || !id) return;
      const van = f.z.pos.clone().add(V(0, .7, 0)), plekken = [V(-.55, -.05, -1.15), V(0, .14, -1.3), V(.55, -.05, -1.15), V(-.3, .32, -1.45), V(.3, .32, -1.45)];
      const vrijePlek = plekken.find(p => !this.brieven.some(b => b.plek === p)) || plekken[0];
      const m = vlak(.34, .24, 512); m.renderOrder = 6; papier(m); m.material.opacity = .95; m.position.copy(van); scene.add(m);
      const venster = (this.kort ? Math.max(4, 7 - (klok() - this.t0) / 12 - this.vast.length * .4) : Math.max(4.5, 8.5 - (klok() - this.t0) / 30 - this.vast.length * .6));
      const b = { m, id, fig: f, van, plek: vrijePlek, naar: this.basis.clone().add(vrijePlek), t: klok(), stand: "komt", eind: klok() + 2.4 + venster, venster };
      this.brieven.push(b);
      f.m.material.opacity = .9; puls(van, 1.4);
      for (const id2 of this.vragen.slice(this.vi, this.vi + 2)) laad(id2).catch(() => {});
      const r = await klinkt(id, van, { soort: "spel", gain: 1.3, ref: 2.2, nat: .3 }); b.duur = r?.buf.duration || 2;
    },
    // je zei iets: welke formule?
    hoor() {
      const w = oor.nieuw().join(" "); oor.verbruik();
      if (!w || !["uur"].includes(this.fase)) return;
      const u = UITSTEL.find(u => u.test.test(w));
      kern.oorSignaal(u ? "herkend" : "mis", { waar: "klok", verwacht: u?.zeg || "uitstel", gehoord: w, klank: false });
      if (u) this.uitstel(u, false);
      else { const b = this.oudste(); if (b) { puls(b.m.position, .6); klank(b.m.position, "mis", .5); } }
    },
    oudste() { return this.brieven.filter(b => b.stand === "wacht" || b.stand === "komt").sort((a, b) => a.eind - b.eind)[0]; },
    // uitgesteld: de brief vliegt naar de zomer; een echte minister zegt je zin na
    uitstel(u, getikt) {
      if (this.fase !== "uur") return;
      const b = this.oudste(); if (!b) { klank(hoofd(), "tik", .4); return; }
      b.stand = "weg"; b.t1 = klok(); b.van1 = b.m.position.clone();
      b.naar1 = STAPEL.clone().add(V((Math.random() - .5) * 1.6, this.stapel.length * .035, (Math.random() - .5) * .5));
      this.stapel.push(b); this.uitgesteld++;
      kern.meet("spel", { wat: "uitgesteld", formule: u.id, getikt });
      klank(b.m.position, "ding", .5); puls(b.m.position, 1.2); bevestig();
      const ids = u.labels.flatMap(l => this.per[l] || []);
      if (ids.length) { const id = kies(ids); setTimeout(() => { if (this.fase === "uur") klinkt(id, hoofd().add(V(.9, .4, .6)), { soort: "echo", gain: .5, nat: .7, ref: 1.5, puls: .5 }); }, 900); }
    },
    // te laat: toegezegd. In de stem van een echte minister, vlak bij je mond; de brief blijft aan je hangen
    async toegezegd(b) {
      b.stand = "vast"; b.t1 = klok(); b.van1 = b.m.position.clone(); this.vast.push(b);
      kern.meet("spel", { wat: "toegezegd", n: this.vast.length });
      for (const c of controllers) tril(c, .9, 220);
      klank(hoofd(), "bonk", 1); puls(hoofd(), 1.6);
      const id = kies(groep("toezeg")); if (id) klinkt(id, hoofd().add(V(0, -.12, -.22)), { soort: "toezeg", gain: 1.25, nat: .12, ref: 1, puls: .6 });
      b.m.material.color.set(0xff9a7a);
    },
    tik(nu, dt) {
      figurenRust(nu); oor.tik(nu, dt);
      if (this.fase === "uur") {
        const f = Math.min(1, (nu - this.t0) / (this.opt?.duur || KLOKDUUR));
        wijzer.rotation.z = -RECES * f;
        // het tikken: elke seconde, het laatste stuk twee keer zo snel, en luider met elke toezegging
        const stap = f > .88 ? .5 : 1;
        if (nu - this.tik0 > stap) { this.tik0 = nu; klank(KLOK_POS, "tik", .35 + this.vast.length * .12); puls(KLOK_POS, .25); }
        const wachtend = this.brieven.filter(b => b.stand === "komt" || b.stand === "wacht").length;
        const tegelijk = this.kort ? 1 + Math.floor(f * 2.99) : nu - this.t0 < 18 ? 1 : nu - this.t0 < 50 ? 2 : 3;      // kort (30 s): dezelfde opbouw, sneller
        if (nu > this.volgende && wachtend < tegelijk && f < .94) { this.volgende = nu + (this.kort ? THREE.MathUtils.lerp(4.2, 2, f) : THREE.MathUtils.lerp(6.5, 2.8, f)); this.eis(); }
        if (f >= 1) this.reces();
      }
      const h = hoofd();
      for (const b of this.brieven) {
        const g = Math.min(1, (nu - b.t) / 2.4), e = g * g * (3 - 2 * g);
        if (b.stand === "komt") { b.m.position.lerpVectors(b.van, b.naar, e).add(V(0, Math.sin(g * Math.PI) * .9, 0)); if (g >= 1) b.stand = "wacht"; }
        if (b.stand === "wacht" || b.stand === "komt") {
          const rest = (b.eind - nu) / b.venster;          // hoe minder tijd, hoe roder en onrustiger
          if (b.stand === "wacht") b.m.position.copy(b.naar).add(V(Math.sin(nu * (3 + (1 - rest) * 14)) * .012 * (1 - rest), Math.sin(nu * 1.3 + b.t) * .02, 0));
          b.m.material.color.setRGB(1, .6 + .4 * Math.max(0, rest), .5 + .5 * Math.max(0, rest));
          if (rest < .35 && nu - (b.tikT || 0) > .2 + rest) { b.tikT = nu; klank(b.m.position, "tik", .3); puls(b.m.position, .3); }
          kijkNaar(b.m);
          if (this.fase === "uur" && nu > b.eind) this.toegezegd(b);
        }
        if (b.stand === "weg" || b.stand === "terug") {
          const k = Math.min(1, (nu - b.t1) / (b.stand === "terug" ? 3.2 : 1.9)), ek = b.stand === "terug" ? k * k * k : 1 - Math.pow(1 - k, 3);
          b.m.position.lerpVectors(b.van1, b.naar1, ek).add(V(0, Math.sin(k * Math.PI) * (b.stand === "terug" ? .4 : 1.4), 0));
          if (b.stand === "weg") b.m.scale.setScalar(1 + 1.2 * ek);       // ver weg, maar de stapel moet je zien groeien
          kijkNaar(b.m); if (Math.random() < .2) puls(b.m.position, .25);
        }
        if (b.stand === "vast") {
          const i = this.vast.indexOf(b), doel = h.clone().add(V((i % 2 ? 1 : -1) * (.2 + Math.floor(i / 2) * .12), -.55 - Math.floor(i / 2) * .06, -.28));
          b.m.position.lerp(doel, Math.min(1, dt * 3)); b.m.rotation.z = Math.sin(nu * 1.4 + i) * .15; b.m.material.opacity = .8;
        }
      }
    },
    // de hamer: reces. Wat nog openstaat, gaat ook de zomer in. Dan stilte, warm licht
    async reces() {
      if (this.fase !== "uur") return;
      this.fase = "reces"; const m = mijn(); wijzer.rotation.z = -RECES;
      for (const b of this.brieven.filter(b => b.stand === "komt" || b.stand === "wacht")) {
        b.stand = "weg"; b.t1 = klok(); b.van1 = b.m.position.clone(); b.naar1 = STAPEL.clone().add(V((Math.random() - .5) * 1.6, this.stapel.length * .035, 0)); this.stapel.push(b);
      }
      lessen.m.visible = false; await oor.stop();
      const vz = X.zetels.find(z => z.soort === "voorzitter" && Math.abs(z.pos.x) < .1)?.pos || V(0, 1.5, 2);
      kern.effect("hamer", vz, 1.2); puls(vz, 3);
      await wacht(900); if (m !== mijn()) return;
      stilte("spel"); stilte("echo"); kern.sfeer(null);
      const zomer = new THREE.Color(0xffd9a0);
      for (let k = 0; k <= 40; k++) { if (m !== mijn()) return; X.zaalKleuren().forEach((c, i) => c.copy(this.kleur[i]).lerp(zomer, k / 40 * .7)); for (const f of X.figuren) f.m.material.opacity = .45 * (1 - k / 40); await wacht(60); }
      const lucht = Z.ruis();          // de zomer: alleen lucht
      await wacht(3500); if (m !== mijn()) { lucht.s.stop(); return; }
      await X.VT?.()?.gedachte("d_zomer", () => m === mijn());
      lucht.g.gain.setTargetAtTime(0, kern.ac.currentTime, .8); setTimeout(() => { try { lucht.s.stop(); } catch {} }, 3000);
      if (m !== mijn()) return;
      return this.naDeZomer(m);
    },
    // na de zomer: de wijzer draait een rondje, en alles wat je uitstelde komt in één keer terug
    async naDeZomer(m) {
      this.fase = "terug";
      const t = klok();
      while (klok() - t < 3) { if (m !== mijn()) return; const f = (klok() - t) / 3; wijzer.rotation.z = -RECES - f * f * Math.PI * 2; if (Math.random() < .5) klank(KLOK_POS, "tik", .4); await wacht(60); }
      X.zaalKleuren().forEach((c, i) => c.copy(this.kleur[i]));
      for (const f of X.figuren) f.m.material.opacity = .9;
      const terug = [...this.stapel, ...this.vast];
      const h = hoofd();
      terug.forEach((b, i) => { b.stand = "terug"; b.t1 = klok() + i * .06; b.van1 = b.m.position.clone(); b.naar1 = h.clone().add(V((Math.random() - .5) * .5, (Math.random() - .5) * .3, -.2)); b.m.scale.setScalar(1); b.m.material.color.set(0xffffff); });
      const stemmen = schud(terug).slice(0, 12);
      stemmen.forEach((b, i) => setTimeout(() => { if (m === mijn()) klinkt(b.id, b.m.position.clone(), { soort: "spel", gain: 1.05, ref: 2, nat: .35 }); }, i * 140));
      for (const id of schud(groep("nood")).slice(0, 4)) klinkt(id, h.clone().add(V((Math.random() - .5) * 6, 1, -4)), { soort: "spel", gain: .9, nat: .5 });
      U.uBasis.value = .06;
      await wacht(3400); if (m !== mijn()) return;
      for (const c of controllers) tril(c, 1, 400);
      klank(h, "bonk", 1.4); puls(h, 4); kern.effect("hamer", h, .6);
      kern.meet("spel", { wat: "klok_einde", uitgesteld: this.uitgesteld, toegezegd: this.vast.length });
      await wacht(250); stilte(); this.opruimen(); X.verbergZaal(); U.uBasis.value = 0; klokG.visible = false;
      await wacht(2600); if (m !== mijn()) return;
      this.fase = "uit";
      X.einde(this);
    },
    opruimen() { for (const b of this.brieven || []) { scene.remove(b.m); b.m.material.map?.dispose(); b.m.material.dispose(); b.m.geometry.dispose(); } this.brieven = []; this.stapel = []; this.vast = []; },
    klik() { return false; },
    stop() {
      this.fase = null; oor.stop(); lessen.m.visible = false; klokG.visible = false; this.opruimen();
      if (this.kleur) X.zaalKleuren().forEach((c, i) => c.copy(this.kleur[i]));
    },
  };

  return {
    KL,
  };
}

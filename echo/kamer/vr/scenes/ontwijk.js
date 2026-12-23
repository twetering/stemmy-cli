// ONTWIJKEN (Neen, voorzitter): jij bent de minister. Echte vragen vliegen op je af; ontwijk met je lijf of met een formule.
import {
  THREE, klok, wacht, kies, schud, V, scene, camera, rig, U, puls, lijnMateriaal, lijnen, poly, schrijf, kijkNaar,
  laad, speel, stilte, klank, tril, plaats, kijkOmlaag, kanSpreken, voorJe, hoofd, controllers, zetPanner,
} from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";
import { oordeel, dekking } from "/kamer/vr/match.js";
import * as spoor from "/kamer/vr/spoor.js";
import { maakEcho } from "/kamer/vr/echo.js";
import { koorzin } from "/kamer/vr/regie.js";

export function maakOntwijk(X, kist) {
  const {
    geest, tribune, zacht, vlak, lessen, nieuw, groep, mijn, klinkt, micKort, oor, css, GOUD, bol, subTik, _p,
    minister, it, sub,
  } = kist;
  function figurenRust(nu) {
    for (const f of X.figuren) { f.m.position.y = .26 + Math.sin(nu * .7 + f.fase) * .035; f.m.position.x = Math.sin(nu * .43 + f.fase * 1.7) * .025; }
  }
  const knop = (tekst, x, y, w, h, actie, o = {}) => ({ tekst, x, y, w, h, grootte: o.grootte || 30, actie, ...o });

  // ══════════════════════════════════════════════════════════════════════════════════════════════════
  //  I · NEEN, VOORZITTER
  // ══════════════════════════════════════════════════════════════════════════════════════════════════
  const ZETTEN = [
    { id: "terug", zeg: "daar kom ik op terug", kort: "terugkomen", test: /\bterug\b/, uitleg: "de vraag komt terug, later en sneller" },
    { id: "vooruit", zeg: "ik ga niet vooruitlopen op…", kort: "niet vooruitlopen", test: /vooruit/, uitleg: "een muur, vijf tellen" },
    { id: "goed", zeg: "dat is een goede vraag", kort: "goede vraag", test: /(goede|goeie|terechte|belangrijke|interessante|mooie) vraag/, uitleg: "de vraag smelt" },
    { id: "al", zeg: "zoals ik al zei", kort: "zoals ik al zei", test: /zoals ik|al gezegd|al beantwoord|heb ik al|al aangegeven/, uitleg: "terug naar wie hem stelde" },
    { id: "nietover", zeg: "daar ga ik niet over", kort: "niet over", test: /niet over|niet aan mij|aan de kamer/, uitleg: "door naar een collega" },
  ];
  // Kleur bekennen (idee van Thomas, nu altijd zo): elke vraag heeft de neonkleur van de formule die hem ontwijkt.
  // Dezelfde dooddoener steeds herhalen werkt dan niet: je moet kijken en de passende zin kiezen. 'Niet vooruitlopen' (wit) past op alles.
  const KLEUR = { terug: 0x1fd8ff, vooruit: 0xf4f6ff, goed: 0x3dff7a, al: 0xff8a1c, nietover: 0xff2fd6 };
  const KABINET = V(3.6, 1.3, 1.0);
  (function bouwTribune() {
    const s = [];
    for (let r = 0; r < 3; r++) {
      const y = 3.35 + r * .42, z = 3.75 + r * .38;
      poly([[-6.2, y - .32, z + .2], [6.2, y - .32, z + .2]], s);
      for (let i = 0; i < 26; i++) {
        const x = -5.6 + i * .45 + (r % 2) * .2, gg = geest(0xffd7a3, .8, 0);
        gg.g.position.set(x, y - .55, z); gg.g.rotation.y = Math.PI; gg.g.visible = true; tribune.g.add(gg.g); tribune.mensen.push({ ...gg, fase: Math.random() * 7 });
      }
    }
    poly([[-6.4, 3.0, 3.6], [6.4, 3.0, 3.6]], s);
    tribune.g.add(lijnen(s, lijnMateriaal(0xd8c8a8, .6)));
    const N = 240, pos = new Float32Array(N * 3).fill(-999);
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    tribune.mist = new THREE.Points(g, new THREE.PointsMaterial({ map: zacht, size: .55, color: 0xcfc2a8, transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending }));
    tribune.mist.frustumCulled = false; tribune.g.add(tribune.mist); tribune.g.visible = false; scene.add(tribune.g);
  })();
  function mistErbij(pos) {
    const a = tribune.mist.geometry.attributes.position, i = tribune.n % 240; tribune.n++;
    const p = pos.clone(); p.x = THREE.MathUtils.clamp(p.x, -6, 6); p.y = THREE.MathUtils.clamp(p.y, 2.9, 5); p.z = THREE.MathUtils.clamp(p.z, 3.4, 5);
    a.setXYZ(i, p.x + (Math.random() - .5) * .5, p.y + Math.random() * .4, p.z + (Math.random() - .5) * .4); a.needsUpdate = true;
  }
  // het kaartje aan de interruptiemicrofoon: geen kader, alleen de woorden, warm wit
  const vraagKaart = vlak(1.6, .46, 1024); vraagKaart.renderOrder = 7; scene.add(vraagKaart);
  const BEGINNEN = ["Is de minister bereid om…", "Kan de minister toezeggen dat…", "Hoe kan het dat…", "Waarom weigert de minister…",
    "Erkent de minister dat…", "Ja of nee: gaat de minister…", "Hoe lang moeten mensen nog wachten op…", "Wanneer gaat de minister…"];
  const collega = Array.from({ length: 4 }, () => geest(0xc9d4e0, 1, 0)); lessen.rand = false;
  const muur = vlak(1.8, 1.25, 1024); muur.renderOrder = 6; scene.add(muur);
  (function tekenMuur() {        // een wand van licht, zonder woorden: je zei het al
    const { c, ctx, tex } = muur.userData; ctx.clearRect(0, 0, c.width, c.height);
    // wit getekend, gekleurd met material.color: goud, of in de kleurenvariant de kleur van de formule
    const g = ctx.createLinearGradient(0, 0, 0, c.height); g.addColorStop(0, "rgba(255,255,255,.02)"); g.addColorStop(.5, "rgba(255,255,255,.14)"); g.addColorStop(1, "rgba(255,255,255,.02)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = 2;
    for (let x = 12; x < c.width; x += 22 + Math.random() * 10) { ctx.globalAlpha = .3 + Math.random() * .7; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + (Math.random() - .5) * 6, c.height); ctx.stroke(); }
    ctx.globalAlpha = 1; tex.needsUpdate = true;
  })();

  const E = maakEcho(X), V3 = () => kern.V3 && X.carriere();
  const O = {
    fase: null, proj: [], wacht: [], t0: 0, volgende: 0, geraakt: 0, ontweken: [], zetten: {}, laatsteZet: [], zetels: 76,
    lopen: true, vliegen: false, stralen: true,
    mijnV: [], mijnT: 0,
    // opt.fase: 'andersom' (meteen jij als Kamerlid die vragen afvuurt) | 'vragen' (alleen de vragenregen, dan klaar) · opt.duur (s)
    async begin(opt = {}) {
      const m = nieuw(); this.opt = opt;
      X.toonZaal(); plaats(V(0, 0, 0), X.C); kijkOmlaag(-.15); U.uBasis.value = .03;
      X.figurenReset(true); tribune.g.visible = false; for (const t of tribune.mensen) t.m.material.opacity = 0;
      tribune.mist.geometry.attributes.position.array.fill(-999); tribune.mist.geometry.attributes.position.needsUpdate = true; tribune.n = 0;
      for (const [i, c] of collega.entries()) { c.g.position.set(2.6 + i * 1.3, .95, 1.0); c.g.lookAt(0, .95, -3); c.g.visible = true; c.m.material.opacity = .18; }
      Object.assign(this, { fase: "intro", proj: [], wacht: [], geraakt: 0, ontweken: [], zetten: {}, laatsteZet: [], schoten: 0, doel: null, kleur: true });
      this.zetMuur(null);
      this.mijnV = V3() && opt.val ? schud(spoor.vragen()).slice(0, 4) : []; this.mijnT = 13;       // wat jij als Kamerlid vroeg, vraag je nu aan jezelf
      this.vragen = schud(groep("vraag")); this.vi = 0;
      for (const id of this.vragen.slice(0, 6)) laad(id).catch(() => {});
      for (const z of ZETTEN) for (const id of groep(z.id).slice(0, 3)) laad(id).catch(() => {});
      if (opt.fase === "andersom") { await wacht(900); if (m !== mijn()) return; this.fase = "vragen"; return this.naarAndersom(); }
      this.lessenaar();
      const vz = X.pakket().vz?.woord;
      await wacht(1400); if (m !== mijn()) return;
      if (vz?.length) { const id = kies(vz), z = X.zetels.find(z => z.soort === "voorzitter" && Math.abs(z.pos.x) < .1); const r = await klinkt(id, z.pos); if (r) await wacht(r.buf.duration * 1000); }
      if (m !== mijn()) return;
      if (!kanSpreken()) await micKort();
      if (m !== mijn()) return;
      if (kanSpreken()) await oor.start(null, .26);
      await wacht(1200); if (m !== mijn()) return;
      this.fase = "vragen"; this.t0 = klok(); this.volgende = klok() + .5; this.salvo = klok() + 42;
    },
    lessenaar() {
      lessen.m.position.set(-.07, 1.12, -.45); lessen.m.rotation.set(-1.22, 0, 0); lessen.m.visible = true;
      lessen.zet([], ZETTEN.map((z, i) => knop(z.zeg, 30 + (i % 2) * 492, 40 + Math.floor(i / 2) * 205, i === 4 ? 964 : 472, 170, () => this.zet(z.id, true),
        { grootte: 40, neon: css(KLEUR[z.id], 1) })));
    },
    nieuweKleur(niet) { return kies(ZETTEN.map(z => z.id).filter(id => id !== niet)); },
    kleurVraag(p, k) {
      p.kleur = k; const h = k ? KLEUR[k] : p.terugKwam ? 0xff9a6b : 0xffd27a;
      p.b.material.color.set(h); p.t.material.color.set(h); p.fig.m.material.color.set(k ? h : 0xffe0a0);
    },
    // houdt de wand deze vraag tegen? (kleurenvariant: alleen als de kleuren kloppen)
    muurHoudt(p) { return !this.kleur || !this.muurKleur || p.kleur === this.muurKleur; },
    zetMuur(k) { this.muurKleur = this.kleur ? k : null; muur.material.color.set(this.muurKleur ? KLEUR[this.muurKleur] : GOUD); },
    // ── een vraag lanceren vanaf een zetel ──
    async lanceer(id = null, terug = null, fig = null, sneller = 1) {
      if (this.fase !== "vragen") return;
      id ||= this.vragen[this.vi++ % this.vragen.length];
      const f = terug?.fig || fig || kies(X.figuren.filter(f => f.z.pos.z < -1.5 && !this.proj.some(p => p.fig === f)));
      const van = f.z.pos.clone().add(V(0, .25, 0)), m = mijn();
      const buf = id.buf || await laad(id).catch(() => null); if (!buf || m !== mijn() || this.fase !== "vragen") return;
      f.m.material.opacity = .85; f.m.material.color.set(0xffe0a0);
      const tempo = THREE.MathUtils.lerp(1, .62, Math.min(1, (klok() - this.t0) / 75)) * (terug ? .6 : 1) * sneller;
      const duur = THREE.MathUtils.clamp(buf.duration + .5, 2.3, 5.5) * tempo;
      const naar = hoofd().add(V((Math.random() - .5) * .12, -.04, 0));
      const midden = van.clone().lerp(naar, .5).add(V(0, 1.1 + Math.random() * .6, 0));
      const voorbij = naar.clone().add(naar.clone().sub(midden).setY(0).normalize().multiplyScalar(5)).setY(3.9 + Math.random() * .6);
      const v = speel(buf, van, { soort: "vraag", gain: 1.25, ref: 2.2, nat: .3, snelheid: terug ? 1.12 : 1 });
      const b = bol(terug ? 0xff9a6b : 0xffd27a, .11), t = bol(terug ? 0xff9a6b : 0xffd27a, .32); t.material.opacity = .22;      // geen tekst: een kern en een gloed
      const p = { id, fig: f, van, naar, midden, voorbij, duur, t0: klok(), b, t, v, stand: "vliegt", f: 0, pos: van.clone(), puls0: 0, terugKwam: !!terug };
      if (this.kleur) this.kleurVraag(p, this.nieuweKleur(terug ? "terug" : null));        // wat terugkomt, vraagt een ander antwoord
      this.proj.push(p);
      return p;
    },
    bezier(p, f) { const a = 1 - f; return V().addScaledVector(p.van, a * a).addScaledVector(p.midden, 2 * a * f).addScaledVector(p.naar, f * f); },
    weg(p) { scene.remove(p.b); scene.remove(p.t); p.b.material.dispose(); p.t.material.dispose(); p.stand = "weg"; p.fig.m.material.color.set(0xc9d4e0); p.fig.m.material.opacity = .2; },
    ontwijk(p, waar) { this.ontweken.push(p.id); mistErbij(waar || p.voorbij); kern.effect("suis", waar || p.voorbij || hoofd(), .7); kern.meet("spel", { wat: "ontweken" }); },
    // ── een formule: gezegd (stem) of gekozen (blad, toets) ──
    zet(zid, gekozen = false) {
      if (this.fase !== "vragen") return false;
      const nu = klok(); if (nu - (this.zet0 || 0) < .9) return false; this.zet0 = nu;
      const z = ZETTEN.find(x => x.id === zid), alle = this.proj.filter(p => p.stand === "vliegt").sort((a, b) => (1 - a.f) - (1 - b.f));
      const doelen = this.kleur && zid !== "vooruit" ? alle.filter(p => p.kleur === zid) : alle;
      // kleurenvariant: geen vraag in deze kleur? Dan klopt je antwoord nergens op, en de dichtstbijzijnde vraag versnelt
      if (this.kleur && zid !== "vooruit" && !doelen.length && alle.length) {
        alle[0].duur *= .8; klank(hoofd(), "fout"); puls(alle[0].pos, 1); tril(null, .3, 40);
        kern.meet("spel", { wat: "kleur_mis" }); this.laatsteZet.push(zid); return true;
      }
      this.zetten[zid] = (this.zetten[zid] || 0) + 1; this.laatsteZet.push(zid);
      // de echo: een echte bewindspersoon zegt het je na (of, als je het koos, zegt het door jouw mond)
      const ids = groep(zid);
      if (ids.length) {          // je bent de minister: zijn stem komt uit jouw borst, droog en dichtbij
        const id = kies(ids);
        stilte("ik"); klinkt(id, hoofd().add(V(0, -.18, -.12)), { soort: "ik", gain: oor.aan && !gekozen ? 1.05 : 1.5, nat: .12, ref: 1, puls: .6 });
      }
      // drie keer dezelfde formule achter elkaar: de Kamer prikt erdoorheen
      const drie = this.laatsteZet.slice(-3);
      if (drie.length === 3 && drie.every(x => x === zid)) {
        for (const p of doelen) { p.duur *= .55; }
        klank(hoofd(), "fout"); return true;
      }
      if (zid === "vooruit") {
        this.zetMuur("vooruit");
        muur.position.copy(voorJe(1.15, -.05)); kijkNaar(muur); muur.material.opacity = .9; this.muurTot = nu + 5; klank(muur.position, "bonk", .8); puls(muur.position, 2);
        return true;
      }
      const p = doelen[0]; if (!p) return true;
      p.zet = zid; p.t1 = nu; p.van1 = p.pos.clone();
      if (zid === "terug") { p.stand = "terug"; try { p.v.bron.stop(); } catch {} this.wacht.push({ t: nu + 14 + Math.random() * 6, id: p.id, fig: p.fig }); }
      if (zid === "goed") { p.stand = "smelt"; try { p.v.g.gain.setTargetAtTime(0, kern.ac.currentTime, .8); } catch {} }
      if (zid === "al") { p.stand = "kaats"; try { p.v.bron.stop(); } catch {} }
      if (zid === "nietover") { p.stand = "door"; p.naar1 = kies(collega).g.position.clone().add(V(0, .4, 0)); }
      tril(null, .5, 60); klank(p.pos, "tik", 1.2);
      return true;
    },
    tik(nu, dt) {
      figurenRust(nu); subTik(dt); oor.tik(nu, dt);
      for (const t of tribune.mensen) t.m.position.y = .26 + Math.sin(nu * .6 + t.fase) * .03;
      if (muur.material.opacity && nu > (this.muurTot || 0)) muur.material.opacity = Math.max(0, muur.material.opacity - dt * 2);
      if (this.fase === "vragen") return this.vragenTik(nu, dt);
      if (this.fase === "andersom") return this.andersomTik(nu, dt);
    },
    vragenTik(nu, dt) {
      // binnen een meter van de katheder blijven (je mag stappen en duiken, niet weglopen)
      camera.getWorldPosition(_p); const d = Math.hypot(_p.x, _p.z);
      if (d > .95) { rig.position.x -= _p.x * (d - .95) / d; rig.position.z -= _p.z * (d - .95) / d; }
      // stem: welke formule zei je?
      if (oor.aan) {
        const w = oor.nieuw().join(" ");
        let gezet = false;
        if (w) for (const z of ZETTEN) if (z.test.test(w)) { if (this.zet(z.id)) { oor.verbruik(); gezet = true; kern.oorSignaal("herkend", { waar: "ontwijken", verwacht: z.zeg, gehoord: w, klank: false }); } break; }
        // je zei iets, maar geen van de formules: het ringetje schudt (de wand van licht blijft: praten ís ontwijken)
        if (!gezet && w.split(" ").length >= 2 && nu - oor.veranderd > 1.3 && kern.micNiveau() < .2) {
          kern.oorSignaal("mis", { waar: "ontwijken", verwacht: ZETTEN.map(z => z.kort).join(" / "), gehoord: w, klank: false }); oor.verbruik();
        }
        // een wand van licht, maar alleen als je op weg bent naar een ontwijkzin (lage drempel: 30% van de kernwoorden,
        // 'daar…' of 'goede…' is al genoeg). Willekeurige woorden houden niets tegen.
        const n = kern.micNiveau(), scores = w ? ZETTEN.map(z => dekking(z.zeg, w).score) : [0], op = Math.max(...scores);
        if (op >= .3 && (n > .2 || nu - oor.veranderd < 1)) { this.praat = (this.praat || 0) + dt; this.praatT = nu; } else if (nu - (this.praatT || 0) > .5) this.praat = 0;
        if (this.praat > .15) {
          if (nu > (this.muurTot || 0) - .9 || this.muurKleur !== "vooruit") this.zetMuur(ZETTEN[scores.indexOf(op)]?.id);   // de wand kleurt naar de zin die je inzet
          if (muur.material.opacity < .2) { muur.position.copy(voorJe(1.15, -.05)); kijkNaar(muur); klank(muur.position, "bonk", .35); }
          muur.material.opacity = Math.min(.95, .35 + n * .8); this.muurTot = Math.max(this.muurTot || 0, nu + .8);
        }
      }
      // eerst één vraag (ontwijken met je lijf gaat nog), dan twee, drie; dan salvo's van vier tegelijk: zonder woorden red je het niet
      const verstreken = nu - this.t0;
      const tegelijk = this.opt?.val ? (verstreken < 10 ? 1 : verstreken < 25 ? 2 : verstreken < 45 ? 3 : 5) : verstreken < 20 ? 1 : verstreken < 38 ? 2 : 3;
      const D = this.opt?.duur || 100, kort = !!this.opt?.duur;
      if (nu > this.volgende && (!kort || verstreken < D - 4) && this.proj.filter(p => p.stand !== "weg").length < tegelijk) {
        this.volgende = nu + THREE.MathUtils.lerp(5, 2.2, Math.min(1, verstreken / 60)); this.lanceer();
      }
      // jij, vanaf de plek waar je toen stond: vooraan in de zaal, recht tegenover jezelf
      if (this.mijnV.length && verstreken > this.mijnT && verstreken < D - 6) {
        this.mijnT = verstreken + 13;
        const voor = X.figuren.filter(f => f.z.pos.z < -2.5).sort((a, b) => Math.hypot(a.z.pos.x, a.z.pos.z + 3) - Math.hypot(b.z.pos.x, b.z.pos.z + 3))[Math.floor(Math.random() * 3)];
        kern.meet("spel", { wat: "eigen_vraag" }); this.lanceer(this.mijnV.shift(), null, voor);
      }
      if (nu > this.salvo && verstreken < D - 5) {
        this.salvo = nu + (this.opt?.val ? Math.max(4, 11 - verstreken / 8) : 11);
        const vrij = schud(X.figuren.filter(f => f.z.pos.z < -1.5 && !this.proj.some(p => p.fig === f)));
        const links = vrij.filter(f => f.z.pos.x < -1), rechts = vrij.filter(f => f.z.pos.x > 1), midden = vrij.filter(f => Math.abs(f.z.pos.x) <= 1);
        [links[0], midden[0], rechts[0], links[1] || rechts[1]].filter(Boolean).forEach((f, i) => setTimeout(() => this.lanceer(null, null, f, .95), i * 140));
      }
      for (const w of this.wacht.filter(w => nu > w.t)) { this.wacht.splice(this.wacht.indexOf(w), 1); this.lanceer(w.id, w); }
      const h = hoofd();
      for (const p of this.proj) {
        if (p.stand === "weg") continue;
        const f = (nu - p.t0) / p.duur;
        if (p.stand === "vliegt") {
          p.f = f;
          if (f <= 1) p.pos.copy(this.bezier(p, f));
          else p.pos.lerpVectors(p.naar, p.voorbij, Math.min(1, (f - 1) * p.duur / 1.3));
          if (nu - p.puls0 > .28) { p.puls0 = nu; puls(p.pos, .35); }
          // de muur
          if (muur.material.opacity > .3 && p.pos.distanceTo(muur.position) < .75 && this.muurHoudt(p)) { p.stand = "valt"; p.t1 = nu; p.van1 = p.pos.clone(); klank(p.pos, "tik", 1.4); puls(p.pos, 1.4); this.ontwijk(p, V(p.pos.x, 3, 3.6)); try { p.v.bron.stop(); } catch {} }
          else if (f > .8 && f < 1.15 && p.pos.distanceTo(h) < .3) this.raak(p);
          else if (f > 1 && (f - 1) * p.duur > 1.3) { this.ontwijk(p); puls(p.voorbij, .8); this.weg(p); }
        } else {
          const g = Math.min(1, (nu - p.t1) / (p.stand === "smelt" ? 2.4 : p.stand === "valt" ? 1.2 : .8));
          if (p.stand === "terug") p.pos.lerpVectors(p.van1, p.van, g * g);
          if (p.stand === "kaats") { p.pos.lerpVectors(p.van1, p.van, g); if (g >= 1) { p.fig.m.material.color.set(0xff6b5b); puls(p.van, 1.5); } }
          if (p.stand === "door") p.pos.lerpVectors(p.van1, p.naar1, g);
          if (p.stand === "valt") p.pos.copy(p.van1).add(V(0, -2.2 * g * g, 0));
          if (p.stand === "smelt") { p.pos.copy(p.van1).add(V(0, .3 * g, 0)); p.b.material.opacity = 1 - g; p.t.material.opacity = .22 * (1 - g); if (Math.random() < .3) puls(p.pos, .2); }
          if (g >= 1) { if (p.stand !== "terug" && p.stand !== "valt") this.ontwijk(p, p.stand === "door" ? V(p.naar1.x, 3.6, 3.8) : null); if (p.stand === "door") puls(p.naar1, 1.6); this.weg(p); }
        }
        if (p.stand !== "weg") { p.b.position.copy(p.pos); p.t.position.copy(p.pos); if (p.v?.p) zetPanner(p.v.p, p.pos); }
      }
      this.proj = this.proj.filter(p => p.stand !== "weg");
      if (nu - this.t0 > D && !this.proj.length) {
        if (this.opt?.val) return this.val();
        if (this.opt?.fase === "vragen") { this.fase = "klaar"; lessen.m.visible = false; muur.material.opacity = 0; return X.einde(this); }
        this.naarAndersom();
      }
    },
    raak(p) {
      this.geraakt++; kern.meet("spel", { wat: "geraakt" });
      try { p.v.bron.stop(); } catch {}
      klank(hoofd(), "bonk", 1.2); klank(hoofd(), "fout", .7); tril(null, 1, 160); puls(hoofd(), 3);
      // je hebt geantwoord: de fotografen. En je staat een beetje meer in het licht, elke keer
      const h = hoofd();
      for (let k = 0; k < 7 + Math.floor(Math.random() * 6); k++) setTimeout(() => { if (this.fase === "vragen") { const q = h.clone().add(V((Math.random() - .5) * 5, -.6 + Math.random(), -2.5 - Math.random() * 2)); klank(q, "knop", .9); puls(q, .5); } }, 180 + k * (60 + Math.random() * 90));
      U.uBasis.value = Math.min(.15, U.uBasis.value + .018);
      this.weg(p);
    },
    // ── andersom: jij aan de interruptiemicrofoon, de minister achter de katheder ──
    //    op je kaartje staat een echte Kamervraag om voor te lezen, of een begin om zelf af te maken;
    //    als je uitgesproken bent, vliegt je vraag (in jouw stem) naar de minister. Hij duikt weg en antwoordt.
    async naarAndersom() {
      if (this.fase !== "vragen") return;
      this.fase = "wissel"; const m = mijn();
      lessen.m.visible = false; muur.material.opacity = 0;
      U.uBasis.value = .03; puls(hoofd(), 3);
      await wacht(1600); if (m !== mijn()) return;
      plaats(V(0, 0, -2.75), V(0, 1.3, 0)); kijkOmlaag(-.3);
      // op de lessenaar, tussen jou en de minister. Vanaf je hoofd gemeten: in de bril sta je zelden recht in je speelruimte
      const h = hoofd(), ri = V(0 - h.x, 0, .1 - h.z).normalize();
      vraagKaart.position.copy(h).addScaledVector(ri, .48).setY(1.08);
      vraagKaart.rotation.set(-1.05, Math.atan2(-ri.x, -ri.z), 0, "YXZ"); vraagKaart.scale.setScalar(.3);
      minister.g.position.set(0, .72, .1); minister.g.lookAt(0, .72, -3); minister.g.visible = true; minister.m.material.opacity = .9;
      this.doel = V(0, 1.15, .1); this.dx = 0; this.dy = 0; this.schoten = 0; this.vlucht = null; this.schot = null;
      const kort = groep("vraag").filter(id => (it(id).zin || "").split(" ").length <= 16);
      this.kaartjes = schud(kort); this.ki = 0;
      if (!kanSpreken()) await micKort();
      if (kanSpreken() && !oor.aan) await oor.start(null, .26);
      oor.opZin = sec => this.vuur(null, sec);
      this.fase = "andersom"; this.t2 = klok();
      await wacht(400); this.volgendeKaart();
    },
    volgendeKaart() {
      if (this.fase !== "andersom") return;
      const eigen = this.schoten % 2 === 1 || !this.kaartjes.length;       // om en om: voorlezen, en zelf afmaken
      const id = eigen ? null : this.kaartjes[this.ki++ % this.kaartjes.length];
      this.kaartje = { id, tekst: eigen ? kies(BEGINNEN) : it(id).zin };
      schrijf(vraagKaart, [{ tekst: this.kaartje.tekst, grootte: this.kaartje.tekst.length > 70 ? 44 : 52, gewicht: 300, kleur: "#f1e3c2", marge: 1.25, max: 4 }]);
      vraagKaart.userData.doel = .95;
      oor.verbruik?.();
    },
    vuur(ray, sec = 0) {
      if (this.fase !== "andersom" || this.schot) return;
      const van = ray ? ray.origin.clone() : hoofd().add(V(.15, -.2, 0));
      const b = bol(0xf1e3c2, .1), t = bol(0xf1e3c2, .3); t.material.opacity = .2;
      if (sec > 0 && oor.aan) {             // voorgelezen of zelf afgemaakt: hoorden we (ongeveer) het kaartje?
        const g = oor.nieuw(), o = oordeel(this.kaartje?.id ? this.kaartje.tekst : "", g, { drempel: .3 });
        kern.oorSignaal(!this.kaartje?.id ? (g.length ? "herkend" : "mis") : o.goed ? "herkend" : "mis", { waar: "andersom", verwacht: this.kaartje?.tekst, gehoord: g.join(" "), score: this.kaartje?.id ? o.score : null, klank: false });
      }
      this.schot = { van, b, t, t0: klok(), duur: 1.6, naar: minister.g.position.clone().add(V(0, .45 * 1.7, 0)), n: ++this.schoten }; kern.meet("spel", { wat: "schot", stem: sec > 0 && oor.aan });
      vraagKaart.userData.doel = 0;
      // de vraag vliegt in jouw stem; zonder microfoon in die van het Kamerlid dat hem echt stelde
      const eigen = oor.aan && kern.staart(THREE.MathUtils.clamp(sec + .5, 1, 7));
      if (eigen) this.schot.v = speel(eigen, van, { soort: "schot", gain: 1, nat: .5, ref: 1.5 });
      else if (this.kaartje?.id) klinkt(this.kaartje.id, van, { soort: "schot", gain: 1.1 }).then(r => { if (r && this.schot) this.schot.v = r.v; });
      if (eigen && V3()) spoor.onthoud("vraag", { eigen, tekst: this.kaartje?.tekst || "", scene: "vragen" });
      this.schot.duur = eigen ? Math.max(1.4, eigen.duration * .8) : 2.2;
      klank(van, "tik", 1.2); tril(null, .5, 40);
      const moe = this.schoten >= 7;
      if (!moe) {           // de minister ziet hem aankomen, duikt weg, en antwoordt met een formule
        const kant = Math.random() < .5 ? -1 : 1;
        this.vlucht = { t0: klok() + this.schot.duur * .7, van: V(this.dx, this.dy, 0), naar: V(kant * (.7 + Math.random() * .5) * (this.schoten > 4 ? .6 : 1), Math.random() < .3 ? -.45 : 0, 0) };
        const g = kies(["terug", "vooruit", "goed", "al", "nietover", "uitstel"]), id = kies(groep(g));
        if (id) setTimeout(() => { if (this.fase === "andersom") { stilte("min"); klinkt(id, minister.g.position.clone().add(V(0, 1.2, 0)), { soort: "min", gain: 1.5, nat: .2 }); } }, this.schot.duur * 1000 + 250);
      }
    },
    andersomTik(nu, dt) {
      const k = vraagKaart.material; k.opacity += ((vraagKaart.userData.doel || 0) - k.opacity) * Math.min(1, dt * 2.5);
      if (this.vlucht && nu > this.vlucht.t0) {
        const g = Math.min(1, (nu - this.vlucht.t0) / .28); this.dx = THREE.MathUtils.lerp(this.vlucht.van.x, this.vlucht.naar.x, g); this.dy = THREE.MathUtils.lerp(this.vlucht.van.y, this.vlucht.naar.y, g);
        if (g >= 1) this.vlucht = null;
      }
      minister.g.position.set(this.dx, .72 + this.dy, .1 + Math.sin(nu * 1.3) * .02);
      if (this.schot) {
        const s = this.schot, f = Math.min(1, (nu - s.t0) / s.duur), e = f * f * (3 - 2 * f);
        s.b.position.lerpVectors(s.van, s.naar, e); s.t.position.copy(s.b.position); if (s.v?.p) zetPanner(s.v.p, s.b.position);
        if (Math.random() < .3) puls(s.b.position, .3);
        if (f >= 1) {
          scene.remove(s.b); scene.remove(s.t); s.b.material.dispose(); s.t.material.dispose(); this.schot = null; puls(s.naar, 1.2);
          if (s.n >= (this.opt?.schoten || 7)) return this.eigenAntwoorden();
          klank(s.naar, "mis", .8);
          setTimeout(() => this.volgendeKaart(), 2600);
        }
      }
      if (nu - this.t2 > (this.opt?.andersomDuur || 120) && !this.schot) this.eigenAntwoorden();
    },
    // de val (Algemene Politieke Beschouwingen): alle vragen tegelijk, de hamer, en de zaal valt om. Daarna: stil
    // versie 3: eerst weet niemand meer waar het over gaat. Dan alles tegelijk, met jouw eigen vragen ertussen; daaruit komt jouw zin,
    // die wegslijt tot één toon. De hamer. En dan vallen ze om zonder dat je iets hoort
    async val3() {
      this.fase = "val"; const m = mijn(), geldig = () => m === mijn(); lessen.m.visible = false; muur.material.opacity = 0; await oor.stop();
      kern.sfeer(null); stilte(); await spoor.zorg(X.pakket()); const G = await spoor.slijtage(); await wacht(900); if (!geldig()) return;
      await koorzin(X, "kwijt", geldig, { pos: V(-3.5, 1.6, -5.5), nat: .3 }); await wacht(500); if (!geldig()) return;
      const eigen = spoor.vragen().map(x => x.buf), ids = schud(groep("vraag")).slice(0, 13), vol = [...ids];
      eigen.forEach((b, i) => vol.splice(3 + i * 3, 0, b)); eigen.slice(0, 3).forEach(b => vol.push(b));
      vol.forEach((x, i) => setTimeout(() => {
        if (!geldig()) return; const f = kies(X.figuren), pos = f.z.pos.clone().add(V(0, .6, 0)); f.m.material.opacity = .95;
        if (typeof x === "string") klinkt(x, pos, { gain: .7 + i * .025, nat: .45, puls: 1.6 }); else { speel(x, pos, { soort: "spel", gain: 1, nat: .35, ref: 2.2 }); puls(pos, 1.8); }
      }, i * 170));
      for (const c of controllers) tril(c, .6, 3200);
      await wacht(vol.length * 170 + 500); if (!geldig()) return;
      const demp = (g, tc) => { for (const v of kern.actief) if (v.soort === "spel") v.g.gain.setTargetAtTime(v.basis * g, kern.ac.currentTime, tc); };
      if (G) {
        demp(.35, .6); for (const [i, f] of E.kies(12).entries()) speel(G[2 + i % 3], f.z.pos, { soort: "koor", gain: .5, nat: .4, ref: 2.4, over: i * .12 });
        await wacht(Math.min(G[0].duration, 4) * 700 + 700); if (!geldig()) return;
        demp(0, .5); E.toon(G, 1); await wacht(Math.min(G[5].duration, 5) * 1000 * .75); if (!geldig()) return;
      }
      const vz = X.zetels.find(z => z.soort === "voorzitter" && Math.abs(z.pos.x) < .1)?.pos || V(0, 1.5, 2);
      kern.effect("hamer", vz, 1.5); puls(vz, 4); await wacht(260); if (!geldig()) return;
      stilte(); await wacht(900); if (!geldig()) return;
      const niets = E.niets(4.6, geldig);                          // ook de ruis gaat uit: hier is niets meer
      const rij = [...X.figuren].sort((a, b) => a.z.pos.z - b.z.pos.z);
      for (let k = 0; k <= 60; k++) {
        if (!geldig()) return;
        rij.forEach((f, i) => { const g = THREE.MathUtils.clamp(k / 60 * 1.6 - i / rij.length * .6, 0, 1); f.g.rotation.x = -g * g * 1.4; f.m.material.opacity = .5 * (1 - g); });
        U.uBasis.value = .03 * (1 - k / 60); await wacht(60);
      }
      await niets; if (!geldig()) return;
      this.fase = "klaar"; X.figurenReset(false); kern.meet("spel", { wat: "val" }); X.einde(this);
    },
    async val() {
      if (this.fase === "val") return;
      if (V3()) return this.val3();
      this.fase = "val"; const m = mijn(); lessen.m.visible = false; muur.material.opacity = 0; await oor.stop();
      const ids = schud(groep("vraag")).slice(0, 16), h = hoofd();
      ids.forEach((id, i) => setTimeout(() => { if (m !== mijn()) return; const f = kies(X.figuren); f.m.material.opacity = .95; klinkt(id, f.z.pos.clone().add(V(0, .6, 0)), { gain: .75 + i * .03, nat: .45, puls: 1.6 }); }, i * 170));
      for (const c of controllers) tril(c, .6, 2600);
      await wacht(3600); if (m !== mijn()) return;
      stilte();
      const vz = X.zetels.find(z => z.soort === "voorzitter" && Math.abs(z.pos.x) < .1)?.pos || V(0, 1.5, 2);
      kern.effect("hamer", vz, 1.3); puls(vz, 4); klank(h, "bonk", 1.3);
      await wacht(700); if (m !== mijn()) return;
      // van achter naar voren klappen de geesten om
      const rij = [...X.figuren].sort((a, b) => a.z.pos.z - b.z.pos.z), kleur = X.zaalKleuren().map(c => c.clone());
      for (let k = 0; k <= 50; k++) {
        if (m !== mijn()) return;
        rij.forEach((f, i) => { const g = THREE.MathUtils.clamp(k / 50 * 1.6 - i / rij.length * .6, 0, 1); f.g.rotation.x = -g * g * 1.4; f.m.material.opacity = .5 * (1 - g); });
        if (k % 4 === 0) klank(kies(rij).z.pos, "bonk", .15 + Math.random() * .2);
        X.zaalKleuren().forEach((c, i) => c.copy(kleur[i]).multiplyScalar(1 - k / 60));
        U.uBasis.value = .03 * (1 - k / 50);
        await wacht(50);
      }
      await wacht(1500); if (m !== mijn()) return;
      X.zaalKleuren().forEach((c, i) => c.copy(kleur[i]));
      this.fase = "klaar"; X.verbergZaal(); X.figurenReset(false);
      kern.meet("spel", { wat: "val" });
      X.einde(this);
    },
    async eigenAntwoorden() {
      if (this.fase !== "andersom") return;
      this.fase = "eigen"; const m = mijn(); oor.opZin = null; vraagKaart.userData.doel = 0; vraagKaart.material.opacity = 0;
      klank(minister.g.position, "bonk", 1); puls(minister.g.position, 2.5);
      minister.m.material.opacity = .25;     // je raakt hem, maar er is niets om te raken
      stilte("min"); await oor.stop();
      const ids = groep("eigen"), vz = X.zetels.find(z => z.soort === "voorzitter" && Math.abs(z.pos.x) < .1).pos;
      if (ids.length) { const id = kies(ids); const r = await klinkt(id, vz, { gain: 1.4 }); if (r) await wacht(r.buf.duration * 1000 + 600); }
      await wacht(1800); if (m !== mijn()) return;
      minister.g.visible = false;
      X.einde(this);
    },
    klik(ray, c) {
      if (this.fase === "andersom") { this.vuur(ray.ray || ray, 3); return true; }
      return false;
    },
    toets(k) { const i = "12345".indexOf(k); if (i >= 0) this.zet(ZETTEN[i].id, true); },

    stop() {
      for (const p of this.proj) this.weg(p); this.proj = []; this.fase = null; oor.stop();
      if (this.schot) { scene.remove(this.schot.b); this.schot = null; }
      lessen.m.visible = false; muur.material.opacity = 0; sub.material.opacity = 0; minister.g.visible = false; vraagKaart.material.opacity = 0; vraagKaart.userData.doel = 0;
      if (this.schot) { scene.remove(this.schot.t); }
      for (const c of collega) c.g.visible = false; tribune.g.visible = false; stilte();
    },
    menuRij: () => [{ tekst: "ANDERSOM", actie: () => { kern.verbergMenu(); for (const p of O.proj) O.weg(p); O.proj = []; O.naarAndersom(); } }],
  };

  return {
    knop, figurenRust, O,
  };
}

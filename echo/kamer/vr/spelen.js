// De drie spelen van de Echokamer: de metafoor eerst, de data als spelregel.
//
//   ontwijk  NEEN, VOORZITTER  jij bent de minister. Echte vragen vliegen op je af; vang je er een, dan heb je
//                              geantwoord en dat kost je. Ontwijk met je lijf, of met een formule die je hardop
//                              zegt (Bull & Mayer: terugkomen, niet vooruitlopen, goede vraag, zoals ik al zei,
//                              daar ga ik niet over). Daarna andersom. Wat je ontweek, landt op de tribune.
//   aanzet   DE AANZET         de Kamerpraatschool (formules nazeggen, melodie en tempo gemeten) en de dirigent:
//                              jij zegt de aanzet, wijst iemand aan, die maakt af. Tot de laatste aanzet.
//   klok     DE KLOK           (Uitstellen, nieuw) jij bent minister: stel elke eis uit tot na het zomerreces;
//                              na de zomer komt alles terug.
//   scoren   SCOREN            met je rug naar de Kamer: zeg de soundbites van collega's na, recht naar de publieke
//                              tribune; die groeit en zegt je na. Inhoud laat hem leeglopen. Daarna één zin van jezelf.
//   zomer    NA DE ZOMER       (oud) je hangt aan de rand. Je roept om hulp; het kabinet komt erop terug. Elk antwoord
//                              kost tijd. Een toezegging, een hamer, een schorsing. En dan loslaten.
//
// Alle stemmen zijn echt: Debat Direct via gehoord.de, geknipt door spel.py.
import {
  THREE, klok, wacht, kies, schud, datum, kaal, V, scene, camera, rig, renderer, U, puls, lijnMateriaal, lijnen, poly, doos,
  tekstVlak, schrijf, kijkNaar, actief, audio, laad, speel, stilte, klank, Paneel, hintTekst, toonHints, naam, groot, zegGroot,
  kaart, toonKaart, knoppen3d, invoer, tril, plaats, kijkOmlaag, stem, micAan, kanSpreken, begSpreken, eindSpreken, micNiveau,
  voorJe, hoofd, controllers, bevestig, zetPanner, SERIF, SANS, gloed, stof, stofWeg, muisStraal,
} from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";
import { oordeel, dekking } from "/kamer/vr/match.js";



export function maakSpelen(X) {
  // tekstvlakken die niets in de diepte schrijven: onzichtbaar mogen ze niets afdekken
  const vlak = (...a) => { const m = tekstVlak(...a); m.material.depthWrite = false; return m; };
  // X: wat app.js deelt (zaal, zetels, figuren, pakket, …); zie onderaan app.js
  const P = () => X.pakket().spel;
  const it = id => P()?.items?.[id] || {};
  const groep = g => (P()?.groepen?.[g] || []).filter(id => P().items[id]);
  const normT = X.normT, mijn = () => X.bezig(), nieuw = () => X.nieuw();
  const _p = V(), _q = new THREE.Quaternion(), _f = V();
  const wie = id => { const s = it(id).spreker || ""; const r = s.match(/\(([^)]*)\)\s*$/)?.[1] || ""; return kaal(s) + (r ? " · " + (/minister|staatssecretaris/i.test(r) ? r.replace(/ van .*$/, "").toLowerCase() : r) : ""); };
  const wanneer = id => it(id).moment ? datum(it(id).moment, { month: "long", year: "numeric" }) : "";
  async function klinkt(id, pos, o = {}) {
    const buf = await laad(id).catch(() => null);
    if (!buf) return null;
    const v = speel(buf, pos, { soort: o.soort || "spel", gain: o.gain ?? 1.1, nat: o.nat ?? .35, ref: o.ref ?? 1.8, ...o });
    puls(pos, o.puls ?? 1.3, o.over || 0);
    return { buf, v };
  }

  // ── ondertitel: wat er gezegd wordt, laag voor je, met wie het zei ──
  const sub = vlak(2.3, .36, 1024); sub.renderOrder = 7; scene.add(sub);
  let subTot = 0;
  function ondertitel(tekst, klein = "", sec = 4, pos = null) {
    schrijf(sub, [{ tekst, grootte: tekst.length > 80 ? 34 : tekst.length > 45 ? 40 : 48, serif: true, stijl: "italic", max: 3, kleur: "#efe8dc", marge: 1.2 },
      ...(klein ? [{ tekst: klein, grootte: 24, kleur: "#8d867a", spatie: 3 }] : [])], { achter: "rgba(8,8,10,.55)", rond: 22 });
    sub.position.copy(pos || voorJe(1.9, -.42)); kijkNaar(sub); sub.material.opacity = .95; subTot = klok() + sec;
  }
  function subTik(dt) { if (sub.material.opacity && klok() > subTot) sub.material.opacity = Math.max(0, sub.material.opacity - dt * 1.5); }

  // ── luisteren zonder knop: je stem doorlopend verstaan (live), en weten wanneer je iets af had ──
  // de microfoon wordt in de lobby gevraagd; in de bril kan de Quest geen vraag tonen, dus hier nooit lang wachten
  const micKort = () => Promise.race([micAan(), wacht(3000).then(() => false)]);
  const oor = {
    aan: false, tekst: "", gezien: 0, spraak: 0, stil: 0, opZin: null, drempel: .3,
    async start(opZin, drempel = .3) {
      if (this.aan) return true;
      if (!kanSpreken()) return false;
      Object.assign(this, { opZin, drempel, tekst: "", gezien: 0, spraak: 0, stil: 0, aantal: 0, gevuurd: 0, laatst: 0, veranderd: 0 });
      this.aan = await begSpreken({ opDeel: t => { this.tekst = t; } });
      return this.aan;
    },
    // woorden sinds de vorige keer
    nieuw() { const w = normT(this.tekst).split(" ").filter(Boolean); return w.slice(Math.min(this.gezien, w.length)); },
    verbruik() { this.gezien = normT(this.tekst).split(" ").filter(Boolean).length; bevestig(); },
    // spraak → stilte: dan is er een zin af. Of: er kwamen woorden binnen, en daarna even niets nieuws
    tik(nu, dt) {
      if (!this.aan) return;
      const n = micNiveau(), aantal = normT(this.tekst).split(" ").filter(Boolean).length;
      if (aantal !== this.aantal) { this.aantal = aantal; this.veranderd = nu; }
      if (nu - this.laatst < 2) this.gevuurd = Math.max(this.gevuurd, aantal);       // late woorden van dezelfde zin tellen niet opnieuw
      const vuur = s => { this.laatst = nu; this.gevuurd = aantal; this.spraak = 0; this.stil = 0; this.opZin?.(s); };
      if (n > this.drempel) { this.spraak += dt; this.stil = 0; }
      else if (this.spraak > .25) { this.stil += dt; if (this.stil > .7 && nu - this.laatst > 1) return vuur(this.spraak); }
      if (aantal > this.gevuurd && nu - this.veranderd > .9 && nu - this.laatst > 2) vuur(1);
    },
    async stop() { if (!this.aan) return null; this.aan = false; this.opZin = null; return eindSpreken().catch(() => null); },
  };

  // ── een geest buiten de zetels (de minister, het kabinet, de tribune) ──
  function geest(kleur = 0xc9d4e0, schaal = 1, opacity = .5) {
    const m = new THREE.Points(X.GEEST_VORM, new THREE.PointsMaterial({ map: gloed(), size: .03, vertexColors: true, color: kleur, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
    const g = new THREE.Group(); g.add(m); m.position.y = .26; g.scale.setScalar(schaal); g.visible = false; scene.add(g);
    return { g, m };
  }
  const zacht = (() => {      // een zacht rondje, voor mist en vonken
    const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d");
    const r = x.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(.4, "rgba(255,255,255,.35)"); r.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = r; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); return t;
  })();
  function bol(kleur, r = .1) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: zacht, color: kleur, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.scale.setScalar(r * 4); scene.add(m); return m;
  }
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
  const GOUD = 0xe8c87a, css = (h, a) => `rgba(${h >> 16},${(h >> 8) & 255},${h & 255},${a})`;
  const KABINET = V(3.6, 1.3, 1.0);
  const tribune = { g: new THREE.Group(), mensen: [], mist: null, n: 0 };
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
  const minister = geest(0xd6dcef, 1.7, 0);
  // het kaartje aan de interruptiemicrofoon: geen kader, alleen de woorden, warm wit
  const vraagKaart = vlak(1.6, .46, 1024); vraagKaart.renderOrder = 7; scene.add(vraagKaart);
  const BEGINNEN = ["Is de minister bereid om…", "Kan de minister toezeggen dat…", "Hoe kan het dat…", "Waarom weigert de minister…",
    "Erkent de minister dat…", "Ja of nee: gaat de minister…", "Hoe lang moeten mensen nog wachten op…", "Wanneer gaat de minister…"];
  const collega = Array.from({ length: 4 }, () => geest(0xc9d4e0, 1, 0));
  const lessen = new Paneel(.46, .3, 1024); lessen.rand = false;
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

  const O = {
    fase: null, proj: [], wacht: [], t0: 0, volgende: 0, geraakt: 0, ontweken: [], zetten: {}, laatsteZet: [], zetels: 76,
    lopen: true, vliegen: false, stralen: true,
    // opt.fase: 'andersom' (meteen jij als Kamerlid die vragen afvuurt) | 'vragen' (alleen de vragenregen, dan klaar) · opt.duur (s)
    async begin(opt = {}) {
      const m = nieuw(); this.opt = opt;
      X.toonZaal(); plaats(V(0, 0, 0), X.C); kijkOmlaag(-.15); U.uBasis.value = .03;
      X.figurenReset(true); tribune.g.visible = false; for (const t of tribune.mensen) t.m.material.opacity = 0;
      tribune.mist.geometry.attributes.position.array.fill(-999); tribune.mist.geometry.attributes.position.needsUpdate = true; tribune.n = 0;
      for (const [i, c] of collega.entries()) { c.g.position.set(2.6 + i * 1.3, .95, 1.0); c.g.lookAt(0, .95, -3); c.g.visible = true; c.m.material.opacity = .18; }
      Object.assign(this, { fase: "intro", proj: [], wacht: [], geraakt: 0, ontweken: [], zetten: {}, laatsteZet: [], schoten: 0, doel: null, kleur: true });
      this.zetMuur(null);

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
      const buf = await laad(id).catch(() => null); if (!buf || m !== mijn() || this.fase !== "vragen") return;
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
      rig.updateMatrixWorld(true); vraagKaart.position.copy(rig.localToWorld(V(0, 1.08, -.48)));       // op de lessenaar, zoals bij Spreken
      vraagKaart.quaternion.copy(rig.quaternion); vraagKaart.rotateX(-1.05); vraagKaart.scale.setScalar(.3);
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
    async val() {
      if (this.fase === "val") return;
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

  // ══════════════════════════════════════════════════════════════════════════════════════════════════
  //  II · DE AANZET — de Kamerpraatschool en de dirigent
  // ══════════════════════════════════════════════════════════════════════════════════════════════════
  const VOORTGANG = "ek-school", DREMPEL = 60, NODIG = 20;
  const voortgang = () => { try { return JSON.parse(localStorage.getItem(VOORTGANG) || "{}"); } catch { return {}; } };
  const gehaald = () => Object.values(voortgang()).filter(s => s >= DREMPEL).length;
  const scherm = vlak(1.9, .82, 1024); scherm.renderOrder = 6; scene.add(scherm);
  const autocue = vlak(2.6, .42, 1536); autocue.renderOrder = 7; scene.add(autocue);
  const keuze = new Paneel(.84, .44, 1024);

  // toonhoogte (autocorrelatie), luidheid en duur van een stem; genoeg om melodie en tempo te vergelijken
  function meet(buf) {
    const x = buf.getChannelData(0), sr = buf.sampleRate, D = Math.max(1, Math.round(sr / 16000)), n = Math.floor(x.length / D);
    const y = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < D; j++) s += x[i * D + j]; y[i] = s / D; }
    const fs = sr / D, W = Math.round(fs * .04), H = Math.round(fs * .01), lo = Math.floor(fs / 420), hi = Math.ceil(fs / 70);
    const rms = [], f0 = [];
    for (let s = 0; s + W + hi < n; s += H) { let e = 0; for (let k = 0; k < W; k++) e += y[s + k] * y[s + k]; rms.push(Math.sqrt(e / W)); }
    const max = Math.max(...rms, 1e-6);
    for (let i = 0, s = 0; i < rms.length; i++, s += H) {
      if (rms[i] < max * .12) { f0.push(NaN); continue; }
      let best = 0, bl = 0;
      for (let l = lo; l <= hi; l++) {
        let a = 0, b = 0, c = 0;
        for (let k = 0; k < W; k += 2) { const u = y[s + k], v = y[s + k + l]; a += u * v; b += u * u; c += v * v; }
        const r = a / Math.sqrt(b * c + 1e-12); if (r > best) { best = r; bl = l; }
      }
      f0.push(best > .5 ? fs / bl : NaN);
    }
    const stem = f0.map((v, i) => [v, i]).filter(([v]) => v > 0);
    if (stem.length < 5) return null;
    const med = [...stem.map(([v]) => v)].sort((a, b) => a - b)[stem.length >> 1];
    const a = stem[0][1], b = stem.at(-1)[1];
    const st = f0.slice(a, b + 1).map(v => v > 0 ? 12 * Math.log2(v / med) : NaN);
    for (let i = 0; i < st.length; i++) if (isNaN(st[i])) { let j = i; while (j < st.length && isNaN(st[j])) j++; const l = st[i - 1] ?? st[j] ?? 0, r = st[j] ?? l; for (let k = i; k < j; k++) st[k] = l + (r - l) * (k - i + 1) / (j - i + 1); i = j; }
    const env = rms.slice(a, b + 1), em = env.reduce((s, v) => s + v, 0) / env.length, es = Math.sqrt(env.reduce((s, v) => s + (v - em) ** 2, 0) / env.length) || 1;
    return { st, env: env.map(v => (v - em) / es), duur: (b - a) * H / fs, med };
  }
  const herbemonster = (a, n = 48) => Array.from({ length: n }, (_, i) => { const t = i / (n - 1) * (a.length - 1), k = Math.floor(t), f = t - k; return a[k] * (1 - f) + (a[Math.min(k + 1, a.length - 1)]) * f; });
  const corr = (a, b) => { const n = a.length, ma = a.reduce((s, v) => s + v) / n, mb = b.reduce((s, v) => s + v) / n; let x = 0, y = 0, z = 0; for (let i = 0; i < n; i++) { x += (a[i] - ma) * (b[i] - mb); y += (a[i] - ma) ** 2; z += (b[i] - mb) ** 2; } return x / Math.sqrt(y * z + 1e-9); };
  function vergelijk(ref, jij, tekst, formule) {
    const doel = normT(formule).split(" "), w = normT(tekst || "").split(" ").filter(Boolean);
    const woorden = tekst ? doel.filter(d => w.some(x => X.lijkt(x, d))).length / doel.length : null;
    if (!ref || !jij) return { score: Math.round((woorden ?? 0) * 100 * .6), woorden, tip: "Ik hoorde je stem niet goed. Nog eens, iets luider?" };
    const r = herbemonster(ref.st), j = herbemonster(jij.st);
    const rmse = Math.sqrt(r.reduce((s, v, i) => s + (v - j[i]) ** 2, 0) / r.length);
    const melodie = .5 * Math.max(0, corr(r, j)) + .5 * Math.exp(-rmse / 3.5);
    const q = jij.duur / ref.duur, tempo = Math.exp(-Math.abs(Math.log(q)) * 1.6);
    const ritme = .5 * Math.max(0, corr(herbemonster(ref.env), herbemonster(jij.env))) + .5 * tempo;
    const delen = [[.35, melodie], [.25, ritme], ...(woorden != null ? [[.4, woorden]] : [])];
    // woorden en tempo zijn poorten: de goede melodie met de verkeerde woorden, of twee keer zo snel, is geen Kamerpraat
    const score = Math.round(100 * delen.reduce((s, [g, v]) => s + g * v, 0) / delen.reduce((s, [g]) => s + g, 0)
      * (woorden != null ? .35 + .65 * Math.min(1, woorden / .8) : 1) * (.4 + .6 * Math.exp(-Math.max(0, Math.abs(Math.log(q)) - .15) * 2.5)));
    const span = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length * .9)] - s[Math.floor(s.length * .1)]; };
    const slot = a => { const n = a.length, e = a.slice(Math.floor(n * .75)), m = a.slice(Math.floor(n * .35), Math.floor(n * .65)); return e.reduce((s, v) => s + v, 0) / e.length - m.reduce((s, v) => s + v, 0) / m.length; };
    const sr = span(r), sj = span(j), er = slot(r), ej = slot(j);
    const tip = woorden != null && woorden < .6 ? `Precies dezelfde woorden: “${formule}”.`
      : q > 1.3 ? `Sneller: het Kamerlid deed er ${ref.duur.toFixed(1)} s over, jij ${jij.duur.toFixed(1)} s.`
      : q < .75 ? "Trager. Neem de tijd: die heeft de Kamer."
      : er < -1.2 && ej > 0 ? "Laat het einde zakken: het is een bewering, geen vraag."
      : er > 1.2 && ej < 0 ? "Laat het einde stijgen: het is een vraag."
      : sj < sr * .55 ? "Meer melodie: laat je stem stijgen en dalen zoals het Kamerlid."
      : sj > sr * 1.8 ? "Minder zingen: Kamertaal is vlakker."
      : score >= 80 ? "Kamerwaardig." : "Luister nog eens waar de nadruk valt.";
    return { score, woorden, melodie, ritme, q, r, j, tip };
  }
  function tekenScherm(S, uit = null, coach = "") {
    const { c, ctx, tex } = scherm.userData, W = c.width, H = c.height;
    ctx.clearRect(0, 0, W, H);
    const gl = ctx.createRadialGradient(W / 2, H * .55, 20, W / 2, H * .55, W * .55); gl.addColorStop(0, "rgba(40,48,70,.35)"); gl.addColorStop(1, "rgba(40,48,70,0)");
    ctx.fillStyle = gl; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "left"; ctx.textBaseline = "middle"; if ("letterSpacing" in ctx) ctx.letterSpacing = "3px";
    const niv = P().school[S.niveau];
    ctx.textAlign = "center"; ctx.font = `300 22px ${SANS}`; if ("letterSpacing" in ctx) ctx.letterSpacing = "9px"; ctx.fillStyle = "#8d8a84"; ctx.fillText(niv.naam.toUpperCase(), W / 2, 40);
    if ("letterSpacing" in ctx) ctx.letterSpacing = "1px";
    ctx.shadowColor = "rgba(240,230,210,.6)"; ctx.shadowBlur = 12;
    ctx.font = `200 62px ${SANS}`; ctx.fillStyle = "#f3ecdf"; ctx.fillText(S.formule, W / 2, 110, W - 80); ctx.shadowBlur = 0;
    if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
    // wie aan de beurt is: een stip, goud als de Kamer spreekt, rood als jij
    if (S.stand === "luister" || S.stand === "opname") { ctx.fillStyle = S.stand === "opname" ? "#ff6b5b" : "#e8c87a"; ctx.globalAlpha = .6 + .4 * Math.sin(klok() * 6); ctx.beginPath(); ctx.arc(W / 2, 170, 9, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; }
    if (uit?.r) {
      const x0 = 60, x1 = W - 300, y0 = 200, y1 = H - 40, ym = (y0 + y1) / 2, sy = (y1 - y0) / 18;
      ctx.strokeStyle = "rgba(239,232,220,.12)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0, ym); ctx.lineTo(x1, ym); ctx.stroke();
      for (const [a, kl] of [[uit.r, "#e8c87a"], [uit.j, "#e9ecf5"]]) { ctx.shadowColor = kl; ctx.shadowBlur = 16; ctx.strokeStyle = kl; ctx.lineWidth = 4; ctx.lineJoin = ctx.lineCap = "round"; ctx.beginPath(); a.forEach((v, i) => { const x = x0 + i / (a.length - 1) * (x1 - x0), y = ym - THREE.MathUtils.clamp(v, -9, 9) * sy; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke(); }
      ctx.shadowBlur = 0;
      // geen cijfers: twee lijnen, de zijne in goud, de jouwe in wit; als ze samenvallen, klonk je als de Kamer
      if (uit.score >= DREMPEL) { ctx.strokeStyle = "rgba(232,200,122,.5)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(W - 150, 290, 58, 0, Math.PI * 2); ctx.stroke(); }
      ctx.font = `300 30px ${SANS}`; ctx.fillStyle = "#c9c4ba"; ctx.fillText(uit.tip, (x0 + x1) / 2, H - 22, x1 - x0);
      if (coach) { ctx.font = `300 26px ${SERIF}`; ctx.fillStyle = "#c9c4ba"; ctx.fillText(coach, W - 150, 420, 280); }
    } else if (uit?.tip) { ctx.font = `300 34px ${SERIF}`; ctx.fillStyle = "#c9c4ba"; ctx.fillText(uit.tip, W / 2, 300, W - 100); }
    tex.needsUpdate = true; scherm.material.opacity = 1;
  }
  function wavVan(buf) {
    const x = buf.getChannelData(0), r = buf.sampleRate / 16000, n = Math.floor(x.length / r), ab = new ArrayBuffer(44 + n * 2), d = new DataView(ab);
    const z = (o, t) => [...t].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0)));
    z(0, "RIFF"); d.setUint32(4, 36 + n * 2, true); z(8, "WAVEfmt "); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
    d.setUint32(24, 16000, true); d.setUint32(28, 32000, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); z(36, "data"); d.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) { const v = Math.max(-1, Math.min(1, x[Math.floor(i * r)])); d.setInt16(44 + i * 2, v < 0 ? v * 32768 : v * 32767, true); }
    return new Blob([ab], { type: "audio/wav" });
  }
  let coachKan = kern.LAB;      // de stemcoach (OpenAI) alleen in de speeltuin
  // stilte voor en achter een opname weg (de opname loopt nog anderhalve seconde door na je laatste woord)
  function knipStil(buf) {
    const x = buf.getChannelData(0); let top = 0; for (let i = 0; i < x.length; i += 4) top = Math.max(top, Math.abs(x[i]));
    const d = top * .08; let a = 0, b = x.length - 1;
    while (a < b && Math.abs(x[a]) < d) a++; while (b > a && Math.abs(x[b]) < d) b--;
    const r = buf.sampleRate; if (b - a < r * .3) return null;
    return knipBuf(buf, Math.max(0, a / r - .06), Math.min(buf.duration, b / r + .12));
  }
  function knipBuf(buf, a, b) {           // een stukje van een clip (de aanzet zonder het slot)
    const sr = buf.sampleRate, i = Math.floor(a * sr), j = Math.min(buf.length, Math.floor(b * sr));
    const uit = kern.ac.createBuffer(1, Math.max(1, j - i), sr); uit.copyToChannel(buf.getChannelData(0).subarray(i, j), 0); return uit;
  }
  // de dirigeerstok: een draad van licht van je hand naar wie je aanwijst
  const stok = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(), V()]), new THREE.LineBasicMaterial({ color: 0xe8c87a, transparent: true, opacity: 0, depthWrite: false }));
  stok.frustumCulled = false; scene.add(stok);
  const halos = [];

  const A = {
    deel: null, lopen: false, vliegen: false, stralen: true,
    async begin() {
      X.toonZaal(); stilte(); U.uBasis.value = .04; X.figurenReset(true);
      plaats(V(0, 0, -.9), X.C); kijkOmlaag(-.05);
      this.deel = null; scherm.material.opacity = 0; autocue.material.opacity = 0;
      await wacht(900);
      this.dirigent();
    },
    menuRij: () => [{ tekst: "AANZETTEN", gekozen: A.deel === "dirigent", actie: () => { kern.verbergMenu(); A.dirigent(); } },
      { tekst: "OEFENEN", gekozen: A.deel === "school", actie: () => { kern.verbergMenu(); A.school(); } }],
    menuRij2: () => A.deel === "school" ? [{ tekst: A.S?.tegelijk ? "TEGELIJK" : "NA ELKAAR", gekozen: !!A.S?.tegelijk, actie: () => { A.S.tegelijk = !A.S.tegelijk; X.bouwMenu(); } },
      { tekst: "‹", actie: () => A.niveau(-1) }, { tekst: "›", actie: () => A.niveau(1) }] : null,

    // ── de school ──
    school() {
      this.stopDelen(); this.deel = "school"; nieuw(); keuze.m.visible = false;
      plaats(V(0, 0, 0), X.C); kijkOmlaag(-.2);
      const v = voortgang();
      let niv = 0; while (niv < P().school.length - 1 && this.lijstVan(niv).filter(f => (v[f] || 0) >= DREMPEL).length >= Math.min(7, this.lijstVan(niv).length)) niv++;
      this.S = { niveau: niv, i: 0, tegelijk: this.S?.tegelijk || false };
      scherm.position.set(0, 1.95, -2.1); scherm.lookAt(0, 1.6, 0);
      this.formule(0); X.bouwMenu();
    },
    lijstVan(niv) { return P().school[niv].formules.filter(f => groep("school:" + f).length); },
    niveau(d) { const S = this.S; if (!S) return; S.niveau = THREE.MathUtils.clamp(S.niveau + d, 0, P().school.length - 1); this.formule(0); },
    async formule(i) {
      const S = this.S; S.lijst = this.lijstVan(S.niveau); S.i = (i + S.lijst.length) % S.lijst.length;
      S.formule = S.lijst[S.i]; S.id = kies(groep("school:" + S.formule)); S.wie = wie(S.id); S.stand = "luister"; S.uit = null;
      this.lessenaar(); tekenScherm(S);
      const m = mijn(); const z = X.zetelVan({ id: S.id, ...it(S.id) });
      await wacht(400); if (m !== mijn() || this.S !== S) return;
      const r = await klinkt(S.id, z.pos, { gain: 1.3 });
      if (r) { naam(z.pos, kaal(it(S.id).spreker), r.buf.duration + 1); S.ref = r.buf; await wacht(r.buf.duration * 1000 + 300); }
      if (this.S === S && S.stand === "luister") { S.stand = "klaar"; tekenScherm(S); this.lessenaar(); S.pogingen = 0; this.nadoen(); }
    },
    lessenaar() {
      const S = this.S, v = voortgang(), beste = v[S.formule];
      lessen.m.position.set(-.07, 1.12, -.45); lessen.m.rotation.set(-1.22, 0, 0); lessen.m.visible = true;
      lessen.zet([{ tekst: S.formule, grootte: 44, serif: true, max: 2 }],
        [knop("LUISTER", 30, 330, 300, 120, () => this.luister()), knop("NADOEN", 352, 330, 320, 120, () => this.nadoen(), { vol: true }),
          knop("VOLGENDE", 694, 330, 300, 120, () => this.formule(S.i + 1)),
          ...(S.uit && coachKan && S.uit.score != null ? [knop("COACH", 352, 470, 320, 70, () => this.coach(), { grootte: 22, dim: true })] : [])]);
    },
    async luister() { const S = this.S; if (!S || S.stand === "opname") return; const z = X.zetelVan({ id: S.id, ...it(S.id) }); const r = await klinkt(S.id, z.pos, { gain: 1.3 }); if (r) S.ref = r.buf; },
    async nadoen() {
      const S = this.S; if (!S || S.stand === "opname") return;
      if (!kanSpreken() && !(await micKort())) { S.uit = { tip: "geen microfoon" }; tekenScherm(S, S.uit); return; }
      S.ref ||= await laad(S.id).catch(() => null);
      S.stand = "opname"; tekenScherm(S); const m = mijn(), knipper = setInterval(() => { if (S.stand === "opname") tekenScherm(S); else clearInterval(knipper); }, 120);
      if (kern.neemtOp()) { await eindSpreken().catch(() => {}); }        // nog een opname open (van de dirigent)? eerst dicht
      klank(hoofd().add(V(0, -.3, -.5)), "tik", .35); await wacht(300);
      if (m !== mijn()) return;
      const klaar = new Promise(k => { this.opKlaar = k; });
      const ok = await begSpreken({ autoStop: () => this.opKlaar?.() });
      if (!ok) { S.stand = "klaar"; klank(hoofd(), "mis"); tekenScherm(S); return; }
      if (S.tegelijk && S.ref) speel(S.ref, hoofd().add(V(0, 0, -.12)), { soort: "spel", gain: .8, nat: 0, ref: .3 });
      await Promise.race([klaar, wacht(((S.ref?.duration || 3) + 3) * 1000)]); this.opKlaar = null;
      const r = await eindSpreken();
      if (m !== mijn() || this.S !== S) return;
      S.stand = "klaar";
      const uit = vergelijk(S.ref ? meet(S.ref) : null, r?.eigen ? meet(r.eigen) : null, r?.tekst, S.formule);
      kern.oorSignaal(uit.woorden != null && uit.woorden >= .5 ? "herkend" : "mis", { waar: "aanzetten", verwacht: S.formule, gehoord: r?.tekst || "", score: uit.woorden ?? 0, klank: false });
      S.uit = uit; S.eigen = r?.eigen;
      const v = voortgang(); v[S.formule] = Math.max(v[S.formule] || 0, uit.score); localStorage.setItem(VOORTGANG, JSON.stringify(v));
      tekenScherm(S, uit); this.lessenaar();
      if (r?.eigen) speel(r.eigen, X.KATHEDER.clone().add(V(0, 3, -8)), { soort: "echo", gain: .5, nat: 1.4, filter: 3000 });
      // goed: de zaal roffelt en de volgende formule komt vanzelf; niet goed: nog eens horen en nog eens proberen (twee keer)
      if (uit.score >= DREMPEL) {
        klank(hoofd().add(V(0, .3, -1)), "ding"); puls(X.KATHEDER, 2);
        const leden = X.zetels.filter(z => z.soort === "lid");
        for (let k = 0; k < 26; k++) setTimeout(() => { if (m === mijn()) { const z = kies(leden); klank(z.pos, "bonk", .2 + Math.random() * .25); puls(z.pos, .3); } }, 600 + k * 30 + Math.random() * 60);
        setTimeout(() => { if (m === mijn() && this.S === S && S.stand === "klaar") this.formule(S.i + 1); }, 4500);
      } else if ((S.pogingen = (S.pogingen || 0) + 1) < 3) {
        setTimeout(async () => { if (m !== mijn() || this.S !== S || S.stand !== "klaar") return; await this.luister(); if (S.ref) await wacht(S.ref.duration * 1000 + 300); if (m === mijn() && this.S === S && S.stand === "klaar") this.nadoen(); }, 3500);
      }
    },
    async coach() {
      const S = this.S; if (!S?.eigen) return;
      tekenScherm(S, S.uit, "luistert…");
      const r = await fetch(`/kamer/coach?ref=${S.id}&formule=${encodeURIComponent(S.formule)}`, { method: "POST", headers: { "Content-Type": "audio/wav" }, body: wavVan(S.eigen) }).catch(() => null);
      if (!r || r.status === 503) { coachKan = false; tekenScherm(S, S.uit, ""); this.lessenaar(); return; }
      const j = await r.json().catch(() => ({}));
      tekenScherm(S, S.uit, j.tip || "");
    },

    // ── de aanzet: jij staat achter de katheder. Eerst zegt een Kamerlid hem; dan zeg jij hem, steeds opnieuw,
    //    en steeds maakt iemand anders in de zaal hem af. Hoe goed je aanzet was, hoor je aan de zaal (geroffel of gemompel).
    dirigent() {
      this.stopDelen(); this.deel = "dirigent"; nieuw(); keuze.m.visible = false;
      plaats(V(0, 0, 0), X.C); kijkOmlaag(-.1);
      for (const f of X.figuren) { const lr = X.pakket().lr?.[f.z.partij]; f.m.material.color.copy(X.lrKleur(lr)).lerp(new THREE.Color(1, 1, 1), .4); f.m.material.opacity = .3; }
      const az = P().aanzetten.filter(a => groep("aanzet:" + a.id).length >= 4);
      this.D = { rondes: [...az.filter(a => ["eens", "kantoch"].includes(a.id)), ...schud(az.filter(a => !["eens", "kantoch"].includes(a.id))).slice(0, 2)], r: -1, n: 0 };
      this.ronde();
      X.bouwMenu();
    },
    // de aanzet hangt boven de zaal, van goudstof
    cue(tekst) {
      this.cueWeg();
      this.cueStof = stof(tekst, voorJe(3.3, .5), { hoogte: tekst.length > 26 ? .13 : .16, blijf: true, kap: false, gewicht: 300, spatie: .04, deeltjes: 6000, stofje: .1, kleur: 0xf0d69a });
      this.cueDoel = 1; this.cueBij = 0;
    },
    cueWeg() { const c = this.cueStof; if (!c) return; this.cueStof = null; c.userData.bij(0); setTimeout(() => { scene.remove(c); c.geometry.dispose(); c.material.dispose(); }, 2500); },
    async ronde() {
      const D = this.D; D.r++; D.n = 0;
      if (D.r >= D.rondes.length) return this.finale();
      const a = D.rondes[D.r], m = mijn(); D.a = a; D.stand = "voor"; lessen.m.visible = false;
      D.items = schud(groep("aanzet:" + a.id)); D.gebruikt = new Set();
      for (const id of D.items) laad(id).catch(() => {});
      this.cue(`${a.tekst}…`);
      await wacht(1500); if (m !== mijn()) return;
      // het origineel: een Kamerlid zegt de aanzet, en alleen de aanzet, vanaf zijn eigen plek
      const id = D.items[0], s = it(id), z = X.zetelVan({ id, ...s }); D.voorbeeld = id; D.gebruikt.add(id);
      const buf = await laad(id).catch(() => null); if (m !== mijn()) return;
      if (buf) {
        speel(buf, z.pos, { soort: "spel", duur: (s.vanaf || 1.5) + .05, gain: 1.5, nat: .3, ref: 2.4 }); puls(z.pos, 1.8);
        const f = X.figuren.find(f => f.z === z); if (f) { f.m.material.opacity = 1; setTimeout(() => { f.m.material.opacity = .3; }, (s.vanaf || 1.5) * 1000 + 600); }
        D.ref = knipBuf(buf, 0, s.vanaf || 1.5);
        await wacht(((s.vanaf || 1.5) + .9) * 1000); if (m !== mijn()) return;
      }
      this.beurt();
    },
    // jouw beurt: zeg de aanzet (de zaal wacht; de microfoon luistert vanzelf)
    async beurt() {
      const D = this.D, m = mijn(); if (this.deel !== "dirigent" || !D) return;
      D.stand = "zeg"; this.cueDoel = 1;
      klank(hoofd().add(V(0, -.35, -.45)), "tik", .35);
      if (!kanSpreken()) await micKort();
      if (!kanSpreken() || m !== mijn()) return;          // zonder microfoon: klik, en een echte aanzet komt uit jouw mond
      const klaar = new Promise(k => { this.opKlaar = k; });
      if (!(await begSpreken({ autoStop: () => this.opKlaar?.() }))) return;
      D.opname = true;
      await Promise.race([klaar, wacht(11000)]); this.opKlaar = null;
      D.opname = false;
      if (m !== mijn() || D.stand !== "zeg") { eindSpreken().catch(() => {}); return; }
      this.antwoord(eindSpreken());
    },
    async lip() {          // zonder microfoon: een echte aanzet door jouw mond
      const D = this.D; if (D?.stand !== "zeg" || D.opname) return;
      const id = kies(D.items), buf = await laad(id).catch(() => null);
      D.stand = "lip";
      if (buf) speel(buf, hoofd().add(V(0, -.15, -.2)), { soort: "spel", duur: it(id).vanaf, gain: 1, nat: .6 });
      await wacht(Math.max(400, (it(id).vanaf || 1) * 1000 + 150)); this.antwoord(null);
    },
    async antwoord(eind) {
      const D = this.D, m = mijn(); D.stand = "af"; this.cueDoel = .3;
      const vrij = D.items.filter(id => !D.gebruikt.has(id));
      if (!vrij.length) return this.ronde();
      const id = vrij[0]; D.gebruikt.add(id);
      const p = it(id).partij, zs = X.figuren.filter(f => f.z.partij === p), f = zs.length ? kies(zs) : kies(X.figuren);
      laad(id).catch(() => {});
      const r = eind ? await eind.catch(() => null) : null; if (m !== mijn()) return;
      // jouw aanzet komt terug als echo uit de zaal, en daar meteen achteraan maakt het archief de zin af: één zin, twee monden
      const echo = r?.eigen ? knipStil(r.eigen) : null;
      if (echo) {
        speel(echo, X.C.clone().add(V(0, 2.2, -1.5)), { soort: "echo", gain: 1.5, nat: .55, ref: 3 }); puls(X.C, 1.2);
        await wacht(Math.max(0, echo.duration * 1000 - 40)); if (m !== mijn()) return;
      }
      await this.afmaken({ id, f }); if (m !== mijn()) return;
      // geen cijfer: de zaal laat horen hoe je aanzet klonk
      let score = 55;
      if (r?.eigen && D.ref) score = vergelijk(meet(D.ref), meet(r.eigen), r.tekst, D.a.tekst).score;
      await this.oordeel(score, f); if (m !== mijn()) return;
      if (r?.eigen && D.n === 1 && coachKan) this.coachAanzet(r.eigen);
      D.n++;
      await wacht(700); if (m !== mijn()) return;
      if (D.n >= 4) return this.ronde();
      this.beurt();
    },
    async afmaken(k) {
      const s = it(k.id), pos = k.f.z.pos.clone().add(V(0, .2, 0));
      k.f.m.material.opacity = 1; k.f.m.material.color.set(0xffe0a0);
      const r = await klinkt(k.id, pos, { vanaf: s.vanaf, gain: 1.45, ref: 2.6, rolloff: .7, puls: 1.6 });
      if (r) await wacht(Math.max(0, r.buf.duration - (s.vanaf || 0)) * 1000);
      k.f.m.material.color.copy(X.lrKleur(X.pakket().lr?.[k.f.z.partij])).lerp(new THREE.Color(1, 1, 1), .4); k.f.m.material.opacity = .3;
    },
    // de zaal oordeelt: een stellige aanzet krijgt geroffel op de bankjes, een slappe gemompel
    async oordeel(score, f) {
      const leden = X.zetels.filter(z => z.soort === "lid"), m = mijn();
      if (score >= 68) {
        const dicht = leden.filter(z => z.pos.distanceTo(f.z.pos) < 4.5), n = score >= 80 ? 60 : 34;
        klank(f.z.pos, "ding", .35);
        for (let k = 0; k < n; k++) setTimeout(() => { if (m !== mijn()) return; const z = kies(Math.random() < .6 && dicht.length ? dicht : leden); klank(z.pos, "bonk", .2 + Math.random() * .3); puls(z.pos, .35); }, k * 26 + Math.random() * 60);
        await wacht(n * 26 + 500);
      } else if (score >= 45) {
        for (let k = 0; k < 7; k++) setTimeout(() => { if (m !== mijn()) return; const z = kies(leden); klank(z.pos, "bonk", .15); puls(z.pos, .25); }, k * 140 + Math.random() * 90);
        await wacht(1200);
      } else {
        for (let k = 0; k < 4; k++) { const z = kies(leden); setTimeout(() => { if (m === mijn()) klank(z.pos, "mis", .35); }, k * 260); }
        await wacht(1300);
      }
    },
    // de coach (Astra) luistert één keer per aanzet mee; zijn tip ligt op je katheder, waar je omlaag kijkt
    async coachAanzet(eigen) {
      const D = this.D, a = D.a;
      const r = await fetch(`/kamer/coach?soort=aanzet&ref=${D.voorbeeld}&formule=${encodeURIComponent(a.tekst)}`, { method: "POST", headers: { "Content-Type": "audio/wav" }, body: wavVan(eigen) }).catch(() => null);
      if (!r || r.status === 503) { coachKan = false; return; }
      const j = await r.json().catch(() => ({}));
      if (!j.tip || this.D !== D || D.a !== a) return;
      lessen.m.position.set(-.07, 1.12, -.45); lessen.m.rotation.set(-1.22, 0, 0); lessen.m.visible = true;
      lessen.zet([{ tekst: j.tip, grootte: 46, gewicht: 300, kleur: "#ead9b0", max: 3 }], []);
    },
    async finale() {
      const D = this.D; D.stand = "finale"; const m = mijn();
      for (const f of X.figuren) { f.m.material.color.set(0xd8d2c8); f.m.material.opacity = .08; }
      this.cue("Willen jullie meer of…");
      // alle geesten kijken naar jou, de zaal wordt lichter, en wacht
      for (let k = 0; k < 30; k++) { if (m !== mijn()) return; for (const f of X.figuren) f.m.material.opacity = .08 + k / 30 * .5; await wacht(80); }
      const ac = kern.ac, o = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = 55; o2.frequency.value = 55.7; g.gain.value = 0; o.connect(g); o2.connect(g); g.connect(kern.uit); o.start(); o2.start();
      g.gain.setTargetAtTime(.09, ac.currentTime, 2);
      D.drone = { o, o2, g };
      await oor.stop();
      let r = null;
      if (kanSpreken()) {
        const klaar = new Promise(k => { this.opKlaar = k; });
        if (await begSpreken({ autoStop: () => this.opKlaar?.() })) { await Promise.race([klaar, wacht(12000)]); r = await eindSpreken().catch(() => null); }
      } else await wacht(9000);
      this.opKlaar = null; if (m !== mijn()) return;
      g.gain.setTargetAtTime(0, ac.currentTime, .4); setTimeout(() => { try { o.stop(); o2.stop(); } catch {} }, 2000);
      this.cueDoel = 0;
      const tekst = r?.tekst?.trim();
      if (r?.eigen && (tekst || r.eigen.duration > .6)) {       // wat jij zei, uit honderd monden
        const zs = schud(X.figuren).slice(0, 28);
        zs.forEach((f, i) => { const v = speel(r.eigen, f.z.pos, { soort: "koor", over: Math.random() * .35, snelheid: .92 + Math.random() * .16, gain: .5, nat: .6, ref: 2 }); puls(f.z.pos, 1.2, .1); f.m.material.opacity = .9; });
        await wacht(r.eigen.duration * 1000 + 2200);
      } else await wacht(1500);
      if (m !== mijn()) return;
      X.einde(this);
    },
    tik(nu, dt) {
      figurenRust(nu); subTik(dt);
      if (this.cueStof) { this.cueBij += ((this.cueDoel ?? 1) - this.cueBij) * Math.min(1, dt * 2); this.cueStof.userData.bij(this.cueBij); }
      if (this.deel === "school") this.schoolTik?.(nu, dt);
    },
    klik(ray) {
      const D = this.D;
      if (this.deel !== "dirigent" || !D) return false;
      if (D.stand === "zeg" && !D.opname) this.lip();
      return true;
    },
    spreek(aan) {
      if (this.deel === "school" && aan) return this.nadoen();
      if (this.deel === "dirigent" && aan && this.D?.stand === "zeg" && !this.D.opname) this.lip();
    },
    toets(k) { if (k === "arrowright" && this.S) this.formule(this.S.i + 1); if (k === "arrowleft" && this.S) this.formule(this.S.i - 1); },
    stopDelen() {
      const luisterde = oor.aan; oor.stop(); if (!luisterde && kern.neemtOp()) eindSpreken().catch(() => {});
      stilte(); lessen.m.visible = false; scherm.material.opacity = 0; autocue.material.opacity = 0; sub.material.opacity = 0; stok.material.opacity = 0; this.cueWeg?.();
      for (const h of halos) { scene.remove(h); h.material.dispose(); } halos.length = 0;
      if (this.D?.drone) { try { this.D.drone.o.stop(); this.D.drone.o2.stop(); } catch {} }
      if (this.opKlaar) { this.opKlaar(); this.opKlaar = null; }
      this.D = null; this.S = null; X.figurenReset(true);
    },
    stop() { this.stopDelen(); keuze.m.visible = false; this.deel = null; },
  };

  // ══════════════════════════════════════════════════════════════════════════════════════════════════
  //  III · NA DE ZOMER
  // ══════════════════════════════════════════════════════════════════════════════════════════════════
  const SEIZOEN = m => [0xcfe0ff, 0xcfe0ff, 0xd8f5c8, 0xd8f5c8, 0xd8f5c8, 0xffe2a6, 0xffe2a6, 0xffe2a6, 0xffbe8a, 0xffbe8a, 0xffbe8a, 0xcfe0ff][m];
  const RAND_Z = .28;
  const afgrond = (() => {
    const s = [], fijn = [];
    poly([[-3.2, 0, RAND_Z], [3.2, 0, RAND_Z]], s);                                         // de rand
    for (let i = 0; i < 26; i++) { const x = -3 + i * .24; poly([[x, 0, RAND_Z], [x + (Math.random() - .5) * .1, -.18 - Math.random() * .3, RAND_Z + .02]], fijn); }
    for (const z of [RAND_Z, RAND_Z + 4]) for (let k = 0; k <= 12; k++) { const x = -3 + k * .5; poly([[x, 0, z], [x, -60, z]], fijn); }
    for (let y = -2; y > -60; y -= 2.5) poly([[-3, y, RAND_Z], [3, y, RAND_Z], [3, y, RAND_Z + 4], [-3, y, RAND_Z + 4], [-3, y, RAND_Z]], fijn);
    // de wand voor je neus: horizontale rillen, steeds dieper
    for (let y = -.12; y > -3.2; y -= .11 + Math.random() * .08) { const x0 = -1.6 + Math.random() * .4, x1 = 1.6 - Math.random() * .4; poly([[x0, y, RAND_Z], [x1, y + (Math.random() - .5) * .04, RAND_Z]], fijn); }
    const g = new THREE.Group(); g.add(lijnen(s, lijnMateriaal(0xefe8dc, 26)), lijnen(fijn, lijnMateriaal(0x9c968a, 6))); g.visible = false; scene.add(g);
    return g;
  })();
  // naast je hangen anderen. Zij roepen ook; sommigen houden het niet
  const hangers = [-1.05, -.62, .62, 1.05].map((x, i) => { const g = geest(0xc9d4e0, .95, 0); g.x = x; return g; });
  // in de rots voor je: wat je zou kunnen roepen (echte woorden van Kamerleden, voor mensen in nood)
  const smeekVlak = vlak(1.5, .3, 1024); smeekVlak.renderOrder = 6; smeekVlak.scale.setScalar(.3); scene.add(smeekVlak);
  const handen = [-.24, .24].map(x => { const b = bol(0xefe8dc, .018); b.position.set(x, .02, RAND_Z + .03); b.visible = false; return b; });
  const kalender = vlak(14, 5.2, 1536); kalender.position.set(0, 15, -7); kalender.lookAt(0, -.5, .6); kalender.renderOrder = 4; scene.add(kalender);
  const touw = vlak(.2, 2.3, 256); touw.renderOrder = 6; touw.visible = false; scene.add(touw);
  const touwOnder = vlak(.2, 1.15, 256); touwOnder.renderOrder = 6; touwOnder.visible = false; scene.add(touwOnder);
  const hamer = (() => {
    const s = []; doos(-.07, .07, -.045, .045, -.05, .05, s); poly([[0, 0, .05], [0, 0, .32]], s);
    const g = new THREE.Group(); g.add(lijnen(s, new THREE.LineBasicMaterial({ color: 0xe8c87a }))); g.add(bol(0xe8c87a, .06)); g.visible = false; scene.add(g); return g;
  })();
  const brieven = [];
  const schrijfKalender = d => {
    schrijf(kalender, [{ tekst: datum(d, { month: "long" }).toUpperCase(), grootte: 170, gewicht: 200, spatie: 60, kleur: "#e8c87a", max: 1 }]);      // geen jaartal: het maakt niet uit welk jaar
    kalender.material.opacity = .9;
  };
  // een brief: papier met regels, geen woorden (je hoort al genoeg)
  function papier(m, staand = false) {
    const { c, ctx, tex } = m.userData; ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = "rgba(236,230,216,.95)"; ctx.fillRect(staand ? 40 : 6, 6, c.width - (staand ? 80 : 12), c.height - 12);
    ctx.strokeStyle = "rgba(60,54,46,.35)"; ctx.lineWidth = Math.max(2, c.width / 200);
    if (staand) for (let y = 40; y < c.height - 30; y += 26) { ctx.beginPath(); ctx.moveTo(70, y); ctx.lineTo(c.width - 70 - Math.random() * 40, y); ctx.stroke(); }
    else { ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(40, 50); ctx.lineTo(200, 50); ctx.stroke(); ctx.lineWidth = 3;
      for (let y = 100; y < c.height - 40; y += 30) { ctx.beginPath(); ctx.moveTo(40, y); ctx.lineTo(c.width - 40 - Math.random() * 120, y); ctx.stroke(); } }
    tex.needsUpdate = true;
  }
  function brief(d) {
    const m = vlak(.46, .32, 512); m.renderOrder = 6; papier(m);
    m.material.opacity = .95; m.position.set((Math.random() - .5) * 2.4, 2.2, RAND_Z + .6 + Math.random() * 1.2); scene.add(m);
    brieven.push({ m, v: .8 + Math.random() * .5, fase: Math.random() * 7, draai: (Math.random() - .5) * 2 });
  }

  const Z = {
    fase: null, lopen: false, vliegen: false, stralen: false,
    async begin() {
      const m = nieuw();
      X.toonZaal(); stilte(); U.uBasis.value = .025; X.figurenReset(false);
      this.kleur = X.zaalKleuren().map(c => c.clone());
      afgrond.visible = true; for (const h of handen) h.visible = true;
      plaats(V(0, -2.05, RAND_Z + .3), V(0, 1.6, -1)); kijkOmlaag(.62);
      minister.g.position.set(0, .55, -.45); minister.g.lookAt(0, -.6, 1.2); minister.g.visible = true; minister.m.material.opacity = 0;
      this.d0 = new Date(); this.d = new Date(this.d0.getFullYear(), this.d0.getMonth(), 1);
      Object.assign(this, { fase: "stil", t0: klok(), kracht: 1, gegrepen: false, losT: 0, handY: null, sla_: false, bezig_: false, scheur: 0, antwoorden: 0, gehoord: [], hamerVast: false, slagen: 0, los: false, val: 0, praat: null, stilT: 0,
        basisY: -2.05, op: 0, greepY: null, overRand: false, geroepenT: klok(), glij: null, smeek: null, smeekT: 0, gevallen: 0 });
      this.nood = schud(groep("nood")); this.ni = 0;
      for (const id of this.nood.slice(0, 4)) laad(id).catch(() => {});
      schrijf(smeekVlak, [{ tekst: "roep de minister om hulp", grootte: 54, gewicht: 200, spatie: 6, kleur: "#efe6d6", marge: 1.25, max: 1 }]);
      this.geroepenOoit = false;
      for (const h of hangers) { h.g.position.set(h.x, -.72 + Math.random() * .1, RAND_Z + .1); h.g.rotation.set(0, Math.PI, 0); h.g.visible = true; h.m.material.opacity = 0; h.valt = 0; h.weg = false; }
      this.rij = (() => {     // het uitstel van klein naar groot: eerst ‘kom ik op terug’, als laatste ‘te zijner tijd’
        const per = {}; for (const id of groep("uitstel")) (per[it(id).label] ||= []).push(id);
        return Object.values(per).map(l => schud(l)).sort((a, b) => it(a[0]).maanden - it(b[0]).maanden);
      })();
      this.ri = 0;
      schrijfKalender(this.d);
      for (const l of this.rij.slice(0, 3)) laad(l[0]).catch(() => {});
      // eerst alleen wind, en je ademt
      this.wind = this.ruis();
      for (let k = 0; k < 30; k++) { if (m !== mijn()) return; minister.m.material.opacity = k / 30 * .45; for (const h of hangers) h.m.material.opacity = k / 30 * .4; await wacht(70); }
      if (!kanSpreken()) await micKort();
      if (kanSpreken()) await oor.start(s => this.geroepen(s), .2);
      if (m !== mijn()) return;
      this.fase = "hulp";
      X.bouwMenu();
      // eerst roept iemand naast je, zo hoor je hoe het gaat; dan sta jij aan de beurt
      await this.medeRoep(); if (m !== mijn()) return;
      await this.antwoord();
    },
    // de volgende smeekbede, in de rots voor je ogen
    volgendeSmeek() {
      if (this.los || !["hulp", "toezeg"].includes(this.fase)) return;
      this.smeek = this.nood[this.ni++ % Math.max(1, this.nood.length)] || null; this.smeekT = klok();
      for (const l of this.nood.slice(this.ni, this.ni + 2)) laad(l).catch(() => {});
      // de opdracht staat zacht in de rots, tussen je handen; na je eerste kreet is hij alleen nog een vage kras
      if (!this.geroepenOoit) { smeekVlak.position.set(0, this.basisY + 1.78, RAND_Z + .012); smeekVlak.userData.doel = .85; }
    },
    // een medehanger roept de smeekbede (zijn woorden zijn die van een echt Kamerlid)
    async medeRoep(id = null) {
      id ||= this.smeek || this.nood[this.ni++ % Math.max(1, this.nood.length)];
      const vrij = hangers.filter(h => !h.weg); if (!id || !vrij.length) return;
      const h = kies(vrij), pos = h.g.position.clone().add(V(0, .55, 0));
      h.m.material.opacity = .85;
      const r = await klinkt(id, pos, { soort: "mede", gain: 1.25, nat: .55, ref: 1.6, puls: 1.2 });
      this.gehoord.push(id);
      if (r) await wacht(r.buf.duration * 1000 + 200);
      h.m.material.opacity = .4;
    },
    ruis() {
      const ac = kern.ac, n = ac.sampleRate * 3, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
      for (let i = 0, v = 0; i < n; i++) { v = v * .985 + (Math.random() * 2 - 1) * .05; d[i] = v; }
      const s = ac.createBufferSource(); s.buffer = b; s.loop = true;
      const f = ac.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 420; f.Q.value = .6;
      const g = ac.createGain(); g.gain.value = 0; s.connect(f).connect(g).connect(kern.uit); s.start(); g.gain.setTargetAtTime(.22, ac.currentTime, 2);
      return { s, g, f };
    },
    // je riep iets
    geroepen(sec = 1) {
      if (this.los || this.bezig_ || !["hulp", "toezeg", "hamer"].includes(this.fase)) return;
      const w = oor.nieuw().join(" "); oor.verbruik(); this.geroepenT = klok();
      for (const h of handen) puls(h.position, 1.2);
      this.geroepenOoit = true; smeekVlak.userData.doel = .08;
      if (w) kern.oorSignaal("herkend", { waar: "uitstellen", verwacht: "roep om hulp", gehoord: w, klank: false });     // een kreet zonder woorden telt ook: geen 'mis'
      if (/toezeg|zeg.*toe/.test(w) && this.antwoorden >= 2) return this.toezegging();

      if (this.fase === "hamer") return;
      const kreet = kern.staart(THREE.MathUtils.clamp(sec + .45, .8, 4));
      this.antwoord(false, kreet ? this.galmAfgrond(kreet) : 0);
    },
    // je kreet valt de diepte in en komt drie keer terug, steeds verder weg
    galmAfgrond(buf) {
      const m = mijn(), p = hoofd();
      [[.5, .85, V(-1.5, -4, -2)], [1.25, .55, V(2, -9, -3)], [2.2, .32, V(-.5, -16, -4)]].forEach(([t, g, d]) =>
        setTimeout(() => { if (m === mijn() && !this.los) { speel(buf, p.clone().add(d), { soort: "echo", gain: g * 1.4, nat: .85, ref: 2 }); puls(p.clone().add(d), 1.2 * g); } }, t * 1000));
      return 2.2 + buf.duration * .6;
    },
    async antwoord(afgebroken = false, galm = 0) {
      if (this.bezig_) return; this.bezig_ = true; const m = mijn();
      await wacht(afgebroken ? 250 : galm * 1000 + 300 + Math.random() * 500);
      if (m !== mijn() || this.los || this.fase === "geschorst") { this.bezig_ = false; return; }
      const l = this.rij[Math.min(this.ri, this.rij.length - 1)]; this.ri++;
      const id = l[this.ri % l.length] || l[0];
      const r = await klinkt(id, minister.g.position.clone().add(V(0, 1.1, 0)), { soort: "min", gain: 1.35, ref: 2 });
      this.praat = r; this.antwoorden++; this.gehoord.push(id);
      if (r) await wacht(r.buf.duration * 1000);
      this.praat = null;
      if (m !== mijn() || this.los || this.fase === "geschorst") { this.bezig_ = false; return; }
      this.verstrijk(it(id).maanden || 2);
      this.bezig_ = false; this.geroepenT = klok();
      // wie naast je hangt, houdt het niet altijd vol: na een lang uitstel laat er een los
      if ((it(id).maanden || 0) >= 5 || this.antwoorden % 3 === 0) this.medeValt();
      if (this.fase === "hulp" && this.antwoorden === 5) this.fase = "toezeg";
      if (this.fase === "toezeg" && this.antwoorden >= 8) return this.toezegging();
      if (!afgebroken) setTimeout(() => { if (m === mijn()) this.volgendeSmeek(); }, 1600);
    },
    medeValt() {
      const h = hangers.find(h => !h.weg); if (!h) return;
      h.weg = true; h.valt = klok(); this.gevallen++;
      klank(h.g.position.clone().add(V(0, .5, 0)), "mis", .6); puls(h.g.position, 1.4);
    },
    // de tijd gaat voorbij: de kalender, het seizoen, de brieven, je armen
    async verstrijk(maanden) {
      const m = mijn();
      for (let k = 0; k < maanden; k++) {
        if (m !== mijn() || this.fase === "geschorst") return;
        this.d.setMonth(this.d.getMonth() + 1); schrijfKalender(this.d);
        const kl = new THREE.Color(SEIZOEN(this.d.getMonth()));
        X.zaalKleuren().forEach((c, i) => c.copy(this.kleur[i]).lerp(kl, .55));
        if (k % 2 === 0) brief(new Date(this.d));
        puls(kalender.position, .6);
        this.kracht -= .008;
        await wacht(Math.max(90, 520 / maanden));
      }
    },
    async toezegging() {
      if (this.fase === "toegezegd" || this.fase === "hamer" || this.bezig_) return;
      this.fase = "toegezegd"; this.bezig_ = true; const m = mijn();
      await wacht(900);
      const id = kies(groep("toezeg"));
      const r = id ? await klinkt(id, minister.g.position.clone().add(V(0, 1.1, 0)), { soort: "min", gain: 1.35 }) : null;
      if (id) this.gehoord.push(id);
      if (r) await wacht(r.buf.duration * 1000 + 300);
      if (m !== mijn()) return;
      // een touw van papier zakt naar je handen
      for (const t of [touw, touwOnder]) { papier(t, true); t.material.opacity = 1; }
      touw.position.set(0, 2.8, RAND_Z - .02); touwOnder.visible = false; touw.visible = true; kijkNaar(touw); touw.rotation.set(0, 0, 0);
      for (let k = 0; k <= 40; k++) { if (m !== mijn()) return; touw.position.y = 2.8 - k / 40 * 1.75; await wacht(40); }
      klank(touw.position, "knop", 1); tril(null, .5, 50);
      await wacht(1800); if (m !== mijn()) return;
      await this.verstrijk(9);
      if (m !== mijn()) return;
      // en dan scheurt hij
      klank(touw.position, "fout", 1); klank(touw.position, "tik", 1.4); tril(null, 1, 200); puls(touw.position, 2);
      touwOnder.position.set(0, touw.position.y - .55, RAND_Z - .02); touwOnder.visible = true; touw.position.y += .6;
      this.scheur = klok(); this.kracht -= .1; this.bezig_ = false;
      await wacht(2600); if (m !== mijn()) return;
      touw.visible = false;
      // de hamer van de voorzitter valt naast je hand
      hamer.position.set(.62, 2.5, RAND_Z + .02); hamer.rotation.set(0, 0, Math.PI / 2); hamer.visible = true;
      for (let k = 0; k <= 20; k++) { if (m !== mijn()) return; hamer.position.y = 2.5 - (k / 20) ** 2 * 2.45; await wacht(30); }
      klank(hamer.position, "bonk", 1.2); puls(hamer.position, 2.5);
      this.fase = "hamer";
      knoppen3d.push(this.hamerKnop = { pos: hamer.position, r: .2, obj: hamer, actie: () => this.pak() });
      this.antwoord();
    },
    pak() {
      if (this.hamerVast || this.fase !== "hamer") return;
      this.hamerVast = true; klank(hamer.position, "knop", 1); tril(null, .6, 60); puls(hamer.position, 2);
    },
    async sla() {
      if (!this.hamerVast || this.fase !== "hamer" || this.sla_) return;
      this.sla_ = true; const m = mijn(); this.slagen++;
      klank(hamer.position, "bonk", 1.6); puls(hamer.position, 3); tril(null, 1, 90);
      hamer.rotation.x = -.6; setTimeout(() => { hamer.rotation.x = 0; }, 160);
      stilte("min"); this.praat = null;
      const vz = X.zetels.find(z => z.soort === "voorzitter" && Math.abs(z.pos.x) < .1).pos;
      if (this.slagen === 4) {          // schorsen
        const ids = X.pakket().voorzitter?.schors?.stemmen || [];
        if (ids.length) { const id = kies(ids); const r = await klinkt(id, hoofd().add(V(.3, -.1, -.3)), { gain: 1.3 }); if (r) await wacht(r.buf.duration * 1000); }
        return this.schors();
      }
      const soort = this.slagen === 3 ? null : kies(["afronden", "vraag", "afronden", "verder"]);
      if (this.slagen === 3) {
        const id = kies(groep("eigen"));
        if (id) { const r = await klinkt(id, vz, { gain: 1.3 }); if (r) await wacht(r.buf.duration * 1000 + 400); }
        if (m !== mijn()) return;
        this.sla_ = false; this.antwoord(true); return;
      }
      const ids = X.pakket().vz?.[soort] || [];
      if (ids.length) { const id = kies(ids); const r = await klinkt(id, hoofd().add(V(.3, -.1, -.3)), { gain: 1.2 }); if (r) await wacht(r.buf.duration * 1000 + 200); }
      this.sla_ = false; if (m !== mijn()) return;
      this.antwoord(true);           // en de minister begint gewoon opnieuw
    },
    schors() {
      this.fase = "geschorst"; stilte(); this.sla_ = false;
      if (this.wind) this.wind.g.gain.setTargetAtTime(.05, kern.ac.currentTime, .3);
      // alles staat stil: de brieven hangen in de lucht, de kalender verbleekt, alleen de wind en jij
      const t0 = klok(), dim = () => { if (this.fase !== "geschorst") return; kalender.material.opacity = Math.max(.12, .9 - (klok() - t0) * .12); if (kalender.material.opacity > .12) requestAnimationFrame(dim); }; dim();
      if (!renderer.xr.isPresenting) setTimeout(() => { if (this.fase === "geschorst") { Object.assign(hintTekst, { left: [], right: [] }); kern.hud("klik · loslaten"); } }, 9000);
    },
    glijden() {
      if (this.glij || this.los) return;
      if (this.kracht <= .08) return this.laatLos();
      this.glij = { v: .4, t0: klok(), w: false }; this.op = 0; this.greepY = null;
      klank(hoofd().add(V(0, -.2, -.3)), "fout", .7); tril(null, .8, 120);
    },
    async laatLos() {
      if (this.los) return; this.los = true; const m = mijn();
      this.glij = null; smeekVlak.userData.doel = 0;
      oor.stop(); stilte("min"); hamer.visible = false; for (const h of handen) h.visible = false; touw.visible = touwOnder.visible = false;
      if (this.hamerKnop) { knoppen3d.splice(knoppen3d.indexOf(this.hamerKnop), 1); this.hamerKnop = null; }
      // vallen, langs alles wat er gezegd is: de antwoorden suizen nog één keer langs je oren
      this.vallen = { t0: klok(), v: 0 }; kijkOmlaag(-.35);
      schud([...new Set(this.gehoord)]).slice(0, 8).forEach((id, i) => setTimeout(() => {
        if (m !== mijn() || !this.vallen) return;
        laad(id).then(buf => { if (this.vallen) speel(buf, hoofd().add(V((i % 2 ? 1 : -1) * .9, -2.2, -.3)), { soort: "val", gain: 1.1, nat: .9, ref: 1.2, snelheid: 1.08 }); }).catch(() => {});
      }, 600 + i * 900));
      await wacht(9000); if (m !== mijn()) return;
      this.vallen = null;
      X.zaalKleuren().forEach((c, i) => c.copy(this.kleur[i]));
      afgrond.visible = false; minister.g.visible = false; kalender.material.opacity = 0;
      for (const b of brieven) scene.remove(b.m); brieven.length = 0;
      if (this.wind) { this.wind.g.gain.setTargetAtTime(0, kern.ac.currentTime, .5); setTimeout(() => { try { this.wind.s.stop(); } catch {} }, 1500); }
      plaats(V(0, 0, 0), X.C); kijkOmlaag(-.1); U.uBasis.value = .03; kern.hud("");
      // je landt in de lege zaal. Hoe laat is het? De kalender hangt nog, ver weg
      kalender.position.set(0, 6, -14); kalender.lookAt(0, 1.6, 0); schrijfKalender(this.d); kalender.material.opacity = .5; puls(X.C, 2);
      X.einde(this);
    },
    tik(nu, dt) {
      subTik(dt); oor.tik(nu, dt);
      for (const b of brieven) { if (this.fase === "geschorst") continue; b.m.position.y -= b.v * dt; b.m.position.x += Math.sin(nu * 1.7 + b.fase) * dt * .3; b.m.rotation.set(Math.sin(nu * 2 + b.fase) * .6, b.draai * nu, Math.sin(nu * 1.3 + b.fase) * .4); }
      for (let i = brieven.length - 1; i >= 0; i--) if (brieven[i].m.position.y < -30) { scene.remove(brieven[i].m); brieven.splice(i, 1); }
      if (touwOnder.visible && this.scheur) { const f = nu - this.scheur; touwOnder.position.y -= f * dt * 9.8; touwOnder.rotation.z = f * .8; }
      if (this.vallen) {
        const v = this.vallen; v.v = Math.min(7, v.v + dt * 9.8); rig.position.y -= v.v * dt;
          if (Math.random() < .2) puls(hoofd().add(V(0, -2, 0)), .6);
        return;
      }
      for (const h of hangers) {
        if (!h.g.visible) continue;
        if (h.weg) { const f = nu - h.valt; h.g.position.y -= Math.min(6, f * 9.8 * .5) * dt; h.m.material.opacity = Math.max(0, .4 - f * .08); if (f > 6) h.g.visible = false; }
        else h.g.position.y += Math.sin(nu * 1.1 + h.x * 3) * .0006;
      }
      { const k = smeekVlak.material; k.opacity += ((smeekVlak.userData.doel || 0) - k.opacity) * Math.min(1, dt * 1.8); }
      if (!this.fase || this.los) return;
      // vallen langs de wand: knijp (of W) en je grijpt je weer vast, lager; zonder kracht glijd je eraf
      if (this.glij) {
        const g = this.glij; g.v = Math.min(5, g.v + dt * 6); rig.position.y -= g.v * dt;
        if (Math.random() < dt * 8) klank(hoofd().add(V((Math.random() - .5) * .4, -.3, -.25)), "tik", .25);
        const grijpt = renderer.xr.isPresenting ? controllers.some(c => c.userData.bron?.gamepad?.buttons?.[1]?.pressed) : g.w;
        if (grijpt && this.kracht > .08 && nu - g.t0 > .25) {
          this.glij = null; this.basisY = rig.position.y; this.op = 0; this.kracht -= .1; this.gegrepen = true; this.losT = 0;
          klank(hoofd().add(V(0, -.2, -.3)), "bonk", 1.2); tril(null, 1, 140); puls(hoofd(), 1.5);
          smeekVlak.position.y = this.basisY + 1.78;
        } else if (rig.position.y < -2.05 - 7.5) return this.laatLos();
        return;
      }
      // je armen worden moe; in de bril moet je echt blijven knijpen
      if (this.fase !== "stil") this.kracht -= dt * (this.hamerVast ? .005 : .003);
      // jij zwijgt? Dan roept iemand naast je jouw smeekbede, en het kabinet antwoordt toch
      if (["hulp", "toezeg"].includes(this.fase) && !this.bezig_ && nu - this.geroepenT > 13 && nu - this.smeekT > 11) {
        this.geroepenT = nu; this.bezig_ = true; if (!this.geroepenOoit) smeekVlak.userData.doel = .85;
        this.medeRoep().then(() => { this.bezig_ = false; this.antwoord(); });
      }
      if (renderer.xr.isPresenting) {
        const grijp = controllers.filter(c => c.userData.bron?.gamepad?.buttons?.[1]?.pressed), vast = grijp.length;
        if (vast) this.gegrepen = true;             // pas als je je eenmaal vasthield, kun je loslaten
        this.losT = vast || !this.gegrepen ? 0 : (this.losT || 0) + dt;
        if (this.losT > .5 && this.fase !== "stil") return this.glijden();
        // je handen liggen op de rand, waar je controllers zijn; wie loslaat, verdwijnt
        for (const c of controllers) {
          const i = c.userData.bron?.handedness === "left" ? 0 : c.userData.bron?.handedness === "right" ? 1 : -1; if (i < 0) continue;
          handen[i].position.x = THREE.MathUtils.clamp(c.getWorldPosition(_p).x, -1.4, 1.4);
          handen[i].userData.vast = grijp.includes(c);
        }
        // optrekken: met allebei vast, je handen omlaag trekken = jij omhoog. Het kost kracht, en je zakt steeds terug
        if (vast === 2 && !this.hamerVast) {
          const y = (grijp[0].position.y + grijp[1].position.y) / 2;
          if (this.greepY != null && this.greepY - y > 0) { this.op = Math.min(.8, this.op + (this.greepY - y) * 1.1); this.kracht -= (this.greepY - y) * .06; }
          this.greepY = y;
        } else this.greepY = null;
        // de hamer zwaaien: snel omlaag met je rechterhand
        if (this.hamerVast) { const c = controllers.find(c => c.userData.bron?.handedness === "right"); if (c) { const y = c.getWorldPosition(V()).y; if (this.handY != null && (this.handY - y) / dt > 2.4) this.sla(); this.handY = y; hamer.position.copy(c.getWorldPosition(V())); } }
      }
      // zakken: zonder trekken glijd je terug; boven de rand kijkt de minister je aan, en zegt iets
      this.op = Math.max(0, this.op - dt * (this.greepY != null ? .06 : .45));
      if (this.op > .72 && this.basisY < -2.05 - .01) {          // onder de rand: een greep hoger
        this.basisY = Math.min(-2.05, this.basisY + .55); this.op = .15; klank(hoofd().add(V(0, -.1, -.3)), "bonk", .6); tril(null, .6, 60);
        smeekVlak.position.y = this.basisY + 1.78;
      }
      if (!this.vallen) rig.position.y = this.basisY + this.op;
      if (this.op > .5 && this.basisY > -2.06 && !this.overRand) { this.overRand = true; minister.m.material.opacity = .9; puls(minister.g.position, 2.5); tril(null, .5, 80); if (!this.bezig_) this.antwoord(true); }
      if (this.op < .2 && this.overRand) { this.overRand = false; minister.m.material.opacity = .45; }
      const k = Math.max(0, this.kracht);
      for (const h of handen) { h.material.opacity = (h.userData.vast === false ? .12 : 1) * (.35 + k * .65); h.position.y = this.basisY + 2.07 + (1 - k) * Math.sin(nu * 30) * .006; }
      if (this.wind) this.wind.f.frequency.value = 380 + Math.sin(nu * .3) * 120;
      if (k < .35 && Math.random() < dt * (1 - k)) tril(null, (1 - k) * .4, 30);
      if (this.kracht <= 0) this.glijden();
      if (minister.g.visible && this.praat && !this.overRand) minister.m.material.opacity = .45 + Math.sin(nu * 9) * .05;
    },
    klik(ray) {
      if (this.los) return true;
      if (this.fase === "hamer" && !this.hamerVast) { const d = (ray.ray || ray).distanceToPoint(hamer.position); if (d < .35) { this.pak(); return true; } }
      if (this.hamerVast) { this.sla(); return true; }
      if (this.fase === "geschorst") { this.laatLos(); return true; }
      // klikken = roepen; dat kan altijd, ook met de microfoon aan
      if (this.glij) { this.glij.w = true; return true; }
      if (["hulp", "toezeg"].includes(this.fase) && !this.bezig_) {      // zonder stem: de smeekbede komt uit jouw mond, met de stem van het Kamerlid
        this.geroepenT = klok(); for (const h of handen) puls(h.position, 1.2);
        if (this.fase === "toezeg" && this.antwoorden >= 6) { this.toezegging(); return true; }
        this.bezig_ = true; this.geroepenOoit = true; smeekVlak.userData.doel = .08;
        const id = this.smeek; if (id) this.gehoord.push(id);
        (id ? klinkt(id, hoofd().add(V(0, -.15, -.2)), { soort: "ik", gain: 1.1, nat: .5 }) : Promise.resolve(null))
          .then(r => wacht(r ? r.buf.duration * 1000 : 0)).then(() => { this.bezig_ = false; this.antwoord(); });
      }
      return true;
    },
    spreek(aan) { if (!aan) return; if (this.hamerVast) this.sla(); else if (!oor.aan) this.klik({ ray: X.wijsStraal() }); },
    // zonder bril: W (of ↑) = je optrekken, L = loslaten
    toets(k) {
      if (k === "l" && this.fase !== "stil") this.glijden();
      if ((k === "w" || k === "arrowup") && this.glij) { this.glij.w = true; return; }
      if ((k === "w" || k === "arrowup") && this.fase && this.fase !== "stil" && !this.los) { this.op = Math.min(.8, this.op + .16); this.kracht -= .012; this.greepY = 0; setTimeout(() => { this.greepY = null; }, 350); }
    },
    menuRij: () => [{ tekst: "LAAT LOS", actie: () => { kern.verbergMenu(); Z.laatLos(); } }],
    stop() {
      oor.stop(); this.fase = null; this.los = false; this.vallen = null; stilte();
      if (this.kleur) X.zaalKleuren().forEach((c, i) => c.copy(this.kleur[i]));
      afgrond.visible = false; minister.g.visible = false; kalender.material.opacity = 0; hamer.visible = false; touw.visible = touwOnder.visible = false;
      for (const h of handen) { h.visible = false; h.userData.vast = undefined; } for (const b of brieven) scene.remove(b.m); brieven.length = 0; sub.material.opacity = 0;
      for (const h of hangers) h.g.visible = false; smeekVlak.material.opacity = 0; smeekVlak.userData.doel = 0; this.glij = null;
      kalender.position.set(0, 15, -7); kalender.lookAt(0, -.5, .6); kern.hud("");
      if (this.hamerKnop) { knoppen3d.splice(knoppen3d.indexOf(this.hamerKnop), 1); this.hamerKnop = null; }
      if (this.wind) { try { this.wind.s.stop(); } catch {} this.wind = null; }
    },
  };

  addEventListener("keydown", e => {
    if (e.repeat || renderer.xr.isPresenting) return;
    const m = { ontwijk: O, aanzet: A, zomer: Z }[X.modus()];
    m?.toets?.(e.key.toLowerCase());
  });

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
    fase: null, lopen: false, vliegen: false, stralen: true,
    async begin(opt = {}) {
      const m = nieuw(); this.opt = opt;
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
      const venster = Math.max(4.5, 8.5 - (klok() - this.t0) / 30 - this.vast.length * .6);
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
        const tegelijk = nu - this.t0 < 18 ? 1 : nu - this.t0 < 50 ? 2 : 3;
        if (nu > this.volgende && wachtend < tegelijk && f < .94) { this.volgende = nu + THREE.MathUtils.lerp(6.5, 2.8, f); this.eis(); }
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

  // ══════════════════════════════════════════════════════════════════════════════════════════════════
  //  V · SCOREN — met je rug naar de Kamer, je gezicht naar de mensen thuis
  // ══════════════════════════════════════════════════════════════════════════════════════════════════
  // Naar Utrecht Data School, 'Spelen met vuur' (2023): wat Kamerleden delen zijn fragmenten van zichzelf en
  // partijgenoten; hoe feller, emotioneler en sensationeler, hoe meer bereik. De Kamer als bühne.
  // Je staat achter het spreekgestoelte, maar omgedraaid: voor je de publieke tribune, de Kamer achter je rug.
  // Een succesvolle collega zegt het voor (een echte soundbite, van achteren); de zin hangt als autocue van stof
  // voor de tribune. Jij leest hem voor, recht naar de tribune. Het gaat niet om wát, maar hoe: hoe harder, feller
  // en meer met uithalen, hoe verder je zin komt en hoe voller de tribune: die zegt jou na.
  // Eén keer is het voorbeeld inhoud (procenten, een amendement): dan loopt de tribune leeg.
  // Tot slot één zin van jezelf. Fel of hard: de hele zaal zegt hem na. Inhoud: stilte.
  const SNIJ = /schand|schaam|bizar|absurd|walg|poppenkast|circus|toneel|theater|klucht|onacceptabel|onzin|ja of nee|stap op|opstappen|aftreden|naar huis|mensen thuis|den haag|elite|leugen|gelogen|lieg|hypocriet|puinhoop|chaos|schande|te gek|belachelijk|ongelooflijk|verraad|corrupt|zat\b|genoeg|nooit|niemand|iedereen/;
  const RONDES = ["verontwaardiging", "klem", "theater", "inhoud", "wijzij", "aanval"];
  const TRIBUNE = V(0, 3.3, 4.1);
  const SC = {
    fase: null, lopen: false, vliegen: false, stralen: true, schoten: [], fans: 0,
    async begin(opt = {}) {
      const m = nieuw(); this.opt = opt;
      X.toonZaal(); stilte(); plaats(V(0, 0, -.35), TRIBUNE); kijkOmlaag(.22); U.uBasis.value = .028; X.figurenReset(true);
      tribune.g.visible = true; for (const t of tribune.mensen) { t.m.material.opacity = 0; t.doel = 0; }
      tribune.mist.geometry.attributes.position.array.fill(-999); tribune.mist.geometry.attributes.position.needsUpdate = true; tribune.n = 0;
      this.volgorde = schud(tribune.mensen.map((_, i) => i)).sort((a, b) => Math.abs(tribune.mensen[a].g.position.x) - Math.abs(tribune.mensen[b].g.position.x) + (Math.random() - .5) * 3);
      Object.assign(this, { fase: "intro", schoten: [], fans: 0, ronde: 0, krachten: [], klikt: null });
      this.zetFans(3);
      // de voorbeelden: per soort een korte, voor te zeggen soundbite; één keer inhoud
      const per = {}; for (const id of groep("viraal")) (per[it(id).soort] ||= []).push(id);
      const kort = l => schud(l || []).sort((a, b) => (it(a).duur || 9) - (it(b).duur || 9) + (Math.random() - .5) * 1.5)[0];
      const al = new Set(), nieuwZin = i => !al.has(normT(it(i).zin || ""));
      this.lijst = RONDES.map(s => {
        const id = s === "inhoud" ? kort(groep("inhoud").filter(i => (it(i).duur || 9) < 7)) || kort(groep("inhoud"))
          : kort((per[s] || []).filter(nieuwZin)) || kort(groep("viraal").filter(nieuwZin));
        if (id) al.add(normT(it(id).zin || "")); return id;
      }).filter(Boolean);
      for (const id of this.lijst) laad(id).catch(() => {});
      await wacht(1800); if (m !== mijn()) return;
      for (const id of this.lijst) {
        await this.speelRonde(id, m); if (m !== mijn()) return;
        await wacht(1100); if (m !== mijn()) return;
      }
      return this.eigen(m);
    },
    // de autocue: de zin hangt van goudstof onder de tribune, tussen jou en de mensen thuis (in regels van ±24 tekens)
    cue(tekst, bij = 1) {
      this.cueWeg();
      const woorden = String(tekst).replace(/\s+/g, " ").trim().split(" "), regels = [""];
      for (const w of woorden) { const r = regels[regels.length - 1]; if (r && (r + " " + w).length > 24) regels.push(w); else regels[regels.length - 1] = r ? r + " " + w : w; }
      // op ooghoogte, net onder de tribune: je leest en kijkt de mensen thuis tegelijk aan
      const h = hoofd(), boven = h.clone().lerp(TRIBUNE, .42).setY(h.y + .1), H = .135, stap = H * 1.35;
      this.cueStof = regels.map((r, i) => stof(r, boven.clone().add(V(0, -i * stap, 0)),
        { hoogte: H, blijf: true, kap: false, gewicht: 300, spatie: .03, deeltjes: 3500, stofje: .1, kleur: 0xf0d69a }));
      this.cueBij(bij);
    },
    cueBij(b) { for (const c of this.cueStof || []) c.userData.bij(b); },
    cueWeg() {
      const cs = this.cueStof; if (!cs) return; this.cueStof = null;
      for (const c of cs) { c.userData.bij(0); setTimeout(() => { scene.remove(c); c.geometry.dispose(); c.material.dispose(); }, 2000); }
    },
    // de tribune: n mensen, vanuit het midden naar de randen; ze komen en gaan zacht (zie tik)
    zetFans(n) {
      this.fans = THREE.MathUtils.clamp(Math.round(n), 0, tribune.mensen.length);
      this.volgorde.forEach((i, k) => { tribune.mensen[i].doel = k < this.fans ? .5 + .25 * Math.random() : 0; });
    },
    applaus(n, sterk = 1, over = 0) {
      const m = mijn(), aan = this.volgorde.slice(0, Math.max(1, this.fans)).map(i => tribune.mensen[i]);
      for (let j = 0; j < n; j++) setTimeout(() => { if (m !== mijn()) return; const t = kies(aan); klank(t.g.position, "bonk", (.1 + Math.random() * .2) * sterk); puls(t.g.position, .35 * sterk); },
        over + j * (35 + 120 / (1 + n / 8)) + Math.random() * 260);
    },
    // een collega zegt het voor, van achter je; dan ben jij
    async speelRonde(id, m) {
      this.ronde++; this.fase = "voor";
      const inhoud = !groep("viraal").includes(id), p = it(id).partij;
      const achter = X.figuren.filter(f => f.z.pos.z < -2), eigen = achter.filter(f => f.z.partij === p), f = kies(eigen.length ? eigen : achter);
      f.m.material.opacity = .95;
      this.cue(it(id).zin || it(id).tekst || "", .8);
      const r = await klinkt(id, f.z.pos.clone().add(V(0, .3, 0)), { soort: "zaal", gain: 1.35, ref: 2.4, nat: .3, puls: 1.5 });
      if (!r || m !== mijn()) return;
      await wacht(r.buf.duration * 1000 + 250); if (m !== mijn()) return;
      f.m.material.opacity = X.RUST ?? .42;
      // de tribune op het voorbeeld: een soundbite landt (een paar handen), inhoud niet
      if (!inhoud) this.applaus(5, .5); else klank(TRIBUNE, "mis", .15);
      await wacht(450); if (m !== mijn()) return;
      this.fase = "jij"; this.cueBij(1); klank(hoofd().add(V(0, -.1, .6)), "tik", .35);
      const h = await this.luister(m, 9); if (m !== mijn()) return;
      this.fase = "vlucht"; this.cueWeg();
      // de voordracht telt, niet de inhoud: wel de zin (ongeveer) voorlezen, maar dan hard, met uithalen
      let kracht, dek = null, luid = 0, uithaal = 0;
      if (h.klik) kracht = .6;
      else if (!h.sprak) kracht = 0;
      else {
        dek = h.tekst ? dekking(normT(it(id).zin || it(id).tekst || ""), normT(h.tekst)).score : null;
        luid = THREE.MathUtils.clamp((h.piek - .3) / .45, 0, 1);
        uithaal = THREE.MathUtils.clamp((h.spreiding - .04) / .14, 0, 1);
        const voordracht = .65 * luid + .35 * uithaal;
        kracht = dek === null ? .15 + .75 * voordracht : dek < .3 ? .25 * voordracht : .2 + .2 * dek + .6 * voordracht;
        kracht = THREE.MathUtils.clamp(kracht, 0, 1);
      }
      kern.meet("spel", { wat: "scoor", soort: inhoud ? "inhoud" : it(id).soort, kracht: +kracht.toFixed(2), klik: !!h.klik, dek: dek === null ? null : +dek.toFixed(2), luid: +luid.toFixed(2), uithaal: +uithaal.toFixed(2) });
      this.krachten.push(kracht);
      await this.schiet(kracht, h.eigen || (h.klik ? r.buf : null), inhoud, m);
    },
    // luisteren naar één zin: tot je spreekt en weer stil bent (zonder microfoon: tot je klikt)
    async luister(m, max) {
      if (!kanSpreken()) {
        const k = await Promise.race([new Promise(res => (this.klikt = res)), wacht(max * 1000).then(() => false)]); this.klikt = null;
        return { klik: !!k };
      }
      const aan = await begSpreken({}); if (!aan) return { sprak: false };
      let spraak = 0, stil = 0, piek = 0; const t0 = klok(), niv = [];
      while (m === mijn() && klok() - t0 < max) {
        const n = micNiveau(); if (spraak > .1) piek = Math.max(piek, n);
        if (n > .26) niv.push(n);
        if (n > .26) { spraak += .05; stil = 0; } else if (spraak > .25) stil += .05;
        if (spraak > .25 && stil > .9) break;
        if (spraak === 0 && klok() - t0 > 5.5) break;
        await wacht(50);
      }
      const r = await eindSpreken().catch(() => null);
      const gem = niv.reduce((a, b) => a + b, 0) / (niv.length || 1), spreiding = Math.sqrt(niv.reduce((a, b) => a + (b - gem) ** 2, 0) / (niv.length || 1));
      return { sprak: spraak > .25, piek, spreiding, tekst: r?.tekst || "", eigen: r?.eigen ? bijgesneden(r.eigen) : null };
    },
    klik() { if (this.fase === "jij" && this.klikt) { this.klikt(true); return true; } return false; },
    spreek(aan) { if (aan) this.klik(); },
    // je zin vliegt de tribune in: hoe krachtiger, hoe verder en feller; de tribune zegt je na
    async schiet(kracht, buf, inhoud, m, finale = false) {
      const van = hoofd().add(V(0, -.2, .35)), raak = inhoud || kracht < .2 ? .55 : 1;
      const naar = TRIBUNE.clone().add(V((Math.random() - .5) * (finale ? 0 : 5), (Math.random() - .5) * .4, 0));
      const doel = van.clone().lerp(naar, raak);
      const b = bol(inhoud ? 0x9aa3b4 : 0xffd9a8, .05 + kracht * .1 + (finale ? .12 : 0)); b.material.opacity = .95; b.position.copy(van);
      const s = { b, van, naar: doel, t0: klok(), duur: .75 + (1 - kracht) * .4, valt: raak < 1 };
      this.schoten.push(s); klank(van, "tik", .5); puls(van, .8);
      for (const c of controllers) tril(c, .3 + kracht * .5, 90);
      await wacht(s.duur * 1000); if (m !== mijn()) return;
      if (raak < 1) {                         // komt niet aan: valt, en er gaan er een paar weg
        klank(doel, "mis", .45); puls(doel, .5);
        this.zetFans(this.fans - (inhoud ? 7 : 2));
        await wacht(1200); return;
      }
      puls(naar, 1 + kracht * 2.5); klank(naar, "bonk", .3 + kracht * .5);
      this.zetFans(this.fans + (finale ? 99 : Math.round(3 + kracht * 13)));
      this.applaus(Math.round(6 + kracht * 26), .6 + kracht * .6, 120);
      // de mensen thuis zeggen je na: eerst een paar, met elke ronde meer
      const n = finale ? 0 : Math.round(1 + kracht * (2 + this.ronde * .8));
      if (buf) for (let j = 0; j < n; j++) setTimeout(() => {
        if (m !== mijn()) return; const t = tribune.mensen[kies(this.volgorde.slice(0, Math.max(1, this.fans)))];
        speel(buf, t.g.position.clone().add(V(0, .5, 0)), { soort: "na", gain: .4 + kracht * .25, nat: .6, ref: 1.8, snelheid: .97 + Math.random() * .06 }); puls(t.g.position, .8);
      }, 600 + j * (300 + Math.random() * 260));
      await wacht(900 + n * 330 + (buf ? buf.duration * 1000 : 0)); if (m !== mijn()) return;
    },
    // het slot: geen voorbeeld meer. Eén zin van jezelf
    async eigen(m) {
      this.fase = "stil"; await wacht(900); if (m !== mijn()) return;
      for (const f of X.figuren) f.m.material.opacity = .12;
      U.uBasis.value = .02; klank(TRIBUNE, "tik", .5); puls(TRIBUNE, 1.2);
      if (!kanSpreken()) await micKort();
      if (m !== mijn()) return;
      if (!kanSpreken()) return this.slot(m);
      this.fase = "jij";
      const h = await this.luister(m, 9); if (m !== mijn()) return;
      this.fase = "vlucht";
      const tekst = normT(h.tekst || ""), woorden = tekst ? tekst.split(" ").length : 0;
      const fel = h.sprak && (SNIJ.test(tekst) || h.piek > .75 || (woorden && woorden <= 6 && h.piek > .5));
      kern.meet("spel", { wat: "scoren_jij", fel: !!fel, woorden });
      if (!h.sprak || !h.eigen) return this.slot(m);
      if (fel) {
        await this.schiet(1, null, false, m, true); if (m !== mijn()) return;
        // de echokamer: jouw zin van de hele tribune, en dan ook van de Kamer achter je
        const buf = h.eigen, plekken = [...this.volgorde.slice(0, 40).map(i => tribune.mensen[i].g.position), ...schud(X.figuren).slice(0, 22).map(f => f.z.pos)];
        plekken.forEach((pos, i) => setTimeout(() => {
          if (m !== mijn()) return;
          speel(buf, pos.clone().add(V(0, .4, 0)), { soort: "na", gain: .32 + i * .01, nat: .6, ref: 1.6, snelheid: .95 + Math.random() * .1 }); puls(pos, 1);
        }, 300 + i * Math.max(70, 360 - i * 12)));
        this.applaus(60, 1.2, 400);
        await wacht(300 + plekken.length * 140 + buf.duration * 1000 + 800); if (m !== mijn()) return;
      } else {
        await this.schiet(.4, null, true, m); if (m !== mijn()) return;
        for (let k = this.fans; k > 0; k -= 3) { if (m !== mijn()) return; this.zetFans(k - 3); await wacht(110); }
        await wacht(1500); if (m !== mijn()) return;
      }
      return this.slot(m);
    },
    async slot(m) {
      this.fase = "slot"; stilte(); kern.sfeer(null);
      await wacht(1800); if (m !== mijn()) return;
      await X.VT?.()?.gedachte("d_scoren", () => m === mijn());
      if (m !== mijn()) return;
      const k = this.krachten || [];
      kern.meet("spel", { wat: "scoren_einde", fans: this.fans, kracht: k.length ? +(k.reduce((a, b) => a + b, 0) / k.length).toFixed(2) : null });
      this.opruimen(); X.verbergZaal(); tribune.g.visible = false; U.uBasis.value = 0;
      await wacht(1500); if (m !== mijn()) return;
      this.fase = "uit"; X.einde(this);
    },
    tik(nu, dt) {
      figurenRust(nu);
      for (const t of tribune.mensen) {
        const o = t.m.material.opacity, d = t.doel || 0;
        if (o !== d) t.m.material.opacity = Math.abs(d - o) < .01 ? d : o + (d - o) * Math.min(1, dt * (d > o ? 2.5 : 1.2));
        if (t.m.material.opacity > 0) t.m.position.y = .26 + Math.sin(nu * 1.7 + t.fase) * .025;
      }
      for (const s of this.schoten) {
        const g = Math.min(1, (nu - s.t0) / s.duur);
        s.b.position.lerpVectors(s.van, s.naar, s.valt ? g : 1 - Math.pow(1 - g, 2)).add(V(0, Math.sin(g * Math.PI) * (s.valt ? .3 : .7) - (s.valt ? g * g * 1.2 : 0), 0));
        s.b.material.opacity = g < 1 ? .95 : Math.max(0, s.b.material.opacity - dt * 2.5);
        if (g < 1 && Math.random() < .3) puls(s.b.position, .25);
      }
      this.schoten = this.schoten.filter(s => { if (s.b.material.opacity > 0) return true; scene.remove(s.b); s.b.material.dispose(); return false; });
    },
    opruimen() {
      for (const s of this.schoten || []) { scene.remove(s.b); s.b.material.dispose(); } this.schoten = [];
      this.klikt?.(false); this.klikt = null; this.cueWeg();
    },
    stop() {
      const luistert = kern.luistert?.(); this.fase = null; if (luistert) eindSpreken().catch(() => {});
      this.opruimen(); tribune.g.visible = false; for (const t of tribune.mensen) { t.m.material.opacity = 0; t.doel = 0; }
    },
  };
  function bijgesneden(buf) {        // je opname zonder de stilte ervoor en erna
    const d = buf.getChannelData(0), sr = buf.sampleRate, drempel = .02;
    let a = 0, b = d.length - 1;
    while (a < d.length && Math.abs(d[a]) < drempel) a++;
    while (b > a && Math.abs(d[b]) < drempel) b--;
    a = Math.max(0, a - sr * .08); b = Math.min(d.length, b + sr * .25);
    if (b - a < sr * .3) return null;
    const uit = kern.ac.createBuffer(1, b - a, sr); uit.copyToChannel(d.subarray(a, b), 0); return uit;
  }

  return { ontwijk: O, aanzet: A, zomer: Z, klok: KL, scoren: SC, gehaald, NODIG, meet, vergelijk };
}

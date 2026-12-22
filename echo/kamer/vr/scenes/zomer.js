// NA DE ZOMER (oud): je hangt aan de rand en roept om hulp; het kabinet komt erop terug.
import {
  THREE, klok, wacht, kies, schud, datum, V, scene, rig, renderer, U, puls, lijnMateriaal, lijnen, poly, doos,
  schrijf, kijkNaar, laad, speel, stilte, klank, hintTekst, knoppen3d, tril, plaats, kijkOmlaag, kanSpreken, hoofd,
  controllers,
} from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";

export function maakZomer(X, kist) {
  const {
    geest, vlak, bol, nieuw, minister, groep, it, mijn, micKort, oor, klinkt, subTik, _p, sub, O, A,
  } = kist;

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

  return {
    papier, Z,
  };
}

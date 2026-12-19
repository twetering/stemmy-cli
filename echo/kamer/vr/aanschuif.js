// AANSCHUIVEN (speeltuin) — je schuift aan bij een talkshow. Jij bent de gast: een staatssecretaris, een vicepremier,
// een minister. De presentator stelt de echte vragen uit een echte uitzending (Sven op 1, via gehoord.de/media).
// Het rode lampje van de camera draait naar jou, de studio wordt stil, en dan ben jij.
//
//   zwijg je   dan komen de woorden die op deze stoel echt gezegd zijn uit jouw borst: het archief antwoordt voor je
//   antwoord je  dan hoor je daarna, van achter je in het donker, hoe zij het toen zei (zei je hetzelfde: goud)
//   ontwijk je   ('daar kom ik op terug', 'daar ga ik niet over') dan dringt de presentator aan, met zijn eigen woorden
//   praat je te lang  dan word je onderbroken
//   na afloop  de lampen uit; één zin van jou komt terug zoals hij werd uitgezonden, en de Kamer zegt je na
//
// Los te halen: app.js laadt dit alleen in de speeltuin, met een dynamische import; de clips komen van
// /kamer/talkshow/ (talkshow.py, gebouwd volgens talkshow_regie.json). Je stem blijft in je browser.
import {
  THREE, V, scene, U, puls, lijnMateriaal, lijnen, poly, cirkel, doos, klok, wacht, kies, schud, audio, speel, stilte, klank,
  plaats, kijkOmlaag, hoofd, kanSpreken, begSpreken, eindSpreken, micNiveau, micAan, renderer, gloed,
} from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";
import { dekking } from "/kamer/vr/match.js";

const JIJ_WACHT = 4.5;          // zo lang mag het stil zijn voor het archief het van je overneemt
const TE_LANG = 13;             // langer praten = onderbroken worden
const ONTWIJK = /\bterug\b|vooruit|goede vraag|terechte vraag|zoals ik al|al gezegd|niet over|niet aan mij|daar ga ik niet|kan ik niet(s)? over|geen uitspraken/;

export function maakAanschuiven(X) {
  const mijn = () => X.bezig(), nieuw = () => X.nieuw();
  // ── clips: los van de Kamerclips, van /kamer/talkshow/ ──
  const bufs = new Map();
  const laad = c => {
    if (!c) return Promise.resolve(null);
    if (!bufs.has(c.clip)) bufs.set(c.clip, fetch(`/kamer/talkshow/clip/${c.clip}`).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status))
      .then(a => kern.ac.decodeAudioData(a)).catch(() => { bufs.delete(c.clip); return null; }));
    return bufs.get(c.clip);
  };
  let pakket = null;
  const haalPakket = () => pakket ? Promise.resolve(pakket) : fetch("/kamer/talkshow/pakket.json").then(r => r.json()).then(j => (pakket = j)).catch(() => null);

  // ═══════════════════════════════════════════════════════════════════
  //  de studio: een ronde tafel, de presentator tegenover je, camera's, een lichtbrug, publiek op de tribune
  // ═══════════════════════════════════════════════════════════════════
  const studio = new THREE.Group(); studio.visible = false; scene.add(studio);
  const T = V(0, .74, -1.3), R = .78;
  const MOND = V(0, 1.2, -2.42), MIJN_MIC = V(.17, 1.0, -.5), HUN_MIC = V(-.1, 1.08, -2.12);
  const CAM = V(1.45, 1.28, -1.75);
  const vast = [], fijn = [];
  poly(cirkel(T, R, .74, 72), vast); poly(cirkel(T, R - .03, .7, 72), fijn);
  poly(cirkel(T, .22, .02, 24), fijn); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; poly([[T.x + Math.cos(a) * .22, .02, T.z + Math.sin(a) * .22], [T.x + Math.cos(a) * .12, .7, T.z + Math.sin(a) * .12]], fijn); }
  const arm = (voet, kop) => {       // een microfoonarm: voet op tafel, knik, kop
    const k = V((voet.x + kop.x) / 2, kop.y + .08, (voet.z + kop.z) / 2);
    poly([[voet.x, .74, voet.z], [voet.x, k.y, voet.z], [kop.x, kop.y, kop.z]], vast);
    for (const dy of [-.03, .03]) poly(cirkel(kop, .02, kop.y + dy, 12), vast);
  };
  arm(V(.3, .74, -.62), MIJN_MIC); arm(V(-.3, .74, -2.0), HUN_MIC);
  for (const [x, z, ry] of [[0, -2.55, 0], [0, .12, Math.PI]]) {        // twee stoelen: die van hem en die van jou
    const k = ry ? -1 : 1;
    poly([[x - .25, .46, z], [x + .25, .46, z], [x + .25, .46, z - .45 * k], [x - .25, .46, z - .45 * k], [x - .25, .46, z]], fijn);
    poly([[x - .25, .46, z - .45 * k], [x - .25, 1.0, z - .5 * k], [x + .25, 1.0, z - .5 * k], [x + .25, .46, z - .45 * k]], fijn);
  }
  // camera's op statieven
  const camera3d = (c, naar) => {
    for (const a of [0, 2.1, 4.2]) poly([[c.x + Math.cos(a) * .32, 0, c.z + Math.sin(a) * .32], [c.x, c.y - .22, c.z]], fijn);
    const d = naar.clone().sub(c).setY(0).normalize(), z = c.clone().addScaledVector(d, .2);
    doos(c.x - .14, c.x + .14, c.y - .14, c.y + .14, c.z - .14, c.z + .14, vast);
    doos(z.x - .06, z.x + .06, c.y - .06, c.y + .06, z.z - .06, z.z + .06, fijn);       // de lens, jouw kant op
  };
  camera3d(CAM, V(0, 1.2, 0)); camera3d(V(-1.5, 1.3, -.4), MOND); camera3d(V(.2, 1.5, 1.7), T);
  // de lichtbrug
  for (const y of [3.35, 3.6]) poly([[-3, y, -4.2], [3, y, -4.2], [3, y, 1.2], [-3, y, 1.2], [-3, y, -4.2]], fijn);
  for (let x = -3; x <= 3; x += 1) { poly([[x, 3.35, -4.2], [x, 3.6, -4.2]], fijn); poly([[x, 3.35, 1.2], [x, 3.6, 1.2]], fijn); }
  poly([[-3, 3.35, -1.5], [3, 3.35, -1.5]], fijn);
  // de tribune achter de presentator
  for (let r = 0; r < 3; r++) { const z = -4.6 - r * .7, y = r * .35; poly([[-3.4, y, z + .35], [3.4, y, z + .35], [3.4, y + .35, z + .35], [-3.4, y + .35, z + .35]], fijn); }
  poly(cirkel(V(0, 0, -1.2), 3.1, 0, 96), fijn);
  studio.add(lijnen(vast, lijnMateriaal(0xefe8dc, 5)), lijnen(fijn, lijnMateriaal(0xb9b2a6, 2.2)));

  // spots: een kegel van lijnen. Op jou gericht worden ze feller naarmate de stilte duurt
  const spots = [];
  function spot(van, naar, r, kleur) {
    const s = [], m = lijnMateriaal(kleur, 0);
    poly(cirkel(van, .09, van.y, 14), s);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + .2; poly([[van.x + Math.cos(a) * .09, van.y, van.z + Math.sin(a) * .09], [naar.x + Math.cos(a) * r, naar.y, naar.z + Math.sin(a) * r]], s); }
    poly(cirkel(naar, r, naar.y, 36), s);
    const l = lijnen(s, m); studio.add(l); const o = { m, doel: 0, nu: 0 }; spots.push(o); return o;
  }
  const opJou = [spot(V(-1.1, 3.35, .6), V(0, 0, .05), .55, 0xffe2b0), spot(V(1.1, 3.35, .6), V(0, 0, .05), .5, 0xffe2b0)];
  const opHem = spot(V(0, 3.35, -3.5), V(0, .95, -2.6), .42, 0xd8e2ff);
  const opTribune = [spot(V(-2.2, 3.35, -3.8), V(-1.8, .2, -5.5), 1.1, 0xb9c4e8), spot(V(2.2, 3.35, -3.8), V(1.8, .2, -5.5), 1.1, 0xb9c4e8)];

  // rode lampjes: op de camera die naar jou kijkt (tally) en op je microfoon (zoals in de Kamer: rood = je bent te horen)
  const rood = (pos, s) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: gloed(), color: 0xff3b30, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); m.position.copy(pos); m.scale.setScalar(s); studio.add(m); return m; };
  const tally = rood(CAM.clone().add(V(0, .2, 0)), .16), tallyHem = rood(V(-1.5, 1.5, -.4), .14), micLamp = rood(MIJN_MIC, .05);

  // geesten: de presentator, twee tafelgasten, het publiek
  const geest = (pos, naar, s, op) => {
    const m = new THREE.Points(X.GEEST_VORM, new THREE.PointsMaterial({ map: gloed(), size: .03, vertexColors: true, color: 0xd6dcef, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending }));
    const g = new THREE.Group(); g.add(m); m.position.y = .26; g.scale.setScalar(s); g.position.copy(pos); g.lookAt(naar.x, pos.y, naar.z); studio.add(g);
    return { g, m, rust: op, fase: Math.random() * 7 };
  };
  const hem = geest(V(0, .6, -2.5), V(0, .6, 0), 1.5, .32);
  const gasten = [geest(V(-1.05, .6, -1.45), V(0, .6, -1.3), 1.4, .1), geest(V(1.05, .6, -1.45), V(0, .6, -1.3), 1.4, .1)];
  const publiek = [];
  for (let r = 0; r < 3; r++) for (let i = 0; i < 11; i++) publiek.push(geest(V(-3 + i * .6 + (r % 2) * .3, .3 + r * .35, -4.75 - r * .7), V(0, 1, 0), 1.25, .1));

  // ═══════════════════════════════════════════════════════════════════
  //  de uitzending
  // ═══════════════════════════════════════════════════════════════════
  const borst = () => hoofd().add(V(0, -.2, -.1));
  const achterJe = () => hoofd().add(V((Math.random() - .5) * 1.4, .5, 2.6));
  let spreektHij = 0;

  async function zeg(c, pos, o = {}) {           // een clip afspelen en wachten tot hij uit is (of de ronde voorbij)
    const m = mijn(), buf = await laad(c);
    if (!buf || m !== mijn()) return false;
    const v = speel(buf, pos, { soort: o.soort || "show", gain: o.gain ?? 1.15, nat: o.nat ?? .18, ref: o.ref ?? 1.6, filter: o.filter });
    const eind = klok() + buf.duration;
    if (o.hij) spreektHij = eind;
    while (klok() < eind) {
      puls(pos, o.puls ?? .55);
      await wacht(260);
      if (m !== mijn()) { try { v.bron.stop(); } catch {} return false; }
    }
    return true;
  }

  // jij bent aan de beurt: luisteren tot je klaar bent, zwijgt, of te lang praat. Je stem blijft hier (eigen = je opname)
  async function beurt(wachtTot = JIJ_WACHT, teLang = TE_LANG) {
    const m = mijn();
    S.fase = "jij"; S.jijT0 = klok();
    if (S.nep?.length) { const n = S.nep.shift(); await wacht(1500); S.fase = "luistert"; return { soort: "gezegd", eigen: null, sec: 3, ...n }; }    // testen zonder microfoon (console: ek.T.nep = [{tekst}])
    let tekst = "", begon = 0, spraak = 0, woordT = 0, n = 0;
    const luistert = kanSpreken() && await begSpreken({ opDeel: t => { tekst = t; } });
    while (m === mijn()) {
      await wacht(90);
      const nu = klok(), niv = luistert ? micNiveau() : 0, w = tekst.split(/\s+/).filter(Boolean).length;
      if (niv > .28) { begon ||= nu; spraak = nu; }
      if (w !== n) { n = w; woordT = nu; begon ||= nu; }
      if (!begon && nu - S.jijT0 > wachtTot) break;
      if (begon && nu - begon > teLang) { S.fase = "telang"; break; }
      if (begon && nu - Math.max(spraak, begon) > 1.35 && nu - (woordT || begon) > 1.1) break;
    }
    const telang = S.fase === "telang";
    S.fase = "luistert";
    const r = luistert ? await eindSpreken().catch(() => null) : null;
    if (m !== mijn()) return null;
    tekst = (r?.tekst ?? tekst ?? "").trim();
    return { soort: telang ? "telang" : begon ? "gezegd" : "zwijgt", tekst, eigen: begon ? r?.eigen : null, sec: begon ? klok() - begon : 0 };
  }

  const S = {
    fase: null, lopen: false, vliegen: false, stralen: true,
    async begin() {
      const m = nieuw();
      audio(); stilte();
      X.verbergZaal(); studio.visible = true; X.figurenReset(false);
      U.uBasis.value = .03;
      plaats(V(0, renderer.xr.isPresenting ? 0 : -.36, .1), V(0, 1.1, -2)); kijkOmlaag(-.1);
      for (const s of spots) s.doel = s.nu = 0; opHem.doel = 2.6; for (const s of opTribune) s.doel = 1.6;
      tally.material.opacity = tallyHem.material.opacity = micLamp.material.opacity = 0;
      Object.assign(this, { fase: "studio", jij: [], gezegd: [] });
      const p = await haalPakket();
      if (m !== mijn()) return;
      if (!p?.tafels?.length) { X.einde?.(); return; }
      const i = (+localStorage.getItem("ek-aanschuif") || 0) % p.tafels.length;
      localStorage.setItem("ek-aanschuif", String(i + 1));
      const t = this.tafel = p.tafels[i];
      laad(t.intro); t.paren.slice(0, 2).forEach(x => { laad(x.vraag); laad(x.antwoord); });
      kern.sfeer("zaal", .1);
      if (!kanSpreken()) await Promise.race([micAan(), wacht(3000)]);
      await wacht(2600); if (m !== mijn()) return;
      // de vloermanager telt af: drie tikken, en de zaal valt stil
      kern.sfeer("zaal", .03);
      for (let k = 0; k < 3; k++) { klank(V(-1.6, 1.4, -.9), "tik", .5); await wacht(620); if (m !== mijn()) return; }
      tallyHem.material.opacity = .9;
      if (t.intro) await zeg(t.intro, MOND, { hij: true });
      if (m !== mijn()) return;
      // goedemorgen: het lampje draait naar jou
      tallyHem.material.opacity = 0; tally.material.opacity = .95;
      const groet = await beurt(3.2, 5);
      if (m !== mijn()) return;
      if (groet?.tekst && /morgen|hallo|dag\b|goeie|dank/.test(groet.tekst.toLowerCase())) kern.oorSignaal("herkend", { waar: "aanschuiven", verwacht: "goedemorgen", gehoord: groet.tekst, klank: false });
      for (const [k, paar] of t.paren.entries()) {
        if (m !== mijn()) return;
        t.paren.slice(k + 1, k + 2).forEach(x => { laad(x.vraag); laad(x.antwoord); });
        await this.paar(paar, m);
      }
      if (m !== mijn()) return;
      await this.slot(m);
    },
    async paar(p, m) {
      // de vraag: het lampje op hem, de spot op jou komt al op
      tally.material.opacity = 0; tallyHem.material.opacity = .9; this.fase = "vraag";
      for (const s of opJou) s.doel = 1.5;
      await zeg(p.vraag, MOND, { hij: true });
      if (m !== mijn()) return;
      tallyHem.material.opacity = 0; tally.material.opacity = .95;
      let b = await beurt();
      if (!b) return;
      if (b.tekst) this.gezegd.push(b);
      if (b.soort === "gezegd" && ONTWIJK.test(b.tekst.toLowerCase()) && this.tafel.aandringen.length) {
        // je ontweek de vraag: hij dringt aan, en je krijgt nog één kans
        kern.oorSignaal("herkend", { waar: "aanschuiven", verwacht: "ontwijken", gehoord: b.tekst, klank: false });
        tally.material.opacity = 0; tallyHem.material.opacity = .9;
        await zeg(kies(this.tafel.aandringen), MOND, { hij: true, gain: 1.3 });
        if (m !== mijn()) return;
        tallyHem.material.opacity = 0; tally.material.opacity = .95;
        b = await beurt(3.6, 9); if (!b) return;
        if (b.tekst) this.gezegd.push(b);
      }
      tally.material.opacity = .35;
      for (const s of opJou) s.doel = 1;
      if (b.soort === "telang") {
        // te lang: hij onderbreekt je, en gaat door
        const c = this.tafel.aandringen.length ? kies(this.tafel.aandringen) : null;
        if (c) await zeg(c, MOND, { hij: true, gain: 1.35 });
        await wacht(500); return;
      }
      if (b.soort === "zwijgt") {
        // het archief antwoordt voor je, uit je eigen borst: droog, dichtbij
        stilte("show");
        await zeg(p.antwoord, borst(), { gain: 1.55, nat: .1, ref: 1, puls: .9, soort: "ik" });
        await wacht(650); return;
      }
      // je antwoordde. Zei je wat zij zei? Dan valt het samen: goud. Anders: zo klonk het toen, van achter je
      const d = dekking(p.woorden || "", b.tekst);
      if (d.score >= .3 && d.inhoud >= 1) {
        kern.oorSignaal("herkend", { waar: "aanschuiven", verwacht: p.woorden, gehoord: b.tekst, score: d.score, klank: false });
        await zeg(p.antwoord, borst(), { gain: 1.2, nat: .45, ref: 1, puls: 1.2, soort: "ik" });
      } else {
        if (this.tafel.knik.length && Math.random() < .4) { await zeg(kies(this.tafel.knik), MOND, { hij: true }); if (m !== mijn()) return; }
        await wacht(350);
        await zeg(p.antwoord, achterJe(), { gain: .85, nat: .75, ref: 2.4, filter: 5200, puls: .4, soort: "archief" });
      }
      await wacht(700);
    },
    async slot(m) {
      this.fase = "slot";
      if (this.tafel.slot) await zeg(this.tafel.slot, MOND, { hij: true });
      else if (this.tafel.knik.length) await zeg(kies(this.tafel.knik), MOND, { hij: true });
      if (m !== mijn()) return;
      // de lampen uit
      tally.material.opacity = 0; tallyHem.material.opacity = 0;
      for (const s of spots) s.doel = 0;
      kern.sfeer(null);
      for (let k = 0; k < 20; k++) { U.uBasis.value = .03 * (1 - k / 20) + .006; await wacht(80); if (m !== mijn()) return; }
      await wacht(1400); if (m !== mijn()) return;
      // de uitzending: één zin van jou, zoals hij de ether in ging (alleen hier, in je browser)
      const jouw = this.gezegd.filter(b => b.eigen && b.sec > 1.2).sort((a, b) => b.sec - a.sec)[0];
      if (jouw) {
        const pos = V(-1.5, 1.35, -.4);
        speel(jouw.eigen, pos, { gain: 1.1, nat: .5, filter: 3200, soort: "show" }); puls(pos, 1.4);
        await wacht(jouw.eigen.duration * 1000 + 900); if (m !== mijn()) return;
      }
      // en wat je zei, zegt de Kamer je na: het staat al in het archief, of komt erbij
      const tekst = (jouw || this.gezegd.slice().sort((a, b) => b.tekst.length - a.tekst.length)[0])?.tekst;
      if (tekst) {
        const r = await fetch(`/kamer/zoek?gesproken=1&ui=vr&ok=${kern.toestemming.spraak ? 1 : 0}&w=${encodeURIComponent(tekst)}`).then(r => r.json()).catch(() => null);
        const ids = [...(r?.stemmen || []), ...(r?.ketting || []).flatMap(k => k.stemmen || [])].map(s => s.id).filter(Boolean);
        let n = 0;
        for (const id of schud(ids).slice(0, 4)) {
          const buf = await kern.laad(id).catch(() => null);
          if (m !== mijn()) return;
          if (!buf) continue;
          const a = -Math.PI / 2 + (Math.random() - .5) * 2.6, pos = V(Math.cos(a) * 7, 1.5 + Math.random() * 2, -1.2 + Math.sin(a) * 7);
          speel(buf, pos, { gain: 1.15 - n * .15, nat: .7, ref: 3, soort: "koor" }); puls(pos, 1.6 - n * .2);
          await wacht(buf.duration * 1000 * .7 + 300); n++;
        }
        if (n) await wacht(2200);
      }
      if (m !== mijn()) return;
      this.fase = "uit";
      X.einde();
    },
    tik(nu, dt) {
      if (!studio.visible) return;
      // de spot op jou: hoe langer de stilte, hoe feller (de druk)
      if (this.fase === "jij") { const druk = Math.min(1, (nu - this.jijT0) / 6); for (const s of opJou) s.doel = 2 + druk * 10; }
      for (const s of spots) { s.nu += (s.doel - s.nu) * Math.min(1, dt * 2.2); s.m.uniforms.uEigen.value = s.nu; }
      const praat = nu < spreektHij;
      hem.m.material.opacity += ((praat ? .85 : hem.rust) - hem.m.material.opacity) * Math.min(1, dt * 5);
      // wie aan tafel zit kijkt naar wie er praat
      const naar = this.fase === "jij" || this.fase === "luistert" ? V(0, .6, 0) : MOND;
      for (const g of gasten) { const q = g.g.quaternion.clone(); g.g.lookAt(naar.x, g.g.position.y, naar.z); g.g.quaternion.slerp(q, 1 - Math.min(1, dt * 2)).normalize(); }
      for (const p of publiek) p.m.position.y = .26 + (this.fase === "jij" ? 0 : Math.sin(nu * .6 + p.fase) * .02);
      hem.m.position.y = .26 + Math.sin(nu * .8) * .01;
      const n = this.fase === "jij" ? micNiveau() : 0;
      micLamp.material.opacity = this.fase === "jij" ? .45 + n * .55 : this.fase === "foto" ? .7 : 0; micLamp.scale.setScalar(.05 * (1 + n * .8));
      tally.scale.setScalar(.16 * (1 + Math.sin(nu * 3) * .04));
      if (n > .25 && Math.random() < n * .3) puls(MIJN_MIC, .3 + n);
    },
    foto() {          // voor de tegel in de lobby (#beeld=talkshow)
      this.fase = "foto"; for (const s of opJou) s.doel = s.nu = 4; opHem.doel = opHem.nu = 7; U.uBasis.value = .11;
      tally.material.opacity = .95; micLamp.material.opacity = .7; hem.m.material.opacity = .9; spreektHij = klok() + 99;
      for (const g of gasten) g.m.material.opacity = .22; kijkOmlaag(-.04); puls(MOND, 2.2);
    },
    stop() { studio.visible = false; stilte(); kern.sfeer(null); this.fase = null; eindSpreken().catch(() => {}); },
  };
  return S;
}

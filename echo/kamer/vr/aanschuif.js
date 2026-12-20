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
// Mediatraining zonder dossier (sinds 19 dec): vóór de uitzending zit je in de visagiekamer en fluistert een
// voorlichter (verzonnen rol, Gemini TTS) je een houding in: wie je bent, het ene ding dat je niet zegt, en de zin
// die je blijft herhalen. De presentator duwt je naar dat ene woord. Zeg je het, dan is het de soundbite van de dag:
// flitsen, je eigen zin in herhaling, en het land zegt het je na. Na afloop belt de voorlichter.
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
  //  de visagiekamer: een spiegel met lampjes, en achter je de voorlichter (je ziet hem alleen in de spiegel)
  // ═══════════════════════════════════════════════════════════════════
  const kleed = new THREE.Group(); kleed.visible = false; scene.add(kleed);
  const SP = { x0: -.42, x1: .42, y0: 1.0, y1: 1.56, z: -.85 };          // de spiegel, recht voor je
  const kv = [], kf = [];
  poly([[SP.x0, SP.y0, SP.z], [SP.x1, SP.y0, SP.z], [SP.x1, SP.y1, SP.z], [SP.x0, SP.y1, SP.z], [SP.x0, SP.y0, SP.z]], kv);
  poly([[-.75, .76, SP.z + .02], [.75, .76, SP.z + .02], [.75, .76, SP.z + .42], [-.75, .76, SP.z + .42], [-.75, .76, SP.z + .02]], kf);     // het tafelblad
  for (const x of [-.72, .72]) poly([[x, 0, SP.z + .4], [x, .76, SP.z + .4]], kf);
  for (let k = 0; k < 7; k++) { const x = -1.6 + k * .55; poly([[x, 0, SP.z - .02], [x, 2.6, SP.z - .02]], kf); }                                       // de wand
  poly([[-1.4, 0, .9], [-1.4, 2.1, .9], [-.6, 2.1, .9], [-.6, 0, .9]], kf);                                                              // de deur, schuin achter je
  kleed.add(lijnen(kv, lijnMateriaal(0xf4e6c8, 7)), lijnen(kf, lijnMateriaal(0xb9b2a6, 2.4)));
  const lampjes = [];
  for (let i = 0; i <= 6; i++) for (const y of [SP.y1 + .05]) lampjes.push(V(SP.x0 + i * (SP.x1 - SP.x0) / 6, y, SP.z + .02));
  for (let i = 0; i <= 4; i++) for (const x of [SP.x0 - .05, SP.x1 + .05]) lampjes.push(V(x, SP.y0 + i * (SP.y1 - SP.y0) / 4, SP.z + .02));
  const lamp = lampjes.map(pos => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: gloed(), color: 0xffd9a0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); m.position.copy(pos); m.scale.setScalar(.075); kleed.add(m); return m; });
  const spiegelGeest = (pos, s, op) => {     // wat je in de spiegel ziet: achter het glas, naar je toe gedraaid
    const m = new THREE.Points(X.GEEST_VORM, new THREE.PointsMaterial({ map: gloed(), size: .028, vertexColors: true, color: 0xe8dcc8, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    const g = new THREE.Group(); g.add(m); m.position.y = .26; g.scale.setScalar(s); g.position.copy(pos); g.lookAt(pos.x, pos.y, 5); kleed.add(g); return { g, m, op };
  };
  const ikSpiegel = spiegelGeest(V(0, .64, SP.z * 2 - .1), 1.35, .2);           // jij
  const voorlichter = spiegelGeest(V(.3, .74, SP.z * 2 - .5), 1.45, .34);     // hij staat schuin achter je
  const fluister = () => hoofd().add(V(.24, .03, .3));                          // vlak bij je rechteroor
  const DEUR = V(-1.0, 1.5, .9);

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

  // de telefoon: kiestoon van een Nederlands toestel (425 Hz, één tel aan), en een stem door de hoorn
  let belBuf = null;
  function belToon() {
    if (!belBuf) {
      const sr = kern.ac.sampleRate, n = Math.floor(sr * 1.05); belBuf = kern.ac.createBuffer(1, n, sr); const d = belBuf.getChannelData(0);
      for (let i = 0; i < n; i++) { const s = i / sr, env = Math.min(1, s * 60, (1.05 - s) * 60); d[i] = (Math.sin(2 * Math.PI * 425 * s) * .5 + Math.sin(2 * Math.PI * 850 * s) * .12) * env * (Math.sin(2 * Math.PI * 25 * s) > -.2 ? 1 : .35) * .5; }
    }
    return belBuf;
  }
  const hoorn = () => hoofd().add(V(-.13, -.02, 0));
  async function telefoon(c, o = {}) {           // een clip door de hoorn: smal, droog, vlak bij je linkeroor
    const m = mijn(), buf = await laad(c);
    if (!buf || m !== mijn()) return false;
    const v = speel(buf, hoorn(), { gain: o.gain ?? 1.25, nat: .02, ref: .6, soort: "show" });
    v.lp.type = "bandpass"; v.lp.frequency.value = 1500; v.lp.Q.value = .6;
    await wacht(buf.duration * 1000 + (o.na ?? 350));
    return m === mijn();
  }
  // betrapt: fotografen, flitsen, je eigen zin in herhaling, en het land zegt het je na
  async function soundbite(b, woord, m) {
    for (const s of opJou) s.doel = 14;
    for (let k = 0; k < 11; k++) {
      const a = (Math.random() - .5) * 2.4, pos = V(Math.sin(a) * 2.2, 1 + Math.random() * .9, Math.cos(a) * -2.2 + .2);
      klank(pos, "knop", .9); puls(pos, .6); U.uBasis.value = .09; setTimeout(() => { U.uBasis.value = .03; }, 70);
      await wacht(60 + Math.random() * 140); if (m !== mijn()) return;
    }
    if (b.eigen) {          // je eigen zin, twee keer: zoals de uitzending hem herhaalt, en zoals hij morgen rondgaat
      const pos = V(-1.5, 1.35, -.4);
      speel(b.eigen, pos, { gain: 1.1, nat: .35, filter: 3200, soort: "show" }); puls(pos, 1.4);
      await wacht(Math.min(b.eigen.duration, 5) * 1000 * .55); if (m !== mijn()) return;
      const pos2 = V(1.8, 1.6, .6);
      speel(b.eigen, pos2, { gain: .8, nat: .7, filter: 2200, soort: "show", snelheid: 1.04 }); puls(pos2, 1);
      await wacht(Math.min(b.eigen.duration, 5) * 1000 * .6); if (m !== mijn()) return;
    }
    const r = await fetch(`/kamer/zoek?ui=vr&w=${encodeURIComponent(woord)}`).then(r => r.json()).catch(() => null);
    const ids = [...(r?.stemmen || []), ...(r?.ketting || []).flatMap(k => k.stemmen || [])].map(s => s.id).filter(Boolean);
    for (const [n, id] of schud(ids).slice(0, 3).entries()) {          // overlappend: het gaat rond
      const buf = await kern.laad(id).catch(() => null); if (m !== mijn()) return; if (!buf) continue;
      const a = Math.random() * Math.PI * 2, pos = V(Math.cos(a) * 6, 1.5 + Math.random() * 2, Math.sin(a) * 6);
      speel(buf, pos, { gain: 1 - n * .15, nat: .7, ref: 3, soort: "koor" }); puls(pos, 1.3);
      await wacht(Math.min(buf.duration, 4) * 1000 * .45);
    }
    await wacht(1400);
    for (const s of opJou) s.doel = 1;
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
    // opt.tafel: welke tafel (carrière: de tafel waarin je minister bent); anders om de beurt
    async begin(opt = {}) {
      const m = nieuw(); this.opt = opt;
      audio(); stilte();
      X.verbergZaal(); studio.visible = false; kleed.visible = false; X.figurenReset(false);
      U.uBasis.value = .03;
      plaats(V(0, renderer.xr.isPresenting ? 0 : -.36, .1), V(0, 1.1, -2)); kijkOmlaag(-.1);
      for (const s of spots) s.doel = s.nu = 0; opHem.doel = 2.6; for (const s of opTribune) s.doel = 1.6;
      tally.material.opacity = tallyHem.material.opacity = micLamp.material.opacity = 0;
      Object.assign(this, { fase: "studio", jij: [], gezegd: [], antw: [], betrapt: null, boodschap: 0, ontweken: 0, zweeg: 0 });
      const p = await haalPakket();
      if (m !== mijn()) return;
      if (!p?.tafels?.length) { X.einde?.(); return; }
      const gekozen = opt.tafel ? p.tafels.findIndex(t => String(t.id) === String(opt.tafel)) : -1;
      const i = gekozen >= 0 ? gekozen : (+localStorage.getItem("ek-aanschuif") || 0) % p.tafels.length;
      if (gekozen < 0) localStorage.setItem("ek-aanschuif", String(i + 1));
      const t = this.tafel = p.tafels[i];
      this.vl = p.voorlichter || {};
      this.verboden = t.briefing ? new RegExp(t.briefing.test, "i") : null;
      laad(t.intro); t.paren.slice(0, 2).forEach(x => { laad(x.vraag); laad(x.antwoord); });
      if (!kanSpreken()) Promise.race([micAan(), wacht(3000)]);
      if (t.briefing && this.vl.open) { await this.visagie(t, m); if (m !== mijn()) return; }
      studio.visible = true;
      kern.sfeer("zaal", .1);
      await wacht(t.briefing ? 1400 : 2600); if (m !== mijn()) return;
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
        await this.paar(paar, m, k);
      }
      if (m !== mijn()) return;
      await this.slot(m);
    },
    // ── de visagiekamer: de voorlichter fluistert, de vloermanager haalt je ──
    async visagie(t, m) {
      this.fase = "visagie"; kleed.visible = true; U.uBasis.value = .04;
      for (const g of [ikSpiegel, voorlichter]) g.m.material.opacity = 0;
      const b = t.briefing;
      [this.vl.open, b.situatie, b.verboden, b.boodschap, this.vl.hij, this.vl.vloer].forEach(laad);
      kern.sfeer("zaal", .025);          // de studio hoor je door de deur
      for (let k = 0; k < lamp.length; k++) { lamp[k].material.opacity = .85; if (k % 3 === 0) { klank(lamp[k].position, "knop", .25); await wacht(70); } }
      ikSpiegel.m.material.opacity = ikSpiegel.op;
      await wacht(1300); if (m !== mijn()) return;
      voorlichter.m.material.opacity = voorlichter.op;
      const z = (c, na = 350) => zeg(c, fluister(), { gain: .8, nat: .04, ref: .5, puls: .15, soort: "show" }).then(async ok => { if (ok) await wacht(na); return ok; });
      if (!await z(this.vl.open, 250)) return;
      if (!await z(b.situatie, 550)) return;
      if (!await z(b.verboden, 600)) return;
      if (!await z(b.boodschap, 450)) return;
      if (!await z(this.vl.hij, 1100)) return;
      voorlichter.m.material.opacity = 0;
      // de deur gaat open: de vloermanager
      kern.sfeer("zaal", .07); klank(DEUR, "bonk", .25);
      if (!await zeg(this.vl.vloer, DEUR, { gain: .9, nat: .25, ref: 1.2, puls: .4 })) return;
      await wacht(700); if (m !== mijn()) return;
      for (let k = lamp.length - 1; k >= 0; k--) { lamp[k].material.opacity = 0; if (k % 4 === 0) await wacht(40); }
      ikSpiegel.m.material.opacity = 0; kleed.visible = false; U.uBasis.value = .03;
      this.fase = "studio";
    },
    // het ene woord: gezegd? (de rest van je antwoord doet er dan niet meer toe)
    weeg(b, k) {
      if (!b?.tekst) return false;
      this.antw[k] = b;
      if (this.tafel.briefing && dekking(this.tafel.briefing.boodschap_tekst, b.tekst).score >= .5) {
        this.boodschap++; kern.oorSignaal("herkend", { waar: "aanschuiven", verwacht: this.tafel.briefing.boodschap_tekst, gehoord: b.tekst, klank: false });
      }
      return !!(this.verboden && !this.betrapt && this.verboden.test(b.tekst));
    },
    async paar(p, m, k = 0) {
      // de vraag: het lampje op hem, de spot op jou komt al op
      tally.material.opacity = 0; tallyHem.material.opacity = .9; this.fase = "vraag";
      for (const s of opJou) s.doel = 1.5;
      await zeg(p.vraag, MOND, { hij: true });
      if (m !== mijn()) return;
      tallyHem.material.opacity = 0; tally.material.opacity = .95;
      let b = await beurt();
      if (!b) return;
      if (b.tekst) this.gezegd.push(b);
      if (b.soort === "zwijgt") this.zweeg++;
      if (this.weeg(b, k)) { this.betrapt = b; tally.material.opacity = .95; await soundbite(b, this.tafel.briefing.woord, m); return; }
      if (b.soort === "gezegd" && ONTWIJK.test(b.tekst.toLowerCase())) this.ontweken++;
      if (b.soort === "gezegd" && ONTWIJK.test(b.tekst.toLowerCase()) && this.tafel.aandringen.length) {
        // je ontweek de vraag: hij dringt aan, en je krijgt nog één kans
        kern.oorSignaal("herkend", { waar: "aanschuiven", verwacht: "ontwijken", gehoord: b.tekst, klank: false });
        tally.material.opacity = 0; tallyHem.material.opacity = .9;
        await zeg(kies(this.tafel.aandringen), MOND, { hij: true, gain: 1.3 });
        if (m !== mijn()) return;
        tallyHem.material.opacity = 0; tally.material.opacity = .95;
        b = await beurt(3.6, 9); if (!b) return;
        if (b.tekst) this.gezegd.push(b);
        if (this.weeg(b, k)) { this.betrapt = b; tally.material.opacity = .95; await soundbite(b, this.tafel.briefing.woord, m); return; }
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
      const t = this.tafel, bf = t.briefing;
      if (bf && this.vl.hoor) { await this.belt(t, bf, m); if (m !== mijn()) return; }
      // de uitzending: één zin van jou, zoals hij de ether in ging (alleen hier, in je browser)
      const jouw = bf ? null : this.gezegd.filter(b => b.eigen && b.sec > 1.2).sort((a, b) => b.sec - a.sec)[0];
      if (jouw) {
        const pos = V(-1.5, 1.35, -.4);
        speel(jouw.eigen, pos, { gain: 1.1, nat: .5, filter: 3200, soort: "show" }); puls(pos, 1.4);
        await wacht(jouw.eigen.duration * 1000 + 900); if (m !== mijn()) return;
      }
      // en wat je zei, zegt de Kamer je na: het staat al in het archief, of komt erbij
      const tekst = this.betrapt ? null : (jouw || this.gezegd.slice().sort((a, b) => b.tekst.length - a.tekst.length)[0])?.tekst;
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
    // ── na de uitzending belt de voorlichter: één zin, en dan hoe het echt ging ──
    async belt(t, bf, m) {
      this.fase = "telefoon";
      const n = t.paren.length;
      const oordeel = this.betrapt ? bf.betrapt : this.boodschap >= 2 ? this.vl.braaf : this.zweeg >= Math.ceil(n / 2) ? this.vl.zwijg
        : this.ontweken >= 2 ? this.vl.ontwijk : this.vl.eigen;
      [oordeel, this.vl.hoor, t.paren[bf.sleutel]?.antwoord].forEach(laad);
      for (let r = 0; r < 2; r++) {
        speel(belToon(), hoorn().add(V(-.2, -.3, .1)), { gain: .55, nat: .05, ref: .8, soort: "effect" }); puls(hoofd(), .4);
        await wacht(2300); if (m !== mijn()) return;
      }
      klank(hoorn(), "knop", .5); await wacht(500);
      kern.meet("spel", { wat: "aanschuiven_oordeel", tafel: t.id, betrapt: !!this.betrapt, boodschap: this.boodschap, zweeg: this.zweeg, ontweken: this.ontweken });
      if (!await telefoon(oordeel, { na: 500 })) return;
      if (!await telefoon(this.vl.hoor, { na: 700 })) return;
      // jouw antwoord op de sleutelvraag (als je het gaf), en dan het hare, van ver
      const jij = this.antw[bf.sleutel];
      if (jij?.eigen) {
        const pos = V(-1.5, 1.35, -.4);
        speel(jij.eigen, pos, { gain: 1, nat: .4, filter: 3200, soort: "show" }); puls(pos, 1.2);
        await wacht(Math.min(jij.eigen.duration, 8) * 1000 + 600); if (m !== mijn()) return;
      }
      await zeg(t.paren[bf.sleutel]?.antwoord, V(0, 1.6, -5), { gain: 1, nat: .6, ref: 2.4, filter: 5200, puls: .8, soort: "archief" });
      await wacht(900);
    },
    tik(nu, dt) {
      if (this.fase === "visagie") {          // de lampjes ademen een beetje, de voorlichter wiebelt
        for (const [i, l] of lamp.entries()) if (l.material.opacity > .1) l.material.opacity = .78 + Math.sin(nu * 2.3 + i) * .05;
        voorlichter.m.position.y = .26 + Math.sin(nu * 1.1) * .012;
      }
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
      studio.visible = true; kleed.visible = false;
      this.fase = "foto"; for (const s of opJou) s.doel = s.nu = 4; opHem.doel = opHem.nu = 7; U.uBasis.value = .11;
      tally.material.opacity = .95; micLamp.material.opacity = .7; hem.m.material.opacity = .9; spreektHij = klok() + 99;
      for (const g of gasten) g.m.material.opacity = .22; kijkOmlaag(-.04); puls(MOND, 2.2);
    },
    stop() { studio.visible = false; kleed.visible = false; stilte(); kern.sfeer(null); this.fase = null; eindSpreken().catch(() => {}); },
  };
  return S;
}

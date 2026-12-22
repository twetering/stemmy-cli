// ECHOKAMER VR — de Tweede Kamer, met je oren eerst.
//
// Drie modi in één zaal van lijnen die alleen oplichten waar geluid ze raakt (echolocatie):
//   katheder  SPREKEN: achter het spreekgestoelte; roep iets, zeg een zin, of houd langzaam een speech
//   archief   HERBELEVEN (was Dwalen): alle uitspraken als sterren, in ordeningen (onderwerp, zinnen, partijen; gevoel, tijd)
//   gehoor    LUISTEREN: 150 figuren in het donker; zoek de stem, of: links of rechts?
//   ontwijk · aanzet · zomer  de drie spelen (NEEN, VOORZITTER · DE AANZET · NA DE ZOMER): zie spelen.js
//
// De motor (geluid, panelen, bediening, eigen stem) staat in kern.js; die deelt het met De Tafel.
import {
  THREE, $, klok, wacht, kies, schud, datum, kaal, V, scene, camera, rig, renderer, U, puls, lijnMateriaal, lijnen,
  poly, cirkel, doos, stippenMateriaal, tekstVlak, schrijf, kijkNaar, actief, audio, laad, zetPanner, speel, stilte,
  klank, Paneel, rij, menu, toonMenu, verbergMenu, hintTekst, toonHints, naam, naamStijl, verbergNamen, groot, zegGroot,
  kaart, toonKaart, knoppen3d, invoer, tril, plaats, kijkOmlaag, bril, uitBril, stem, micAan, micAlsToegestaan,
  uitklap, kanSpreken, begSpreken, eindSpreken, micNiveau, voorJe, hoofd, controllers, bevestig, liveVerstaan, stof, stofWeg, lettersKlaar,
} from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";
import { maakSpelen } from "/kamer/vr/spelen.js";
import { normT, lijkt, oordeel, dekking } from "/kamer/vr/match.js";

let pakket = null, modus = null, bezig = 0;
const STRENG = kern.LAB;      // speeltuin: bij een speech moet je ongeveer zeggen wat er staat (zie K.tik)
    // bezig: rondenummer; een nieuwe actie laat oude lussen afhaken
const stemmen = () => pakket.stemmen;
const _p = V(), _q = new THREE.Quaternion(), _f = V(), _u = V();

// ═════════════════════════════════════════════════════════════════════
//  de zaal: hoefijzer, kabinet, voorzitter, katheder met microfoon, tribune
// ═════════════════════════════════════════════════════════════════════
const C = V(0, 0, -6.5), ARM = 3.2, RIJEN = [4.6, 5.7, 6.8, 7.9, 9.0], STAP = .42;
const zetels = [];           // {pos (hoofd), soort}
const KATHEDER = V(0, 1.45, -.45), VOORZITTER = V(0, 2.65, 2.85), MIDDEN = V(0, 6, -7.5);
const MIC = V(.16, 1.35, -.3), KNOP = V(.235, 1.09, -.36);
function opPad(r, d) {
  if (d < ARM) return [-r, C.z + ARM - d];
  d -= ARM;
  if (d < Math.PI * r) { const a = Math.PI - d / r; return [r * Math.cos(a), C.z - r * Math.sin(a)]; }
  d -= Math.PI * r; return [r, C.z + Math.min(d, ARM)];
}
const padLengte = r => 2 * ARM + Math.PI * r;
function bouwZaal() {
  const s = [], fijn = [];
  const tot = RIJEN.reduce((a, r) => a + padLengte(r), 0);
  const aantal = RIJEN.map(r => Math.round(150 * padLengte(r) / tot));
  aantal[aantal.length - 1] += 150 - aantal.reduce((a, b) => a + b, 0);
  RIJEN.forEach((r, ri) => {
    const y = ri * STAP, L = padLengte(r), n = aantal[ri];
    for (const [dr, h] of [[-.55, y + .78], [-.95, y], [.6, y], [.6, y + STAP]]) {      // tafels en treden
      const pts = []; const Lr = padLengte(r + dr);
      for (let i = 0; i <= 90; i++) { const [x, z] = opPad(r + dr, i / 90 * Lr); pts.push([x, h, z]); }
      poly(pts, dr === -.55 ? s : fijn);
    }
    for (let j = 0; j < n; j++) {
      const d = (j + .5) / n * L, [x, z] = opPad(r, d);
      const nrm = z < C.z ? new THREE.Vector2(C.x - x, C.z - z).normalize() : new THREE.Vector2(-Math.sign(x), 0);
      const t = new THREE.Vector2(-nrm.y, nrm.x);
      zetels.push({ pos: V(x, y + 1.15, z), soort: "lid", f: d / L });
      const bx = x - nrm.x * .25, bz = z - nrm.y * .25;                     // rugleuning
      const a = [bx - t.x * .24, bz - t.y * .24], b = [bx + t.x * .24, bz + t.y * .24];
      poly([[a[0], y + .45, a[1]], [a[0], y + 1.05, a[1]], [b[0], y + 1.05, b[1]], [b[0], y + .45, b[1]]], s);
    }
  });
  for (let j = 0; j < 12; j++) {                                              // kabinet
    const x = 2.6 + j * .42, z = 1.0;
    zetels.push({ pos: V(x, 1.3, z), soort: "kabinet" });
    poly([[x - .2, .45, z + .25], [x - .2, 1.05, z + .25], [x + .2, 1.05, z + .25], [x + .2, .45, z + .25]], s);
  }
  poly([[2.3, .78, .5], [7.6, .78, .5]], s);
  for (const dx of [-1.15, 0, 1.15]) zetels.push({ pos: V(dx, 2.65, 2.85), soort: "voorzitter" });
  doos(-2.4, 2.4, 0, 1.25, 1.9, 3.4, s);                 // verhoging
  doos(-2.1, 2.1, 1.25, 2.05, 2.0, 2.35, s);             // voorzitterstafel
  doos(-.32, .32, 0, 1.06, -.62, -.28, s);               // katheder
  poly([[-.3, 1.16, -.6], [-.3, 1.06, -.3], [.3, 1.06, -.3], [.3, 1.16, -.6], [-.3, 1.16, -.6]], s);   // schuin leesvlak
  const hals = []; for (let i = 0; i <= 12; i++) { const t = i / 12; hals.push([.25 - .09 * t, 1.15 + .2 * Math.sin(t * Math.PI / 2), -.55 + .25 * t * t]); }
  poly(hals, s); poly(cirkel(MIC, .022, MIC.y, 16), s);                       // microfoon op een zwanenhals
  poly([[0, 0, -2.6], [0, 1.4, -2.6]], s); doos(-.04, .04, 1.4, 1.48, -2.64, -2.56, s);   // interruptiemicrofoon
  const W = 4.6;                                         // achterwand, omtrek, kolommen, tribune
  for (const xc of [-7.6, -3.8, 0, 3.8, 7.6]) poly([[xc - 1.5, 1.8, W], [xc - 1.5, 8.4, W], [xc + 1.5, 8.4, W], [xc + 1.5, 1.8, W], [xc - 1.5, 1.8, W]], fijn);
  const R = 11.8, omtrek = h => { const pts = [[-R, h, W]]; for (let i = 0; i <= 60; i++) { const [x, z] = opPad(R, i / 60 * padLengte(R)); pts.push([x, h, z]); } pts.push([R, h, W]); return pts; };
  poly(omtrek(0), s); poly(omtrek(11), fijn); poly(omtrek(4.8), fijn);
  poly([[-R, 0, W], [R, 0, W]], fijn); poly([[-R, 11, W], [R, 11, W]], fijn);
  for (let i = 0; i <= 14; i++) { const [x, z] = opPad(R, i / 14 * padLengte(R)); poly([[x, 0, z], [x, 11, z]], fijn); }
  for (const [rr, h] of [[R - .2, 5.9], [R + .5, 6.5], [R + 1.1, 7.1]]) {
    const pts = []; for (let i = 0; i <= 40; i++) { const a = Math.PI * (.12 + .76 * i / 40); pts.push([rr * Math.cos(a), h, C.z - rr * Math.sin(a)]); }
    poly(pts, fijn);
  }
  const g = new THREE.Group();
  g.add(lijnen(s, lijnMateriaal(0xefe8dc, 1)), lijnen(fijn, lijnMateriaal(0xb9b2a6, .55)));
  const op = tekstVlak(16, 1.1, 2048);             // het opschrift: alleen zichtbaar als er geluid langs komt
  schrijf(op, [{ tekst: "TWEEDE KAMER DER STATEN-GENERAAL", grootte: 92, serif: true, spatie: 26 }]);
  op.material = new THREE.ShaderMaterial({
    uniforms: { ...U, uMap: { value: op.userData.tex } },
    vertexShader: `varying vec3 vW; varying vec2 vUv; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${kern.ECHO} uniform sampler2D uMap; varying vec3 vW; varying vec2 vUv;
      void main() { float a = texture2D(uMap, vUv).a * clamp(uBasis * .8 + echo(vW) * 1.3, 0., 1.); if (a < .003) discard; gl_FragColor = vec4(vec3(.85, .72, .5) * a, 1.); }`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  op.position.set(0, 9.4, W - .05); op.rotation.y = Math.PI;
  g.add(op);
  return g;
}
const zaal = bouwZaal(); scene.add(zaal);

// de spreekknop en het rode lampje van de microfoon (zoals in de echte Kamer: rood = je bent te horen)
const lamp = new THREE.Mesh(new THREE.TorusGeometry(.03, .006, 8, 28), new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: .12 }));
lamp.position.copy(MIC); lamp.lookAt(V(0, 1.55, .1)); scene.add(lamp);
const knop = new THREE.Group();
const knopSchijf = new THREE.Mesh(new THREE.CircleGeometry(.04, 32), new THREE.MeshBasicMaterial({ color: 0x7fe3c4, transparent: true, opacity: .35 }));
const knopRand = new THREE.Mesh(new THREE.RingGeometry(.046, .052, 40), new THREE.MeshBasicMaterial({ color: 0xefe8dc, transparent: true, opacity: .6 }));
const knopTekst = tekstVlak(.16, .05, 256); knopTekst.material.opacity = .85; knopTekst.position.set(0, -.075, 0);
schrijf(knopTekst, [{ tekst: "SPREEK", grootte: 40, spatie: 8 }]);
knop.add(knopSchijf, knopRand, knopTekst); knop.position.copy(KNOP); knop.rotation.x = -1.1; scene.add(knop);
knoppen3d.push({ pos: KNOP, r: .07, obj: knop, actie: () => startSpreken(true) });
function lampTik() {
  const live = !!opname || kern.luistert();
  const n = live ? micNiveau() : 0;
  lamp.material.opacity = live ? .55 + n * .45 : .1;
  lamp.scale.setScalar(live ? 1 + n * .6 : 1);
  knopSchijf.material.color.set(live ? 0xff3b30 : kanSpreken() ? 0x7fe3c4 : 0x5a554d);
  knopSchijf.material.opacity = live ? .5 + n * .5 : .35;
  if (live && Math.random() < n * .25) puls(MIC, .3 + n);          // je stem raakt de zaal
}

// vaste zetel per spreker (willekeurig, zonder partijkleur); ministers in het kabinet, voorzitters op de verhoging
const plekVan = new Map();
function fnv(t) { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; }
function zetelVan(st, rol) {
  const n = st.spreker || "Onbekende spreker";
  const soort = rol || (/minister|staatssecretaris/i.test(n) ? "kabinet" : /voorzitter/i.test(n) ? "voorzitter" : "lid");
  const sleutel = soort + "|" + n + (n.startsWith("Onbekende") ? st.id : "");
  if (plekVan.has(sleutel)) return zetels[plekVan.get(sleutel)];
  const vrij = zetels.map((z, i) => i).filter(i => zetels[i].soort === soort), bezet = new Set(plekVan.values());
  let k = fnv(kaal(n)) % vrij.length;
  for (let x = 0; x < vrij.length && bezet.has(vrij[k]); x++) k = (k + 1) % vrij.length;
  plekVan.set(sleutel, vrij[k]); return zetels[vrij[k]];
}

// Lucier: de laatste echo nog drie keer de zaal in, telkens door dezelfde zaaltonen, tot de woorden opgaan in de ruimte
const ZAALTONEN = [131, 220, 349, 554, 880, 1397];
async function slijt(buf, mijn, tekst) {
  const ac = kern.ac;
  for (let g = 1; g <= 3; g++) {
    if (mijn !== bezig) return;
    const b = ac.createBufferSource(); b.buffer = buf;
    let k = b;
    for (const f of ZAALTONEN) { const q = ac.createBiquadFilter(); q.type = "peaking"; q.frequency.value = f; q.Q.value = 6 + g * 7; q.gain.value = 3 + g * 4; k.connect(q); k = q; }
    const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 4000 / g;
    const v = ac.createGain(); v.gain.value = .3 / g;
    const p = ac.createPanner(); p.panningModel = "HRTF"; p.refDistance = 4; zetPanner(p, MIDDEN);
    const nat = ac.createGain(); nat.gain.value = .6 + g * .45;
    k.connect(lp).connect(v); v.connect(p).connect(kern.uit); v.connect(nat).connect(kern.galmIn);
    b.start(); const w = { bron: b, soort: "koor" }; actief.add(w); b.onended = () => actief.delete(w);
    puls(MIDDEN, 1.6 / g); for (const z of schud(zetels).slice(0, 6)) puls(z.pos, .5 / g, .25);
    if (tekst) tekst.material.opacity = Math.max(0, .9 - g * .3);
    await wacht(buf.duration * 1000 + 240 + g * 170);
  }
  if (tekst && mijn === bezig) tekst.material.opacity = 0;
}

// het kaartje: wie, waar, wanneer, het citaat; in het archief ook hoe de machine het las
function kaartVan(id, extra = "", pos = null, sec = 10) {
  const s = stemmen()[id] || {};
  const tekst = (s.tekst || "").replace(/\s+/g, " ");
  const i = tekst.toLowerCase().indexOf((s.woord || "").toLowerCase());
  const citaat = i >= 0 ? "…" + tekst.slice(Math.max(0, i - 120), i + 160) + "…" : tekst.slice(0, 260);
  toonKaart([
    { tekst: (s.spreker || "onbekende spreker").toUpperCase(), grootte: 30, spatie: 4, na: 4 },
    { tekst: `${s.titel || ""} · ${s.moment ? datum(s.moment) : ""}`, grootte: 24, kleur: "#8d867a", max: 2, na: 14 },
    { tekst: `“${citaat}”`, grootte: 31, serif: true, max: 6, marge: 1.35, na: 12 },
    ...(extra ? [{ tekst: extra, grootte: 24, kleur: "#7fe3c4", spatie: 2 }] : []),
  ], pos, sec);
}

// ═════════════════════════════════════════════════════════════════════
//  eigen stem: spreekknop (drukken, praten, stil zijn of nog eens drukken) of A/X ingedrukt houden
// ═════════════════════════════════════════════════════════════════════
let opname = null;
async function startSpreken(knopModus) {
  audio();
  if (opname) { if (knopModus) stopSpreken(); return; }
  if (modus === "katheder" && (K.sp || K.oefenBezig)) return;
  if (!modus || !MODI[modus].gesproken) return;
  if (!kanSpreken()) {
    if (!navigator.onLine) { melding("offline"); return; }
    if (!(await micAan())) { melding("geen microfoon"); return; }
    if (modus === "katheder") K.lees();
  }
  stilte("koor"); ++bezig; opname = { knop: knopModus };
  const ok = await begSpreken({ opDeel: t => { if (modus === "katheder") zeg(t); }, autoStop: knopModus ? () => stopSpreken() : null });
  if (!ok && opname) { opname = null; stil(); }
}
async function stopSpreken() {
  if (!opname) return;
  opname = null;
  const r = await eindSpreken();
  if (r) MODI[modus]?.gesproken?.(r.tekst, r.eigen);
}

// ═════════════════════════════════════════════════════════════════════
//  I · KATHEDER
// ═════════════════════════════════════════════════════════════════════
// normT, lijkt, oordeel: gedeeld met spelen.js en de oortest (match.js)
const STOPZIN = new Set("waarom minister staatssecretaris bereid voorzitter excuses sorry dank niet waar".split(" "));
const zinSoorten = () => (pakket.zinsoorten || []).filter(z => Object.values(stemmen()).filter(s => s.soort === z.id).length >= 3);
// wat voor zin zei je? (alleen soorten die er zijn)
function soortVan(tekst) {
  const t = normT(tekst), ruw = tekst.trim().toLowerCase(), er = new Set(zinSoorten().map(z => z.id));
  const sid = /^waarom\b/.test(t) ? "waarom" : /\bbereid\b/.test(t) ? "bereid" : /^ik wil\b/.test(t) ? "ikwil"
    : /\b(niet waar|klopt niet|onjuist)\b/.test(t) ? "nietwaar" : /^(dank|bedankt|merci)\b/.test(t) ? "dank"
    : /\b(sorry|excuses|excuus)\b/.test(t) ? "sorry"
    : /\?$/.test(ruw) || /^(wie|wat|waar|wanneer|hoe|welke|hoeveel|is|kan|kunt|mag|zou|bent|heeft|klopt|wil|wilt)\b/.test(t) ? "vraag"
    : /!$/.test(ruw) || t.split(" ").length <= 2 ? "uitroep" : null;
  return er.has(sid) ? sid : null;
}
const lessenaar = new Paneel(.46, .3, 1024);
lessenaar.rand = false;
// de monitor op de vloer, zoals op een podium: ondertitels om te verstaan wat de zaal zegt, laag en zacht; uit te zetten
const monitor = tekstVlak(1.5, .3, 1024); monitor.position.set(0, .5, -1.8); scene.add(monitor);
let ondertitels = localStorage.getItem("ek-ondertitels") === "aan";      // standaard uit: je hoort het al
const noem = (pos, tekst, duur) => { if (ondertitels) naam(pos, tekst, duur); };
const stil = (pos = MIDDEN) => klank(pos, "mis", .8);                   // niets: dat hoor je, je leest het niet
function zeg(tekst, klein = "", altijd = false) {
  if (!tekst || !(ondertitels || altijd)) { monitor.material.opacity = 0; return; }
  schrijf(monitor, [{ tekst, grootte: tekst.length > 70 ? 36 : tekst.length > 40 ? 44 : 54, serif: true, max: 2, kleur: "#d8d1c4", marge: 1.2 },
    ...(klein ? [{ tekst: klein, grootte: 26, kleur: "#6f695f", spatie: 3 }] : [])]);
  kijkNaar(monitor); monitor.material.opacity = .8;
}
// alleen als er echt iets mis is (geen microfoon, offline): één woord van stof, klein, voor je
const melding = t => stof(t, voorJe(3.2, .2), { hoogte: .16, duur: 2.2 });
const K = {
  // opt.stand: 'woorden' | 'zinnen' | 'speech' (vrij spel) · opt.speech: meteen die speech (carrière) · opt.oefen: de oefenreeks (carrière)
  async begin(opt = {}) {
    plaats(V(0, 0, 0), C);
    kijkOmlaag(-.4);
    U.uBasis.value = .045; zaal.visible = true; knop.visible = true; lamp.visible = true;
    lessenaar.m.position.set(-.07, 1.12, -.45); lessenaar.m.rotation.set(-1.22, 0, 0); lessenaar.m.visible = true;
    if (opt.stand) this.stand = opt.stand;
    const geregisseerd = opt.speech != null || opt.oefen;
    if (geregisseerd) lessenaar.zet([], []); else this.lees();
    const mijn = bezig;
    await wacht(600);
    puls(VOORZITTER, 2.2); await voorzitter("open", 1, mijn);
    if (mijn !== bezig) return;
    if (opt.speech != null) return this.speech(opt.speech);
    if (opt.oefen) return this.oefen(opt.oefen, mijn);
    await voorzitter("tribune", 3, mijn, true);
  },
  // ── OEFENEN (carrière): één stukje Kamertaal tegelijk op het blad. Zeg het (of tik erop), en de zaal zegt het je na.
  //    Zeg je niets, dan zegt de zaal het je na een tijdje voor. Daarna het volgende; aan het eind is de scène klaar.
  async oefen(lijst, mijn0) {
    const run = this.oefenRun = (this.oefenRun || 0) + 1, nogDit = () => this.oefenRun === run && modus === "katheder" && bezig >= mijn0;
    this.oefenBezig = true;
    // vier tegelijk op het blad: zeg (of tik) wat je wilt, de zaal echoot meteen en er schuift een nieuwe in. Snel mag: echo's lopen door elkaar
    const maak = x => {
      const zin = x.zin && zinSoorten().find(z => z.id === x.zin), v = !x.zin && pakket.voorbeelden.find(v => v.woord === x.woord);
      return zin || v ? { x, zin, v, tekst: zin ? (x.toon || zin.naam) : v.woord, zeg: normT(zin ? (x.zeg || zin.naam) : v.woord) } : null;
    };
    const rij = lijst.map(maak).filter(Boolean);
    for (const v of schud(pakket.voorbeelden.filter(v => v.stemmen.length >= 2 && !rij.some(o => o.v === v)))) { if (rij.length >= 8) break; rij.push(maak({ woord: v.woord })); }
    const MAX = Math.min(rij.length, 10), blad = rij.splice(0, 4), t0 = klok();
    let gedaan = 0, laatst = klok(), gezien = 0, einde; const af = new Promise(k => (einde = k));
    const teken = () => {
      lessenaar.zet([], blad.map((o, i) => o && { tekst: o.tekst, italic: true, grootte: o.tekst.length > 18 ? 36 : 46, x: 40 + (i % 2) * 482, y: 100 + Math.floor(i / 2) * 200, w: 462, h: 180, vol: true, actie: () => raak(i, "tik") }).filter(Boolean));
      if (lessenaar.m.material) lessenaar.m.material.opacity = 1;
    };
    const raak = (i, hoe) => {
      const o = blad[i]; if (!o || !nogDit()) return;
      kern.meet("spel", { wat: "oefen", hoe, tekst: o.tekst }); gedaan++; laatst = klok();
      if (hoe === "gezegd") kern.oorSignaal("herkend", { waar: "oefen", verwacht: o.tekst, klank: false });
      puls(KATHEDER, 1.2);
      this.overlap = true; o.zin ? this.zinnen(o.zin.id, o.x.zeg || null) : this.koor(o.v.woord, o.v.stemmen); this.overlap = false;
      blad[i] = rij.shift() || null; teken();
      if (gedaan >= MAX || !blad.some(Boolean)) einde("klaar");
    };
    teken(); puls(KATHEDER, 1.2);
    const luistert = kanSpreken() && await begSpreken({ opDeel: t => {
      const w = normT(t).split(" ").filter(Boolean), nieuw = w.slice(Math.min(gezien, w.length)).join(" ");
      if (!nieuw) return;
      let best = -1, s = 0;
      blad.forEach((o, i) => { const d = o ? dekking(o.zeg, nieuw).score : 0; if (d >= .5 && d > s) { s = d; best = i; } });
      if (best >= 0) { gezien = w.length; raak(best, "gezegd"); }
    } });
    // klaar na tien, of als het stil blijft (25 s), of na anderhalve minuut
    while (nogDit() && !(await Promise.race([af, wacht(500).then(() => null)])) && klok() - t0 < 90 && klok() - laatst < 25);
    if (luistert) await eindSpreken().catch(() => null);
    if (!nogDit()) return;
    lessenaar.zet([], []);
    await wacht(3500);
    this.oefenBezig = false;
    if (nogDit()) DEEL.klaar("katheder");
  },
  // het leesvlak: vier uitspraken (of vier soorten zinnen) om te roepen, en het ezelsbruggetje voor je eigen stem
  stand: "woorden",
  lees() {
    if (this.stand === "speech") return this.leesSpeech();
    const zin = this.stand === "zinnen" && zinSoorten().length;
    const v = zin ? schud(zinSoorten()).slice(0, 4).map(z => ({ tekst: z.naam, actie: () => this.zinnen(z.id) }))
      : schud(pakket.voorbeelden).slice(0, 4).map(x => ({ tekst: x.woord, actie: () => this.koor(x.woord, x.stemmen) }));
    lessenaar.zet([],
      [...v.map((x, i) => ({ ...x, italic: true, grootte: zin ? 40 : 46, x: 40 + (i % 2) * 482, y: 100 + Math.floor(i / 2) * 150, w: 462, h: 130 })),
        { tekst: "↻  andere", x: 40, y: 410, w: 300, h: 90, grootte: 30, dim: true, actie: () => this.lees() },
        ...(zinSoorten().length ? [{ tekst: zin ? "losse woorden ›" : "hele zinnen ›", x: 624, y: 410, w: 360, h: 90, grootte: 30, actie: () => this.wissel() }] : [])]);
    if (lessenaar.m.material) lessenaar.m.material.opacity = 1;
  },
  wissel(stand) { this.speechStop(); this.stand = stand || (this.stand === "zinnen" ? "woorden" : "zinnen"); this.lees(); bouwMenu(); },
  menuRij: () => [
    { tekst: "WOORDEN", gekozen: K.stand === "woorden", actie: () => K.wissel("woorden") },
    ...(zinSoorten().length ? [{ tekst: "ZINNEN", gekozen: K.stand === "zinnen", actie: () => K.wissel("zinnen") }] : []),
    { tekst: "SPEECH", gekozen: K.stand === "speech", actie: () => K.wissel("speech") }],
  menuRij2: () => [
    { tekst: "↻ ANDERE", actie: () => K.lees() },
    ...(kern.LAB ? [{ tekst: "LEEN JE STEM", actie: () => { verbergMenu(); K.leen(); } }] : []),
    { tekst: ondertitels ? "ONDERTITELS AAN" : "ONDERTITELS UIT", gekozen: ondertitels, actie: () => {
      ondertitels = !ondertitels; localStorage.setItem("ek-ondertitels", ondertitels ? "aan" : "uit"); if (!ondertitels) zeg(""); bouwMenu(); } }],
  // hele zinnen van één soort, vanaf de zetels: korte zinnen als canon, lange na elkaar; de laatste slijt weg
  async zinnen(sid, tekst = null) {
    audio(); if (!this.overlap) stilte("koor"); const mijn = ++bezig;
    const dicht = ["dank", "nietwaar", "uitroep"].includes(sid);
    const woorden = tekst ? normT(tekst).split(" ").filter(w => w.length > 3 && !STOPZIN.has(w)) : [];
    const ids = schud(Object.keys(stemmen()).filter(id => stemmen()[id].soort === sid))
      .map(id => [woorden.filter(w => normT(stemmen()[id].tekst).includes(w)).length, id]).sort((a, b) => b[0] - a[0])
      .slice(0, dicht ? 9 : 6).map(([, id]) => id);
    if (!ids.length) return stil();
    const bufs = ids.map(id => laad(id).catch(() => null));
    let volgende = kern.ac.currentTime + .3, laatste = null, n = 0;
    for (let i = 0; i < ids.length; i++) {
      const buf = await bufs[i];
      if (mijn !== bezig) return;
      if (!buf) continue;
      const s = stemmen()[ids[i]], z = zetelVan({ id: ids[i], ...s }), over = Math.max(0, volgende - kern.ac.currentTime);
      speel(buf, z.pos, { over, soort: "koor", nat: .3 });
      puls(z.pos, 1.3, over); for (let k = 1; k <= 2; k++) puls(z.pos, .45, over + k * .3);
      setTimeout(() => {
        if (mijn !== bezig) return;
        noem(z.pos, kaal(s.spreker), Math.max(2.4, buf.duration));
        zeg(`“${s.tekst}”`);
      }, over * 1000);
      laatste = { buf, eind: volgende + buf.duration };
      volgende += dicht ? .5 + n * .05 : Math.max(.7, buf.duration - .25); n++;
    }
    if (!laatste) return stil();
    await wacht((laatste.eind - kern.ac.currentTime) * 1000 + 350);
    await slijt(laatste.buf, mijn, monitor);
  },
  // een koor van Kamerleden vanaf hun zetels; daarna slijt de laatste stem weg in de zaal
  async koor(woord, ids, onder, items = null) {
    audio(); if (!this.overlap) stilte("koor"); const mijn = ++bezig;
    zeg(woord);
    const lijst = items || ids.map(id => ({ id, ...stemmen()[id] }));
    const bufs = lijst.map(s => laad(s.id).catch(() => null));
    let volgende = kern.ac.currentTime + .25, laatste = null, n = 0;
    for (let i = 0; i < lijst.length && n < 9; i++) {
      const buf = await bufs[i];
      if (mijn !== bezig) return;
      if (!buf) continue;
      const z = zetelVan(lijst[i]), over = Math.max(0, volgende - kern.ac.currentTime);
      speel(buf, z.pos, { over, soort: "koor", nat: .3 });
      puls(z.pos, 1.3, over); for (let k = 1; k <= 2; k++) puls(z.pos, .45, over + k * .3);
      setTimeout(() => { if (mijn === bezig) noem(z.pos, kaal(lijst[i].spreker)); }, over * 1000);
      laatste = { buf, eind: volgende + buf.duration }; volgende += .38 + n * .05; n++;
    }
    if (!laatste) return stil();
    await wacht((laatste.eind - kern.ac.currentTime) * 1000 + 350);
    await slijt(laatste.buf, mijn, monitor);
  },
  async ketting(r) {
    audio(); stilte("koor"); const mijn = ++bezig;
    zeg(r.woord);
    let laatste = null;
    for (const stuk of r.ketting) {
      let buf = null, s = null;
      for (const kand of stuk.stemmen.slice(0, 2)) { try { buf = await laad(kand.id); s = kand; break; } catch {} }
      if (mijn !== bezig) return;
      if (!buf) continue;
      const z = zetelVan(s); speel(buf, z.pos, { soort: "koor" }); puls(z.pos, 1.3); noem(z.pos, `${stuk.woord} — ${kaal(s.spreker)}`);
      laatste = buf; await wacht(buf.duration * 1000 + 60);
    }
    if (laatste) { await wacht(400); await slijt(laatste, mijn, monitor); }
  },
  async gesproken(tekst, eigen) {
    if (eigen) { speel(eigen, KATHEDER.clone().add(V(0, .1, -.4)), { gain: .7, nat: 1.3, soort: "koor" }); puls(KATHEDER, 2); }
    if (!tekst) { if (eigen) kern.oorSignaal("mis", { waar: "roepen", gehoord: "" }); return stil(); }
    const sid = this.stand === "zinnen" && soortVan(tekst);
    if (sid) return this.zinnen(sid, tekst);           // 'waarom…?' → de Kamer antwoordt met haar waarom-zinnen
    zeg(tekst);
    const r = await fetch(`/kamer/zoek?gesproken=1&ui=vr&ok=${kern.toestemming.spraak ? 1 : 0}&w=${encodeURIComponent(tekst)}`).then(r => r.json()).catch(() => ({ fout: "offline" }));
    // vrij roepen: herkend = het archief kent het (de zaal antwoordt), niet herkend = het blijft stil
    if (r.fout || r.stilte) kern.oorSignaal("mis", { waar: "roepen", gehoord: tekst, klank: false });
    else kern.oorSignaal("herkend", { waar: "roepen", gehoord: tekst, verwacht: r.woord || "", klank: false });
    if (r.fout) { if (r.schors) voorzitter("schors", 1, ++bezig); else stil(); return; }
    if (r.stilte) return stil();
    if (r.modus === "ketting") return this.ketting(r);
    this.koor(r.woord, null, "", r.stemmen);
  },
  stop() { this.speechStop(); this.oefenRun = (this.oefenRun || 0) + 1; this.oefenBezig = false; stilte(); lessenaar.m.visible = false; knop.visible = false; lamp.visible = false; monitor.material.opacity = 0; },

  // ── SPEECH: traag, regel voor regel van de katheder. Na elke regel geeft de zaal je eigen stem terug,
  //    en waar je zegt wat de Kamer eerder zei, antwoorden één of twee Kamerleden vanaf hun zetel.
  //    Sommige gouden woorden hangen niet op het blad maar in de zaal, boven wie ze ooit zei: zoek ze.
  sp: null,
  leesSpeech() {
    blad.visible = false;
    lessenaar.zet([],
      [...SPEECHES.map((x, i) => ({ tekst: x.titel, grootte: 44, x: 40 + (i % 2) * 482, y: 110, w: 462, h: 150, actie: () => this.speech(i) })),
        { tekst: "‹ woorden", x: 40, y: 410, w: 300, h: 90, grootte: 30, dim: true, actie: () => this.wissel("woorden") }]);
    if (lessenaar.m.material) lessenaar.m.material.opacity = 1;
  },
  async speech(i) {
    audio(); this.speechStop(); stilte(); const mijn = ++bezig;
    if (!kanSpreken() && !(await micAan())) { melding(navigator.onLine ? "geen microfoon" : "offline"); return; }
    const S = this.sp = bereidSpeech(SPEECHES[i]);
    Object.assign(S, { mijn, i: -1, r: null, aan: false, echo: 0, af: 0, vzT: -99, laatst: [], t0: 0 });
    for (const r of S.regels) if (r.e) for (const id of [r.e.a, r.e.b]) if (id) laad(id).catch(() => {});
    lessenaar.zet([], [{ tekst: "◼ stoppen", x: 362, y: 560, w: 300, h: 76, grootte: 26, dim: true, actie: () => { this.speechStop(); this.lees(); } }]);
    tekenBlad(S); blad.visible = true;
    await wacht(500);
    await vzZeg("woord", mijn);
    if (mijn !== bezig) return;
    const ok = await begSpreken({ opDeel: t => this.volg(t) });
    if (!ok || mijn !== bezig) { stil(); return; }
    S.aan = true; S.t0 = klok();
    this.regel(0);
  },
  regel(i) {
    const S = this.sp; if (!S?.aan) return;
    if (i >= S.regels.length) return this.speechEinde();
    const r = S.regels[i];
    Object.assign(S, { i, r, t: klok(), stem: 0, begin: 0, spraak: 0, basis: S.laatst.length, raak: new Set(), nieuw: 0, klaar: false, vz: false, hulpT: klok(), foutRegel: 0, misT: 0 });
    bevestig();                                   // wat er nog hing (ook de echo van de zaal) vastleggen: de nieuwe regel begint schoon
    if (r.zaal) toonInZaal(r);
    tekenBlad(S);
  },
  // wat je zei naast de regel leggen; de eerste ~0,9 s na het verschijnen telt niet (dan hoor je nog de zaal)
  volg(tekst) {
    const S = this.sp; if (!S?.aan || !S.r) return;
    const w = normT(tekst).split(" ").filter(Boolean); S.laatst = w;
    if (S.klaar || klok() - S.t < .9) { S.basis = w.length; return; }
    const nieuw = w.slice(Math.min(S.basis, w.length)), voor = S.raak.size;
    S.r.toks.forEach((t, k) => { if (!S.raak.has(k) && nieuw.some(x => lijkt(x, t))) S.raak.add(k); });
    S.nieuw = nieuw.length;
    if (S.raak.size !== voor) tekenBlad(S);
  },
  tik(nu, dt) {
    const S = this.sp; if (!S) return;
    zaalTik(nu, dt);
    if (!S.aan || !S.r || S.klaar) return;
    const r = S.r, n = r.toks.length, raak = S.raak.size;
    const praat = micNiveau() > .32 && nu - S.t > .6;
    if (praat) { S.stem = nu; S.spraak += dt; S.begin ||= nu; }
    const stil = nu - (S.stem || nu);
    const genoeg = raak >= Math.max(1, Math.ceil(n * .6)) && (raak === n || S.raak.has(n - 1) || S.raak.has(n - 2));
    const gesproken = S.spraak >= Math.max(.45, n * .2), anders = S.nieuw >= 8 && raak === 0;
    if (S.stem && genoeg && stil > .35) return this.herkend(nu);
    // uitgesproken, maar niet (genoeg) wat er staat. Publiek: we laten het gaan, zoals altijd.
    // Speeltuin (STRENG): met een lage drempel moet je wél ongeveer zeggen wat er staat; anders bloost de regel,
    // het oor-ringetje schudt, en na twee keer grijpt de voorzitter in.
    if (S.stem && gesproken && (STRENG || !anders) && stil > 1.2) {
      const gehoord = S.laatst.slice(Math.min(S.basis, S.laatst.length)), o = oordeel(r.toks, gehoord, { drempel: .3 });
      if (o.goed) return this.herkend(nu, o);
      if (!STRENG) return this.klaar(nu);
      if (o.leeg) { if (stil > 2.6) return this.klaar(nu); }      // nog niets verstaan: dan kunnen we niet oordelen, en houden we je niet op
      else if (o.anders || o.score === 0 || stil > 2.6) return this.nietHerkend(nu, o, gehoord);   // op de goede weg maar nog niet genoeg: misschien adem je even
    }

    // helemaal iets anders dan er staat: de voorzitter, maar zelden
    if (!STRENG && anders && stil > .8 && nu - S.vzT > 20) {

      kern.oorSignaal("mis", { waar: "speech", verwacht: r.toks.join(" "), gehoord: S.laatst.slice(Math.min(S.basis, S.laatst.length)).join(" "), score: 0 });
      S.basis = S.laatst.length; S.nieuw = 0; S.spraak = 0; S.stem = 0; S.begin = 0; S.af++;
      vzZeg(kies(["vraag", "orde", "vraag"]), S.mijn, "houd u aan de tekst");
    }
    // stil: bij een regel in de zaal eerst een hint (de zetel klopt zacht), pas na lange stilte de voorzitter
    const sinds = nu - Math.max(S.t, S.stem || 0, S.vzT);
    if (r.zaal && !S.stem && sinds > 4.5 && nu - S.hulpT > 3) { S.hulpT = nu; klank(r.plek.pos, "tik", .5); puls(r.plek.pos, 1.4); }
    if (!S.vz && sinds > (r.zaal ? 11 : 6) && nu - S.vzT > 15) { S.vz = true; vzZeg("verder", S.mijn); }
  },
  // goed gelezen: het ringetje kleurt goud (de zaal antwoordt meteen erna, dus zonder eigen klank)
  herkend(nu, o = null) {
    const S = this.sp, r = S.r; S.fout = 0;
    kern.oorSignaal("herkend",
 { klank: false, waar: "speech", verwacht: r.toks.join(" "), gehoord: S.laatst.slice(Math.min(S.basis, S.laatst.length)).join(" "), score: o ? o.score : S.raak.size / r.toks.length });
    return this.klaar(nu);
  },
  // niet wat er staat: de regel bloost, het ringetje schudt; twee keer achter elkaar: de voorzitter.
  // Na drie keer op dezelfde regel laten we je toch door, want het oor kan zich ook vergissen.
  nietHerkend(nu, o, gehoord) {
    const S = this.sp, r = S.r;
    S.fout = (S.fout || 0) + 1; S.foutRegel = (S.foutRegel || 0) + 1; S.misT = nu;
    kern.oorSignaal("mis", { waar: "speech", verwacht: r.toks.join(" "), gehoord: gehoord.join(" "), score: o.score });
    kern.meet("spel", { wat: "speech_mis", score: Math.round(o.score * 100), regel: S.i });
    // wat je al goed zei blijft staan: zeg je het daarna alsnog, dan telt alles sinds het begin van de regel
    Object.assign(S, { spraak: 0, stem: 0, begin: 0 });

    tekenBlad(S); setTimeout(() => { if (this.sp === S) tekenBlad(S); }, 1500);
    if (S.foutRegel >= 3) { S.foutRegel = 0; return this.klaar(nu); }
    if (S.fout >= 2 && nu - S.vzT > 10) { S.fout = 0; vzZeg(kies(["vraag", "vraag", "afronden"]), S.mijn, "houd u aan de tekst"); }
  },
  async klaar(nu) {
    const S = this.sp, r = S.r, mijn = S.mijn;
    S.klaar = true; for (let k = 0; k < r.toks.length; k++) S.raak.add(k);
    tekenBlad(S);
    const eigen = kern.staart(THREE.MathUtils.clamp(nu - (S.begin || nu) + .35, .6, 4.5));
    if (r.e) S.echo++;
    await galm(r, eigen, mijn);
    if (mijn !== bezig || this.sp !== S || !S.aan) return;
    await wacht(S.regels[S.i + 1]?.pauze ? 1300 : 250);       // een tactische pauze, waar het script die vraagt
    if (mijn === bezig && this.sp === S) this.regel(S.i + 1);
  },
  async speechEinde() {
    const S = this.sp; if (!S?.aan) return;
    S.aan = false; const mijn = S.mijn, duur = Math.round(klok() - S.t0);
    eindSpreken().catch(() => {});
    blad.visible = false;
    await wacht(900); if (mijn !== bezig) return;
    // geroffel op de bankjes, en dan de felicitaties
    const leden = zetels.filter(z => z.soort === "lid");
    for (let k = 0; k < 140; k++) setTimeout(() => { if (mijn !== bezig) return; const z = kies(leden); klank(z.pos, "bonk", .25 + Math.random() * .35); puls(z.pos, .35); }, k * 22 + Math.random() * 60);
    await wacht(3400); if (mijn !== bezig) return;
    const fel = schud(Object.keys(stemmen()).filter(id => isWoord(id) && normT(stemmen()[id].woord) === "van harte gefeliciteerd")).slice(0, 5);
    if (fel.length) await this.koor("van harte gefeliciteerd", fel);
    if (this.sp === S && modus === "katheder") {
      this.sp = null;
      if (CAR?.aan) { await VT?.speechKlaar({ alleenDenk: true }); if (modus === "katheder") DEEL.klaar("katheder"); return; }
      this.lees(); VT?.speechKlaar();
    }
  },
  // leen je stem (ElevenLabs, demo): wat jij zegt klinkt terug in een Kamerstem; daarna zegt de Kamer haar eigen woorden in jóuw stem
  async leen() {
    audio(); this.speechStop(); stilte(); const mijn = ++bezig;
    if (!kanSpreken() && !(await micAan())) { melding(navigator.onLine ? "geen microfoon" : "offline"); return; }
    stof("spreek", voorJe(3, .35), { hoogte: .2, duur: 2.4 });
    await wacht(1100); if (mijn !== bezig) return;
    const klaar = new Promise(k => { this.leenKlaar = k; });
    if (!(await begSpreken({ autoStop: () => this.leenKlaar?.() }))) return;
    await Promise.race([klaar, wacht(9000)]); this.leenKlaar = null;
    const r = await eindSpreken(); if (mijn !== bezig) return;
    if (!r?.eigen || r.eigen.duration < 1.2) return stil();
    // vier plekken, verspreid door de zaal: links, midden-links, midden-rechts, rechts
    const leden = zetels.filter(z => z.soort === "lid").sort((a, b) => Math.atan2(a.pos.x, -a.pos.z) - Math.atan2(b.pos.x, -b.pos.z));
    const plekken = [.12, .38, .62, .88].map(f => leden[Math.floor(f * leden.length)]?.pos).filter(Boolean);
    const wachten = setInterval(() => puls(kies(plekken), .6), 320);      // de zaal haalt adem
    const j = await fetch("/kamer/leen", { method: "POST", headers: { "Content-Type": "audio/wav" }, body: kern.wavVan(r.eigen) })
      .then(x => x.ok ? x.json() : null).catch(() => null);
    clearInterval(wachten);
    if (mijn !== bezig) return;
    if (!j?.stemmen?.length) return stil();
    const dec = b64 => kern.ac.decodeAudioData(Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer).catch(() => null);
    const bufs = (await Promise.all(j.stemmen.map(dec))).filter(Boolean); if (mijn !== bezig) return;
    // eerst om de beurt (de volgende valt in voor de vorige klaar is), dan alle vier tegelijk
    for (const [i, b] of bufs.entries()) {
      if (mijn !== bezig) return;
      speel(b, plekken[i % plekken.length], { soort: "koor", gain: 1.35, nat: .35, ref: 2.2 }); puls(plekken[i % plekken.length], 1.8);
      await wacht(b.duration * 1000 * .8);
    }
    await wacht(1400); if (mijn !== bezig) return;
    bufs.forEach((b, i) => { speel(b, plekken[i % plekken.length], { soort: "koor", gain: 1.1, nat: .5, ref: 2.2 }); puls(plekken[i % plekken.length], 2.4); });
  },
  speechStop() {
    const S = this.sp; if (!S) return;
    if (S.aan) eindSpreken().catch(() => {});
    S.aan = false; this.sp = null; blad.visible = false; zweef.userData.doel = 0; zweef.material.opacity = 0; stilte("echo");
  },
};

// ═════════════════════════════════════════════════════════════════════
//  de speeches. Eén regel = één adem. [haken] = wat de Kamer zelf al eens zei: daar antwoordt de zaal.
//  *[ster] = dat hangt niet op je blad maar in de zaal, boven wie het zei.  / = eerst een lange stilte.
// ═════════════════════════════════════════════════════════════════════
const SPEECHES = [
  { titel: "maidenspeech", onder: "± 3 minuten", tekst: `[Dank u wel, voorzitter].
[Goedemorgen].
Aan [de publieke tribune].
En aan *[de mensen thuis].
/[U kent mij] nog niet.
[Mijn moeder] zei altijd:
zeg wat je denkt. En doe wat je zegt.
/Mensen hebben [zorgen].
Over *[stikstof].
Over [klimaatverandering].
Over *[verdriet].
/En wat krijgen ze?
[Nader onderzoek].
*[Een taskforce].
[Maatwerk].
/[Voor de zomer].
*[Na de zomer].
[Voor het kerstreces].
*[Te zijner tijd].
/Voorzitter. Dit is [onacceptabel].
Het is *[ongehoord].
/[Er is geen geld], zeggen ze.
*[Het is niet anders].
/Ik vraag het kabinet, [heel kort]:
*[ja of nee]?
/[Tot slot].
Laten we [lessen trekken].
En stoppen met *[langs elkaar heen praten].
/[Dank u wel].` },
  { titel: "het debat", onder: "± 2 minuten", tekst: `[Dank u wel, voorzitter].
/[Dit kabinet]
gaf [geen antwoord op mijn vraag].
Het was een simpele vraag:
*[ja of nee].
/En wat kreeg ik?
[Zoals ik al zei].
*[Herhaling van zetten].
/[Dat klopt niet].
[Dat heb ik niet gezegd], zegt de minister.
*[Flauwekul].
/Dit is [niet normaal].
Het is een *[circus].
Een [gekkenhuis].
*[Schandalig].
/En dan zegt de minister:
[het spijt me].
*[Mijn excuses].
/Maar [ik schaam me].
[Heel kort], voorzitter.
*[Nog één vraag].
/[Hoe durft u]?
/[Dank u wel].` },
];
// (lijkt: zie match.js)
function bereidSpeech(sp) {
  const per = new Map();
  for (const [id, s] of Object.entries(stemmen())) {
    if (s.soort || s.vz || s.vlag) continue;
    const k = normT(s.woord); if (!per.has(k)) per.set(k, []); per.get(k).push(id);
  }
  const regels = [];
  for (let regel of sp.tekst.split("\n")) {
    regel = regel.trim(); if (!regel) continue;
    const pauze = regel.startsWith("/"); if (pauze) regel = regel.slice(1).trim();
    const m = regel.match(/(\*?)\[([^\]]+)\]/), ids = m ? schud(per.get(normT(m[2])) || []) : [];
    const delen = m ? [{ t: regel.slice(0, m.index) }, { t: m[2], goud: !!ids.length }, { t: regel.slice(m.index + m[0].length) }].filter(d => d.t) : [{ t: regel }];
    let e = null;
    if (ids.length) {
      const a = ids[0], b = ids.find(id => kaal(stemmen()[id].spreker) !== kaal(stemmen()[a].spreker));
      e = { a, b: b && Math.random() < .3 ? b : null };            // één stem, soms twee; nooit een koor
    }
    regels.push({ delen, pauze, zaal: !!(m?.[1] && ids.length), e, toks: normT(delen.map(d => d.t).join(" ")).split(" ").filter(Boolean) });
  }
  return { regels };
}
// de zaal antwoordt: eerst je eigen stem van achter uit de zaal, dan één Kamerlid, soms nog een tweede, verder weg
const TERUG = V(0, 4.6, -15);
async function galm(r, eigen, mijn) {
  const ac = kern.ac, t0 = ac.currentTime + .2;
  let eind = t0, t = t0, eigenEind = t0;
  // de Kamer heeft voorrang: zegt een Kamerlid deze woorden ooit zelf, dan hoor je dát (en niet jezelf).
  // Alleen waar de Kamer zwijgt, kaatst je eigen stem terug van achter uit de zaal.
  const kamer = r.e && (r.e.a || r.e.b);
  if (kamer) eigen = null;
  if (eigen) { speel(eigen, TERUG, { over: .2, soort: "echo", gain: .85, filter: 3200, nat: 1, ref: 3, rolloff: .5 }); eind = eigenEind = t0 + eigen.duration; t = t0 + Math.min(eigen.duration * .4, .7); }
  if (r.e) {
    for (const [id, k] of [[r.e.a, 0], [r.e.b, 1]]) {
      if (!id) continue;
      const buf = await laad(id).catch(() => null); if (mijn !== bezig) return;
      if (!buf) continue;
      if (k) t = Math.max(t, eigenEind + .1);                          // nooit meer dan twee stemmen tegelijk
      const s = stemmen()[id], z = k === 0 && r.zaal ? r.plek : zetelVan({ id, ...s }), over = Math.max(0, t - ac.currentTime);
      speel(buf, z.pos, { over, soort: "echo", gain: k ? 1.05 : 1.6, nat: k ? .55 : .3 }); puls(z.pos, k ? .8 : 1.4, over);
      setTimeout(() => { if (mijn === bezig) naam(z.pos, kaal(s.spreker), Math.max(2.2, buf.duration + .6)); }, over * 1000);
      if (k === 0 && r.zaal) setTimeout(() => { zweef.userData.weg = klok(); }, over * 1000);
      eind = Math.max(eind, t + buf.duration * (k ? .7 : .85)); t += buf.duration * .75;
    }
  }
  await wacht(Math.max(0, eind - ac.currentTime) * 1000);       // de volgende regel verschijnt al terwijl de laatste stem uitklinkt
}
// de voorzitter grijpt in: gaat u verder, wat is uw vraag (zelden)
async function vzZeg(soort, mijn, onder = "") {
  const ids = pakket.vz?.[soort]; if (!ids?.length) return;
  const sp = K.sp; if (sp) sp.vzT = klok();
  const id = kies(ids), buf = await laad(id).catch(() => null); if (!buf || mijn !== bezig) return;
  const z = zetels.find(z => z.soort === "voorzitter" && Math.abs(z.pos.x) < .1) || zetels[0];
  speel(buf, z.pos, { soort: "koor", gain: 1.1, nat: .4 }); puls(z.pos, 1.8);
  noem(z.pos, "de voorzitter", Math.max(2.4, buf.duration));
  zeg(`“${stemmen()[id].tekst}”`);
  if (sp) sp.vzT = klok();
  await wacht(buf.duration * 1000 + 200);
  if (sp) sp.vzT = klok();
  setTimeout(() => { if (K.sp === sp) monitor.material.opacity = 0; }, 2500);
}
// het blad op de katheder: je kijkt omlaag om te lezen. Gelezen woorden doven, goud is wat de zaal terugzegt.
const blad = tekstVlak(.44, .22, 1024); blad.visible = false; blad.renderOrder = 6;
lessenaar.m.add(blad); blad.position.set(0, .035, .002);
function tekenBlad(S) {
  const { c, ctx, tex } = blad.userData, W = c.width, H = c.height, r = S.r || S.regels[0], vorige = S.regels[S.i - 1];
  ctx.clearRect(0, 0, W, H); ctx.textBaseline = "middle"; if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
  if (vorige) {
    ctx.font = `300 30px ${kern.SERIF}`; ctx.fillStyle = "rgba(141,134,122,.55)"; ctx.textAlign = "center";
    ctx.fillText(vorige.delen.map(d => d.t).join("").replace(/\s+/g, " "), W / 2, 42, W - 80);
  }
  if (!S.r) { ctx.font = `300 40px ${kern.SERIF}`; ctx.fillStyle = "#8d867a"; ctx.textAlign = "center"; ctx.fillText("wacht op de voorzitter…", W / 2, H / 2); tex.needsUpdate = true; blad.material.opacity = 1; return; }
  // de woorden van deze regel; wat in de zaal hangt, staat hier als ‘↑’
  const stukken = []; let k = 0;
  for (const d of r.delen) {
    if (d.goud && r.zaal) { stukken.push({ w: "↑", zaal: true }); k += normT(d.t).split(" ").filter(Boolean).length; continue; }
    for (const w of d.t.trim().split(/\s+/).filter(Boolean)) {
      if (!normT(w) && stukken.length) { stukken.at(-1).w += w; continue; }        // leestekens horen aan het woord ervoor
      const n = normT(w) ? 1 : 0; stukken.push({ w, goud: d.goud, k: n ? k : -1 }); k += n;
    }
  }
  let F = 72, regels;
  for (;;) {
    ctx.font = `${F}px ${kern.SERIF}`; regels = [[]]; let x = 0;
    for (const st of stukken) { const b = ctx.measureText(st.w + " ").width; if (x + b > W - 90 && regels.at(-1).length) { regels.push([]); x = 0; } regels.at(-1).push([st, x]); x += b; }
    if (regels.length <= 3 || F <= 44) break;
    F -= 6;
  }
  const y0 = H / 2 + 24 - (regels.length - 1) * F * 1.2 / 2;
  ctx.textAlign = "left";
  regels.forEach((rr, j) => {
    const laatst = rr.at(-1), breed = laatst[1] + ctx.measureText(laatst[0].w).width, x0 = (W - breed) / 2;
    for (const [st, x] of rr) {
      const gelezen = S.klaar || (st.k >= 0 && S.raak.has(st.k));
      const mis = klok() - (S.misT || -9) < 1.4;           // net niet herkend: de regel bloost even
      ctx.fillStyle = st.zaal ? (S.klaar ? "rgba(232,200,122,.35)" : "#e8c87a") : gelezen ? "rgba(141,134,122,.5)" : mis ? "#e0a08f" : st.goud ? "#e8c87a" : "#efe8dc";
      ctx.fillText(st.w, x0 + x, y0 + j * F * 1.2);
    }
  });
  // voortgang: een dunne lijn onderaan
  ctx.fillStyle = "rgba(239,232,220,.12)"; ctx.fillRect(60, H - 14, W - 120, 3);
  ctx.fillStyle = "rgba(232,200,122,.6)"; ctx.fillRect(60, H - 14, (W - 120) * (S.i + (S.klaar ? 1 : 0)) / S.regels.length, 3);
  tex.needsUpdate = true; blad.material.opacity = 1;
}
// het gouden woord in de zaal: het hangt boven de zetel van wie het zei, tot je het zegt; dan stijgt het weg
const zweef = tekstVlak(2.4, .42, 1024); zweef.renderOrder = 6; zweef.userData.doel = 0; scene.add(zweef);
function toonInZaal(r) {
  const s = stemmen()[r.e.a];
  r.plek = zetelVan({ id: r.e.a, ...s });
  const goud = r.delen.find(d => d.goud).t;
  schrijf(zweef, [{ tekst: goud, grootte: goud.length > 18 ? 78 : 96, serif: true, stijl: "italic", kleur: "#e8c87a" }]);
  zweef.position.copy(r.plek.pos).add(V(0, .75, 0)); zweef.userData.y = zweef.position.y;
  zweef.material.opacity = 0; zweef.userData.doel = 1; zweef.userData.weg = 0;
  camera.getWorldPosition(_p); zweef.scale.setScalar(THREE.MathUtils.clamp(zweef.position.distanceTo(_p) / 6.5, .6, 2));
  puls(r.plek.pos, 1.6);
}
function zaalTik(nu, dt) {
  const u = zweef.userData;
  if (u.weg) { const f = Math.min(1, (nu - u.weg) / 2.4); zweef.position.y = u.y + f * .6; zweef.material.opacity = (1 - f) * .95; if (f >= 1) { u.weg = 0; u.doel = 0; } }
  else zweef.material.opacity += ((u.doel ? .8 + Math.sin(nu * 2.1) * .15 : 0) - zweef.material.opacity) * Math.min(1, dt * 2.5);
  if (zweef.material.opacity > .01) kijkNaar(zweef);
}
async function voorzitter(soort, max, mijn, samen = false) {
  const v = pakket.voorzitter?.[soort]; if (!v || !v.stemmen.length) return;
  const ids = schud(v.stemmen).slice(0, max), bufs = ids.map(id => laad(id).catch(() => null));
  let eind = 0;
  for (let i = 0; i < ids.length; i++) {
    const buf = await bufs[i]; if (mijn !== bezig) return; if (!buf) continue;
    const z = zetelVan({ id: ids[i], ...stemmen()[ids[i]] }, "voorzitter");
    speel(buf, z.pos, { soort: "koor", nat: .4 }); puls(z.pos, 1.4);
    if (i === 0 && soort !== "tribune") kern.effect("hamer", z.pos.clone().add(V(0, -.3, 0)), .9);    // de hamer, net voor het woord
    noem(z.pos, kaal(stemmen()[ids[i]]?.spreker) + " · voorzitter");
    eind = Math.max(eind, kern.ac.currentTime + buf.duration);
    await wacht(samen ? 520 : buf.duration * 1000 + 250);
  }
  await wacht(Math.max(0, eind - kern.ac.currentTime) * 1000);
}

// ═════════════════════════════════════════════════════════════════════
//  II · ARCHIEF — alle uitspraken als sterren, in vijf ordeningen
//    onderwerp  waarover (Gemini-embeddings → UMAP, 14 thema's)
//    zinnen     hele zinnen, elke soort een eigen sterrenstelsel (vragen, waarom, ik wil, uitroepen…)
//    partijen   wie: de partijen in een hoefijzer van links naar rechts, elk Kamerlid een knoopje sterren;
//               met de woordparen van Vlag en het spel 'links of rechts?'
//    gevoel     hoe (zeven polen in een kring; elke uitspraak zakt naar de polen die eraan trekken)   · onder 'meer'
//    tijd       wanneer (een rivier: elk thema een baan, je loopt van oud naar nieuw)                  · onder 'meer'
//  Niet elke ster hoort in elke ordening: woorden in onderwerp/gevoel/tijd, zinnen in zinnen, alles in partijen.
// ═════════════════════════════════════════════════════════════════════
let punten = new THREE.Points(), puntIds = [], puntPos = [], lagen = {}, ster = null, overgang = null, zichtbaar = null;
const labels = { onderwerp: [], gevoel: [], tijd: [], zinnen: [], partijen: [] };     // [{m, pos, ids, kleur}]
const woordLabels = [];      // de woorden die een fractie bezit, in de ordening 'partijen'
const kabinetPunten = new Set();   // kabinet en voorzitter: geen fractie, dus geen woorden; zij blijven altijd hun zinnen fluisteren
const BASIS_LAGEN = ["onderwerp", "zinnen", "partijen"], MEER_LAGEN = ["gevoel", "tijd"];
const POOLKLEUR = { kwaad: "#ff6b5b", grof: "#ff9f43", spot: "#e8d35a", grappig: "#7fe3c4", geraakt: "#7fb4ff", plechtig: "#c9b6ff", ontwijkend: "#9a948a" };
const S = 5.5, R_GEVOEL = 7.5, L_TIJD = 40, R_ZIN = 9, R_PARTIJ = 8.5;
const LINKS = new THREE.Color("#e2775f"), RECHTS = new THREE.Color("#6f9ee8"), MIDDEN_K = new THREE.Color("#c9c2b6");
const partijVan = s => (s?.spreker || "").match(/\(([^)]*)\)\s*$/)?.[1];
const lrVan = id => pakket.lr?.[partijVan(stemmen()[id])];
const isWoord = id => { const s = stemmen()[id]; return !s.soort && !s.vlag && !s.vz; };
const lrKleur = lr => lr == null ? new THREE.Color(.5, .48, .45) : MIDDEN_K.clone().lerp(lr < 0 ? LINKS : RECHTS, Math.min(1, Math.abs(lr) / .6));
const vlagIds = w => puntIds.filter(id => stemmen()[id].vlag && stemmen()[id].woord === w);
const soortNaam = sid => pakket.zinsoorten?.find(z => z.id === sid)?.naam || sid;
function etiket(tekst, onder, kleur, b = 3.4) {
  const m = tekstVlak(b, .62, 1024);
  schrijf(m, [{ tekst: tekst.toUpperCase(), grootte: 62, gewicht: 200, spatie: 22, kleur, max: 2 }]);
  m.visible = false; scene.add(m); return m;
}
function bouwArchief() {
  const r = pakket.ruimte || {}, gv = pakket.gevoel || {};
  puntIds = Object.keys(stemmen()).filter(id => !stemmen()[id].vz);
  const n = puntIds.length, hash = (id, k) => ((fnv(id + k) % 1000) / 1000 - .5);
  const kl = c => new THREE.Color().setHSL(c / Math.max(1, r.clusters?.length || 1), .45, .68);
  const nieuw = () => [new Float32Array(n * 3), new Float32Array(n * 3)];
  const grootte0 = puntIds.map(id => stemmen()[id].soort ? .13 + Math.random() * .05 : .09 + Math.random() * .05);
  const zicht = f => Float32Array.from(puntIds, (id, i) => f(id) ? grootte0[i] : 0);
  // partijen eerst: wie in een ordening niet meedoet, wacht onzichtbaar op zijn plek in het hoefijzer
  // het hoefijzer zoals de zaal vanaf de katheder: links in je linkeroor, rechts in je rechteroor
  const [pp, pk] = nieuw();
  const partijen = Object.keys(pakket.lr || {}).filter(p => puntIds.some(id => partijVan(stemmen()[id]) === p)).sort((a, b) => pakket.lr[a] - pakket.lr[b]);
  const pc = {};
  partijen.forEach((p, k) => { const th = (-.43 + .86 * k / Math.max(1, partijen.length - 1)) * Math.PI; pc[p] = V(Math.sin(th) * R_PARTIJ, 1.6 + (k % 2) * .55, -Math.cos(th) * R_PARTIJ); });
  pc.overig = V(0, 1.2, 6.5);
  const pv = id => pc[partijVan(stemmen()[id])] ? partijVan(stemmen()[id]) : "overig";
  const tel = {}; for (const id of puntIds) tel[pv(id)] = (tel[pv(id)] || 0) + 1;
  kabinetPunten.clear(); puntIds.forEach((id, i) => { if (pv(id) === "overig") kabinetPunten.add(i); });
  const straal = p => Math.min(2, .45 + .08 * Math.sqrt(tel[p] || 1));
  puntIds.forEach((id, i) => {
    const s = stemmen()[id], p = pv(id), wie = kaal(s.spreker), rc = straal(p);
    const knoop = V(hash(wie, "a"), hash(wie, "b") * .8, hash(wie, "c")).multiplyScalar(rc * 1.5);    // elk Kamerlid een knoopje
    pc[p].clone().add(knoop).add(V(hash(id, "x"), hash(id, "y"), hash(id, "z")).multiplyScalar(.36)).toArray(pp, i * 3);
    (p === "overig" ? new THREE.Color(.5, .48, .45) : lrKleur(pakket.lr[p])).toArray(pk, i * 3);
  });
  for (const p of [...partijen, "overig"]) {
    if (!tel[p]) continue;
    labels.partijen.push({ m: etiket(p === "overig" ? "kabinet · voorzitter" : p, "", p === "overig" ? "#8d867a" : "#" + lrKleur(pakket.lr[p]).getHexString(), p === "overig" ? 3 : 2.2),
      pos: pc[p].clone().add(V(0, straal(p) + .9, 0)), ids: puntIds.filter(id => pv(id) === p) });
  }
  // woorden die een fractie 'bezit' (Fightin' Words), elk met een echte zin van die fractie
  const bezit = {};
  const volgorde = g => { const m = g.match(/^bezit:(.+):(.+)$/); return -(pakket.spel.groepen[g]?.length || 0); };
  for (const g of Object.keys(pakket.spel?.groepen || {}).sort((a, b) => volgorde(a) - volgorde(b))) { const ids = pakket.spel.groepen[g], m = g.match(/^bezit:(.+):(.+)$/); if (m && pc[m[1]] && ids.length) (bezit[m[1]] ||= []).push({ w: m[2], id: ids[0] }); }
  // de woorden hangen niet boven de fractie maar tussen jou en haar in, op borsthoogte, als stof dat samenwaait als je nadert
  for (const [p, ws] of Object.entries(bezit)) ws.slice(0, 3).forEach((x, k) => {
    const pi = partijen.indexOf(p), th = Math.atan2(pc[p].x, -pc[p].z) + (k - 1) * .03, rr = R_PARTIJ - straal(p) - 1.0 - (k % 2) * .45;
    const pos = V(Math.sin(th) * rr, .8 + k * .5 + (pi % 2) * .25, -Math.cos(th) * rr);      // boven elkaar; de buren om en om hoger
    const m = stof(x.w, pos, { hoogte: .17, blijf: true, kap: false, gewicht: 300, spatie: .06, deeltjes: 1100, stofje: .22, kleur: lrKleur(pakket.lr[p]).lerp(new THREE.Color(1, .97, .9), .35).getHex() });
    m.visible = false;
    const ids = (pakket.spel.groepen[`bezit:${p}:${x.w}`] || []);
    woordLabels.push({ m, pos, id: x.id, ids, p, w: x.w, t: -99, bij: 0 });
  });
  A.pc = pc;
  labels.partijen.push({ m: etiket("links", "", "#e2775f", 3), pos: V(-R_PARTIJ - 3, 4.6, -1.5), ids: [] });
  labels.partijen.push({ m: etiket("rechts", "", "#6f9ee8", 3), pos: V(R_PARTIJ + 3, 4.6, -1.5), ids: [] });
  const plekOfHoefijzer = (arr, i, v) => (v ? v.toArray(arr, i * 3) : arr.set(pp.subarray(i * 3, i * 3 + 3), i * 3));
  // onderwerp
  const [o, ok] = nieuw();
  puntIds.forEach((id, i) => {
    const p = isWoord(id) && r.plekken?.[id];
    plekOfHoefijzer(o, i, p ? V(p.pos[0] * S, 1.5 + p.pos[1] * 1.5, p.pos[2] * S) : isWoord(id) ? V(hash(id, "x") * 3, 1.5 + hash(id, "y"), hash(id, "z") * 3) : null);
    (p ? kl(p.cluster) : new THREE.Color(.6, .6, .6)).toArray(ok, i * 3);
  });
  for (const c of r.clusters || []) {
    const pos = V(c.pos[0] * S, 1.5 + c.pos[1] * 1.5 + 1.1, c.pos[2] * S);
    labels.onderwerp.push({ m: etiket(c.naam, "", "#" + kl(c.id).getHexString()), pos, ids: puntIds.filter(id => r.plekken?.[id]?.cluster === c.id) });
  }
  // zinnen: elke soort zin een spiraalstelsel, in een kring om je heen
  const [zp, zk] = nieuw();
  const zs = (pakket.zinsoorten || []).filter(z => puntIds.some(id => stemmen()[id].soort === z.id));
  const zc = zs.map((z, k) => { const a = k / zs.length * Math.PI * 2; return V(Math.sin(a) * R_ZIN, 2.1 + (k % 2) * 1.5, -Math.cos(a) * R_ZIN); });
  const zkl = k => new THREE.Color().setHSL((k / Math.max(1, zs.length) + .08) % 1, .5, .68);
  puntIds.forEach((id, i) => plekOfHoefijzer(zp, i, null));
  zs.forEach((z, k) => {
    const ids = puntIds.filter(id => stemmen()[id].soort === z.id), as = V(1, 0, 0).applyAxisAngle(V(0, 1, 0), k);
    ids.forEach((id, j) => {
      const f = (j + .5) / ids.length, rr = .35 + 2.3 * Math.sqrt(f), th = rr * 2.1 + (j % 2) * Math.PI + hash(id, "t") * .7;
      V(Math.cos(th) * rr, hash(id, "h") * .3, Math.sin(th) * rr).applyAxisAngle(as, .45 + hash(z.id, "a") * .5).add(zc[k]).toArray(zp, puntIds.indexOf(id) * 3);
      zkl(k).lerp(MIDDEN_K, hash(id, "k") + .5 > .8 ? .5 : 0).toArray(zk, puntIds.indexOf(id) * 3);
    });
    labels.zinnen.push({ m: etiket(z.naam, "", "#" + zkl(k).getHexString(), 3), pos: zc[k].clone().add(V(0, 2.8, 0)), ids, naam: z.id });
  });
  // gevoel: zeven polen in een kring om het midden
  const polen = (pakket.polen || []).slice(0, 7), anker = polen.map((p, i) => { const a = i / polen.length * Math.PI * 2; return V(Math.sin(a), 0, -Math.cos(a)); });
  const [gp, gk] = nieuw();
  puntIds.forEach((id, i) => {
    const s = isWoord(id) && gv[id];
    if (!s) { plekOfHoefijzer(gp, i, isWoord(id) ? V(hash(id, "x") * 1.5, .5, hash(id, "z") * 1.5) : null); new THREE.Color(.35, .35, .35).toArray(gk, i * 3); return; }
    const v = V(); let som = 0, best = 0;
    polen.forEach((p, k) => { const x = Math.max(0, s[k] - .12); v.addScaledVector(anker[k], x); som += x; if (s[k] > s[best]) best = k; });
    v.multiplyScalar(R_GEVOEL / (som + .2));          // de ruis eraf: wie nergens uitspringt, blijft zakelijk in het midden
    const wolk = .7 + 2.6 * Math.max(0, .35 - som);       // het zakelijke midden is een wolk, geen paal
    v.x += hash(id, "x") * wolk; v.z += hash(id, "z") * wolk; v.y = 1.0 + (s[7] ?? .5) * 1.6 + hash(id, "y") * .5;
    v.toArray(gp, i * 3);
    (s[best] >= .4 ? new THREE.Color(POOLKLEUR[polen[best]]) : new THREE.Color(.55, .53, .5)).toArray(gk, i * 3);
  });
  polen.forEach((p, k) => {
    const ids = puntIds.filter(id => { const s = gv[id]; return s && s[k] >= .5 && s[k] === Math.max(...s.slice(0, 7)); });
    labels.gevoel.push({ m: etiket(p, "", POOLKLEUR[p]), pos: anker[k].clone().multiplyScalar(R_GEVOEL + 1.2).add(V(0, 2.6, 0)), ids, naam: p });
  });
  const zakelijk = puntIds.filter(id => gv[id] && Math.max(...gv[id].slice(0, 7)) < .3);
  if (polen.length) labels.gevoel.push({ m: etiket("zakelijk", "", "#8d867a", 2.6), pos: V(0, 4.2, 0), ids: zakelijk });
  // tijd: een rivier van oud (achter je) naar nieuw (voor je), elk thema een baan
  // de as is spreektijd, geen kalender: elke uitspraak evenveel ruimte, drukke maanden worden lang
  const woordIds = puntIds.filter(isWoord);
  const t = woordIds.map(id => +new Date(stemmen()[id].moment || 0)).filter(Boolean).sort((a, b) => a - b);
  const t0 = t[0], t1 = t.at(-1), banen = r.clusters?.length || 1;
  const [tp] = nieuw();
  const rang = ms => { let lo = 0, hi = t.length; while (lo < hi) { const m = (lo + hi) >> 1; if (t[m] < ms) lo = m + 1; else hi = m; } return lo; };
  const zVan = ms => L_TIJD / 2 - rang(ms) / Math.max(1, t.length - 1) * L_TIJD;
  puntIds.forEach((id, i) => {
    if (!isWoord(id)) return plekOfHoefijzer(tp, i, null);
    const ms = +new Date(stemmen()[id].moment || t0), c = r.plekken?.[id]?.cluster ?? banen / 2;
    V((c - (banen - 1) / 2) * 1.25 + hash(id, "x") * .5, 1.15 + hash(id, "y") * .9, zVan(ms) + hash(id, "z") * .3).toArray(tp, i * 3);
  });
  for (const c of r.clusters || []) labels.tijd.push({ m: etiket(c.naam, "", "#" + kl(c.id).getHexString(), 1.25), pos: V((c.id - (banen - 1) / 2) * 1.25, .35, L_TIJD / 2 + 1.5), ids: puntIds.filter(id => r.plekken?.[id]?.cluster === c.id), plat: true });
  for (let d = new Date(new Date(t0).getFullYear(), new Date(t0).getMonth() + 1, 1); +d <= t1; d.setMonth(d.getMonth() + 1)) {
    const ms = +d, ids = woordIds.filter(id => { const x = +new Date(stemmen()[id].moment); return x >= ms && x < ms + 31 * 864e5; });
    if (ids.length < 3) continue;
    labels.tijd.push({ m: etiket(datum(d, { month: "long", year: "numeric" }), "", "#c9c2b6", 3), pos: V(-(banen / 2) * 1.25 - 2.2, 2.2, zVan(ms)), ids });
  }
  const woord = zicht(isWoord);
  lagen = {
    onderwerp: [o, ok, woord], gevoel: [gp, gk, woord], tijd: [tp, ok, woord],
    zinnen: [zp, zk, zicht(id => !!stemmen()[id].soort)], partijen: [pp, pk, zicht(() => true)],
  };
  A.zcentra = zc;
  for (const [laag, ls] of Object.entries(labels)) for (const l of ls) { l.m.position.copy(l.pos); l.laag = laag; }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(o.slice(), 3));
  g.setAttribute("aKleur", new THREE.Float32BufferAttribute(ok.slice(), 3));
  g.setAttribute("aGrootte", new THREE.Float32BufferAttribute(woord.slice(), 1));
  punten = new THREE.Points(g, stippenMateriaal()); punten.visible = false; punten.frustumCulled = false; scene.add(punten);
  puntPos = puntIds.map((id, i) => V().fromArray(o, i * 3));
  zichtbaar = woord;
}
const vloer = (() => {   // een zachte cirkel aan je voeten, zodat je weet waar boven en onder is
  const s = []; for (const r of [.45, 1.4]) poly(cirkel(V(), r, .01), s);
  const m = lijnen(s, new THREE.LineBasicMaterial({ color: 0x3a362f })); rig.add(m); m.visible = false; return m;
})();

const A = {
  laag: "onderwerp", meer: false, alleenSterren: true, laatst: new Map(), tik0: 0, baken0: 0, zcentra: [],
  // opt.epiloog: de carrière eindigt hier; je zweeft vanzelf langs wat we zeiden, en je binnenstem vertelt
  begin(opt = {}) {
    U.uBasis.value = 0; zaal.visible = false; punten.visible = true; vloer.visible = true;
    if (opt.epiloog) { const was = this.laag; invoer.lopen = false; invoer.vliegen = false; this.ordening("onderwerp", true); return this.epiloog(was); }
    if (opt.proloog) { this.ordening("gevoel", true); this.plekVoor("gevoel"); return this.proloog(); }
    this.ordening(this.laag, true);
    bouwMenu(); toonMenu();
  },
  // ── PROLOOG (carrière): je dwaalt vrij tussen de gekleurde sterren; overal om je heen fluisteren stemmen, zacht en
  //    galmend, en niemand legt iets uit. Tot de telefoon gaat (dat regelt carriere.js)
  async proloog() {
    const run = this.epRun = (this.epRun || 0) + 1, nog = () => this.epRun === run && modus === "archief";
    this.inEpiloog = true;
    const hier = V();
    while (nog()) {
      let n = 0; for (const v of kern.actief) if (v.soort === "droom") n++;
      if (n < 4 && puntIds.length) {
        camera.getWorldPosition(hier);
        const [pos, , zien] = lagen[this.laag] || [];
        for (let k = 0; k < 60 && pos; k++) {         // een ster die je ziet, niet te dichtbij en niet te ver
          const i = Math.floor(Math.random() * puntIds.length), p = V().fromArray(pos, i * 3), d = p.distanceTo(hier);
          if (!zien?.[i] || d < 1.2 || d > 25) continue;
          laad(puntIds[i]).then(buf => { if (nog() && buf) { speel(buf, p, { soort: "droom", gain: .6, ref: 3, rolloff: .7, nat: .95, filter: 5200, snelheid: .96 }); puls(p, 1.4); } }).catch(() => {});
          break;
        }
      }
      await wacht(600 + Math.random() * 800);
    }
  },
  // ── EPILOOG (carrière): zes scènes, elk een ordening die er al is; de camera zweeft, de binnenstem vertelt ──
  async epiloog(was) {
    const run = this.epRun = (this.epRun || 0) + 1, nog = () => this.epRun === run && modus === "archief";
    this.inEpiloog = true;
    const denk = async k => { await VT?.gedachte(k, nog); await wacht(500); };
    const label = (laag, naam) => labels[laag].find(l => l.naam === naam);
    const naar = async (laag, l, afstand = 6, hoog = 1.2, sec = 5) => {
      if (this.laag !== laag) { this.ordening(laag); await wacht(3200); if (!nog()) return; }
      if (!l) return;
      const doel = V(l.pos.x, 0, l.pos.z), richting = doel.clone().setY(0).normalize();
      await this.vlieg(doel.clone().sub(richting.multiplyScalar(afstand)).setY(hoog), doel.clone().setY(1.6), sec, nog);
    };
    const barst = async (ids, n, tussen, gain = 1.2) => {
      for (const id of schud(ids || []).slice(0, n)) {
        if (!nog()) return;
        const i = puntIds.indexOf(id); if (i < 0) continue;
        const pos = lagen[this.laag]?.[0], p = pos ? V().fromArray(pos, i * 3) : puntPos[i];      // waar de ster nú staat
        laad(id).then(buf => { if (nog()) { speel(buf, p, { soort: "koor", gain, ref: 2.5, rolloff: .8, nat: .4 }); puls(p, 1.8); } }).catch(() => {});
        await wacht(tussen);
      }
    };
    await wacht(2500); if (!nog()) return;
    // 1 · de vlag: hetzelfde, anders gezegd, van links naar rechts
    const paar = (pakket.vlag?.paren || []).find(([a, b]) => a === "vluchtelingen" && vlagIds(a).length && vlagIds(b).length)
      || (pakket.vlag?.paren || []).find(([a, b]) => vlagIds(a).length >= 2 && vlagIds(b).length >= 2);
    this.ordening("partijen"); await wacht(3200); if (!nog()) return;
    await this.vlieg(V(0, 1.4, 4), V(0, 1.2, -8), 6, nog); if (!nog()) return;
    await denk("e_1"); if (!nog()) return;
    if (paar) await this.vlag(paar[0], paar[1]);
    await wacht(1500); if (!nog()) return;
    // 2 · waarom
    await naar("zinnen", label("zinnen", "waarom")); if (!nog()) return;
    await denk("e_2"); if (!nog()) return;
    await this.sterrenbeeld("waarom"); await wacht(1200); if (!nog()) return;
    // 3 · boos
    await naar("gevoel", label("gevoel", "kwaad"), 5); if (!nog()) return;
    await denk("e_3"); if (!nog()) return;
    await barst(label("gevoel", "kwaad")?.ids, 12, 260, 1.1); await wacht(2600); if (!nog()) return;
    // 4 · lachen
    await naar("gevoel", label("gevoel", "grappig"), 5); if (!nog()) return;
    await denk("e_4"); if (!nog()) return;
    await barst(label("gevoel", "grappig")?.ids, 6, 700, 1.2); await wacht(2400); if (!nog()) return;
    // 5 · dank u wel
    await naar("zinnen", label("zinnen", "dank")); if (!nog()) return;
    await denk("e_5"); if (!nog()) return;
    await barst(label("zinnen", "dank")?.ids, 9, 450, 1.2); await wacht(3000); if (!nog()) return;
    // 6 · de tijd: langzaam achteruit, tot alles een rivier van lichtjes is
    this.ordening("tijd"); await wacht(3200); if (!nog()) return;
    const p0 = V(0, 1.6, L_TIJD / 2 + 4);
    await this.vlieg(p0, V(0, 1, 0), 3, nog); if (!nog()) return;
    const weg = this.vlieg(V(0, 9, L_TIJD / 2 + 30), V(0, 0, -L_TIJD / 2), 22, nog);
    await wacht(5000); if (!nog()) return;
    await denk("e_6");
    await weg; if (!nog()) return;
    kern.sfeer(null); await wacht(3500); if (!nog()) return;
    this.laag = was || "onderwerp"; this.inEpiloog = false;
    DEEL.klaar("archief");
  },
  // de camera zweeft (alleen voor de epiloog): je kunt rondkijken, niet lopen
  async vlieg(naar, kijk, sec, nog = () => true) {
    const t0 = klok(), van = camera.getWorldPosition(V()); van.y = Math.max(0, rig.position.y);
    while (klok() - t0 < sec) {
      if (!nog()) return;
      const f = (klok() - t0) / sec, e = f * f * (3 - 2 * f);
      plaats(van.clone().lerp(naar, e), kijk); await wacht(33);
    }
    plaats(naar, kijk);
  },
  plekVoor(laag) {
    if (laag === "gevoel") plaats(V(0, 0, 0), labels.gevoel[0]?.pos || V(0, 0, -5));
    else if (laag === "tijd") plaats(V(0, 0, L_TIJD / 2 + 4), V(0, 0, 0));
    else if (laag === "zinnen") plaats(V(0, 0, 0), this.zcentra[0] || V(0, 0, -5));
    else if (laag === "partijen") plaats(V(0, 0, 0), V(0, 0, -10));
    else plaats(V(0, 0, 10), V(0, 0, 0));
    rig.position.y = 0;
  },
  // van de ene ordening naar de andere: de sterren vliegen in drie seconden naar hun nieuwe plek
  ordening(laag, meteen = false) {
    if (!lagen[laag]) return;
    Spel.stop();
    this.laag = laag; if (ster) { scene.remove(ster); ster = null; }
    if (laag === "partijen" && !meteen) this.paren = true;
    const at = punten.geometry.attributes;
    overgang = { t0: klok(), duur: meteen ? 0 : 2.8, van: [at.position.array.slice(), at.aKleur.array.slice(), at.aGrootte.array.slice()], naar: lagen[laag] };
    zichtbaar = lagen[laag][2];
    this.plekVoor(laag); this.etiketten();
    if (!meteen) {
      puls(hoofd(), 2.5);
      if (!this.inEpiloog) zegGroot({ onderwerp: "waarover", gevoel: "hoe", tijd: "wanneer", zinnen: "zinnen", partijen: "wie" }[laag]);
    }
    bouwMenu();
  },
  etiketten() {
    for (const [laag, ls] of Object.entries(labels)) for (const l of ls) l.m.visible = modus === "archief" && laag === this.laag && !this.alleenSterren;
    for (const l of woordLabels) { l.m.visible = modus === "archief" && this.laag === "partijen" && this.woorden; }
  },
  menuRij: () => [
    ...BASIS_LAGEN.map(l => ({ tekst: l.toUpperCase(), gekozen: A.laag === l, actie: () => A.ordening(l) })),
    { tekst: A.meer ? "MEER ▴" : "MEER ▾", gekozen: !A.meer && MEER_LAGEN.includes(A.laag), dim: !A.meer, actie: () => { A.meer = !A.meer; bouwMenu(); } },
  ],
  // de woordparen van Vlag: in het uitklapvenster naast je polsmenu
  paren: false,
  uitklap: () => A.laag !== "partijen" || !A.paren ? null
    : (pakket.vlag?.paren || []).filter(([a, b]) => vlagIds(a).length + vlagIds(b).length >= 3).slice(0, 10)
      .map(([a, b]) => ({ tekst: `${a} · ${b}`, gekozen: A.vlagNu === a, actie: () => { A.vlagNu = a; bouwMenu(); A.vlag(a, b); } })),
  // partijen: óf de zinnen van elke fractie, óf haar woorden (stof + woordkoor); nooit allebei door elkaar
  woorden: false,
  zetWoorden(aan) { this.woorden = aan; stilte("fluister"); stilte("baken"); this.etiketten(); puls(hoofd(), 1.5); bouwMenu(); },
  menuRij2: () => [
    ...(A.laag === "partijen" && !A.meer ? [{ tekst: "WOORDWOLK", gekozen: A.woorden, actie: () => A.zetWoorden(!A.woorden) }] : []),
    ...(A.laag === "partijen" ? [{ tekst: A.paren ? "WOORDPAREN ◂" : "WOORDPAREN ▸", gekozen: A.paren, actie: () => { A.paren = !A.paren; bouwMenu(); toonMenu(); } }] : []),
    ...(A.meer ? MEER_LAGEN.map(l => ({ tekst: l.toUpperCase(), gekozen: A.laag === l, actie: () => A.ordening(l) })) : []),
    { tekst: A.alleenSterren ? "TEKST UIT" : "TEKST AAN", gekozen: !A.alleenSterren, actie: () => { A.alleenSterren = !A.alleenSterren; A.etiketten(); if (A.alleenSterren) { verbergNamen(); kaart.material.opacity = 0; } bouwMenu(); } },
  ],
  tik(nu, dt) {
    if (overgang) {
      const f = overgang.duur ? Math.min(1, (nu - overgang.t0) / overgang.duur) : 1, e = f < .5 ? 4 * f * f * f : 1 - Math.pow(-2 * f + 2, 3) / 2;
      const at = punten.geometry.attributes, pa = at.position, ka = at.aKleur, ga = at.aGrootte;
      for (let i = 0; i < pa.array.length; i++) {
        pa.array[i] = overgang.van[0][i] + (overgang.naar[0][i] - overgang.van[0][i]) * e;
        ka.array[i] = overgang.van[1][i] + (overgang.naar[1][i] - overgang.van[1][i]) * e;
      }
      for (let i = 0; i < ga.array.length; i++) ga.array[i] = overgang.van[2][i] + (overgang.naar[2][i] - overgang.van[2][i]) * e;
      pa.needsUpdate = ka.needsUpdate = ga.needsUpdate = true;
      for (let i = 0; i < puntPos.length; i++) puntPos[i].fromArray(pa.array, i * 3);
      if (f >= 1) { overgang = null; punten.geometry.computeBoundingSphere(); }
    }
    camera.getWorldPosition(_p);
    for (const l of labels[this.laag]) {
      if (!l.m.visible) continue;
      const d = l.pos.distanceTo(_p);
      l.m.material.opacity = THREE.MathUtils.clamp(1.15 - d / 26, .22, .9);
      l.m.scale.setScalar(THREE.MathUtils.clamp(d / 9, .55, 1.7));
      if (l.plat) { l.m.rotation.set(-Math.PI / 2, 0, 0); } else kijkNaar(l.m);
    }
    // lopen of stilstaan: wie loopt hoort wat dichtbij is, wie stilstaat hoort de verte
    const stap = this.waar ? _p.distanceTo(this.waar) : 0; (this.waar ||= _p.clone()).copy(_p);
    if (stap > dt * .25) this.bewogen = nu;
    const rust = THREE.MathUtils.clamp((nu - (this.bewogen || 0) - 2.5) / 6, 0, 1);      // 0 = je loopt, 1 = al een tijdje stil
    if (this.laag === "partijen") {
      for (const l of woordLabels) {      // de woorden van een fractie: stof dat samenwaait als je dichtbij komt
        if (!l.m.visible) continue;
        const d = l.pos.distanceTo(_p), doel = THREE.MathUtils.clamp((5.2 - d) / 3.2, 0, 1);
        l.bij += (doel - l.bij) * Math.min(1, dt * 1.6); l.m.userData.bij(l.bij);
        l.m.lookAt(_p.x, l.pos.y, _p.z);
        if (d < 1.4 && nu - l.t > 25 && kern.ac && !overgang) this.zegWoord(l, nu);
      }
      if (this.woorden && kern.ac && !overgang && nu - (this.woord0 || 0) > .9 + rust * 1.5) this.partijKoor(nu);
    }
    if (!kern.ac || overgang) return;
    const alleenKabinet = this.laag === "partijen" && this.woorden;      // in de woorden-stand fluistert alleen het kabinet nog zinnen
    if (nu - this.tik0 > .25) {          // dichtbij fluisteren de uitspraken
      this.tik0 = nu;
      const dichtbij = [];
      for (let i = 0; i < puntPos.length; i++) { if (!zichtbaar[i] || (alleenKabinet && !kabinetPunten.has(i))) continue; const d = puntPos[i].distanceToSquared(_p); if (d < 3.4 * 3.4) dichtbij.push([d, i]); }
      dichtbij.sort((a, b) => a[0] - b[0]);
      const spelend = [...actief].filter(v => v.soort === "fluister").length;
      for (const [, i] of dichtbij.slice(0, 7)) {
        if (spelend >= 4) break;
        const id = puntIds[i];
        if (nu - (this.laatst.get(id) || -99) < 9 || Math.random() > .3) continue;
        this.laatst.set(id, nu);
        laad(id).then(buf => {
          if (modus !== "archief") return;
          speel(buf, puntPos[i], { soort: "fluister", gain: .9, ref: .9, rolloff: 1.5, nat: .2 });
          puls(puntPos[i], .9); if (!this.alleenSterren) naam(puntPos[i], kaal(stemmen()[id].spreker), 1.8);
        }).catch(() => {});
        break;
      }
    }
    // ver weg roept elk baken (thema, stelsel, partij, maand) af en toe: zacht en zelden als je loopt, voller als je stilstaat
    for (const v of actief) if (v.soort === "baken") v.g.gain.setTargetAtTime(v.basis * (.22 + .78 * rust), kern.ac.currentTime, .4);
    if (nu - this.baken0 > 2.6 + (1 - rust) * 5 && !alleenKabinet) {
      this.baken0 = nu;
      const ver = labels[this.laag].filter(l => l.ids?.length && l.pos.distanceTo(_p) > 5);
      if (!ver.length) return;
      const l = kies(ver), id = kies(l.ids);
      laad(id).then(buf => {
        if (modus !== "archief") return;
        speel(buf, l.pos, { soort: "baken", gain: .55 * (.22 + .78 * rust), filter: 2400, ref: 3.5, rolloff: .7, nat: 1 });
        puls(l.pos, .7);
      }).catch(() => {});
    }
  },
  zegWoord(l, nu = klok()) {       // dichtbij: de hele zin waar het woord in valt
    l.t = nu;
    const id = kies(l.ids.length ? l.ids : [l.id]);
    laad(id).then(buf => { if (modus !== "archief") return; speel(buf, l.pos, { soort: "koor", gain: 1.4, ref: 2, nat: .3 }); puls(l.pos, 1.8); }).catch(() => {});
  },
  // bij een fractie: haar woorden, steeds weer, van verschillende monden ('boeren… boeren… boer… platteland'), soms een hele zin
  partijKoor(nu) {
    this.woord0 = nu;
    const dicht = woordLabels.filter(l => l.m.visible && l.pos.distanceTo(_p) < 4.2);
    if (!dicht.length) return;
    const l = kies(dicht.sort((a, b) => a.pos.distanceTo(_p) - b.pos.distanceTo(_p)).slice(0, 3));
    const id = kies(l.ids.length ? l.ids : [l.id]), it = pakket.spel.items[id];
    if (!it || [...actief].filter(v => v.soort === "fluister").length >= 3) return;
    const heel = it.w0 == null || Math.random() < .22;
    const pos = l.pos.clone().add(V((Math.random() - .5) * 1.2, (Math.random() - .5) * .5, (Math.random() - .5) * 1.2));
    laad(id).then(buf => {
      if (modus !== "archief" || this.laag !== "partijen") return;
      speel(buf, pos, heel ? { soort: "fluister", gain: .75, ref: 1.2, rolloff: 1.3, nat: .3 }
        : { soort: "fluister", vanaf: it.w0, duur: Math.max(.25, it.w1 - it.w0), gain: 1.15, ref: 1.4, rolloff: 1.2, nat: .45 });
      puls(pos, heel ? .9 : .6);
    }).catch(() => {});
  },
  klik(ray) {
    const w = woordLabels.find(l => l.m.visible && ray.ray.distanceToPoint(l.pos) < .45);
    if (w) { this.zegWoord(w); return true; }
    ray.params.Points.threshold = .28;
    const hit = ray.intersectObject(punten).find(h => zichtbaar[h.index]);
    if (!hit) return false;
    const id = puntIds[hit.index], pos = puntPos[hit.index], s = stemmen()[id];
    laad(id).then(buf => { speel(buf, pos, { soort: "koor", gain: 1.3, nat: .2, ref: 1.4 }); puls(pos, 1.8); }).catch(() => {});
    if (!this.alleenSterren) {
      const c = pakket.ruimte?.clusters?.[pakket.ruimte.plekken?.[id]?.cluster];
      kaartVan(id, this.laag === "partijen" ? partijVan(s) || "" : "");
    }
    return true;
  },
  // alle uitspraken die passen bij wat je zei of koos: na elkaar, met een lijn ertussen
  async sterrenbeeld(tekst) {
    audio(); const mijn = ++bezig; stilte("koor");
    const norm = t => (t || "").toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim();
    const q = norm(tekst), woorden = q.split(" ").filter(w => w.length > 2);
    const score = id => { const s = stemmen()[id], t = norm(s.tekst), w = norm(s.woord); return (w === q ? 5 : 0) + (t.includes(q) ? 3 : 0) + woorden.filter(x => t.includes(x)).length / Math.max(1, woorden.length); };
    const kand = puntIds.map((id, i) => [zichtbaar[i] ? score(id) : 0, i]).filter(([s]) => s > .99).sort((a, b) => b[0] - a[0]).slice(0, 10).map(([, i]) => i);
    if (this.laag === "tijd") kand.sort((a, b) => puntPos[b].z - puntPos[a].z);     // in de tijd: van oud naar nieuw
    if (this.laag === "partijen") kand.sort((a, b) => (lrVan(puntIds[a]) ?? 9) - (lrVan(puntIds[b]) ?? 9));   // van links naar rechts
    if (ster) { scene.remove(ster); ster = null; }
    if (!kand.length) return stil(voorJe(3));
    const seg = []; for (let k = 0; k < kand.length - 1; k++) seg.push(...puntPos[kand[k]].toArray(), ...puntPos[kand[k + 1]].toArray());
    ster = lijnen(seg, lijnMateriaal(0x7fe3c4, 0)); scene.add(ster);
    for (const i of kand) {
      if (mijn !== bezig) return;
      const buf = await laad(puntIds[i]).catch(() => null); if (!buf) continue;
      speel(buf, puntPos[i], { soort: "koor", gain: 1.2, ref: 2.5, rolloff: .8, nat: .4 }); puls(puntPos[i], 2.2);
      if (!this.alleenSterren) naam(puntPos[i], kaal(stemmen()[puntIds[i]].spreker), 3);
      await wacht(buf.duration * 1000 * .7 + 250);
    }
  },
  // Vlag: eerst het ene woord, dan het andere; elke stem klinkt vanaf zijn partij, van links naar rechts
  async vlag(a, b) {
    audio(); stilte("koor"); const mijn = ++bezig;
    for (const w of [a, b]) {
      const ids = vlagIds(w).sort((x, y) => (lrVan(x) ?? 0) - (lrVan(y) ?? 0));
      for (const id of ids) {
        const buf = await laad(id).catch(() => null);
        if (mijn !== bezig) return;
        if (!buf) continue;
        const s = stemmen()[id], pos = puntPos[puntIds.indexOf(id)];
        speel(buf, pos, { soort: "koor", vanaf: Math.max(0, s.w0 - .08), duur: s.w1 - s.w0 + .25, gain: 1.5, ref: 3, rolloff: .6, nat: .3 });
        puls(pos, 1.6);
        await wacht(560);
      }
      await wacht(1100);
    }
  },
  async gesproken(tekst, eigen) {
    if (eigen) { const p = hoofd(); speel(eigen, p.clone().add(V(0, -.2, -.5)), { gain: .6, nat: 1.4 }); puls(p, 2); }
    if (tekst) this.sterrenbeeld(tekst); else stil(voorJe(3));
  },
  stop() { this.epRun = (this.epRun || 0) + 1; this.inEpiloog = false; stilte(); uitklap.m.visible = false; for (const l of woordLabels) l.m.visible = false; if (ster) { scene.remove(ster); ster = null; } punten.visible = false; vloer.visible = false; for (const ls of Object.values(labels)) for (const l of ls) l.m.visible = false; },
};

// ═════════════════════════════════════════════════════════════════════
//  III · LUISTEREN — de zaal vol figuren, donker; twee spellen met je oren
//    zoek de stem     iedereen praat door elkaar, één stem zegt steeds hetzelfde: wijs hem aan
//    links of rechts  een woord komt op je af; klief het naar links of rechts. Dan klinkt het
//                     vanaf de echte partij in het halfrond. Twaalf woorden, en wat je inschatting over je zegt.
// ═════════════════════════════════════════════════════════════════════
// de partijen in wiggen van links naar rechts, zoals in een halfrond (grof: zoveel zetels als sprekers in het pakket)
let partijZetels = {};
function verdeelZetels() {
  const leden = zetels.filter(z => z.soort === "lid").sort((a, b) => a.f - b.f), tel = {};
  for (const s of Object.values(stemmen())) { const p = partijVan(s); if (p && pakket.lr?.[p] != null) (tel[p] ||= new Set()).add(kaal(s.spreker)); }
  const partijen = Object.keys(tel).sort((a, b) => pakket.lr[a] - pakket.lr[b]), totaal = partijen.reduce((a, p) => a + tel[p].size, 0);
  let i = 0, som = 0; partijZetels = {};
  for (const p of partijen) { som += tel[p].size; const tot = Math.round(som / totaal * leden.length); partijZetels[p] = []; while (i < tot) { leden[i].partij = p; partijZetels[p].push(leden[i++]); } }
}
const partijPlek = p => { const zs = partijZetels[p]; return zs?.length ? zs[Math.floor(zs.length / 2)].pos : V(0, 2, -9); };

// 150 geesten: echo's uit het verleden, op elke zetel een zacht gloeiend hoofd en schouders dat onderaan oplost
// en een beetje zweeft; aanwijzen, en dan rood (mis, klapt om) of geel (gevonden)
const figuren = [], RUST = .42;
// elke geest is een wolkje stof (zoals in Notes on Blindness: de wereld bestaat uit wat licht vangt):
// een hoofd en schouders van lichtpuntjes, dicht bij het hoofd, dunner naar onderen tot hij oplost
const GEEST_VORM = (() => {
  const pos = [], kl = [], r = Math.random;
  const zet = (x, y, z) => { pos.push(x, y, z); const b = .35 + .65 * Math.pow(r(), 1.6); kl.push(b, b, b); };
  for (let i = 0; i < 95; i++) {          // het hoofd: een bol, dichter aan de rand
    const a = r() * Math.PI * 2, u = r() * 2 - 1, rr = .069 * (.75 + .25 * Math.sqrt(r())), q = Math.sqrt(1 - u * u);
    zet(Math.cos(a) * q * rr, .125 + u * rr * 1.05, Math.sin(a) * q * rr * .7);
  }
  for (let i = 0; i < 520 && pos.length < 290 * 3; i++) {     // schouders en borst: de rand van een klok, onderaan oplossend
    const y = .006 - r() * .28, f = (.006 - y) / .28, w = .05 + .09 * Math.pow(f, .55);
    if (r() > Math.pow(1 - f, 1.4)) continue;
    const x = (r() * 2 - 1) * w, rand = Math.abs(x) / w > .72;
    if (!rand && r() < .55) continue;
    zet(x, y, (r() - .5) * .07);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(kl, 3));
  return g;
})();
const lampje = new THREE.Sprite(new THREE.SpriteMaterial({ map: kern.gloed(), color: 0xffd25a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
lampje.scale.setScalar(.32);
scene.add(lampje);
function bouwFiguren() {
  for (const z of zetels.filter(z => z.soort === "lid")) {
    const m = new THREE.Points(GEEST_VORM, new THREE.PointsMaterial({ map: kern.gloed(), size: .03, vertexColors: true, color: 0xc9d4e0, transparent: true, opacity: RUST, depthWrite: false, blending: THREE.AdditiveBlending }));
    const g = new THREE.Group(); g.add(m); m.position.y = .26;          // draaipunt onderaan: zo klapt hij om
    g.position.copy(z.pos).add(V(0, -.2, 0)); g.lookAt(C.x, z.pos.y - .2, C.z + 3); g.visible = false; scene.add(g);
    figuren.push({ g, m, z, uit: false, val: 0, fase: Math.random() * 7 });
  }
}
function figurenReset(zien = true) {
  for (const f of figuren) { f.uit = false; f.val = 0; f.g.rotation.x = 0; f.g.lookAt(C.x, f.z.pos.y - .2, C.z + 3); f.m.material.color.set(0xc9d4e0); f.m.material.opacity = RUST; f.g.visible = zien; }
  lampje.material.opacity = 0;
}
function figuurOp(ray, max = 4.5) {
  let best = null, hoek = max;
  for (const f of figuren) {
    if (f.uit || !f.g.visible) continue;
    const d = f.z.pos.clone().sub(ray.origin).normalize(), h = THREE.MathUtils.radToDeg(Math.acos(Math.min(1, d.dot(ray.direction))));
    if (h < hoek) { hoek = h; best = f; }
  }
  return best;
}
const _ray = new THREE.Ray();
function wijsStraal() {        // waar wijs je nu naar: rechtercontroller, anders je blik
  const c = controllers.find(c => c.userData.bron?.handedness === "right") || controllers.find(c => c.userData.bron);
  if (c) { c.getWorldPosition(_ray.origin); c.getWorldQuaternion(_q); _ray.direction.set(0, 0, -1).applyQuaternion(_q); }
  else if (kern.muisStraal()) _ray.copy(kern.muisStraal());          // zonder bril: waar je muis staat
  else { camera.getWorldPosition(_ray.origin); camera.getWorldQuaternion(_q); _ray.direction.set(0, 0, -1).applyQuaternion(_q); }
  return _ray;
}

// het blok: een hele zin (één woord zegt te weinig om over na te denken); het vlag-woord in goud
const blok = tekstVlak(.9, .44, 1024); blok.visible = false; blok.material.opacity = 1; scene.add(blok);
// geen tekst: je hoort de zin, het blok is alleen iets om door te klieven (drie lijnen, als regels zonder woorden)
function schrijfBlok(tekst, woord = "") {
  const { c, ctx, tex } = blok.userData, W = c.width, H = c.height;
  ctx.clearRect(0, 0, W, H);
  // een zachte gloed in het midden, en drie regels van stof (je hoort de zin; je ziet alleen dat er iets gezegd wordt)
  const gl = ctx.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, W * .48);
  gl.addColorStop(0, "rgba(120,140,190,.16)"); gl.addColorStop(1, "rgba(120,140,190,0)"); ctx.fillStyle = gl; ctx.fillRect(0, 0, W, H);
  let zaad = fnv(tekst);
  const r = () => ((zaad = (zaad * 1103515245 + 12345) >>> 0) % 1000) / 1000;
  ctx.shadowColor = "rgba(230,236,251,.9)"; ctx.shadowBlur = 8;
  for (let k = 0; k < 3; k++) {
    const y = H / 2 + (k - 1) * 62, l = (k === 2 ? .5 : .82) * (W - 320) * (.8 + r() * .2);
    for (let x = 160; x < 160 + l; x += 7 + r() * 9) { const a = .25 + .65 * Math.pow(r(), 2); ctx.fillStyle = `rgba(230,236,251,${a})`; ctx.beginPath(); ctx.arc(x, y + (r() - .5) * 5, 1.4 + r() * 2.4, 0, Math.PI * 2); ctx.fill(); }
  }
  if (woord) { ctx.shadowColor = "rgba(232,200,122,1)"; ctx.shadowBlur = 18; ctx.fillStyle = "rgba(240,212,140,.95)"; ctx.beginPath(); ctx.arc(W - 150, H / 2 - 62, 7, 0, Math.PI * 2); ctx.fill(); }
  ctx.shadowBlur = 14; ctx.font = `100 130px ${kern.SANS}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(226,119,95,1)"; ctx.fillStyle = "rgba(236,140,118,.75)"; ctx.fillText("‹", 60, H / 2 - 6);
  ctx.shadowColor = "rgba(111,158,232,1)"; ctx.fillStyle = "rgba(140,180,240,.75)"; ctx.fillText("›", W - 60, H / 2 - 6);
  ctx.shadowBlur = 0;
  tex.needsUpdate = true;
}
// de geest: een lichtende hand die voordoet hoe je het blok doorklieft
const geest = new THREE.Group();
geest.add(new THREE.Mesh(new THREE.SphereGeometry(.035, 16, 12), new THREE.MeshBasicMaterial({ color: 0xefe8dc, transparent: true, opacity: .8 })));
geest.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(0, 0, 0), V(0, .45, -.12)]), new THREE.LineBasicMaterial({ color: 0xefe8dc, transparent: true, opacity: .8 })));
geest.visible = false; scene.add(geest);
const pijl = tekstVlak(.6, .16, 512); scene.add(pijl);

const heeftZinnen = () => Object.values(stemmen()).some(s => s.zin);
const Spel = {
  aan: false, rondes: [], i: 0, uitslag: [], stand: null, rechts: V(1, 0, 0), vooruit: V(0, 0, -1), lijn: null,
  start(opt = {}) {
    const n = opt.rondes || 12;
    const paren = pakket.vlag?.paren || [];
    const verwacht = id => { const w = stemmen()[id].woord, p = paren.find(x => x.includes(w)); return p ? (p[0] === w ? -1 : 1) : 0; };
    const pool = Object.keys(stemmen()).filter(id => stemmen()[id].zin && Math.abs(lrVan(id) ?? 0) >= .25 && partijZetels[partijVan(stemmen()[id])]);
    const verrassend = schud(pool.filter(id => Math.sign(lrVan(id)) !== verwacht(id))), gewoon = schud(pool.filter(id => Math.sign(lrVan(id)) === verwacht(id)));
    const v = verrassend.slice(0, Math.ceil(n / 2));
    this.rondes = schud([...v, ...gewoon.slice(0, n - v.length)]);
    if (!this.rondes.length) { if (G.opt?.direct === "lr") setTimeout(() => { if (modus === "gehoor") DEEL.klaar("gehoor"); }, 1500); return; }   // geen zinnen: niets te herkennen
    audio(); stilte(); G.actief = false; intro.m.visible = false; ++bezig; verbergMenu(); kaart.material.opacity = 0;
    plaats(V(0, 0, -4.4), C); U.uBasis.value = .03; figurenReset(true);
    this.aan = true; this.i = 0; this.uitslag = [];
    invoer.lopen = false; invoer.draaien = false; Object.assign(hintTekst, HINTS.spel); toonHints(12);
    for (const c of controllers) c.userData.straal.scale.z = .55;              // je straal wordt een kort zwaard
    this.richt(); this.demo();
  },
  richt() {
    camera.getWorldQuaternion(_q); this.vooruit = V(0, 0, -1).applyQuaternion(_q); this.vooruit.y = 0; this.vooruit.normalize();
    this.rechts = V(-this.vooruit.z, 0, this.vooruit.x);
  },
  // eerst voordoen: de geest klieft een voorbeeld naar links, dan naar rechts
  demo() {
    const h = hoofd(); this.richt();
    this.naar = h.clone().addScaledVector(this.vooruit, .72).setY(h.y - .14);
    schrijfBlok("zo klief je een zin"); blok.position.copy(this.naar); kijkNaar(blok); blok.material.opacity = 1; blok.visible = true;
    this.stand = "demo"; this.t0 = klok(); geest.visible = true;
  },
  demoTik(nu) {
    const t = nu - this.t0, gang = Math.floor(t / 2.2), f = (t % 2.2) / 1.3;
    if (gang >= 2) { geest.visible = false; pijl.material.opacity = 0; blok.visible = false; this.stand = null; const mijn = bezig; setTimeout(() => { if (this.aan && mijn === bezig) this.ronde(); }, 700); return; }
    const kant = gang === 0 ? -1 : 1, e = f < 1 ? (f < .5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2) : 1;
    geest.position.copy(this.naar).addScaledVector(this.rechts, -kant * .5 + kant * 1.0 * e).add(V(0, -.08, .12));
    geest.lookAt(hoofd());
    const geraakt = f > .5;
    blok.position.copy(this.naar).addScaledVector(this.rechts, geraakt ? kant * Math.min(1, (f - .5) * 2.2) * .5 : 0);
    blok.material.opacity = geraakt ? Math.max(.25, 1 - (f - .5) * 1.4) : 1;
    if (geraakt) {
      schrijf(pijl, [{ tekst: kant < 0 ? "‹  links" : "rechts  ›", grootte: 64, kleur: kant < 0 ? "#e2775f" : "#6f9ee8", spatie: 4 }]);
      pijl.position.copy(this.naar).addScaledVector(this.rechts, kant * .7).add(V(0, .32, 0)); kijkNaar(pijl); pijl.material.opacity = .95;
    } else pijl.material.opacity = 0;
  },
  async ronde() {
    if (!this.aan) return;
    if (this.i >= this.rondes.length) return this.einde();
    const id = this.rondes[this.i], s = stemmen()[id], mijn = bezig;
    groot.material.opacity = 0; schrijfBlok(s.zin.tekst, s.woord);
    const h = hoofd(); this.richt();
    this.van = h.clone().addScaledVector(this.vooruit, 14).setY(h.y + .3); this.naar = h.clone().addScaledVector(this.vooruit, .72).setY(h.y - .14);
    this.id = id; this.t0 = klok(); this.duur = 3.2; this.stand = "komt"; this.stem = null;
    blok.position.copy(this.van); blok.material.opacity = 1; blok.visible = true;
    for (const c of controllers) c.userData.zij = [];
    const buf = await laad("z" + s.zin.id).catch(() => null);
    if (mijn !== bezig || !this.aan) return;
    if (!buf) { this.i++; return this.ronde(); }
    this.stem = speel(buf, blok.position, { soort: "spel", gain: 1.4, ref: 2, nat: .25 });          // de hele zin, recht voor je
  },
  tik(nu) {
    if (!this.aan) return;
    if (this.stand === "demo") return this.demoTik(nu);
    if (this.stand === "komt") {
      const f = Math.min(1, (nu - this.t0) / this.duur), e = 1 - Math.pow(1 - f, 3);
      blok.position.lerpVectors(this.van, this.naar, e); kijkNaar(blok);
      if (this.stem) zetPanner(this.stem.p, blok.position);        // recht voor je: je oren verraden niets
      if (f >= 1) this.stand = "wacht";
    }
    if (this.stand === "komt" || this.stand === "wacht") {
      if (this.stand === "wacht") blok.position.y = this.naar.y + Math.sin(nu * 2.2) * .02;
      this.zwaai(nu);
    }
    if (this.stand === "vliegt") {
      const f = Math.min(1, (nu - this.t1) / .45);
      blok.position.lerpVectors(this.weg0, this.weg1, f); blok.material.opacity = 1 - f;
      if (f >= 1) { blok.visible = false; this.stand = "toon"; this.toon(); }
    }
  },
  // kliven: de controller gaat dwars door het blok, van de ene kant naar de andere (een aanloop telt niet,
  // want die begint niet aan de overkant); of de stick ver opzij
  zwaai(nu) {
    for (const c of controllers) {
      if (!c.userData.bron) continue;
      const ax = c.userData.bron.gamepad?.axes;
      if (ax && ax.length >= 4 && Math.abs(ax[2]) > .85 && nu - this.t0 > .6) return this.kies(Math.sign(ax[2]), c);
      const rel = c.getWorldPosition(V()).sub(blok.position);
      const zij = rel.dot(this.rechts), diep = Math.abs(rel.dot(this.vooruit)), hoog = Math.abs(rel.y);
      const hist = c.userData.zij ||= [];
      hist.push([nu, zij]); while (hist.length && nu - hist[0][0] > .4) hist.shift();
      if (diep > .45 || hoog > .4 || Math.abs(zij) > .3) continue;
      for (const [, z0] of hist) {
        if (z0 <= -.22 && zij >= .05) return this.kies(1, c);
        if (z0 >= .22 && zij <= -.05) return this.kies(-1, c);
      }
    }
  },
  kies(kant, c = null) {
    if (!this.aan || (this.stand !== "komt" && this.stand !== "wacht")) return;
    tril(c, 1, 70);
    this.stand = "vliegt"; this.t1 = klok(); this.kant = kant;
    this.weg0 = blok.position.clone(); this.weg1 = blok.position.clone().addScaledVector(this.rechts, kant * 3.5).add(V(0, .5, 0));
    klank(blok.position, "tik", 1.3);
    if (this.stem) try { this.stem.bron.stop(); } catch {}
  },
  async toon() {
    const id = this.id, s = stemmen()[id], p = partijVan(s), lr = lrVan(id), goed = Math.sign(lr) === this.kant, pos = partijPlek(p), mijn = bezig;
    this.uitslag.push({ id, kant: this.kant, lr, goed });
    klank(pos, goed ? "ding" : "fout"); puls(pos, 2.8); puls(pos, 1.2, .4);
    for (const f of figuren) if (f.z.partij === p) { f.m.material.color.set(lrKleur(lr)); f.m.material.opacity = .75; }
    this.lijn = lijnen([...hoofd().add(V(0, -.35, 0)).toArray(), ...pos.toArray()], lijnMateriaal(goed ? 0x7fe3c4 : 0xff6b5b, .7)); scene.add(this.lijn);
    naam(pos.clone().add(V(0, .5, 0)), p, 3.6);
    const buf = await laad("z" + s.zin.id).catch(() => null);
    let duur = 0;
    if (buf && this.aan && mijn === bezig) {             // het stuk rond het woord nog eens, nu vanaf de partij
      const vanaf = Math.max(0, s.zin.w0 - 1.6); duur = Math.min(buf.duration - vanaf, s.zin.w1 - vanaf + 1.4);
      speel(buf, pos, { soort: "spel", vanaf, duur, gain: 1.7, ref: 3, rolloff: .6, nat: .35 });
    }
    await wacht(Math.max(3300, duur * 1000 + 900));
    if (this.lijn) { scene.remove(this.lijn); this.lijn = null; }
    for (const f of figuren) if (f.z.partij === p) { f.m.material.color.set(0xc9d4e0); f.m.material.opacity = RUST; }
    if (!this.aan || mijn !== bezig) return;
    this.i++; this.ronde();
  },
  einde() {
    this.stop(); kern.meet("einde", { spel: "lr" });
    // de zaal in de kleuren van wat je hoorde, even, en dan weer kiezen
    for (const f of figuren) if (f.z.partij) { f.m.material.color.copy(lrKleur(pakket.lr?.[f.z.partij])); f.m.material.opacity = .55; }
    for (const z of schud(zetels).slice(0, 30)) puls(z.pos, .8, Math.random() * 1.5);
    if (G.opt?.direct === "lr") { setTimeout(() => { if (modus === "gehoor" && !Spel.aan) DEEL.klaar("gehoor"); }, 3500); return; }   // Herkennen als eigen scène
    setTimeout(() => { if (modus === "gehoor" && !Spel.aan) { figurenReset(true); G.keuze(); } }, 4000);
  },
  stop() {
    geest.visible = false; pijl.material.opacity = 0;
    for (const c of controllers) c.userData.straal.scale.z = 2.5;
    if (!this.aan && !blok.visible) return;
    this.aan = false; this.stand = null; blok.visible = false; stilte("spel");
    if (this.lijn) { scene.remove(this.lijn); this.lijn = null; }
    invoer.lopen = true; invoer.draaien = true; Object.assign(hintTekst, HINTS[modus] || {});
  },
};
addEventListener("keydown", e => {
  if (!Spel.aan || e.repeat) return;
  if (e.key === "ArrowLeft") Spel.kies(-1);
  if (e.key === "ArrowRight") Spel.kies(1);
});

const intro = new Paneel(.84, .5, 1024); intro.rand = false;          // alleen de knoppen, zwevend
const G = {
  doel: null, gevonden: 0, t0: 0, ronde: 0, babbel0: 0, herhaal: 0, actief: false, pool: [], missers: 0, wijst: null,
  // opt.direct: 'zoek' (meteen een ronde) | 'lr' (meteen links of rechts) · opt.vinden: na zoveel stemmen klaar · opt.rondes: voor links of rechts
  begin(opt = {}) {
    plaats(V(0, 0, -4.4), C);
    zaal.visible = true; U.uBasis.value = .03; this.actief = false; figurenReset(true);
    this.pool = Object.keys(stemmen()).filter(isWoord);
    this.opt = opt; this.gevonden = 0;
    if (opt.direct === "lr") return Spel.start(opt);
    if (opt.direct === "zoek") return this.nieuweRonde();
    this.keuze();
  },
  keuze(eerste = "ZOEK DE STEM") {
    intro.zet([], [{ tekst: eerste, x: 60, y: 257, w: 440, h: 96, grootte: 30, vol: true, actie: () => this.nieuweRonde() },
      ...(heeftZinnen() ? [{ tekst: "LINKS OF RECHTS", x: 524, y: 257, w: 440, h: 96, grootte: 30, actie: () => Spel.start() }] : [])]);
    intro.m.position.copy(voorJe(1.1, -.1)); kijkNaar(intro.m); intro.m.visible = true; intro.m.scale.setScalar(renderer.xr.isPresenting ? .8 : 1);
  },
  menuRij: () => [{ tekst: "ZOEK DE STEM", gekozen: !Spel.aan, actie: () => { verbergMenu(); Spel.stop(); G.nieuweRonde(); } },
    ...(heeftZinnen() ? [{ tekst: "LINKS OF RECHTS", gekozen: Spel.aan, actie: () => { verbergMenu(); Spel.start(); } }] : [])],
  menuRij2: () => [{ tekst: "TOON DE ZAAL", actie: () => { verbergMenu(); for (const z of schud(zetels).slice(0, 12)) puls(z.pos, 1.2, Math.random() * .6); } }],
  nieuweRonde() {
    audio(); stilte(); Spel.stop(); stofWeg(); intro.m.visible = false; kaart.material.opacity = 0; groot.material.opacity = 0;
    const mijn = ++bezig; this.ronde = mijn; this.missers = 0;
    figurenReset(true);
    const v = kies(pakket.voorbeelden.filter(v => v.stemmen.length >= 2));
    const f = kies(figuren);
    this.doel = { woord: v.woord, id: kies(v.stemmen), zetel: f.z, figuur: f };
    this.uitzonderen = new Set(v.stemmen);
    this.actief = true; this.t0 = klok(); this.herhaal = klok() + 3;
    U.uBasis.value = 0;
    this.zoekWoordWeg();          // wat je zoekt hangt in de zaal: het waait samen en weer uiteen, langzaam, als een adem
    this.zoekwoord = stof(v.woord, voorJe(6.5, 1.9), { hoogte: .42, blijf: true, kap: false, gewicht: 200, spatie: .12, deeltjes: 4000, stofje: .1, kleur: 0xf1e3c2 });
  },
  straalLengte: 9,
  // de laser eindigt bij de geest waar je op mikt (alleen de rechterhand kiest; links wijst niet)
  mikpunt(ray, c) {
    if (c.userData.bron?.handedness === "left" && controllers.some(x => x.userData.bron?.handedness === "right")) return null;
    const f = figuurOp(ray, 3.5); if (!f) return null;
    const punt = f.g.getWorldPosition(new THREE.Vector3()).add(V(0, .42, 0));
    return { punt, afstand: punt.distanceTo(ray.origin) };
  },
  zoekWoordWeg() { if (this.zoekwoord) { scene.remove(this.zoekwoord); this.zoekwoord.geometry.dispose(); this.zoekwoord.material.dispose(); this.zoekwoord = null; } },
  tik(nu) {
    for (const f of figuren) {
      if (f.val > 0 && f.val < 1) { f.val = Math.min(1, f.val + .045); f.g.rotation.x = -1.45 * (1 - Math.pow(1 - f.val, 3)); }
      f.m.position.y = .26 + Math.sin(nu * .7 + f.fase) * .035;                // geesten staan nooit helemaal stil
      f.m.position.x = Math.sin(nu * .43 + f.fase * 1.7) * .025; f.m.rotation.z = Math.sin(nu * .31 + f.fase) * .05;
    }
    if (Spel.aan) return Spel.tik(nu);
    if (this.zoekwoord) { const a = (nu - this.t0) * .42; this.zoekwoord.userData.bij(this.actief ? .25 + .75 * Math.pow(.5 + .5 * Math.sin(a - 1.2), 1.4) : Math.max(0, this.zoekwoord.material.uniforms.uBij.value - .02)); }
    if (!this.actief || !kern.ac) return;
    // waar je naar wijst, licht een beetje op
    const w = figuurOp(wijsStraal(), 3.5);
    if (w !== this.wijst) {
      if (this.wijst && !this.wijst.uit) this.wijst.m.material.opacity = RUST;
      if (w) w.m.material.opacity = 1;
      this.wijst = w;
    }
    const ac = kern.ac;
    if (nu - this.babbel0 > .11) {                  // het geroezemoes: steeds iemand anders, overal
      this.babbel0 = nu;
      const n = [...actief].filter(v => v.soort === "babbel").length;
      if (n < 15) {
        const id = kies(this.pool);
        if (!this.uitzonderen.has(id)) {
          const z = kies(zetels);
          laad(id).then(buf => { if (this.actief) speel(buf, z.pos, { soort: "babbel", gain: .75, nat: .25, ref: 1.6 }); }).catch(() => {});
        }
      }
    }
    if (nu > this.herhaal) {                       // de doelstem: altijd van dezelfde plek
      this.herhaal = nu + 2.4 + Math.random() * 1.6;
      laad(this.doel.id).then(buf => { if (this.actief) speel(buf, this.doel.zetel.pos, { soort: "doel", gain: .95, nat: .25, ref: 1.6 }); }).catch(() => {});
    }
    camera.getWorldPosition(_p); camera.getWorldQuaternion(_q); _f.set(0, 0, -1).applyQuaternion(_q);
    for (const v of actief) {                     // aandacht: wie je aankijkt is helder en luid, de rest dof
      if (v.soort !== "babbel" && v.soort !== "doel") continue;
      const f = THREE.MathUtils.smoothstep(_u.copy(v.pos).sub(_p).normalize().dot(_f), .86, .985);
      v.g.gain.setTargetAtTime(v.basis * (.2 + 1.0 * f), ac.currentTime, .06);
      v.lp.frequency.setTargetAtTime(650 + 13000 * f * f, ac.currentTime, .06);
    }
  },
  klik(ray, c) {
    // in de bril telt alleen de zwaai (of de stick): wie bij het inzwaaien de trekker knijpt, wijst met de pols nog de andere kant op
    if (Spel.aan) { if (!renderer.xr.isPresenting) Spel.kies(Math.sign(ray.ray.direction.dot(Spel.rechts)) || 1, c); return true; }
    if (!this.actief) return false;
    const f = figuurOp(ray.ray, 5);
    if (f === this.doel.figuur) { kern.tril(c, 1, 160); this.vind(); return true; }
    this.missers++; kern.tril(c, .8, 90); kern.meet("spel", { wat: "mis" });
    if (f) { f.uit = true; f.val = .01; f.m.material.color.set(0xff5b4a); f.m.material.opacity = .6; klank(f.z.pos, "fout"); }
    else klank(ray.ray.origin.clone().addScaledVector(ray.ray.direction, 4), "mis");
    return true;
  },
  async vind() {
    this.actief = false; this.gevonden++; kern.meet("spel", { wat: "gevonden", missers: this.missers, sec: Math.round(klok() - this.t0) });
    const sec = Math.round(klok() - this.t0), mijn = ++bezig, f = this.doel.figuur;
    for (const v of actief) if (v.soort === "babbel") v.g.gain.setTargetAtTime(0, kern.ac.currentTime, .25);
    U.uBasis.value = .03; klank(this.doel.zetel.pos, "ding"); kern.effect("vonk", this.doel.zetel.pos, 1);
    f.m.material.color.set(0xffd25a); f.m.material.opacity = 1;
    lampje.position.copy(f.z.pos).add(V(0, .55, 0)); kijkNaar(lampje); lampje.material.opacity = .95;
    puls(this.doel.zetel.pos, 3.5); puls(this.doel.zetel.pos, 1.5, .5);
    naam(this.doel.zetel.pos.clone().add(V(0, .3, 0)), kaal(stemmen()[this.doel.id]?.spreker), 6);
    const v = pakket.voorbeelden.find(x => x.woord === this.doel.woord);
    await wacht(1200);
    if (mijn !== bezig) return;
    stilte("babbel");
    await K.koor(this.doel.woord, v.stemmen, "", null);
    if (bezig !== mijn + 1) return;
    if (this.opt?.vinden && this.gevonden >= this.opt.vinden) return DEEL.klaar("gehoor");
    if (VT && !CAR?.aan) { await VT.na("gehoor", this.gevonden); if (bezig !== mijn + 1) return; }
    if (this.opt?.direct === "zoek") return this.nieuweRonde();
    this.keuze("VOLGENDE STEM");
  },
  stop() { this.actief = false; this.zoekWoordWeg(); Spel.stop(); stilte(); intro.m.visible = false; for (const f of figuren) f.g.visible = false; lampje.material.opacity = 0; },
};

// ═════════════════════════════════════════════════════════════════════
//  de drie spelen (spelen.js) en het slot: na afloop nog eens, of terug
// ═════════════════════════════════════════════════════════════════════
const slotPaneel = new Paneel(.7, .13, 1024); slotPaneel.rand = false;
const DEEL = {
  pakket: () => pakket, modus: () => modus, bezig: () => bezig, nieuw: () => ++bezig, start: (m, opt) => start(m, opt), bouwMenu: () => bouwMenu(), spreekt: () => !!opname,
  VT: () => VT, heeft: m => !!MODI[m] && MAG(m), stoppen: () => stoppen(), carriere: () => !!CAR?.aan,
  // tussen twee scènes: alles uit, het donker in (de telefoon gaat zo)
  donker() {
    if (modus) MODI[modus].stop?.();
    ++bezig; stilte(); stofWeg(); verbergMenu(); verbergNamen(); slotPaneel.m.visible = false; intro.m.visible = false;
    zaal.visible = false; U.uBasis.value = 0; for (const f of figuren) f.g.visible = false;
    lessenaar.m.visible = false; knop.visible = false; lamp.visible = false; kaart.material.opacity = 0; groot.material.opacity = 0;
  },
  zetels, figuren, figurenReset, zetelVan, lrKleur, normT, lijkt, wijsStraal, GEEST_VORM, C, KATHEDER,
  toonZaal() { zaal.visible = true; knop.visible = false; lamp.visible = false; lessenaar.m.visible = false; monitor.material.opacity = 0; intro.m.visible = false; },
  zaalKleuren: () => zaal.children.filter(c => c.material?.uniforms?.uKleur).map(c => c.material.uniforms.uKleur.value),
  // het ene eindsignaal van elke ervaring: in de carrière door naar de volgende scène, in vrij spel het slotpaneel
  klaar(m, info) { return DEEL.einde(m, info); },
  einde(m, info) {
    if (CAR?.aan) return CAR.klaar(modus, info);
    const welk = modus, opt = startOpt; kern.meet("einde", { modus: welk });
    slotPaneel.zet([], rij([{ tekst: "NOG EENS", vol: true, actie: () => { slotPaneel.m.visible = false; start(welk, opt); } },
      { tekst: "MENU", actie: () => { slotPaneel.m.visible = false; bouwMenu(); toonMenu(); } },
      { tekst: "LOBBY", actie: () => { slotPaneel.m.visible = false; stoppen(); } }], 20, 100, { W: 1024 }));
    const toon = () => setTimeout(() => { if (modus !== welk) return; slotPaneel.m.position.copy(voorJe(1.15, -.48)); kijkNaar(slotPaneel.m); slotPaneel.m.visible = true; }, 2500);
    VT ? VT.na(welk).then(toon, toon) : toon();
  },
  verbergZaal() { DEEL.toonZaal(); zaal.visible = false; },
};
const SP = maakSpelen(DEEL);

// ═════════════════════════════════════════════════════════════════════
//  het polsmenu, de hints, en de verbinding met de motor
// ═════════════════════════════════════════════════════════════════════
const MODI = { katheder: K, archief: A, gehoor: G, ontwijk: SP.ontwijk, aanzet: SP.aanzet, zomer: SP.zomer, klok: SP.klok, scoren: SP.scoren };
// speeltuin: AANSCHUIVEN (de talkshowtafel) staat in een eigen bestand; weg = de tegel verdwijnt, de rest werkt door
import("/kamer/vr/aanschuif.js").then(x => { MODI.talkshow = x.maakAanschuiven(DEEL); window.ek && (window.ek.T = MODI.talkshow); })
  .catch(() => document.querySelector('[data-modus="talkshow"]')?.remove());
// speeltuin: ÉÉN ZIN, de proef van het hart van versie 3 (scenes/hart.js); weg = de tegel verdwijnt
import("/kamer/vr/scenes/hart.js").then(x => { MODI.hart = x.maakHart(DEEL); window.ek && (window.ek.HART = MODI.hart); })
  .catch(() => document.querySelector('[data-modus="hart"]')?.remove());
// DE RODE DRAAD (de voorlichter die belt, je binnenstem) staat los; weg = alles zoals het was
let VT = null, CAR = null;
// speeltuin: de CARRIÈRE (carriere.js), het verhaal van begin tot eind; zonder dat bestand alleen vrij spel
import("/kamer/vr/carriere.js").then(x => { CAR = x.maakCarriere(DEEL); window.ek && (window.ek.CAR = CAR); document.body.classList.add("carr"); toonStart(); })
  .catch(() => document.body.classList.add("vrij"));
import("/kamer/vr/verteller.js").then(x => { VT = x.maakVerteller(DEEL); VT.lobby(); window.ek && (window.ek.VT = VT); }).catch(() => {});
const NAMEN = { gehoor: "LUISTEREN", katheder: "SPREKEN", archief: "HERBELEVEN", ontwijk: "ONTWIJKEN", aanzet: "AANZETTEN", zomer: "NA DE ZOMER", klok: "UITSTELLEN", scoren: "SCOREN", talkshow: "AANSCHUIVEN", hart: "ÉÉN ZIN" };
function bouwMenu() {
  if (!modus) return;
  if (CAR?.aan) return menu.zet([{ tekst: "ECHOKAMER", grootte: 26, gewicht: 200, spatie: 18, na: 0 }], rij(CAR.menuRij(), 200, 96));
  const m = MODI[modus], k = [];
  const rijen = kern.LAB ? [["gehoor", "katheder", "ontwijk", "archief"], ["aanzet", "scoren", "klok", "talkshow"]] : [["gehoor", "katheder"], ["ontwijk", "archief"]];
  rijen.forEach((r, i) => k.push(...rij(r.filter(x => MODI[x]).map(x => ({ tekst: NAMEN[x], gekozen: modus === x, actie: () => start(x) })), 118 + i * 84, 74)));
  if (m.menuRij) k.push(...rij(m.menuRij(), 300, 76));
  const r2 = m.menuRij2?.(); if (r2) k.push(...rij(r2, 386, 76));
  k.push(...rij([{ tekst: "OPNIEUW", actie: () => start(modus) }, { tekst: "LOBBY", actie: () => stoppen() }], 472, 76));
  if (VT) k.push(...rij(VT.menuRij(), 714, 48));
  k.push(...rij([stem.staat === "aan" ? { tekst: navigator.onLine ? "MICROFOON AAN" : "OFFLINE", grootte: 22, dim: true, geen: true }
    : { tekst: "MICROFOON AANZETTEN", grootte: 22, actie: async () => { await micAan(); bouwMenu(); K.lees?.(); } }], 572, 70));
  k.push(...rij([{ tekst: kern.toestemming.spraak ? "MIJN SPRAAK DELEN · JA" : "MIJN SPRAAK DELEN · NEE", grootte: 20, gekozen: kern.toestemming.spraak,
    actie: () => { kern.toestemming.spraak = !kern.toestemming.spraak; zetVinkje(); bouwMenu(); } },
    ...(kern.LAB ? [{ tekst: kern.verstaanBron.eigen ? "VERSTAAN · EIGEN SERVER" : "VERSTAAN · ELEVENLABS", grootte: 20, gekozen: kern.verstaanBron.eigen,
      actie: () => { kern.verstaanBron.eigen = !kern.verstaanBron.eigen; zetVinkje(); bouwMenu(); } }] : [])], 648, 60));
  for (const x of k) if (x.actie && !x.gemeten) { const a = x.actie; x.gemeten = true; x.actie = (...r) => { kern.meet("menu", { knop: x.tekst }); return a(...r); }; }
  menu.zet([{ tekst: "ECHOKAMER", grootte: 26, gewicht: 200, spatie: 18, na: 0 }], k);
  const u = m.uitklap?.();
  uitklap.m.visible = !!u?.length;
  if (u?.length) uitklap.zet([], u.map((x, i) => ({ grootte: 34, ...x, x: 40, y: 40 + i * (960 / Math.max(10, u.length)), w: 944, h: 960 / Math.max(10, u.length) - 16 })));
}
invoer.menu = () => { bouwMenu(); toonMenu(); };
invoer.kies = (ray, c) => MODI[modus]?.klik?.(ray, c);
invoer.stok = pos => { audio(); klank(pos, "tik"); puls(pos, modus === "gehoor" ? 1.6 : 1.2); };
invoer.spreek = aan => (aan && !opname && modus !== "zomer" && kern.porMic()) ? null : MODI[modus]?.spreek ? MODI[modus].spreek(aan) : aan ? startSpreken(false) : (opname && !opname.knop && stopSpreken());
invoer.tik = (nu, dt) => { if (CAR?.gepauzeerd) return; MODI[modus]?.tik?.(nu, dt); lampTik(); if (modus) VT?.tik(nu); };
invoer.terug = () => stoppen();
// alleen bij de controllers, en ze verdwijnen vanzelf: zo doen Quest-spellen het ook
const HINTS = {
  katheder: { left: [["X", "ingedrukt: spreek"], ["Y", "menu"]], right: [["trigger", "kies"], ["A", "ingedrukt: spreek"]] },
  archief: { left: [["stick", "loop rond"], ["X", "ingedrukt: roep"]], right: [["trigger", "luister naar een stem"], ["B", "menu"]] },
  spel: { left: [["lijf", "klief de woorden opzij"]], right: [["lijf", "klief de woorden opzij"]] },
  gehoor: { left: [["stick", "loop rond"], ["Y", "menu"]], right: [["trigger", "wijs een stem aan"], ["B", "menu"]] },
  ontwijk: { left: [["lijf", "duik weg, stap opzij"], ["mond", "zeg je antwoord"]], right: [["trigger", "kies een antwoord"], ["B", "menu"]] },
  aanzet: { left: [["mond", "zeg de aanzet"]], right: [["trigger", "zonder microfoon"], ["B", "menu"]] },
  zomer: { left: [["knijp", "houd je vast"], ["mond", "roep om hulp"]], right: [["knijp", "houd je vast"], ["omhoog", "trek je op"]] },
  talkshow: { left: [["mond", "antwoord, of zwijg"]], right: [["B", "menu"]] },
  klok: { left: [["mond", "stel het uit"]], right: [["trigger", "zonder microfoon"], ["B", "menu"]] },
  hart: { left: [["mond", "geef antwoord"]], right: [["B", "menu"]] },
  scoren: { left: [["mond", "zeg het na, naar de tribune"]], right: [["trigger", "zonder microfoon"], ["B", "menu"]] },
};

// ═════════════════════════════════════════════════════════════════════
//  starten, stoppen, lobby
// ═════════════════════════════════════════════════════════════════════
const meetModus = { m: null, t: 0 };
function meetEinde(hoe) {
  if (!meetModus.m) return;
  kern.meet("modus_einde", { modus: meetModus.m, sec: Math.round((performance.now() - meetModus.t) / 1000), meters: Math.round(kern.meetStand.meters || 0), hoe });
  meetModus.m = null;
}
let startOpt = {};
async function start(m, opt = {}) {
  if (!MAG(m)) m = "katheder";
  startOpt = opt;
  meetEinde(modus === m ? "opnieuw" : "wissel");
  meetModus.m = m; meetModus.t = performance.now(); kern.meetStand.modus = m; kern.meetStand.meters = 0;
  const SFEER = { katheder: ["zaal", .16], archief: ["dwalen", .12], gehoor: ["zaal", .09], ontwijk: ["spanning", .09], aanzet: ["zaal", .14], zomer: [null], klok: ["spanning", .06], scoren: ["zaal", .06], talkshow: ["zaal", .1] };
  queueMicrotask(() => kern.sfeer(...(SFEER[m] || [null])));
  kern.meet("modus_start", { modus: m });
  audio();
  if (modus) MODI[modus].stop?.();
  // de geesten horen bij Luisteren en de spelen; Spreken en Herbeleven beginnen zonder (Herbeleven is alleen de ruimte van uitspraken)
  if (m === "archief" || m === "katheder") for (const f of figuren) f.g.visible = false;
  modus = m; ++bezig; opname = null;

  kaart.material.opacity = 0; groot.material.opacity = 0; verbergMenu(); verbergNamen();
  if (ster) { scene.remove(ster); ster = null; }
  invoer.lopen = MODI[m].lopen ?? m !== "katheder"; invoer.vliegen = MODI[m].vliegen ?? m !== "katheder"; invoer.minY = m === "gehoor" ? 0 : -4; invoer.stralen = MODI[m].stralen ?? true;
  invoer.mikpunt = MODI[m].mikpunt?.bind(MODI[m]) || null; invoer.straalLengte = MODI[m].straalLengte || 2.5;
  slotPaneel.m.visible = false; if (m !== "katheder" && MODI[m] !== K) { knop.visible = false; lamp.visible = false; }
  naamStijl.schaal = m === "archief" ? .55 : 1; naamStijl.serif = m === "archief";
  Object.assign(hintTekst, HINTS[m]); toonHints(16); stofWeg();
  const mijn = bezig;        // de titel: één werkwoord, van stof, dat samenwaait en weer uiteenwaait
  setTimeout(() => { if (bezig === mijn && modus === m && !/^#(beeld|film)/.test(location.hash)) if (opt.titel !== "") stof(opt.titel || NAMEN[m], voorJe(4.5, m === "zomer" ? 2.6 : 1.0), { hoogte: .34, duur: 2.4 }); }, 650);
  // de rode draad: voor een nieuw hoofdstuk gaat eerst de telefoon, in het donker (in de carrière regelt carriere.js dat)
  if (!CAR?.aan && VT?.heeftVoor(m) && !/^#(beeld|film)/.test(location.hash)) {
    zaal.visible = false; U.uBasis.value = 0; for (const f of figuren) f.g.visible = false;
    await VT.voor(m, () => bezig === mijn && modus === m);
    if (bezig !== mijn || modus !== m) return;
  }
  await MODI[m].begin(opt);
}
const MET_MIC = new Set(["katheder", "speechen", "ontwijk", "aanzet", "zomer", "scoren", "talkshow", "hart"]);
// vrij spel: wat op zichzelf staat heeft een eigen tegel; die wijst naar een ruimte met opties
const TEGELS = {
  gehoor: () => ["gehoor", { direct: "zoek" }],
  herkennen: () => ["gehoor", { direct: "lr", titel: "HERKENNEN" }],
  katheder: () => ["katheder", K.stand === "speech" ? { stand: "woorden" } : {}],
  speechen: () => ["katheder", { stand: "speech", titel: "SPEECHEN" }],
  hart: () => ["hart", { titel: "" }],
  zomer: () => ["klok", {}],          // de tegel Uitstellen: de klok (het oude hangen blijft bereikbaar als modus zomer)
};
// publiek alleen wat af is; de rest staat in de speeltuin (/kamer/lab/)
// de carrière mag overal langs (ook Aanschuiven en de klok); als losse tegel blijven die in de speeltuin
const PUBLIEK = ["katheder", "archief", "gehoor", "ontwijk", "herkennen", "speechen"], MAG = m => kern.LAB || PUBLIEK.includes(m) || !!CAR?.aan;
if (!kern.LAB) for (const b of document.querySelectorAll("[data-modus]")) if (!MAG(b.dataset.modus)) b.remove();
if (kern.LAB) document.body.classList.add("lab");
async function betreden(tegel) {
  if (!pakket) return;
  const [m, opt] = TEGELS[tegel]?.() || [tegel, {}];
  // de microfoon vragen we hier, in de lobby: midden in de bril kan de Quest geen toestemmingsvraag tonen
  if (MET_MIC.has(tegel) && !stem.mic && stem.staat !== "geweigerd") {
    stem.staat = "vraagt"; toonMic(); await micAan(); toonMic();
    if (navigator.userActivation && !navigator.userActivation.isActive) return;      // de vraag duurde te lang voor de bril: tik nog een keer
  }
  $("lobby").hidden = true;
  await bril(stoppen);
  start(m, opt);
}
// de carrière: de microfoon één keer vragen (in de lobby, zie hierboven), dan het verhaal in
async function betredenCarriere(vanaf) {
  if (!pakket || !CAR) return;
  if (!stem.mic && stem.staat !== "geweigerd") {
    stem.staat = "vraagt"; toonMic(); await micAan(); toonMic();
    if (navigator.userActivation && !navigator.userActivation.isActive) return;
  }
  $("lobby").hidden = true;
  await bril(stoppen);
  CAR.start(vanaf);
}
function toonStart() {
  if (!CAR) return;
  const v = CAR.voortgang(), bezig = typeof v === "number" && v > 0;
  $("carstand").textContent = bezig ? "verder" : v === "klaar" ? "nog eens" : "± 20 minuten";
  $("opnieuw").hidden = !bezig;
}
$("carriere").addEventListener("click", () => { const v = CAR?.voortgang(); betredenCarriere(typeof v === "number" ? v : 0); });
$("opnieuw").addEventListener("click", () => betredenCarriere(0));
$("vrijspel").addEventListener("click", () => { document.body.classList.toggle("vrij"); $("vrijspel").textContent = document.body.classList.contains("vrij") ? "‹ terug" : "vrij spel"; });
function stoppen() {
  CAR?.stop(); toonStart();
  meetEinde("lobby"); kern.meetStand.modus = null; kern.sfeer(null);
  if (modus) MODI[modus].stop?.();
  VT?.stil(); VT?.lobby();
  modus = null; ++bezig; $("lobby").hidden = false; stofWeg();
  uitBril(); toonMic();
}
for (const b of document.querySelectorAll("[data-modus]")) b.addEventListener("click", () => betreden(b.dataset.modus));
// hoor de zaal: vier echte zinnen uit het archief die samen vertellen wat dit is, elk met een galm die wegsterft
const VERHAAL = [
  ["647100e329b40b18", 0, 0],          // de voorzitter: ik open de vergadering
  ["600d198ef3a9ce68", -2.5, 1],       // Jetten: maar ik herhaal toch even wat ook eerder al is gezegd
  ["7396729f8f9643cf", 2.8, 3],        // Mohandis: langs elkaar heen praten
  ["4ae95ed5093bf066", -1.2, 1],       // De Vos: dat maakt dat mensen zich niet gehoord voelen
  ["28f1f01483455697", 0, 0],          // de voorzitter: ik schors de vergadering
];
let verhaalBezig = 0;
async function hoorDeZaal() {
  audio(); const mijn = ++verhaalBezig, knopje = $("hoor"); knopje.classList.add("speelt"); kern.sfeer("zaal", .12);
  for (const [id, x, galm] of VERHAAL) {
    const buf = await laad(id).catch(() => null); if (mijn !== verhaalBezig) return;
    if (!buf) continue;
    const pos = V(x, 1.4, -4);
    speel(buf, pos, { soort: "koor", gain: 1.3, nat: .35, ref: 3 });
    for (let k = 1; k <= galm; k++) setTimeout(() => { if (mijn === verhaalBezig) speel(buf, V(x * (1 + k * .6) + (k % 2 ? 3 : -3), 2, -6 - k * 5), { soort: "echo", gain: .9 / k, nat: .9, ref: 2 }); }, buf.duration * 1000 * .55 * k + 250 * k);
    await wacht(buf.duration * 1000 + 700 + galm * 450); if (mijn !== verhaalBezig) return;
  }
  knopje.classList.remove("speelt"); kern.sfeer(null);
}
$("hoor").addEventListener("click", () => { if ($("hoor").classList.contains("speelt")) { verhaalBezig++; stilte(); kern.sfeer(null); $("hoor").classList.remove("speelt"); } else hoorDeZaal(); });
// het vinkje: mag wat je zegt (als tekst) bewaard en bekeken worden? Standaard nee
function zetVinkje() { $("analyse").checked = kern.toestemming.spraak; $("eigenoor").checked = kern.verstaanBron.eigen; }
$("analyse").addEventListener("change", e => { kern.toestemming.spraak = e.target.checked; });
$("eigenoor").addEventListener("change", e => { kern.verstaanBron.eigen = e.target.checked; });
$("oordev").checked = kern.OORDEV;
$("oordev").addEventListener("change", e => { e.target.checked ? localStorage.setItem("ek-oordev", "1") : localStorage.removeItem("ek-oordev"); location.reload(); });

zetVinkje();
function toonMic() {
  const b = $("mic"), s = stem.staat;
  b.classList.toggle("aan", s === "aan");
  $("micstaat").textContent = s === "aan" ? "aan" : s === "vraagt" ? "…" : s === "geweigerd" ? "geweigerd" : "microfoon";
  $("micuitleg").textContent = s === "geweigerd" ? "De browser gaf geen toegang tot de microfoon. Op de Quest: Instellingen → Privacy → Microfoon, of het slotje naast het adres."
    : "Je eigen stem werkt alleen online. Zonder microfoon werkt alles ook.";
}
$("mic").addEventListener("click", async () => { stem.staat = "vraagt"; toonMic(); await micAan(); toonMic(); });
toonMic();
micAlsToegestaan().then(toonMic);

// pakket laden, en alles offline beschikbaar maken via de service worker
async function laden() {
  try { pakket = await (await fetch("/kamer/vr/pakket.json")).json(); }
  catch { $("stand").textContent = "Het pakket kon niet laden. Ben je online geweest op deze bril?"; return; }
  await lettersKlaar;
  bouwArchief(); verdeelZetels(); bouwFiguren();
  $("stand").textContent = "";
  if (location.hash.startsWith("#beeld=")) return beeld(location.hash.slice(7));
  if (!("serviceWorker" in navigator)) return;
  const reg = await navigator.serviceWorker.register(kern.BASIS + "sw.js", { scope: kern.BASIS }).catch(() => null);
  if (!reg) return;
  await navigator.serviceWorker.ready;
  navigator.serviceWorker.addEventListener("message", e => {
    const d = e.data; if (d?.soort !== "voortgang") return;
    $("stand").textContent = d.klaar >= d.totaal ? "Alles staat ook offline op deze bril." : `Offline bewaren: ${Math.floor(d.klaar / d.totaal * 100)}%.`;
  });
  (navigator.serviceWorker.controller || reg.active)?.postMessage({ soort: "bewaar", ids: [...Object.keys(pakket.stemmen), ...Object.values(pakket.stemmen).filter(s => s.zin).map(s => "z" + s.zin.id)] });
}
// #beeld=katheder|archief|gehoor|ontwijk|aanzet|zomer: zonder lobby een plaatje van die ruimte, voor de tegels op de landingspagina
async function beeld(m) {
  for (let i = 0; i < 60 && !MODI[m]; i++) await wacht(100);        // Aanschuiven laadt los (speeltuin)
  $("lobby").hidden = true; start(m); await wacht(900); verbergMenu(); hintTekst.left = []; hintTekst.right = []; toonHints(0);
  U.uBasis.value = .16; kern.kijkOmlaag(-.08);
  if (m === "katheder") {
    const S = bereidSpeech(SPEECHES[0]), r = S.regels.find(r => r.zaal && r.delen[0].t.startsWith("Over"));
    lessenaar.m.visible = false; knop.visible = false; lamp.visible = false;
    toonInZaal(r); zweef.material.opacity = .95; kijkNaar(zweef); puls(r.plek.pos, 2.4);
  }
  if (m === "archief") { A.ordening("zinnen"); await wacht(5000); kern.rig.position.add(V(0, 3.2, 6)); kern.kijkOmlaag(-.32); }
  if (["ontwijk", "aanzet", "zomer", "klok", "scoren", "talkshow"].includes(m)) kern.actiefSpel.aan = true;     // de spelen leven van hun klok
  if (m === "ontwijk") {         // drie vragen in de lucht, op weg naar jou
    const O = SP.ontwijk; for (let i = 0; i < 60 && O.fase !== "vragen"; i++) await wacht(250); U.uBasis.value = .1; kern.kijkOmlaag(.05);
    O.t0 = kern.klok() - 40; O.volgende = 1e9; O.zet0 = 1e9; await wacht(3500);
    const voor = schud(figuren.filter(f => f.z.pos.z < -6 && Math.abs(f.z.pos.x) < 5));
    await Promise.all(O.vragen.slice(O.vi, O.vi + 3).map(id => laad(id).catch(() => null)));
    await O.lanceer(null, null, voor[0]); await wacht(450); await O.lanceer(null, null, voor[1]); await wacht(450); await O.lanceer(null, null, voor[2]);
    for (let i = 0; i < 120 && !(O.proj.length === 3 && Math.min(...O.proj.map(p => p.f)) > .42); i++) await wacht(40);
    O.fase = "foto";      // stilzetten, midden in de vlucht
  }
  if (m === "talkshow") { await wacht(1800); MODI.talkshow?.foto?.(); await wacht(1600); }
  if (m === "aanzet") { SP.aanzet.dirigent(); await wacht(2500); U.uBasis.value = .12; kern.kijkOmlaag(-.02); }
  if (m === "zomer") { await wacht(4000); U.uBasis.value = .07; kern.kijkOmlaag(.62); SP.zomer.verstrijk(7, "na de zomer"); await wacht(2600); }
  if (m === "gehoor") {
    intro.m.visible = false; U.uBasis.value = .07;
    const f = schud(figuren.filter(x => x.z.pos.z < -7.5 && Math.abs(x.z.pos.x) < 4)).concat(schud(figuren.filter(x => !(x.z.pos.z < -7.5 && Math.abs(x.z.pos.x) < 4)))); f.slice(1, 8).forEach(x => { x.uit = true; x.val = .99; x.g.rotation.x = -1.4; x.m.material.color.set(0xff5b4a); x.m.material.opacity = .6; });
    f[0].m.material.color.set(0xffd25a); f[0].m.material.opacity = 1; lampje.position.copy(f[0].z.pos).add(V(0, .55, 0)); kijkNaar(lampje); lampje.material.opacity = .95;
    for (const x of f.slice(9, 40)) x.m.material.opacity = .3;
  }
  await wacht(300); document.title = "klaar";
}
laden();
// #film: de trailer regisseert de ruimtes van buitenaf (zie echo/kamer/trailer.py)
const film = { verbergMenu, hintTekst, toonHints, U, voorJe, stof, kijkOmlaag, intro: () => intro, lampje: () => lampje, lessenaarWeg: () => { lessenaar.m.visible = false; knop.visible = false; lamp.visible = false; },
 vz: s => voorzitter(s, 1, ++bezig) };
window.ek = { film, pakket: () => pakket, start, betreden, K, A, G, Spel, SP, puls, zetels, figuren, bereidSpeech, SPEECHES, actief, stem, startSpreken, stopSpreken, menu, kern };   // voor de console

// ECHOKAMER VR — de Tweede Kamer, met je oren eerst.
//
// Drie modi in één zaal van lijnen die alleen oplichten waar geluid ze raakt (echolocatie):
//   katheder  SPREKEN: achter het spreekgestoelte; roep iets, zeg een zin, of houd langzaam een speech
//   archief   DWALEN: alle uitspraken als sterren, in ordeningen (onderwerp, zinnen, partijen; gevoel, tijd)
//   gehoor    LUISTEREN: 150 figuren in het donker; zoek de stem, of: links of rechts?
//
// De motor (geluid, panelen, bediening, eigen stem) staat in kern.js; die deelt het met De Tafel.
import {
  THREE, $, klok, wacht, kies, schud, datum, kaal, V, scene, camera, rig, renderer, U, puls, lijnMateriaal, lijnen,
  poly, cirkel, doos, stippenMateriaal, tekstVlak, schrijf, kijkNaar, actief, audio, laad, zetPanner, speel, stilte,
  klank, Paneel, rij, menu, toonMenu, verbergMenu, hintTekst, toonHints, naam, naamStijl, verbergNamen, groot, zegGroot,
  kaart, toonKaart, knoppen3d, invoer, tril, plaats, kijkOmlaag, bril, uitBril, stem, micAan, micAlsToegestaan,
  kanSpreken, begSpreken, eindSpreken, micNiveau, voorJe, hoofd, controllers, bevestig, liveVerstaan,
} from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";

let pakket = null, modus = null, bezig = 0;    // bezig: rondenummer; een nieuwe actie laat oude lussen afhaken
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
  const live = !!opname;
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
function gelezen(id) {          // "zo las de machine het": de sterkste polen
  const g = pakket.gevoel?.[id]; if (!g) return "";
  const t = pakket.polen.slice(0, 7).map((p, i) => [p, g[i]]).filter(([, v]) => v >= .45).sort((a, b) => b[1] - a[1]).slice(0, 3);
  return t.length ? "gelezen als " + t.map(([p, v]) => `${p} ${Math.round(v * 100)}%`).join(" · ") : "gelezen als: zakelijk";
}

// ═════════════════════════════════════════════════════════════════════
//  eigen stem: spreekknop (drukken, praten, stil zijn of nog eens drukken) of A/X ingedrukt houden
// ═════════════════════════════════════════════════════════════════════
let opname = null;
async function startSpreken(knopModus) {
  audio();
  if (opname) { if (knopModus) stopSpreken(); return; }
  if (modus === "katheder" && K.sp) return;
  if (!modus || !MODI[modus].gesproken) return;
  if (!kanSpreken()) {
    if (!navigator.onLine) { melding("offline", "je eigen stem werkt alleen online"); return; }
    melding("…", "microfoon aanzetten…");
    if (!(await micAan())) { melding("microfoon uit", "zet hem aan in het beginscherm (B/Y → naar de lobby)"); return; }
    if (modus === "katheder") K.lees();
  }
  stilte("koor"); ++bezig; opname = { knop: knopModus };
  melding("…", knopModus ? "spreek · zwijg of druk nog eens om te roepen" : "spreek · laat los om te roepen");
  const ok = await begSpreken({ opDeel: t => melding(t, ""), autoStop: knopModus ? () => stopSpreken() : null });
  if (!ok && opname) { opname = null; melding("…", "verstaan lukt nu even niet"); }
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
const normT = t => (t || "").toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim();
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
let ondertitels = localStorage.getItem("ek-ondertitels") !== "uit";
function zeg(tekst, klein = "", altijd = false) {
  if (!tekst || !(ondertitels || altijd)) { monitor.material.opacity = 0; return; }
  schrijf(monitor, [{ tekst, grootte: tekst.length > 70 ? 36 : tekst.length > 40 ? 44 : 54, serif: true, max: 2, kleur: "#d8d1c4", marge: 1.2 },
    ...(klein ? [{ tekst: klein, grootte: 26, kleur: "#6f695f", spatie: 3 }] : [])]);
  kijkNaar(monitor); monitor.material.opacity = .8;
}
const melding = (t, onder) => modus === "katheder" ? zeg(t, onder, true) : zegGroot(t, onder, null);
const K = {
  async begin() {
    plaats(V(0, 0, 0), C);
    kijkOmlaag(-.4);
    U.uBasis.value = .045; zaal.visible = true; knop.visible = true; lamp.visible = true;
    lessenaar.m.position.set(-.07, 1.12, -.45); lessenaar.m.rotation.set(-1.22, 0, 0); lessenaar.m.visible = true;
    this.lees();
    const mijn = bezig;
    await wacht(600);
    puls(VOORZITTER, 2.2); await voorzitter("open", 1, mijn);
    await voorzitter("tribune", 3, mijn, true);
  },
  // het leesvlak: vier uitspraken (of vier soorten zinnen) om te roepen, en het ezelsbruggetje voor je eigen stem
  stand: "woorden",
  lees() {
    if (this.stand === "speech") return this.leesSpeech();
    const zin = this.stand === "zinnen" && zinSoorten().length;
    const v = zin ? schud(zinSoorten()).slice(0, 4).map(z => ({ tekst: z.naam, actie: () => this.zinnen(z.id) }))
      : schud(pakket.voorbeelden).slice(0, 4).map(x => ({ tekst: x.woord, actie: () => this.koor(x.woord, x.stemmen, `${x.totaal.toLocaleString("nl-NL")}×`) }));
    const kop = zin ? (kanSpreken() ? "druk op SPREEK en zeg een zin · of kies:" : "kies welke zinnen de zaal terugzegt:")
      : (kanSpreken() ? "druk op SPREEK en roep iets · of kies:" : "kies wat je de zaal in roept:");
    lessenaar.zet([{ tekst: kop, grootte: 30, kleur: "#8d867a", spatie: 1 }],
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
    { tekst: ondertitels ? "ONDERTITELS AAN" : "ONDERTITELS UIT", gekozen: ondertitels, actie: () => {
      ondertitels = !ondertitels; localStorage.setItem("ek-ondertitels", ondertitels ? "aan" : "uit"); if (!ondertitels) zeg(""); bouwMenu(); } }],
  // hele zinnen van één soort, vanaf de zetels: korte zinnen als canon, lange na elkaar; de laatste slijt weg
  async zinnen(sid, tekst = null) {
    audio(); stilte("koor"); const mijn = ++bezig;
    const dicht = ["dank", "nietwaar", "uitroep"].includes(sid);
    const woorden = tekst ? normT(tekst).split(" ").filter(w => w.length > 3 && !STOPZIN.has(w)) : [];
    const ids = schud(Object.keys(stemmen()).filter(id => stemmen()[id].soort === sid))
      .map(id => [woorden.filter(w => normT(stemmen()[id].tekst).includes(w)).length, id]).sort((a, b) => b[0] - a[0])
      .slice(0, dicht ? 9 : 6).map(([, id]) => id);
    if (!ids.length) { zeg("…", "de Kamer bleef stil", true); return; }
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
        naam(z.pos, kaal(s.spreker), Math.max(2.4, buf.duration));
        zeg(`“${s.tekst}”`);
      }, over * 1000);
      laatste = { buf, eind: volgende + buf.duration };
      volgende += dicht ? .5 + n * .05 : Math.max(.7, buf.duration - .25); n++;
    }
    if (!laatste) { zeg("…", "de Kamer bleef stil", true); return; }
    await wacht((laatste.eind - kern.ac.currentTime) * 1000 + 350);
    await slijt(laatste.buf, mijn, monitor);
  },
  // een koor van Kamerleden vanaf hun zetels; daarna slijt de laatste stem weg in de zaal
  async koor(woord, ids, onder, items = null) {
    audio(); stilte("koor"); const mijn = ++bezig;
    zeg(woord, onder);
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
      setTimeout(() => { if (mijn === bezig) naam(z.pos, kaal(lijst[i].spreker)); }, over * 1000);
      laatste = { buf, eind: volgende + buf.duration }; volgende += .38 + n * .05; n++;
    }
    if (!laatste) { zeg(woord, "de Kamer bleef stil", true); return; }
    await wacht((laatste.eind - kern.ac.currentTime) * 1000 + 350);
    await slijt(laatste.buf, mijn, monitor);
  },
  async ketting(r) {
    audio(); stilte("koor"); const mijn = ++bezig;
    zeg(r.woord, "woord voor woord");
    let laatste = null;
    for (const stuk of r.ketting) {
      let buf = null, s = null;
      for (const kand of stuk.stemmen.slice(0, 2)) { try { buf = await laad(kand.id); s = kand; break; } catch {} }
      if (mijn !== bezig) return;
      if (!buf) continue;
      const z = zetelVan(s); speel(buf, z.pos, { soort: "koor" }); puls(z.pos, 1.3); naam(z.pos, `${stuk.woord} — ${kaal(s.spreker)}`);
      laatste = buf; await wacht(buf.duration * 1000 + 60);
    }
    if (laatste) { await wacht(400); await slijt(laatste, mijn, monitor); }
  },
  async gesproken(tekst, eigen) {
    if (eigen) { speel(eigen, KATHEDER.clone().add(V(0, .1, -.4)), { gain: .7, nat: 1.3, soort: "koor" }); puls(KATHEDER, 2); }
    if (!tekst) { zeg("…", "de zaal verstond je niet", true); return; }
    const sid = this.stand === "zinnen" && soortVan(tekst);
    if (sid) return this.zinnen(sid, tekst);           // 'waarom…?' → de Kamer antwoordt met haar waarom-zinnen
    zeg(tekst, "…", true);
    const r = await fetch(`/kamer/zoek?gesproken=1&ui=vr&w=${encodeURIComponent(tekst)}`).then(r => r.json()).catch(() => ({ fout: "offline" }));
    if (r.fout) { zeg(tekst, r.schors ? "de vergadering is geschorst" : r.fout, true); if (r.schors) voorzitter("schors", 1, ++bezig); return; }
    if (r.stilte) { zeg("…", "de zaal verstond je niet", true); return; }
    if (r.modus === "ketting") return this.ketting(r);
    this.koor(r.woord, null, `${(r.totaal || 0).toLocaleString("nl-NL")}×`, r.stemmen);
  },
  stop() { this.speechStop(); stilte(); lessenaar.m.visible = false; knop.visible = false; lamp.visible = false; monitor.material.opacity = 0; },

  // ── SPEECH: traag, regel voor regel van de katheder. Na elke regel geeft de zaal je eigen stem terug,
  //    en waar je zegt wat de Kamer eerder zei, antwoorden één of twee Kamerleden vanaf hun zetel.
  //    Sommige gouden woorden hangen niet op het blad maar in de zaal, boven wie ze ooit zei: zoek ze.
  sp: null,
  leesSpeech() {
    blad.visible = false;
    lessenaar.zet([{ tekst: "lees langzaam voor · na elke regel antwoordt de zaal", grootte: 30, kleur: "#8d867a", spatie: 1 }],
      [...SPEECHES.map((x, i) => ({ tekst: x.titel, italic: true, grootte: 44, x: 40 + (i % 2) * 482, y: 110, w: 462, h: 150, onder: x.onder, actie: () => this.speech(i) })),
        { tekst: "‹ woorden", x: 40, y: 410, w: 300, h: 90, grootte: 30, dim: true, actie: () => this.wissel("woorden") }]);
    if (lessenaar.m.material) lessenaar.m.material.opacity = 1;
  },
  async speech(i) {
    audio(); this.speechStop(); stilte(); const mijn = ++bezig;
    if (!kanSpreken() && !(await micAan())) { zeg("…", "voor een speech heb je je microfoon nodig (en internet)", true); return; }
    const S = this.sp = bereidSpeech(SPEECHES[i]);
    Object.assign(S, { mijn, i: -1, r: null, aan: false, echo: 0, af: 0, vzT: -99, laatst: [], t0: 0 });
    for (const r of S.regels) if (r.e) for (const id of [r.e.a, r.e.b]) if (id) laad(id).catch(() => {});
    lessenaar.zet([], [{ tekst: "◼ stoppen", x: 362, y: 560, w: 300, h: 76, grootte: 26, dim: true, actie: () => { this.speechStop(); this.lees(); } }]);
    tekenBlad(S); blad.visible = true;
    await wacht(500);
    await vzZeg("woord", mijn);
    if (mijn !== bezig) return;
    const ok = await begSpreken({ opDeel: t => this.volg(t) });
    if (!ok || mijn !== bezig) { zeg("…", "verstaan lukt nu even niet", true); return; }
    S.aan = true; S.t0 = klok();
    this.regel(0);
  },
  regel(i) {
    const S = this.sp; if (!S?.aan) return;
    if (i >= S.regels.length) return this.speechEinde();
    const r = S.regels[i];
    Object.assign(S, { i, r, t: klok(), stem: 0, begin: 0, spraak: 0, basis: S.laatst.length, raak: new Set(), nieuw: 0, klaar: false, vz: false, hulpT: klok() });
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
    if (S.stem && ((genoeg && stil > .45) || (gesproken && !anders && stil > 1.5))) return this.klaar(nu);
    // helemaal iets anders dan er staat: de voorzitter, maar zelden
    if (anders && stil > .8 && nu - S.vzT > 20) {
      S.basis = S.laatst.length; S.nieuw = 0; S.spraak = 0; S.stem = 0; S.begin = 0; S.af++;
      vzZeg(kies(["vraag", "orde", "vraag"]), S.mijn, "houd u aan de tekst");
    }
    // stil: bij een regel in de zaal eerst een hint (de zetel klopt zacht), pas na lange stilte de voorzitter
    const sinds = nu - Math.max(S.t, S.stem || 0, S.vzT);
    if (r.zaal && !S.stem && sinds > 4.5 && nu - S.hulpT > 3) { S.hulpT = nu; klank(r.plek.pos, "tik", .5); puls(r.plek.pos, 1.4); }
    if (!S.vz && sinds > (r.zaal ? 11 : 6) && nu - S.vzT > 15) { S.vz = true; vzZeg("verder", S.mijn); }
  },
  async klaar(nu) {
    const S = this.sp, r = S.r, mijn = S.mijn;
    S.klaar = true; for (let k = 0; k < r.toks.length; k++) S.raak.add(k);
    tekenBlad(S);
    const eigen = kern.staart(THREE.MathUtils.clamp(nu - (S.begin || nu) + .35, .6, 4.5));
    if (r.e) S.echo++;
    await galm(r, eigen, mijn);
    if (mijn !== bezig || this.sp !== S || !S.aan) return;
    await wacht(S.regels[S.i + 1]?.pauze ? 2300 : 750);       // een tactische pauze, waar het script die vraagt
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
    const onder = `${Math.floor(duur / 60)}:${String(duur % 60).padStart(2, "0")} · ${S.echo}× antwoordde de zaal`;
    zeg("einde van uw maidenspeech", onder, true);
    const fel = schud(Object.keys(stemmen()).filter(id => isWoord(id) && normT(stemmen()[id].woord) === "van harte gefeliciteerd")).slice(0, 5);
    if (fel.length) await this.koor("van harte gefeliciteerd", fel, onder);
    if (this.sp === S && modus === "katheder") { this.sp = null; this.lees(); }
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
  { titel: "maidenspeech", onder: "± 4 minuten", tekst: `[Dank u wel, voorzitter].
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
  { titel: "het debat", onder: "± 3 minuten", tekst: `[Dank u wel, voorzitter].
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
function lijkt(a, b) {
  if (a === b) return true;
  if (a.length < 4 || b.length < 4) return false;
  if (a.startsWith(b.slice(0, 5)) || b.startsWith(a.slice(0, 5))) return true;
  let d = 0; for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) d++;
  return d <= 1;
}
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
      e = { a, b: b && Math.random() < .45 ? b : null };            // één stem, soms twee; nooit een koor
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
  if (eigen) { speel(eigen, TERUG, { over: .2, soort: "echo", gain: .85, filter: 3200, nat: 1, ref: 3, rolloff: .5 }); eind = eigenEind = t0 + eigen.duration; t = t0 + Math.min(eigen.duration * .55, 1.1); }
  if (r.e) {
    for (const [id, k] of [[r.e.a, 0], [r.e.b, 1]]) {
      if (!id) continue;
      const buf = await laad(id).catch(() => null); if (mijn !== bezig) return;
      if (!buf) continue;
      if (k) t = Math.max(t, eigenEind + .1);                          // nooit meer dan twee stemmen tegelijk
      const s = stemmen()[id], z = k === 0 && r.zaal ? r.plek : zetelVan({ id, ...s }), over = Math.max(0, t - ac.currentTime);
      speel(buf, z.pos, { over, soort: "echo", gain: k ? .6 : 1, nat: k ? .8 : .45 }); puls(z.pos, k ? .8 : 1.4, over);
      setTimeout(() => { if (mijn === bezig) naam(z.pos, kaal(s.spreker), Math.max(2.2, buf.duration + .6)); }, over * 1000);
      if (k === 0 && r.zaal) setTimeout(() => { zweef.userData.weg = klok(); }, over * 1000);
      eind = Math.max(eind, t + buf.duration); t += buf.duration * .8;
    }
  }
  await wacht(Math.max(0, eind - ac.currentTime) * 1000 + 150);
}
// de voorzitter grijpt in: gaat u verder, wat is uw vraag (zelden)
async function vzZeg(soort, mijn, onder = "") {
  const ids = pakket.vz?.[soort]; if (!ids?.length) return;
  const sp = K.sp; if (sp) sp.vzT = klok();
  const id = kies(ids), buf = await laad(id).catch(() => null); if (!buf || mijn !== bezig) return;
  const z = zetels.find(z => z.soort === "voorzitter" && Math.abs(z.pos.x) < .1) || zetels[0];
  speel(buf, z.pos, { soort: "koor", gain: 1.1, nat: .4 }); puls(z.pos, 1.8);
  naam(z.pos, "de voorzitter", Math.max(2.4, buf.duration));
  zeg(`“${stemmen()[id].tekst}”`, onder, true);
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
    ctx.font = `italic 30px ${kern.SERIF}`; ctx.fillStyle = "rgba(141,134,122,.55)"; ctx.textAlign = "center";
    ctx.fillText(vorige.delen.map(d => d.t).join("").replace(/\s+/g, " "), W / 2, 42, W - 80);
  }
  if (!S.r) { ctx.font = `italic 40px ${kern.SERIF}`; ctx.fillStyle = "#8d867a"; ctx.textAlign = "center"; ctx.fillText("wacht op de voorzitter…", W / 2, H / 2); tex.needsUpdate = true; blad.material.opacity = 1; return; }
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
      ctx.fillStyle = st.zaal ? (S.klaar ? "rgba(232,200,122,.35)" : "#e8c87a") : gelezen ? "rgba(141,134,122,.5)" : st.goud ? "#e8c87a" : "#efe8dc";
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
    naam(z.pos, kaal(stemmen()[ids[i]]?.spreker) + " · voorzitter");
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
  schrijf(m, [{ tekst, grootte: 82, serif: true, stijl: "italic", kleur }, ...(onder ? [{ tekst: onder, grootte: 26, kleur: "#8d867a", spatie: 4 }] : [])]);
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
  const straal = p => Math.min(2, .45 + .08 * Math.sqrt(tel[p] || 1));
  puntIds.forEach((id, i) => {
    const s = stemmen()[id], p = pv(id), wie = kaal(s.spreker), rc = straal(p);
    const knoop = V(hash(wie, "a"), hash(wie, "b") * .8, hash(wie, "c")).multiplyScalar(rc * 1.5);    // elk Kamerlid een knoopje
    pc[p].clone().add(knoop).add(V(hash(id, "x"), hash(id, "y"), hash(id, "z")).multiplyScalar(.36)).toArray(pp, i * 3);
    (p === "overig" ? new THREE.Color(.5, .48, .45) : lrKleur(pakket.lr[p])).toArray(pk, i * 3);
  });
  for (const p of [...partijen, "overig"]) {
    if (!tel[p]) continue;
    labels.partijen.push({ m: etiket(p === "overig" ? "kabinet · voorzitter" : p, `${tel[p]}`, p === "overig" ? "#8d867a" : "#" + lrKleur(pakket.lr[p]).getHexString(), p === "overig" ? 3 : 2.2),
      pos: pc[p].clone().add(V(0, straal(p) + .9, 0)), ids: puntIds.filter(id => pv(id) === p) });
  }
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
    labels.onderwerp.push({ m: etiket(c.naam, `${c.n} uitspraken`, "#" + kl(c.id).getHexString()), pos, ids: puntIds.filter(id => r.plekken?.[id]?.cluster === c.id) });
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
    labels.zinnen.push({ m: etiket(z.naam, `${ids.length} zinnen`, "#" + zkl(k).getHexString(), 3), pos: zc[k].clone().add(V(0, 2.8, 0)), ids });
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
    labels.gevoel.push({ m: etiket(p, `${ids.length} uitspraken`, POOLKLEUR[p]), pos: anker[k].clone().multiplyScalar(R_GEVOEL + 1.2).add(V(0, 2.6, 0)), ids });
  });
  const zakelijk = puntIds.filter(id => gv[id] && Math.max(...gv[id].slice(0, 7)) < .3);
  if (polen.length) labels.gevoel.push({ m: etiket("zakelijk", `${zakelijk.length} uitspraken`, "#8d867a", 2.6), pos: V(0, 4.2, 0), ids: zakelijk });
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
    labels.tijd.push({ m: etiket(datum(d, { month: "long", year: "numeric" }), `${ids.length}`, "#c9c2b6", 3), pos: V(-(banen / 2) * 1.25 - 2.2, 2.2, zVan(ms)), ids });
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

// het bord van Vlag: in de ordening 'partijen' staat het als een lessenaar voor je
const bord = new Paneel(.9, .56, 1024);
function vulBord() {
  const paren = (pakket.vlag?.paren || []).filter(([a, b]) => vlagIds(a).length + vlagIds(b).length >= 3).slice(0, 10);
  bord.zet([{ tekst: "WOORDKEUZE ALS VLAG", grootte: 30, spatie: 10, na: 2 },
    { tekst: "kies een paar: wie zegt welk woord, links of rechts van je?", grootte: 24, kleur: "#8d867a", serif: true, stijl: "italic" }],
    [...paren.map(([a, b], i) => ({ tekst: `${a} · ${b}`, grootte: 25, italic: true, x: 40 + (i % 2) * 482, y: 132 + Math.floor(i / 2) * 64, w: 462, h: 54, actie: () => A.vlag(a, b) })),
]);
}

const A = {
  laag: "onderwerp", meer: false, alleenSterren: true, laatst: new Map(), tik0: 0, baken0: 0, zcentra: [],
  begin() {
    U.uBasis.value = 0; zaal.visible = false; punten.visible = true; vloer.visible = true;
    vulBord(); this.ordening(this.laag, true);
    bouwMenu(); toonMenu();
  },
  plekVoor(laag) {
    if (laag === "gevoel") plaats(V(0, 0, 0), labels.gevoel[0]?.pos || V(0, 0, -5));
    else if (laag === "tijd") plaats(V(0, 0, L_TIJD / 2 + 4), V(0, 0, 0));
    else if (laag === "zinnen") plaats(V(0, 0, 0), this.zcentra[0] || V(0, 0, -5));
    else if (laag === "partijen") plaats(V(0, 0, 0), V(0, 0, -10));
    else plaats(V(0, 0, 10), V(0, 0, 0));
    rig.position.y = 0;
    if (laag === "partijen") { bord.m.position.set(0, 1.02, -1.0).applyMatrix4(rig.matrixWorld); bord.m.rotation.set(-.95, rig.rotation.y, 0, "YXZ"); }
  },
  // van de ene ordening naar de andere: de sterren vliegen in drie seconden naar hun nieuwe plek
  ordening(laag, meteen = false) {
    if (!lagen[laag]) return;
    Spel.stop();
    this.laag = laag; if (ster) { scene.remove(ster); ster = null; }
    const at = punten.geometry.attributes;
    overgang = { t0: klok(), duur: meteen ? 0 : 2.8, van: [at.position.array.slice(), at.aKleur.array.slice(), at.aGrootte.array.slice()], naar: lagen[laag] };
    zichtbaar = lagen[laag][2];
    this.plekVoor(laag); this.etiketten();
    if (!meteen) {
      puls(hoofd(), 2.5);
      zegGroot({ onderwerp: "waarover", gevoel: "hoe", tijd: "wanneer", zinnen: "hele zinnen", partijen: "wie" }[laag],
        { onderwerp: "geordend naar onderwerp", gevoel: "geordend naar toon · zo leest een machine de Kamer", tijd: "van oud naar nieuw · elk thema een baan",
          zinnen: "elke soort zin een sterrenstelsel · loop erheen en luister", partijen: "van links naar rechts, zoals de zaal · elk Kamerlid een knoopje sterren" }[laag]);
      setTimeout(() => { groot.material.opacity = 0; }, 3800);
    }
    bouwMenu();
  },
  etiketten() {
    for (const [laag, ls] of Object.entries(labels)) for (const l of ls) l.m.visible = modus === "archief" && laag === this.laag && !this.alleenSterren;
    bord.m.visible = modus === "archief" && this.laag === "partijen";
  },
  menuRij: () => [
    ...BASIS_LAGEN.map(l => ({ tekst: l.toUpperCase(), gekozen: A.laag === l, actie: () => A.ordening(l) })),
    { tekst: A.meer ? "MEER ▴" : "MEER ▾", gekozen: !A.meer && MEER_LAGEN.includes(A.laag), dim: !A.meer, actie: () => { A.meer = !A.meer; bouwMenu(); } },
  ],
  menuRij2: () => [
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
    if (!kern.ac || overgang) return;
    if (nu - this.tik0 > .25) {          // dichtbij fluisteren de uitspraken
      this.tik0 = nu;
      const dichtbij = [];
      for (let i = 0; i < puntPos.length; i++) { if (!zichtbaar[i]) continue; const d = puntPos[i].distanceToSquared(_p); if (d < 3.4 * 3.4) dichtbij.push([d, i]); }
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
    if (nu - this.baken0 > 2.6) {         // ver weg roept elk baken (thema, stelsel, partij, maand) af en toe
      this.baken0 = nu;
      const ver = labels[this.laag].filter(l => l.ids?.length && l.pos.distanceTo(_p) > 5);
      if (!ver.length) return;
      const l = kies(ver), id = kies(l.ids);
      laad(id).then(buf => {
        if (modus !== "archief") return;
        speel(buf, l.pos, { soort: "baken", gain: .55, filter: 2400, ref: 3.5, rolloff: .7, nat: 1 });
        puls(l.pos, .7);
      }).catch(() => {});
    }
  },
  klik(ray) {
    ray.params.Points.threshold = .28;
    const hit = ray.intersectObject(punten).find(h => zichtbaar[h.index]);
    if (!hit) return false;
    const id = puntIds[hit.index], pos = puntPos[hit.index], s = stemmen()[id];
    laad(id).then(buf => { speel(buf, pos, { soort: "koor", gain: 1.3, nat: .2, ref: 1.4 }); puls(pos, 1.8); }).catch(() => {});
    if (!this.alleenSterren) {
      const c = pakket.ruimte?.clusters?.[pakket.ruimte.plekken?.[id]?.cluster];
      kaartVan(id, this.laag === "gevoel" ? gelezen(id) : s.soort ? `zin · ${soortNaam(s.soort)}` : this.laag === "partijen" ? (partijVan(s) || "kabinet of voorzitter") + (s.vlag ? ` · zegt “${s.woord}”` : "")
        : c ? `thema: ${c.naam}` : "");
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
    zegGroot(tekst, kand.length ? `${kand.length} keer in het archief` : "niet in dit archief", voorJe(6, 1.2));
    if (ster) { scene.remove(ster); ster = null; }
    if (!kand.length) return;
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
      zegGroot(w, `${ids.length} stemmen · ${w === a ? a + " · " + b : "en dan " + b}`, voorJe(7, 2.4));
      for (const id of ids) {
        const buf = await laad(id).catch(() => null);
        if (mijn !== bezig) return;
        if (!buf) continue;
        const s = stemmen()[id], pos = puntPos[puntIds.indexOf(id)];
        speel(buf, pos, { soort: "koor", vanaf: Math.max(0, s.w0 - .08), duur: s.w1 - s.w0 + .25, gain: 1.5, ref: 3, rolloff: .6, nat: .3 });
        puls(pos, 1.6); naam(pos, `${w} · ${partijVan(s)}`, 2.4);
        await wacht(560);
      }
      await wacht(1100);
    }
  },
  async gesproken(tekst, eigen) {
    if (eigen) { const p = hoofd(); speel(eigen, p.clone().add(V(0, -.2, -.5)), { gain: .6, nat: 1.4 }); puls(p, 2); }
    if (tekst) this.sterrenbeeld(tekst); else zegGroot("…", "niet verstaan", voorJe(6, 1.2));
  },
  stop() { stilte(); bord.m.visible = false; if (ster) { scene.remove(ster); ster = null; } punten.visible = false; vloer.visible = false; for (const ls of Object.values(labels)) for (const l of ls) l.m.visible = false; },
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
const figuren = [], RUST = .2;
const GEEST = (() => {
  const c = document.createElement("canvas"); c.width = 128; c.height = 176;
  const x = c.getContext("2d");
  const vorm = a => { x.fillStyle = `rgba(255,255,255,${a})`; x.beginPath(); x.arc(64, 48, 22, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.moveTo(20, 176); x.bezierCurveTo(18, 108, 36, 86, 64, 86); x.bezierCurveTo(92, 86, 110, 108, 108, 176); x.fill(); };
  x.filter = "blur(9px)"; vorm(.7);                     // een waas eromheen
  x.filter = "blur(3px)"; vorm(.55);                    // en een zachte kern, nergens een harde rand
  x.filter = "none";
  x.globalCompositeOperation = "destination-in";        // naar onderen lost hij op
  const g = x.createLinearGradient(0, 0, 0, 176); g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(.55, "rgba(0,0,0,.85)"); g.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = g; x.fillRect(0, 0, 128, 176);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const GEEST_VORM = new THREE.PlaneGeometry(.4, .55);
const lampje = new THREE.Mesh(new THREE.CircleGeometry(.06, 24), new THREE.MeshBasicMaterial({ color: 0xffd25a, transparent: true, opacity: 0, depthWrite: false }));
scene.add(lampje);
function bouwFiguren() {
  for (const z of zetels.filter(z => z.soort === "lid")) {
    const m = new THREE.Mesh(GEEST_VORM, new THREE.MeshBasicMaterial({ map: GEEST, color: 0xc9d4e0, transparent: true, opacity: RUST, depthWrite: false, blending: THREE.AdditiveBlending }));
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
  else { camera.getWorldPosition(_ray.origin); camera.getWorldQuaternion(_q); _ray.direction.set(0, 0, -1).applyQuaternion(_q); }
  return _ray;
}

// het blok: een hele zin (één woord zegt te weinig om over na te denken); het vlag-woord in goud
const blok = tekstVlak(.9, .44, 1024); blok.visible = false; blok.material.opacity = 1; scene.add(blok);
function schrijfBlok(tekst, woord = "") {
  const { c, ctx, tex } = blok.userData, W = c.width, H = c.height, MAX = W - 240;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = "rgba(14,15,18,.86)"; ctx.beginPath(); ctx.roundRect(4, 4, W - 8, H - 8, 30); ctx.fill();
  const goud = new Set(normT(woord).split(" ").filter(Boolean)), woorden = tekst.split(/\s+/);
  let F = tekst.length < 30 ? 84 : 52, regels;
  for (;;) {
    ctx.font = `italic ${F}px ${kern.SERIF}`; regels = [[]]; let x = 0;
    for (const w of woorden) { const b = ctx.measureText(w + " ").width; if (x + b > MAX && regels.at(-1).length) { regels.push([]); x = 0; } regels.at(-1).push([w, x]); x += b; }
    if (regels.length * F * 1.28 <= H - 50 || F <= 30) break;
    F -= 3;
  }
  ctx.textBaseline = "middle"; ctx.textAlign = "left"; if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
  const y0 = H / 2 - (regels.length - 1) * F * 1.28 / 2;
  regels.forEach((r, k) => {
    const breed = r.length ? r.at(-1)[1] + ctx.measureText(r.at(-1)[0]).width : 0, x0 = (W - breed) / 2;
    for (const [w, x] of r) { ctx.fillStyle = goud.has(normT(w)) ? "#e8c87a" : "#efe8dc"; ctx.fillText(w, x0 + x, y0 + k * F * 1.28); }
  });
  ctx.font = `120px ${kern.SANS}`; ctx.textAlign = "center";
  ctx.fillStyle = "rgba(226,119,95,.7)"; ctx.fillText("‹", 50, H / 2);
  ctx.fillStyle = "rgba(111,158,232,.7)"; ctx.fillText("›", W - 50, H / 2);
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
  start() {
    const paren = pakket.vlag?.paren || [];
    const verwacht = id => { const w = stemmen()[id].woord, p = paren.find(x => x.includes(w)); return p ? (p[0] === w ? -1 : 1) : 0; };
    const pool = Object.keys(stemmen()).filter(id => stemmen()[id].zin && Math.abs(lrVan(id) ?? 0) >= .25 && partijZetels[partijVan(stemmen()[id])]);
    const verrassend = schud(pool.filter(id => Math.sign(lrVan(id)) !== verwacht(id))), gewoon = schud(pool.filter(id => Math.sign(lrVan(id)) === verwacht(id)));
    const v = verrassend.slice(0, 6);
    this.rondes = schud([...v, ...gewoon.slice(0, 12 - v.length)]);
    if (!this.rondes.length) return;
    audio(); stilte(); G.actief = false; intro.m.visible = false; ++bezig; verbergMenu(); kaart.material.opacity = 0;
    plaats(V(0, 0, -4.4), C); U.uBasis.value = .03; figurenReset(true);
    this.aan = true; this.i = 0; this.uitslag = [];
    invoer.lopen = false; invoer.draaien = false; Object.assign(hintTekst, HINTS.spel); toonHints(12);
    for (const c of controllers) c.userData.straal.scale.z = .55;              // je straal wordt een kort zwaard
    zegGroot("links of rechts?", "luister naar de zin, en klief hem naar de kant van wie hem zei", V(0, 4.6, -11));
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
    naam(pos.clone().add(V(0, .5, 0)), `${kaal(s.spreker)} · ${p}`, 3.6);
    const n = this.uitslag.filter(u => u.goed).length;
    zegGroot(`${n} / ${this.uitslag.length}`, `${kaal(s.spreker)} · ${p}, ${lr < 0 ? "links" : "rechts"}${goed ? "" : " · mis"}`, V(0, 4.6, -11));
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
    const u = this.uitslag, n = u.filter(x => x.goed).length, mis = u.filter(x => !x.goed);
    const rechtser = mis.filter(x => x.kant > 0).length, linkser = mis.length - rechtser;
    const bias = mis.length < 2 ? "je zat er bijna nooit naast"
      : rechtser > linkser * 1.5 ? "als je mis zat, schatte je mensen rechtser in dan ze zijn"
      : linkser > rechtser * 1.5 ? "als je mis zat, schatte je mensen linkser in dan ze zijn" : "je missers vielen naar beide kanten";
    this.stop();
    zegGroot(`${n} van ${u.length}`, bias, V(0, 4.6, -11));
    toonKaart([{ tekst: "LINKS OF RECHTS?", grootte: 30, spatie: 6, na: 10 },
      { tekst: "Een woord is een vlag, maar niet iedereen zwaait met die van zijn eigen kant.", grootte: 34, serif: true, max: 4, na: 14 },
      ...mis.slice(0, 3).map(x => ({ tekst: `“${stemmen()[x.id].woord}” — ${kaal(stemmen()[x.id].spreker)} (${partijVan(stemmen()[x.id])})`, grootte: 25, kleur: "#8d867a", max: 1 }))], null, 16);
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

const intro = new Paneel(.84, .5, 1024);
const G = {
  doel: null, gevonden: 0, t0: 0, ronde: 0, babbel0: 0, herhaal: 0, actief: false, pool: [], missers: 0, wijst: null,
  begin() {
    plaats(V(0, 0, -4.4), C);
    zaal.visible = true; U.uBasis.value = .03; this.actief = false; figurenReset(true);
    this.pool = Object.keys(stemmen()).filter(isWoord);
    intro.zet([{ tekst: "LUISTEREN", grootte: 36, spatie: 12, na: 14 },
      { tekst: "Iedereen praat door elkaar. Eén van hen zegt steeds hetzelfde.", grootte: 30, kleur: "#c9c2b6", serif: true, na: 2 },
      { tekst: "Draai je hoofd tot je hem verstaat, en wijs hem aan.", grootte: 30, kleur: "#c9c2b6", serif: true }],
      [{ tekst: "ZOEK DE STEM", x: 60, y: 400, w: 440, h: 96, grootte: 32, vol: true, actie: () => this.nieuweRonde() },
        ...(heeftZinnen() ? [{ tekst: "LINKS OF RECHTS?", x: 524, y: 400, w: 440, h: 96, grootte: 32, actie: () => Spel.start() }] : [])]);
    intro.kopY = 70;
    intro.m.position.copy(voorJe(1.1, -.1)); kijkNaar(intro.m); intro.m.visible = true; intro.m.scale.setScalar(renderer.xr.isPresenting ? .8 : 1);
  },
  menuRij: () => [{ tekst: "ZOEK DE STEM", gekozen: !Spel.aan, actie: () => { verbergMenu(); Spel.stop(); G.nieuweRonde(); } },
    ...(heeftZinnen() ? [{ tekst: "LINKS OF RECHTS?", gekozen: Spel.aan, actie: () => { verbergMenu(); Spel.start(); } }] : [])],
  menuRij2: () => [{ tekst: "TOON DE ZAAL", actie: () => { verbergMenu(); for (const z of schud(zetels).slice(0, 12)) puls(z.pos, 1.2, Math.random() * .6); } }],
  nieuweRonde() {
    audio(); stilte(); Spel.stop(); intro.m.visible = false; kaart.material.opacity = 0; groot.material.opacity = 0;
    const mijn = ++bezig; this.ronde = mijn; this.missers = 0;
    figurenReset(true);
    const v = kies(pakket.voorbeelden.filter(v => v.stemmen.length >= 2));
    const f = kies(figuren);
    this.doel = { woord: v.woord, id: kies(v.stemmen), zetel: f.z, figuur: f };
    this.uitzonderen = new Set(v.stemmen);
    this.actief = true; this.t0 = klok(); this.herhaal = klok() + 3;
    U.uBasis.value = 0;
    zegGroot(`“${v.woord}”`, "wie zegt dit?");
    setTimeout(() => { if (this.ronde === mijn) groot.material.opacity = 0; }, 4200);
  },
  tik(nu) {
    for (const f of figuren) {
      if (f.val > 0 && f.val < 1) { f.val = Math.min(1, f.val + .045); f.g.rotation.x = -1.45 * (1 - Math.pow(1 - f.val, 3)); }
      f.m.position.y = .26 + Math.sin(nu * .7 + f.fase) * .035;                // geesten staan nooit helemaal stil
      f.m.position.x = Math.sin(nu * .43 + f.fase * 1.7) * .025; f.m.rotation.z = Math.sin(nu * .31 + f.fase) * .05;
    }
    if (Spel.aan) return Spel.tik(nu);
    if (!this.actief || !kern.ac) return;
    // waar je naar wijst, licht een beetje op
    const w = figuurOp(wijsStraal(), 3.5);
    if (w !== this.wijst) {
      if (this.wijst && !this.wijst.uit) this.wijst.m.material.opacity = RUST;
      if (w) w.m.material.opacity = .6;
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
    if (Spel.aan) { Spel.kies(Math.sign(ray.ray.direction.dot(Spel.rechts)) || 1, c); return true; }
    if (!this.actief) return false;
    const f = figuurOp(ray.ray, 5);
    if (f === this.doel.figuur) { kern.tril(c, 1, 160); this.vind(); return true; }
    this.missers++; kern.tril(c, .8, 90);
    if (f) { f.uit = true; f.val = .01; f.m.material.color.set(0xff5b4a); f.m.material.opacity = .6; klank(f.z.pos, "fout"); }
    else klank(ray.ray.origin.clone().addScaledVector(ray.ray.direction, 4), "mis");
    if (this.missers === 3) zegGroot(`“${this.doel.woord}”`, "luister: wie je recht aankijkt, klinkt helder");
    return true;
  },
  async vind() {
    this.actief = false; this.gevonden++;
    const sec = Math.round(klok() - this.t0), mijn = ++bezig, f = this.doel.figuur;
    for (const v of actief) if (v.soort === "babbel") v.g.gain.setTargetAtTime(0, kern.ac.currentTime, .25);
    U.uBasis.value = .03; klank(this.doel.zetel.pos, "ding");
    f.m.material.color.set(0xffd25a); f.m.material.opacity = 1;
    lampje.position.copy(f.z.pos).add(V(0, .55, 0)); kijkNaar(lampje); lampje.material.opacity = .95;
    puls(this.doel.zetel.pos, 3.5); puls(this.doel.zetel.pos, 1.5, .5);
    const p = hoofd(), richting = this.doel.zetel.pos.clone().sub(p).normalize();
    kaartVan(this.doel.id, `gevonden in ${sec} s · ${this.missers ? this.missers + " keer mis · " : ""}${this.gevonden} gevonden`, p.clone().addScaledVector(richting, 1.6), 9);
    const v = pakket.voorbeelden.find(x => x.woord === this.doel.woord);
    await wacht(1200);
    if (mijn !== bezig) return;
    stilte("babbel");
    await K.koor(this.doel.woord, v.stemmen, "", null);
    if (bezig !== mijn + 1) return;
    intro.zet([{ tekst: `GEVONDEN · ${sec} s`, grootte: 36, spatie: 8, na: 10 },
      { tekst: `${kaal(stemmen()[this.doel.id]?.spreker)}: “${this.doel.woord}”`, grootte: 32, serif: true, kleur: "#c9c2b6" }],
      [{ tekst: "VOLGENDE STEM", x: 60, y: 300, w: 440, h: 96, grootte: 30, vol: true, actie: () => this.nieuweRonde() },
        ...(heeftZinnen() ? [{ tekst: "LINKS OF RECHTS?", x: 524, y: 300, w: 440, h: 96, grootte: 30, actie: () => Spel.start() }] : [])]);
    intro.m.position.copy(voorJe(1.1, -.1)); kijkNaar(intro.m); intro.m.visible = true;
  },
  stop() { this.actief = false; Spel.stop(); stilte(); intro.m.visible = false; for (const f of figuren) f.g.visible = false; lampje.material.opacity = 0; },
};

// ═════════════════════════════════════════════════════════════════════
//  het polsmenu, de hints, en de verbinding met de motor
// ═════════════════════════════════════════════════════════════════════
const MODI = { katheder: K, archief: A, gehoor: G };
const UITLEG = { katheder: "neem het woord", archief: "dwaal door wat er gezegd is", gehoor: "wie zegt het?" };
const NAMEN = { katheder: "SPREKEN", archief: "DWALEN", gehoor: "LUISTEREN" };
function bouwMenu() {
  if (!modus) return;
  const m = MODI[modus], k = [];
  k.push(...rij(["katheder", "archief", "gehoor"].map(x => ({ tekst: NAMEN[x], gekozen: modus === x, actie: () => start(x) })), 140, 92));
  if (m.menuRij) k.push(...rij(m.menuRij(), 256, 92));
  const r2 = m.menuRij2?.(); if (r2) k.push(...rij(r2, 372, 92));
  k.push(...rij([{ tekst: "⟲ OPNIEUW", actie: () => start(modus) }, { tekst: "◼ NAAR DE LOBBY", actie: () => stoppen() }], 488, 92));
  const mic = stem.staat === "aan" ? (navigator.onLine ? "microfoon aan · SPREEK-knop of A/X ingedrukt" : "microfoon aan, maar offline")
    : stem.staat === "geweigerd" ? "microfoon geweigerd · zet hem aan in de browser" : "microfoon uit";
  k.push(...rij([{ tekst: mic, grootte: 24, dim: true, geen: stem.staat === "aan", italic: false, ...(stem.staat !== "aan" ? { actie: async () => { await micAan(); bouwMenu(); K.lees?.(); } , tekst: "🎙 MICROFOON AANZETTEN" } : {}) }], 610, 80));
  menu.zet([{ tekst: "ECHOKAMER", grootte: 30, spatie: 12, na: 0 }, { tekst: UITLEG[modus], grootte: 26, kleur: "#8d867a", serif: true, stijl: "italic" }], k);
}
invoer.menu = () => { bouwMenu(); toonMenu(); };
invoer.kies = (ray, c) => MODI[modus]?.klik?.(ray, c);
invoer.stok = pos => { audio(); klank(pos, "tik"); puls(pos, modus === "gehoor" ? 1.6 : 1.2); };
invoer.spreek = aan => aan ? startSpreken(false) : (opname && !opname.knop && stopSpreken());
invoer.tik = (nu, dt) => { MODI[modus]?.tik?.(nu, dt); lampTik(); };
invoer.terug = () => stoppen();
const HINTS = {
  katheder: { left: ["X vast · spreek", "Y · menu", "knijp · tik met je stok"], right: ["trigger · kies op de lessenaar", "A vast · spreek", "of raak SPREEK aan"] },
  archief: { left: ["stick · lopen", "Y · menu (ordening)", "X vast · spreek"], right: ["trigger · luister naar een ster", "stick · draai · op en neer", "B · menu"] },
  spel: { left: ["zwaai opzij · links of rechts", "of stick opzij"], right: ["zwaai opzij · links of rechts", "of trigger links/rechts"] },
  gehoor: { left: ["stick · lopen", "Y · menu", "knijp · tik met je stok"], right: ["trigger · wijs de stem aan", "stick ↕ · omhoog en omlaag", "B · menu"] },
};

// ═════════════════════════════════════════════════════════════════════
//  starten, stoppen, lobby
// ═════════════════════════════════════════════════════════════════════
async function start(m) {
  audio();
  if (modus) MODI[modus].stop?.();
  modus = m; ++bezig; opname = null;
  kaart.material.opacity = 0; groot.material.opacity = 0; verbergMenu(); verbergNamen();
  if (ster) { scene.remove(ster); ster = null; }
  invoer.lopen = m !== "katheder"; invoer.vliegen = m !== "katheder"; invoer.minY = m === "gehoor" ? 0 : -4; invoer.stralen = m !== "gehoor";
  naamStijl.schaal = m === "archief" ? .55 : 1; naamStijl.serif = m === "archief";
  Object.assign(hintTekst, HINTS[m]); toonHints(22);
  await MODI[m].begin();
}
async function betreden(m) {
  if (!pakket) return;
  $("lobby").hidden = true;
  await bril(stoppen);
  start(m);
}
function stoppen() {
  if (modus) MODI[modus].stop?.();
  modus = null; ++bezig; $("lobby").hidden = false;
  uitBril(); toonMic();
}
for (const b of document.querySelectorAll("[data-modus]")) b.addEventListener("click", () => betreden(b.dataset.modus));
function toonMic() {
  const b = $("mic"), s = stem.staat;
  b.classList.toggle("aan", s === "aan");
  b.textContent = s === "aan" ? "🎙 microfoon staat aan" : s === "vraagt" ? "🎙 even toestemming geven…" : s === "geweigerd" ? "🎙 microfoon geweigerd · probeer opnieuw" : "🎙 microfoon aanzetten";
  $("micuitleg").textContent = s === "aan" ? (navigator.onLine ? "Druk achter de katheder op SPREEK, of houd A/X ingedrukt, en roep iets." : "Je bent offline: je eigen stem werkt pas weer met internet.")
    : s === "geweigerd" ? "De browser gaf geen toegang. Op de Quest: Instellingen → Privacy → Microfoon, of het slotje naast het adres."
    : "Optioneel: met je eigen stem roep je iets de Kamer in (online). Zonder microfoon werkt alles ook.";
}
$("mic").addEventListener("click", async () => { stem.staat = "vraagt"; toonMic(); await micAan(); toonMic(); });
toonMic();
micAlsToegestaan().then(toonMic);

// pakket laden, en alles offline beschikbaar maken via de service worker
async function laden() {
  try { pakket = await (await fetch("/kamer/vr/pakket.json")).json(); }
  catch { $("stand").textContent = "Het pakket kon niet laden. Ben je online geweest op deze bril?"; return; }
  bouwArchief(); verdeelZetels(); bouwFiguren();
  const n = Object.keys(pakket.stemmen).length;
  const nz = Object.values(pakket.stemmen).filter(s => s.soort).length;
  $("stand").innerHTML = `<b>${n.toLocaleString("nl-NL")}</b> stemmen`;
  if (location.hash.startsWith("#beeld=")) return beeld(location.hash.slice(7));
  if (!("serviceWorker" in navigator)) return;
  const reg = await navigator.serviceWorker.register("/kamer/vr/sw.js", { scope: "/kamer/vr/" }).catch(() => null);
  if (!reg) return;
  await navigator.serviceWorker.ready;
  navigator.serviceWorker.addEventListener("message", e => {
    const d = e.data; if (d?.soort !== "voortgang") return;
    $("stand").innerHTML = `<b>${n.toLocaleString("nl-NL")}</b> stemmen` + (d.klaar >= d.totaal ? " · ook offline" : ` · offline ${Math.floor(d.klaar / d.totaal * 100)}%`);
  });
  (navigator.serviceWorker.controller || reg.active)?.postMessage({ soort: "bewaar", ids: [...Object.keys(pakket.stemmen), ...Object.values(pakket.stemmen).filter(s => s.zin).map(s => "z" + s.zin.id)] });
}
// #beeld=katheder|archief|gehoor: zonder lobby een plaatje van die ruimte, voor de tegels op de landingspagina
async function beeld(m) {
  $("lobby").hidden = true; start(m); await wacht(900); verbergMenu(); hintTekst.left = []; hintTekst.right = []; toonHints(0);
  U.uBasis.value = .16; kern.kijkOmlaag(-.08);
  if (m === "katheder") {
    const S = bereidSpeech(SPEECHES[0]), r = S.regels.find(r => r.zaal && r.delen[0].t.startsWith("Over"));
    lessenaar.m.visible = false; knop.visible = false; lamp.visible = false;
    toonInZaal(r); zweef.material.opacity = .95; kijkNaar(zweef); puls(r.plek.pos, 2.4);
  }
  if (m === "archief") { A.ordening("zinnen"); await wacht(5000); bord.m.visible = false; kern.rig.position.add(V(0, 3.2, 6)); kern.kijkOmlaag(-.32); }
  if (m === "gehoor") {
    intro.m.visible = false; U.uBasis.value = .07;
    const f = schud(figuren.filter(x => x.z.pos.z < -7.5 && Math.abs(x.z.pos.x) < 4)).concat(schud(figuren.filter(x => !(x.z.pos.z < -7.5 && Math.abs(x.z.pos.x) < 4)))); f.slice(1, 8).forEach(x => { x.uit = true; x.val = .99; x.g.rotation.x = -1.4; x.m.material.color.set(0xff5b4a); x.m.material.opacity = .6; });
    f[0].m.material.color.set(0xffd25a); f[0].m.material.opacity = 1; lampje.position.copy(f[0].z.pos).add(V(0, .55, 0)); kijkNaar(lampje); lampje.material.opacity = .95;
    for (const x of f.slice(9, 40)) x.m.material.opacity = .3;
  }
}
laden();
window.ek = { pakket: () => pakket, start, betreden, K, A, G, Spel, puls, zetels, figuren, bereidSpeech, SPEECHES, actief, stem, startSpreken, stopSpreken, menu, kern };   // voor de console

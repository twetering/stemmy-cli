// ECHOKAMER VR — de Tweede Kamer, met je oren eerst.
//
// Drie modi in één zaal van lijnen die alleen oplichten waar geluid ze raakt (echolocatie):
//   katheder  je staat achter het spreekgestoelte; druk op de spreekknop, de Kamer antwoordt vanaf 150 zetels
//   archief   alle uitspraken als sterren; drie ordeningen: onderwerp, gevoel (hoe iets gezegd is), tijd
//   gehoor    donker; de hele Kamer praat door elkaar en je zoekt één stem met je hoofd
//
// De motor (geluid, panelen, bediening, eigen stem) staat in kern.js; die deelt het met De Tafel.
import {
  THREE, $, klok, wacht, kies, schud, datum, kaal, V, scene, camera, rig, renderer, U, puls, lijnMateriaal, lijnen,
  poly, cirkel, doos, stippenMateriaal, tekstVlak, schrijf, kijkNaar, actief, audio, laad, zetPanner, speel, stilte,
  klank, Paneel, rij, menu, toonMenu, verbergMenu, hintTekst, toonHints, naam, naamStijl, verbergNamen, groot, zegGroot,
  kaart, toonKaart, knoppen3d, invoer, tril, plaats, kijkOmlaag, bril, uitBril, stem, micAan, micAlsToegestaan,
  kanSpreken, begSpreken, eindSpreken, micNiveau, voorJe, hoofd, controllers,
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
      zetels.push({ pos: V(x, y + 1.15, z), soort: "lid" });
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
const plekGroot = () => modus === "katheder" ? V(0, 4.2, -8.5) : null;
async function startSpreken(knopModus) {
  audio();
  if (opname) { if (knopModus) stopSpreken(); return; }
  if (!modus || !MODI[modus].gesproken) return;
  if (!kanSpreken()) {
    if (!navigator.onLine) { zegGroot("offline", "je eigen stem werkt alleen online", plekGroot()); return; }
    zegGroot("…", "microfoon aanzetten…", plekGroot());
    if (!(await micAan())) { zegGroot("microfoon uit", "zet hem aan in het beginscherm (B/Y → naar de lobby)", plekGroot()); return; }
    if (modus === "katheder") K.lees();
  }
  stilte("koor"); ++bezig; opname = { knop: knopModus };
  zegGroot("…", knopModus ? "spreek · zwijg of druk nog eens om te roepen" : "spreek · laat los om te roepen", plekGroot());
  const ok = await begSpreken({ opDeel: t => zegGroot(t, "", plekGroot()), autoStop: knopModus ? () => stopSpreken() : null });
  if (!ok && opname) { opname = null; zegGroot("…", "verstaan lukt nu even niet", plekGroot()); }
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
    const zin = this.stand === "zinnen" && zinSoorten().length;
    const v = zin ? schud(zinSoorten()).slice(0, 4).map(z => ({ tekst: z.naam, actie: () => this.zinnen(z.id) }))
      : schud(pakket.voorbeelden).slice(0, 4).map(x => ({ tekst: x.woord, actie: () => this.koor(x.woord, x.stemmen, `${x.totaal.toLocaleString("nl-NL")}× letterlijk gezegd`) }));
    const kop = zin ? (kanSpreken() ? "druk op SPREEK en zeg een zin · of kies:" : "kies welke zinnen de zaal terugzegt:")
      : (kanSpreken() ? "druk op SPREEK en roep iets · of kies:" : "kies wat je de zaal in roept:");
    lessenaar.zet([{ tekst: kop, grootte: 30, kleur: "#8d867a", spatie: 1 }],
      [...v.map((x, i) => ({ ...x, italic: true, grootte: zin ? 40 : 46, x: 40 + (i % 2) * 482, y: 100 + Math.floor(i / 2) * 150, w: 462, h: 130 })),
        { tekst: "↻  andere", x: 40, y: 410, w: 300, h: 90, grootte: 30, dim: true, actie: () => this.lees() },
        ...(zinSoorten().length ? [{ tekst: zin ? "losse woorden ›" : "hele zinnen ›", x: 624, y: 410, w: 360, h: 90, grootte: 30, actie: () => this.wissel() }] : [])]);
    if (lessenaar.m.material) lessenaar.m.material.opacity = 1;
  },
  wissel(stand) { this.stand = stand || (this.stand === "zinnen" ? "woorden" : "zinnen"); this.lees(); bouwMenu(); },
  menuRij: () => [
    { tekst: "WOORDEN", gekozen: K.stand === "woorden", actie: () => K.wissel("woorden") },
    ...(zinSoorten().length ? [{ tekst: "ZINNEN", gekozen: K.stand === "zinnen", actie: () => K.wissel("zinnen") }] : []),
    { tekst: "↻ ANDERE", actie: () => K.lees() }],
  // hele zinnen van één soort, vanaf de zetels: korte zinnen als canon, lange na elkaar; de laatste slijt weg
  async zinnen(sid, tekst = null) {
    audio(); stilte("koor"); const mijn = ++bezig, P = V(0, 4.2, -8.5);
    const naamS = soortNaam(sid), dicht = ["dank", "nietwaar", "uitroep"].includes(sid);
    const woorden = tekst ? normT(tekst).split(" ").filter(w => w.length > 3 && !STOPZIN.has(w)) : [];
    const ids = schud(Object.keys(stemmen()).filter(id => stemmen()[id].soort === sid))
      .map(id => [woorden.filter(w => normT(stemmen()[id].tekst).includes(w)).length, id]).sort((a, b) => b[0] - a[0])
      .slice(0, dicht ? 9 : 6).map(([, id]) => id);
    if (!ids.length) { zegGroot(naamS, "de Kamer bleef stil", P); return; }
    zegGroot(naamS, `${ids.length} zinnen uit de Kamer`, P);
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
        if (!dicht) zegGroot(naamS, `“${s.tekst}”`, P);
      }, over * 1000);
      laatste = { buf, eind: volgende + buf.duration };
      volgende += dicht ? .5 + n * .05 : Math.max(.7, buf.duration - .25); n++;
    }
    if (!laatste) { zegGroot(naamS, "de Kamer bleef stil", P); return; }
    await wacht((laatste.eind - kern.ac.currentTime) * 1000 + 350);
    await slijt(laatste.buf, mijn, groot);
  },
  // een koor van Kamerleden vanaf hun zetels; daarna slijt de laatste stem weg in de zaal
  async koor(woord, ids, onder, items = null) {
    audio(); stilte("koor"); const mijn = ++bezig;
    zegGroot(woord, onder, V(0, 4.2, -8.5));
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
    if (!laatste) { zegGroot(woord, "de Kamer bleef stil", V(0, 4.2, -8.5)); return; }
    await wacht((laatste.eind - kern.ac.currentTime) * 1000 + 350);
    await slijt(laatste.buf, mijn, groot);
  },
  async ketting(r) {
    audio(); stilte("koor"); const mijn = ++bezig;
    zegGroot(r.woord, "nooit letterlijk gezegd · dan maar woord voor woord", V(0, 4.2, -8.5));
    let laatste = null;
    for (const stuk of r.ketting) {
      let buf = null, s = null;
      for (const kand of stuk.stemmen.slice(0, 2)) { try { buf = await laad(kand.id); s = kand; break; } catch {} }
      if (mijn !== bezig) return;
      if (!buf) continue;
      const z = zetelVan(s); speel(buf, z.pos, { soort: "koor" }); puls(z.pos, 1.3); naam(z.pos, `${stuk.woord} — ${kaal(s.spreker)}`);
      laatste = buf; await wacht(buf.duration * 1000 + 60);
    }
    if (laatste) { await wacht(400); await slijt(laatste, mijn, groot); }
  },
  async gesproken(tekst, eigen) {
    const P = V(0, 4.2, -8.5);
    if (eigen) { speel(eigen, KATHEDER.clone().add(V(0, .1, -.4)), { gain: .7, nat: 1.3, soort: "koor" }); puls(KATHEDER, 2); }
    if (!tekst) { zegGroot("…", "de zaal verstond je niet", P); return; }
    const sid = this.stand === "zinnen" && soortVan(tekst);
    if (sid) return this.zinnen(sid, tekst);           // 'waarom…?' → de Kamer antwoordt met haar waarom-zinnen
    zegGroot(tekst, "de Kamer zoekt…", P);
    const r = await fetch(`/kamer/zoek?gesproken=1&ui=vr&w=${encodeURIComponent(tekst)}`).then(r => r.json()).catch(() => ({ fout: "offline" }));
    if (r.fout) { zegGroot(tekst, r.schors ? "de vergadering is geschorst" : r.fout, P); if (r.schors) voorzitter("schors", 1, ++bezig); return; }
    if (r.stilte) { zegGroot("…", "de zaal verstond je niet", P); return; }
    if (r.modus === "ketting") return this.ketting(r);
    this.koor(r.woord, null, `${(r.totaal || 0).toLocaleString("nl-NL")}× ${r.woord.includes(" ") ? "letterlijk " : ""}gezegd`, r.stemmen);
  },
  stop() { stilte(); lessenaar.m.visible = false; knop.visible = false; lamp.visible = false; },
};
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
const isWoord = id => { const s = stemmen()[id]; return !s.soort && !s.vlag; };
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
  puntIds = Object.keys(stemmen());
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
      ...(paren.length ? [{ tekst: "▶  LINKS OF RECHTS?  · speel", vol: true, grootte: 28, x: 40, y: 470, w: 944, h: 72, actie: () => Spel.start() }] : [])]);
}

const A = {
  laag: "onderwerp", meer: false, alleenSterren: false, laatst: new Map(), tik0: 0, baken0: 0, zcentra: [],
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
    bord.m.visible = modus === "archief" && this.laag === "partijen" && !this.alleenSterren && !Spel.aan;
  },
  menuRij: () => [
    ...BASIS_LAGEN.map(l => ({ tekst: l.toUpperCase(), gekozen: A.laag === l, actie: () => A.ordening(l) })),
    { tekst: A.meer ? "MEER ▴" : "MEER ▾", gekozen: !A.meer && MEER_LAGEN.includes(A.laag), dim: !A.meer, actie: () => { A.meer = !A.meer; bouwMenu(); } },
  ],
  menuRij2: () => A.meer ? [
    ...MEER_LAGEN.map(l => ({ tekst: l.toUpperCase(), gekozen: A.laag === l, actie: () => A.ordening(l) })),
    { tekst: A.alleenSterren ? "✦ WOORDEN TONEN" : "✦ ALLEEN STERREN", actie: () => { A.alleenSterren = !A.alleenSterren; A.etiketten(); if (A.alleenSterren) { verbergNamen(); kaart.material.opacity = 0; } bouwMenu(); } },
  ] : null,
  tik(nu, dt) {
    Spel.tik(nu);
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
    if (!kern.ac || overgang || Spel.aan) return;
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
    if (Spel.aan) { Spel.kies(Math.sign(ray.ray.direction.dot(Spel.rechts)) || 1); return true; }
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
  stop() { stilte(); Spel.stop(); bord.m.visible = false; if (ster) { scene.remove(ster); ster = null; } punten.visible = false; vloer.visible = false; for (const ls of Object.values(labels)) for (const l of ls) l.m.visible = false; },
};

// ═════════════════════════════════════════════════════════════════════
//  LINKS OF RECHTS? — in de ordening 'partijen'. Een woord komt recht op je af, uit een mond die je
//  niet ziet; sla het met je controller naar links of rechts (of trigger, stick, ←/→). Dan vliegt de
//  stem naar zijn echte plek in het hoefijzer en zegt het daar nog eens. Twaalf woorden, en wat
//  je inschatting over je zegt.
// ═════════════════════════════════════════════════════════════════════
const blok = tekstVlak(1.2, .34, 1024); blok.visible = false; blok.material.opacity = 1; scene.add(blok);
const Spel = {
  aan: false, rondes: [], i: 0, uitslag: [], stand: null, rechts: V(1, 0, 0), lijn: null,
  start() {
    const paren = pakket.vlag?.paren || [];
    const verwacht = id => { const w = stemmen()[id].woord, p = paren.find(x => x.includes(w)); return p ? (p[0] === w ? -1 : 1) : 0; };
    const pool = puntIds.filter(id => stemmen()[id].vlag && Math.abs(lrVan(id) ?? 0) >= .25);
    const verrassend = schud(pool.filter(id => Math.sign(lrVan(id)) !== verwacht(id))), gewoon = schud(pool.filter(id => Math.sign(lrVan(id)) === verwacht(id)));
    const v = verrassend.slice(0, 6);
    this.rondes = schud([...v, ...gewoon.slice(0, 12 - v.length)]);
    if (!this.rondes.length) return;
    audio(); stilte("koor"); ++bezig; verbergMenu(); kaart.material.opacity = 0;
    this.aan = true; this.i = 0; this.uitslag = [];
    invoer.lopen = false; invoer.draaien = false; Object.assign(hintTekst, HINTS.spel); toonHints(12);
    A.plekVoor("partijen"); A.etiketten();
    zegGroot("links of rechts?", "een woord komt op je af · sla het naar links of rechts", voorJe(7, 2.2));
    const mijn = bezig; setTimeout(() => { if (this.aan && mijn === bezig) this.ronde(); }, 3200);
  },
  async ronde() {
    if (!this.aan) return;
    if (this.i >= this.rondes.length) return this.einde();
    const id = this.rondes[this.i], s = stemmen()[id], mijn = bezig;
    groot.material.opacity = 0;
    schrijf(blok, [{ tekst: s.woord, grootte: s.woord.length > 16 ? 74 : 96, serif: true, stijl: "italic", kleur: "#efe8dc" }]);
    const h = hoofd(); camera.getWorldQuaternion(_q); const vooruit = V(0, 0, -1).applyQuaternion(_q); vooruit.y = 0; vooruit.normalize();
    this.rechts = V(-vooruit.z, 0, vooruit.x);
    this.van = h.clone().addScaledVector(vooruit, 14).setY(h.y + .3); this.naar = h.clone().addScaledVector(vooruit, .95).setY(h.y - .12);
    this.id = id; this.t0 = klok(); this.duur = 2.4; this.stand = "komt"; this.stem = null;
    blok.position.copy(this.van); blok.material.opacity = 1; blok.visible = true;
    for (const c of controllers) c.userData.vorigP = null;
    const buf = await laad(id).catch(() => null);
    if (mijn !== bezig || !this.aan) return;
    if (!buf) { this.i++; return this.ronde(); }
    const vanaf = Math.max(0, s.w0 - 1.1);
    this.stem = speel(buf, blok.position, { soort: "spel", vanaf, duur: Math.min(buf.duration - vanaf, s.w1 - vanaf + .6), gain: 1.4, ref: 2, nat: .25 });
  },
  tik(nu) {
    if (!this.aan) return;
    if (this.stand === "komt") {
      const f = Math.min(1, (nu - this.t0) / this.duur), e = 1 - Math.pow(1 - f, 3);
      blok.position.lerpVectors(this.van, this.naar, e); kijkNaar(blok);
      if (this.stem) zetPanner(this.stem.p, blok.position);        // recht voor je: je oren verraden niets
      if (f >= 1) this.stand = "wacht";
    }
    if (this.stand === "komt" || this.stand === "wacht") {
      if (this.stand === "wacht") blok.position.y = this.naar.y + Math.sin(nu * 2.2) * .03;
      if (nu - this.t0 > .8) this.zwaai(nu);
    }
    if (this.stand === "vliegt") {
      const f = Math.min(1, (nu - this.t1) / .45);
      blok.position.lerpVectors(this.weg0, this.weg1, f); blok.material.opacity = 1 - f;
      if (f >= 1) { blok.visible = false; this.stand = "toon"; this.toon(); }
    }
  },
  // een zwaai: de controller beweegt snel opzij, dicht bij je lijf; of de stick ver naar links of rechts
  zwaai(nu) {
    for (const c of controllers) {
      if (!c.userData.bron) continue;
      const p = c.getWorldPosition(V()), vorig = c.userData.vorigP, dt = nu - (c.userData.vorigT || nu);
      c.userData.vorigP = p; c.userData.vorigT = nu;
      const ax = c.userData.bron.gamepad?.axes;
      if (ax && ax.length >= 4 && Math.abs(ax[2]) > .85) return this.kies(Math.sign(ax[2]), c);
      if (!vorig || dt <= 0 || dt > .1) continue;
      const zij = p.clone().sub(vorig).divideScalar(dt).dot(this.rechts);
      if (Math.abs(zij) > 1.7 && p.distanceTo(hoofd()) < 1.3) return this.kies(Math.sign(zij), c);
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
    const id = this.id, s = stemmen()[id], lr = lrVan(id), goed = Math.sign(lr) === this.kant, pos = puntPos[puntIds.indexOf(id)], mijn = bezig;
    this.uitslag.push({ id, kant: this.kant, lr, goed });
    klank(pos, goed ? "ding" : "fout"); puls(pos, 2.8); puls(pos, 1.2, .4);
    this.lijn = lijnen([...hoofd().add(V(0, -.35, 0)).toArray(), ...pos.toArray()], lijnMateriaal(goed ? 0x7fe3c4 : 0xff6b5b, .7)); scene.add(this.lijn);
    naam(pos, `${kaal(s.spreker)} · ${partijVan(s)}`, 3.6);
    const n = this.uitslag.filter(u => u.goed).length;
    zegGroot(`${n} / ${this.uitslag.length}`, `“${s.woord}” — ${partijVan(s)}, ${lr < 0 ? "links" : "rechts"}${goed ? "" : " · mis"}`, voorJe(7, 2.4));
    const buf = await laad(id).catch(() => null);
    if (buf && this.aan && mijn === bezig) {
      const vanaf = Math.max(0, s.w0 - 1.1);
      speel(buf, pos, { soort: "spel", vanaf, duur: Math.min(buf.duration - vanaf, s.w1 - vanaf + .8), gain: 1.7, ref: 3, rolloff: .6, nat: .35 });
    }
    await wacht(3300);
    if (this.lijn) { scene.remove(this.lijn); this.lijn = null; }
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
    zegGroot(`${n} van ${u.length}`, bias, voorJe(7, 2.2));
    toonKaart([{ tekst: "LINKS OF RECHTS?", grootte: 30, spatie: 6, na: 10 },
      { tekst: "Een woord is een vlag, maar niet iedereen zwaait met die van zijn eigen kant.", grootte: 34, serif: true, max: 4, na: 14 },
      ...mis.slice(0, 3).map(x => ({ tekst: `“${stemmen()[x.id].woord}” — ${kaal(stemmen()[x.id].spreker)} (${partijVan(stemmen()[x.id])})`, grootte: 25, kleur: "#8d867a", max: 1 }))], null, 16);
    A.etiketten();
  },
  stop() {
    if (!this.aan && !blok.visible) return;
    this.aan = false; this.stand = null; blok.visible = false; stilte("spel");
    if (this.lijn) { scene.remove(this.lijn); this.lijn = null; }
    invoer.lopen = true; invoer.draaien = true; Object.assign(hintTekst, HINTS.archief);
  },
};
addEventListener("keydown", e => {
  if (!Spel.aan || e.repeat) return;
  if (e.key === "ArrowLeft") Spel.kies(-1);
  if (e.key === "ArrowRight") Spel.kies(1);
});

// ═════════════════════════════════════════════════════════════════════
//  III · GEHOOR — donker, iedereen praat, jij zoekt één stem met je hoofd
// ═════════════════════════════════════════════════════════════════════
const intro = new Paneel(.84, .5, 1024);
const G = {
  doel: null, gevonden: 0, t0: 0, ronde: 0, babbel0: 0, herhaal: 0, actief: false, pool: [], missers: 0,
  begin() {
    plaats(V(0, 0, -5.2), C);
    zaal.visible = true; U.uBasis.value = .03; this.actief = false;
    this.pool = Object.keys(stemmen()).filter(isWoord);
    intro.zet([{ tekst: "GEHOOR", grootte: 36, spatie: 12, na: 10 },
      { tekst: "De hele Kamer praat door elkaar. Eén stem zegt steeds hetzelfde.", grootte: 30, kleur: "#c9c2b6", serif: true, na: 2 },
      { tekst: "Doe je ogen dicht. Draai je hoofd tot je hem verstaat: wie je aankijkt, hoor je.", grootte: 30, kleur: "#c9c2b6", serif: true, na: 2 },
      { tekst: "Wijs hem aan met de trigger. Knijp om met je stok te tikken: dan zie je de zaal even.", grootte: 30, kleur: "#c9c2b6", serif: true }],
      [{ tekst: "BEGIN", x: 312, y: 470, w: 400, h: 96, grootte: 34, vol: true, actie: () => this.nieuweRonde() }]);
    intro.kopY = 70;
    intro.m.position.copy(voorJe(1.1, -.1)); kijkNaar(intro.m); intro.m.visible = true; intro.m.scale.setScalar(renderer.xr.isPresenting ? .8 : 1);
  },
  menuRij: () => [{ tekst: "NIEUWE STEM", vol: true, actie: () => { verbergMenu(); G.nieuweRonde(); } }, { tekst: "TOON DE ZAAL", actie: () => { verbergMenu(); for (const z of schud(zetels).slice(0, 12)) puls(z.pos, 1.2, Math.random() * .6); } }],
  nieuweRonde() {
    audio(); stilte(); intro.m.visible = false; kaart.material.opacity = 0; groot.material.opacity = 0;
    const mijn = ++bezig; this.ronde = mijn; this.missers = 0;
    const v = kies(pakket.voorbeelden.filter(v => v.stemmen.length >= 2));
    this.doel = { woord: v.woord, id: kies(v.stemmen), zetel: kies(zetels.filter(z => z.soort === "lid")) };
    this.uitzonderen = new Set(v.stemmen);
    this.actief = true; this.t0 = klok(); this.herhaal = klok() + 3;
    U.uBasis.value = 0;
    zegGroot(`“${v.woord}”`, "zoek wie dit zegt");
    setTimeout(() => { if (this.ronde === mijn) groot.material.opacity = 0; }, 4200);
  },
  tik(nu) {
    if (!this.actief || !kern.ac) return;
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
    if (!this.actief) return false;
    const d = this.doel.zetel.pos.clone().sub(ray.ray.origin).normalize();
    const hoek = THREE.MathUtils.radToDeg(Math.acos(Math.min(1, d.dot(ray.ray.direction))));
    if (hoek > 11) {
      this.missers++; kern.tril(c, .8, 90);
      klank(ray.ray.origin.clone().addScaledVector(ray.ray.direction, 4), "mis");
      if (this.missers === 3) zegGroot(`“${this.doel.woord}”`, "luister: wie je recht aankijkt, klinkt helder");
      return true;
    }
    kern.tril(c, 1, 160); this.vind(); return true;
  },
  async vind() {
    this.actief = false; this.gevonden++;
    const sec = Math.round(klok() - this.t0), mijn = ++bezig;
    for (const v of actief) if (v.soort === "babbel") v.g.gain.setTargetAtTime(0, kern.ac.currentTime, .25);
    U.uBasis.value = .03; klank(this.doel.zetel.pos, "ding");
    puls(this.doel.zetel.pos, 3.5); puls(this.doel.zetel.pos, 1.5, .5);
    const p = hoofd(), richting = this.doel.zetel.pos.clone().sub(p).normalize();
    kaartVan(this.doel.id, `gevonden in ${sec} s · ${this.gevonden} gevonden`, p.clone().addScaledVector(richting, 1.6), 9);
    const v = pakket.voorbeelden.find(x => x.woord === this.doel.woord);
    await wacht(1200);
    if (mijn !== bezig) return;
    stilte("babbel");
    await K.koor(this.doel.woord, v.stemmen, "", null);
    if (bezig !== mijn + 1) return;
    intro.zet([{ tekst: `GEVONDEN · ${sec} s`, grootte: 36, spatie: 8, na: 10 },
      { tekst: `${kaal(stemmen()[this.doel.id]?.spreker)}: “${this.doel.woord}”`, grootte: 32, serif: true, kleur: "#c9c2b6" }],
      [{ tekst: "VOLGENDE STEM", x: 262, y: 300, w: 500, h: 96, grootte: 32, vol: true, actie: () => this.nieuweRonde() }]);
    intro.m.position.copy(voorJe(1.1, -.1)); kijkNaar(intro.m); intro.m.visible = true;
  },
  stop() { this.actief = false; stilte(); intro.m.visible = false; },
};

// ═════════════════════════════════════════════════════════════════════
//  het polsmenu, de hints, en de verbinding met de motor
// ═════════════════════════════════════════════════════════════════════
const MODI = { katheder: K, archief: A, gehoor: G };
const UITLEG = { katheder: "roep vanaf de katheder", archief: "loop door de uitspraken", gehoor: "zoek één stem in het rumoer" };
function bouwMenu() {
  if (!modus) return;
  const m = MODI[modus], k = [];
  k.push(...rij(["katheder", "archief", "gehoor"].map(x => ({ tekst: x.toUpperCase(), gekozen: modus === x, actie: () => start(x) })), 140, 92));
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
  gehoor: { left: ["stick · lopen", "Y · menu", "knijp · tik met je stok"], right: ["trigger · wijs de stem aan", "knijp · tik met je stok", "B · menu"] },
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
  invoer.lopen = m !== "katheder"; invoer.vliegen = m === "archief"; invoer.stralen = m !== "gehoor";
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
  bouwArchief();
  const n = Object.keys(pakket.stemmen).length;
  const nz = Object.values(pakket.stemmen).filter(s => s.soort).length;
  $("stand").innerHTML = `<b>${n.toLocaleString("nl-NL")}</b> stemmen · <b>${nz}</b> hele zinnen · ${pakket.ruimte?.clusters?.length || 0} thema's`;
  if (!("serviceWorker" in navigator)) return;
  const reg = await navigator.serviceWorker.register("/kamer/vr/sw.js", { scope: "/kamer/vr/" }).catch(() => null);
  if (!reg) return;
  await navigator.serviceWorker.ready;
  navigator.serviceWorker.addEventListener("message", e => {
    const d = e.data; if (d?.soort !== "voortgang") return;
    $("stand").innerHTML = `<b>${n.toLocaleString("nl-NL")}</b> stemmen · offline: <b>${d.klaar.toLocaleString("nl-NL")}</b> / ${d.totaal.toLocaleString("nl-NL")}` + (d.klaar >= d.totaal ? " · klaar, werkt nu ook zonder internet" : "");
  });
  (navigator.serviceWorker.controller || reg.active)?.postMessage({ soort: "bewaar", ids: Object.keys(pakket.stemmen) });
}
laden();
window.ek = { pakket: () => pakket, start, betreden, K, A, G, Spel, puls, zetels, stem, startSpreken, stopSpreken, menu, kern };   // voor de console

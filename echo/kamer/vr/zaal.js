// De zaal: het hoefijzer van zetels, kabinet, voorzitter, katheder met knop en lamp, en de 150 figuren op hun plek.
import {
  THREE, wacht, schud, datum, kaal, V, scene, camera, U, puls, lijnMateriaal, lijnen, poly, cirkel, doos, tekstVlak,
  schrijf, actief, zetPanner, toonKaart, kanSpreken, micNiveau, controllers,
} from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";
import { staat, stemmen, partijVan, _q } from "/kamer/vr/staat.js";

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
function lampTik() {
  const live = !!staat.opname || kern.luistert();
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
    if (mijn !== staat.bezig) return;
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
  if (tekst && mijn === staat.bezig) tekst.material.opacity = 0;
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
const LINKS = new THREE.Color("#e2775f"), RECHTS = new THREE.Color("#6f9ee8"), MIDDEN_K = new THREE.Color("#c9c2b6");
const lrVan = id => staat.pakket.lr?.[partijVan(stemmen()[id])];
const lrKleur = lr => lr == null ? new THREE.Color(.5, .48, .45) : MIDDEN_K.clone().lerp(lr < 0 ? LINKS : RECHTS, Math.min(1, Math.abs(lr) / .6));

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
  for (const s of Object.values(stemmen())) { const p = partijVan(s); if (p && staat.pakket.lr?.[p] != null) (tel[p] ||= new Set()).add(kaal(s.spreker)); }
  const partijen = Object.keys(tel).sort((a, b) => staat.pakket.lr[a] - staat.pakket.lr[b]), totaal = partijen.reduce((a, p) => a + tel[p].size, 0);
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

export {
  KNOP, knop, MIDDEN, C, zaal, lamp, VOORZITTER, KATHEDER, zetelVan, slijt, zetels, fnv, lrKleur, MIDDEN_K, kaartVan,
  lrVan, partijZetels, figurenReset, partijPlek, figuren, RUST, figuurOp, wijsStraal, lampje, GEEST_VORM, lampTik,
  verdeelZetels, bouwFiguren,
};

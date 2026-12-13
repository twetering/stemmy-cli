// ECHOKAMER VR — de Tweede Kamer, met je oren eerst.
//
// Drie modi in één zaal van lijnen die alleen oplichten waar geluid ze raakt (echolocatie):
//   katheder  je staat achter het spreekgestoelte; de Kamer antwoordt vanaf 150 zetels om je heen
//   archief   een ruimte van uitspraken (embedding → 3D), je loopt van thema naar thema
//   gehoor    donker; de hele Kamer praat door elkaar en je zoekt één stem met je hoofd
//
// Geluid: Web Audio met HRTF-panners (binauraal), de luisteraar volgt je hoofd elke frame.
// Alles wat geen eigen stem nodig heeft, werkt offline (service worker + pakket.json).
import * as THREE from "/kamer/vr/lib/three.module.js";

const $ = id => document.getElementById(id);
const klok = () => performance.now() / 1000;
const wacht = ms => new Promise(r => setTimeout(r, ms));
const kies = a => a[Math.floor(Math.random() * a.length)];
const schud = a => [...a].sort(() => Math.random() - .5);
const datum = iso => new Date(iso).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" });
const kaal = naam => (naam || "onbekende spreker").replace(/\s*\(.*$/, "");

let pakket = null, ac = null, modus = null, bezig = 0;    // bezig: rondenummer; een nieuwe actie laat oude lussen afhaken
const stemmen = () => pakket.stemmen;

// ═════════════════════════════════════════════════════════════════════
//  scène
// ═════════════════════════════════════════════════════════════════════
const canvas = $("zaal");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType("local-floor");
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050506);
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, .05, 300);
camera.position.set(0, 1.6, 0);
const rig = new THREE.Group(); rig.add(camera); scene.add(rig);
addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ── echolocatie: elke klank zendt een golf uit die de lijnen even laat oplichten ──
const N_PULS = 24;
const U = {
  uTijd: { value: 0 },
  uPuls: { value: Array.from({ length: N_PULS }, () => new THREE.Vector4(0, -999, 0, -999)) },
  uSterk: { value: new Array(N_PULS).fill(0) },
  uBasis: { value: .04 },
};
let pulsI = 0;
function puls(pos, sterk = 1, over = 0) {
  const zet = () => {
    U.uPuls.value[pulsI].set(pos.x, pos.y, pos.z, klok()); U.uSterk.value[pulsI] = sterk;
    pulsI = (pulsI + 1) % N_PULS;
  };
  over > 0 ? setTimeout(zet, over * 1000) : zet();
}
const ECHO = `
uniform float uTijd; uniform vec4 uPuls[${N_PULS}]; uniform float uSterk[${N_PULS}]; uniform float uBasis;
float echo(vec3 p) {
  float a = 0.;
  for (int i = 0; i < ${N_PULS}; i++) {
    float dt = uTijd - uPuls[i].w;
    if (dt < 0. || dt > 5.) continue;
    float d = distance(p, uPuls[i].xyz), r = dt * 7.;
    float ring = exp(-pow((d - r) / .55, 2.));
    a += uSterk[i] * (ring * exp(-dt * .7) / (1. + r * .1) + exp(-d * .8) * exp(-dt * 1.5) * .65);
  }
  return a;
}`;
function lijnMateriaal(kleur = 0xefe8dc, eigen = 1) {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uKleur: { value: new THREE.Color(kleur) }, uEigen: { value: eigen } },
    vertexShader: `varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${ECHO} uniform vec3 uKleur; uniform float uEigen; varying vec3 vW;
      void main() { float a = clamp(uBasis * uEigen + echo(vW), 0., 1.); if (a < .003) discard; gl_FragColor = vec4(uKleur * a, 1.); }`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
}
function lijnen(segmenten, materiaal) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(segmenten, 3));
  return new THREE.LineSegments(g, materiaal);
}
// polylijn → segmenten
function poly(punten, uit) {
  for (let i = 0; i < punten.length - 1; i++) uit.push(...punten[i], ...punten[i + 1]);
}

// ── tekst op een vlak (canvas-textuur) ──
function tekstVlak(b, h, px = 1024) {
  const c = document.createElement("canvas"); c.width = px; c.height = Math.round(px * h / b);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(b, h),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }));
  m.userData = { c, ctx: c.getContext("2d"), tex };
  m.renderOrder = 5;
  return m;
}
function schrijf(m, regels, o = {}) {
  const { c, ctx, tex } = m.userData;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.textAlign = o.links ? "left" : "center"; ctx.textBaseline = "middle";
  const x = o.links ? c.width * .04 : c.width / 2;
  const totaal = regels.reduce((a, r) => a + r.grootte * (r.marge ?? 1.35), 0);
  let y = c.height / 2 - totaal / 2;
  for (const r of regels) {
    const lh = r.grootte * (r.marge ?? 1.35);
    ctx.font = `${r.stijl || ""} ${r.grootte}px ${r.serif ? 'Georgia,"Noto Serif",serif' : 'system-ui,"Noto Sans",sans-serif'}`;
    ctx.fillStyle = r.kleur || "#efe8dc";
    if ("letterSpacing" in ctx) ctx.letterSpacing = `${r.spatie || 0}px`;
    const woorden = String(r.tekst).split(" "), max = c.width * .92;
    const rij = []; let lijn = "";
    for (const w of woorden) { const t = lijn ? lijn + " " + w : w; if (ctx.measureText(t).width > max && lijn) { rij.push(lijn); lijn = w; } else lijn = t; }
    rij.push(lijn);
    const n = Math.min(rij.length, r.max || 6);
    y -= (n - 1) * lh / 2;
    for (let i = 0; i < n; i++) ctx.fillText(rij[i] + (i === r.max - 1 && rij.length > n ? "…" : ""), x, y + lh / 2 + i * lh);
    y += lh + (n - 1) * lh / 2;
  }
  tex.needsUpdate = true;
}
const naarCamera = new THREE.Vector3();
function kijkNaar(m) { camera.getWorldPosition(naarCamera); m.lookAt(naarCamera); }

// ═════════════════════════════════════════════════════════════════════
//  de zaal: hoefijzer, kabinet, voorzitter, katheder, tribune
// ═════════════════════════════════════════════════════════════════════
const C = new THREE.Vector3(0, 0, -6.5), ARM = 3.2, RIJEN = [4.6, 5.7, 6.8, 7.9, 9.0], STAP = .42;
const zetels = [];           // {pos (hoofd), soort}
const KATHEDER = new THREE.Vector3(0, 1.45, -.45), INTERRUPTIE = new THREE.Vector3(0, 1.45, -2.6);
const VOORZITTER = new THREE.Vector3(0, 2.65, 2.85), MIDDEN = new THREE.Vector3(0, 6, -7.5);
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
    // tafels en treden als doorlopende lijnen
    for (const [dr, h] of [[-.55, y + .78], [-.95, y], [.6, y], [.6, y + STAP]]) {
      const pts = []; const Lr = padLengte(r + dr);
      for (let i = 0; i <= 90; i++) { const [x, z] = opPad(r + dr, i / 90 * Lr); pts.push([x, h, z]); }
      poly(pts, dr === -.55 ? s : fijn);
    }
    for (let j = 0; j < n; j++) {
      const d = (j + .5) / n * L, [x, z] = opPad(r, d);
      // naar binnen: in de boog naar het midden, in de armen dwars naar de vloer
      const nrm = z < C.z ? new THREE.Vector2(C.x - x, C.z - z).normalize() : new THREE.Vector2(-Math.sign(x), 0);
      const t = new THREE.Vector2(-nrm.y, nrm.x);
      zetels.push({ pos: new THREE.Vector3(x, y + 1.15, z), soort: "lid" });
      // rugleuning
      const bx = x - nrm.x * .25, bz = z - nrm.y * .25;
      const a = [bx - t.x * .24, bz - t.y * .24], b = [bx + t.x * .24, bz + t.y * .24];
      poly([[a[0], y + .45, a[1]], [a[0], y + 1.05, a[1]], [b[0], y + 1.05, b[1]], [b[0], y + .45, b[1]]], s);
    }
  });
  // kabinet (rechts naast de katheder, kijkt de zaal in)
  for (let j = 0; j < 12; j++) {
    const x = 2.6 + j * .42, z = 1.0;
    zetels.push({ pos: new THREE.Vector3(x, 1.3, z), soort: "kabinet" });
    poly([[x - .2, .45, z + .25], [x - .2, 1.05, z + .25], [x + .2, 1.05, z + .25], [x + .2, .45, z + .25]], s);
  }
  poly([[2.3, .78, .5], [7.6, .78, .5]], s);
  // voorzitter op de verhoging, met griffiers
  for (const dx of [-1.15, 0, 1.15]) zetels.push({ pos: new THREE.Vector3(dx, 2.65, 2.85), soort: "voorzitter" });
  const doos = (x0, x1, y0, y1, z0, z1, uit) => {
    const p = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], q = p.map(([a, , c]) => [a, y1, c]);
    for (let i = 0; i < 4; i++) { uit.push(...p[i], ...p[(i + 1) % 4], ...q[i], ...q[(i + 1) % 4], ...p[i], ...q[i]); }
  };
  doos(-2.4, 2.4, 0, 1.25, 1.9, 3.4, s);                 // verhoging
  doos(-2.1, 2.1, 1.25, 2.05, 2.0, 2.35, s);             // voorzitterstafel
  doos(-.32, .32, 0, 1.08, -.62, -.28, s);               // katheder
  poly([[0, 0, -2.6], [0, 1.4, -2.6]], s); doos(-.04, .04, 1.4, 1.48, -2.64, -2.56, s);   // interruptiemicrofoon
  // achterwand met panelen, omtrek, plafond, kolommen, tribune
  const W = 4.6;
  for (const xc of [-7.6, -3.8, 0, 3.8, 7.6]) poly([[xc - 1.5, 1.8, W], [xc - 1.5, 8.4, W], [xc + 1.5, 8.4, W], [xc + 1.5, 1.8, W], [xc - 1.5, 1.8, W]], fijn);
  const R = 11.8, omtrek = h => { const pts = [[-R, h, W]]; for (let i = 0; i <= 60; i++) { const [x, z] = opPad(R, i / 60 * padLengte(R)); pts.push([x, h, z]); } pts.push([R, h, W]); return pts; };
  poly(omtrek(0), s); poly(omtrek(11), fijn); poly(omtrek(4.8), fijn);
  poly([[-R, 0, W], [R, 0, W]], fijn); poly([[-R, 11, W], [R, 11, W]], fijn);
  for (let i = 0; i <= 14; i++) { const [x, z] = opPad(R, i / 14 * padLengte(R)); poly([[x, 0, z], [x, 11, z]], fijn); }
  for (const [rr, h] of [[R - .2, 5.9], [R + .5, 6.5], [R + 1.1, 7.1]]) {   // publieke tribune (achterin, hoog)
    const pts = []; for (let i = 0; i <= 40; i++) { const a = Math.PI * (.12 + .76 * i / 40); pts.push([rr * Math.cos(a), h, C.z - rr * Math.sin(a)]); }
    poly(pts, fijn);
  }
  const zaal = new THREE.Group();
  zaal.add(lijnen(s, lijnMateriaal(0xefe8dc, 1)), lijnen(fijn, lijnMateriaal(0xb9b2a6, .55)));
  // het opschrift boven de voorzitter: alleen zichtbaar als er geluid langs komt
  const op = tekstVlak(16, 1.1, 2048);
  schrijf(op, [{ tekst: "TWEEDE KAMER DER STATEN-GENERAAL", grootte: 92, serif: true, spatie: 26 }]);
  op.material = new THREE.ShaderMaterial({
    uniforms: { ...U, uMap: { value: op.userData.tex } },
    vertexShader: `varying vec3 vW; varying vec2 vUv; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${ECHO} uniform sampler2D uMap; varying vec3 vW; varying vec2 vUv;
      void main() { float a = texture2D(uMap, vUv).a * clamp(uBasis * .8 + echo(vW) * 1.3, 0., 1.); if (a < .003) discard; gl_FragColor = vec4(vec3(.85, .72, .5) * a, 1.); }`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  op.position.set(0, 9.4, W - .05); op.rotation.y = Math.PI;
  zaal.add(op);
  return zaal;
}
const zaal = bouwZaal(); scene.add(zaal);

// vaste zetel per spreker (willekeurig, zonder partijkleur); ministers in het kabinet, voorzitters op de verhoging
const plek = new Map();
function fnv(t) { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; }
function zetelVan(st, rol) {
  const naam = st.spreker || "Onbekende spreker";
  const soort = rol || (/minister|staatssecretaris/i.test(naam) ? "kabinet" : /voorzitter/i.test(naam) ? "voorzitter" : "lid");
  const sleutel = soort + "|" + naam + (naam.startsWith("Onbekende") ? st.id : "");
  if (plek.has(sleutel)) return zetels[plek.get(sleutel)];
  const vrij = zetels.map((z, i) => i).filter(i => zetels[i].soort === soort), bezet = new Set(plek.values());
  let k = fnv(kaal(naam)) % vrij.length;
  for (let n = 0; n < vrij.length && bezet.has(vrij[k]); n++) k = (k + 1) % vrij.length;
  plek.set(sleutel, vrij[k]); return zetels[vrij[k]];
}

// ═════════════════════════════════════════════════════════════════════
//  geluid: binauraal (HRTF), de zaal als galm, de luisteraar = je hoofd
// ═════════════════════════════════════════════════════════════════════
let uit, galmIn, zaaltoon;
const actief = new Set(), buffers = new Map();
function audio() {
  if (ac) { if (ac.state === "suspended") ac.resume(); return; }
  ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: "interactive" });
  uit = ac.createDynamicsCompressor(); uit.threshold.value = -16; uit.ratio.value = 3.5; uit.connect(ac.destination);
  const galm = ac.createConvolver(); galm.buffer = zaalImpuls(2.7);
  galmIn = ac.createGain(); const gg = ac.createGain(); gg.gain.value = .5;
  galmIn.connect(galm).connect(gg).connect(uit);
  // de zaal is nooit helemaal stil: bruine ruis, ver weg
  const n = ac.sampleRate * 4, b = ac.createBuffer(2, n, ac.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let v = 0; for (let i = 0; i < n; i++) { v = (v + (Math.random() * 2 - 1) * .02) * .998; d[i] = v * 3; } }
  zaaltoon = ac.createBufferSource(); zaaltoon.buffer = b; zaaltoon.loop = true;
  const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 380;
  const zg = ac.createGain(); zg.gain.value = .05; zaaltoon.connect(lp).connect(zg).connect(uit); zaaltoon.start();
  zaaltoon.gain = zg;
}
function zaalImpuls(sec) {
  const n = Math.round(ac.sampleRate * sec), b = ac.createBuffer(2, n, ac.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / ac.sampleRate; lp = lp * .55 + (Math.random() * 2 - 1) * .45;
      d[i] = t < .018 ? 0 : lp * Math.exp(-t * 2.9) * .9;
    }
    for (const [ms, g] of [[19, .55], [31, .4], [44, .32], [67, .24], [93, .18], [131, .12]]) {
      const j = Math.round((ms + (c ? 3.7 : 0)) / 1000 * ac.sampleRate); d[j] += g * (c ? -1 : 1);
    }
  }
  return b;
}
function laad(id) {
  if (!buffers.has(id)) buffers.set(id, fetch(`/kamer/clip/${id}`)
    .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
    .then(a => ac.decodeAudioData(a))
    .catch(e => { buffers.delete(id); throw e; }));
  return buffers.get(id);
}
const _lp = new THREE.Vector3();
function zetPanner(p, pos) {
  if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; }
  else p.setPosition(pos.x, pos.y, pos.z);
}
// één stem op een plek in de ruimte; filter = lowpass (Hz) of null; nat = hoeveel zaal
function speel(buf, pos, o = {}) {
  const bron = ac.createBufferSource(); bron.buffer = buf;
  if (o.snelheid) bron.playbackRate.value = o.snelheid;
  const g = ac.createGain(); g.gain.value = o.gain ?? 1;
  const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = o.filter ?? 18000;
  const p = ac.createPanner();
  p.panningModel = "HRTF"; p.distanceModel = "inverse"; p.refDistance = o.ref ?? 1.6; p.rolloffFactor = o.rolloff ?? 1; p.maxDistance = 80;
  zetPanner(p, pos);
  bron.connect(lp).connect(g).connect(p).connect(uit);
  camera.getWorldPosition(_lp);
  const nat = ac.createGain(); nat.gain.value = (o.nat ?? .3) * (1 + pos.distanceTo(_lp) / 7);
  g.connect(nat).connect(galmIn);              // galm vóór de panner: de zaal klinkt overal
  const start = ac.currentTime + (o.over ?? 0);
  bron.start(start);
  const v = { bron, g, lp, p, nat, pos: pos.clone(), basis: o.gain ?? 1, eind: start + buf.duration / (o.snelheid || 1), soort: o.soort };
  actief.add(v); bron.onended = () => actief.delete(v);
  return v;
}
function stilte(soort) { for (const v of actief) if (!soort || v.soort === soort) { try { v.bron.stop(); } catch {} actief.delete(v); } }
// je hoofd is de luisteraar
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _f = new THREE.Vector3(), _u = new THREE.Vector3();
function luisteraar() {
  camera.getWorldPosition(_p); camera.getWorldQuaternion(_q);
  _f.set(0, 0, -1).applyQuaternion(_q); _u.set(0, 1, 0).applyQuaternion(_q);
  const L = ac.listener;
  if (L.positionX) {
    L.positionX.value = _p.x; L.positionY.value = _p.y; L.positionZ.value = _p.z;
    L.forwardX.value = _f.x; L.forwardY.value = _f.y; L.forwardZ.value = _f.z;
    L.upX.value = _u.x; L.upY.value = _u.y; L.upZ.value = _u.z;
  } else { L.setPosition(_p.x, _p.y, _p.z); L.setOrientation(_f.x, _f.y, _f.z, _u.x, _u.y, _u.z); }
}
// korte klanken zonder clip: de stok, een misser
function klik(pos, soort = "tik") {
  const n = Math.round(ac.sampleRate * (soort === "tik" ? .05 : .32)), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) {
    const t = i / ac.sampleRate;
    d[i] = soort === "tik" ? (Math.random() * 2 - 1) * Math.exp(-t * 140) + Math.sin(t * 2 * Math.PI * 1900) * Math.exp(-t * 90) * .5
      : Math.sin(t * 2 * Math.PI * (95 - t * 120)) * Math.exp(-t * 9) * .9;
  }
  return speel(b, pos, { gain: soort === "tik" ? .9 : .7, nat: soort === "tik" ? 1.4 : .5, ref: 1 });
}

// Lucier: de laatste echo nog drie keer de zaal in, telkens door dezelfde zaaltonen, tot de woorden opgaan in de ruimte
const ZAALTONEN = [131, 220, 349, 554, 880, 1397];
async function slijt(buf, mijn, tekst) {
  for (let g = 1; g <= 3; g++) {
    if (mijn !== bezig) return;
    const bron = ac.createBufferSource(); bron.buffer = buf;
    let k = bron;
    for (const f of ZAALTONEN) { const q = ac.createBiquadFilter(); q.type = "peaking"; q.frequency.value = f; q.Q.value = 6 + g * 7; q.gain.value = 3 + g * 4; k.connect(q); k = q; }
    const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 4000 / g;
    const v = ac.createGain(); v.gain.value = .3 / g;
    const p = ac.createPanner(); p.panningModel = "HRTF"; p.refDistance = 4; zetPanner(p, MIDDEN);
    const nat = ac.createGain(); nat.gain.value = .6 + g * .45;
    k.connect(lp).connect(v); v.connect(p).connect(uit); v.connect(nat).connect(galmIn);
    bron.start(); const w = { bron, soort: "koor" }; actief.add(w); bron.onended = () => actief.delete(w);
    puls(MIDDEN, 1.6 / g); for (const z of schud(zetels).slice(0, 6)) puls(z.pos, .5 / g, .25);
    if (tekst) { tekst.material.opacity = Math.max(0, .9 - g * .3); }
    await wacht(buf.duration * 1000 + 240 + g * 170);
  }
  if (tekst && mijn === bezig) tekst.material.opacity = 0;
}

// ═════════════════════════════════════════════════════════════════════
//  het paneel (menu) en tekst in de ruimte
// ═════════════════════════════════════════════════════════════════════
const klikbaar = [];
class Paneel {
  constructor(b, h, px = 1024) {
    this.m = tekstVlak(b, h, px); this.m.material.opacity = 1; this.m.userData.paneel = this;
    this.W = this.m.userData.c.width; this.H = this.m.userData.c.height;
    this.knoppen = []; this.hover = -1; this.kop = []; klikbaar.push(this.m);
  }
  zet(kop, knoppen) { this.kop = kop; this.knoppen = knoppen; this.hover = -1; this.teken(); }
  teken() {
    const { ctx, tex } = this.m.userData, W = this.W, H = this.H;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "rgba(14,15,17,.92)"; ctx.strokeStyle = "rgba(239,232,220,.22)"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(4, 4, W - 8, H - 8, 34); ctx.fill(); ctx.stroke();
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    let y = 62;
    for (const r of this.kop) {
      ctx.font = `${r.stijl || ""} ${r.grootte}px ${r.serif ? 'Georgia,"Noto Serif",serif' : 'system-ui,"Noto Sans",sans-serif'}`;
      ctx.fillStyle = r.kleur || "#efe8dc"; if ("letterSpacing" in ctx) ctx.letterSpacing = `${r.spatie || 0}px`;
      ctx.fillText(r.tekst, W / 2, y); y += r.grootte * 1.45;
    }
    this.knoppen.forEach((k, i) => {
      const aan = i === this.hover;
      ctx.fillStyle = k.vol ? (aan ? "rgba(127,227,196,.32)" : "rgba(127,227,196,.16)") : aan ? "rgba(239,232,220,.14)" : "rgba(239,232,220,.04)";
      ctx.strokeStyle = k.gekozen ? "#7fe3c4" : aan ? "rgba(239,232,220,.8)" : "rgba(239,232,220,.3)"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.roundRect(k.x, k.y, k.w, k.h, k.h / 2); ctx.fill(); ctx.stroke();
      ctx.font = `${k.italic ? "italic " : ""}${k.grootte || 34}px ${k.italic ? 'Georgia,"Noto Serif",serif' : 'system-ui,"Noto Sans",sans-serif'}`;
      if ("letterSpacing" in ctx) ctx.letterSpacing = k.italic ? "0px" : "4px";
      ctx.fillStyle = k.gekozen || aan ? "#7fe3c4" : "#efe8dc";
      ctx.fillText(k.tekst, k.x + k.w / 2, k.y + k.h / 2 + 2);
    });
    tex.needsUpdate = true;
  }
  raak(uv) {
    const x = uv.x * this.W, y = (1 - uv.y) * this.H;
    return this.knoppen.findIndex(k => x >= k.x && x <= k.x + k.w && y >= k.y && y <= k.y + k.h);
  }
  zweef(i) { if (i !== this.hover) { this.hover = i; this.teken(); } }
}
const paneel = new Paneel(.84, .6, 1024);
scene.add(paneel.m);
// paneel vóór je hoofd zetten (B/Y of M)
function paneelVoor(afstand = .75, lager = .28) {
  camera.getWorldPosition(_p); camera.getWorldQuaternion(_q);
  _f.set(0, 0, -1).applyQuaternion(_q); _f.y = 0; _f.normalize();
  paneel.m.position.copy(_p).addScaledVector(_f, afstand); paneel.m.position.y -= lager;
  paneel.m.lookAt(_p.x, _p.y, _p.z); paneel.m.scale.setScalar(1); paneel.m.visible = true;
}
function modusKnoppen(y) {
  const namen = [["katheder", "KATHEDER"], ["archief", "ARCHIEF"], ["gehoor", "GEHOOR"]];
  return namen.map(([m, t], i) => ({ tekst: t, x: 60 + i * 308, y, w: 288, h: 70, grootte: 26, gekozen: modus === m, actie: () => start(m) }));
}
let voorbeeldenNu = [];
function voorbeeldKnoppen(y0, actie) {
  voorbeeldenNu = schud(pakket.voorbeelden).slice(0, 6);
  return voorbeeldenNu.map((v, i) => ({ tekst: v.woord, italic: true, grootte: 36, x: 60 + (i % 2) * 462, y: y0 + Math.floor(i / 2) * 92, w: 442, h: 76, actie: () => actie(v) }));
}

// naamkaartjes boven sprekende zetels
const namen = Array.from({ length: 8 }, () => { const m = tekstVlak(1.6, .22, 512); scene.add(m); m.userData.t = -9; return m; });
let naamI = 0;
function naam(pos, tekst, duur = 2.4) {
  const m = namen[naamI = (naamI + 1) % namen.length];
  schrijf(m, [{ tekst: tekst.toUpperCase(), grootte: 34, spatie: 4 }]);
  m.position.copy(pos).add(new THREE.Vector3(0, .42, 0)); m.userData.t = klok(); m.userData.duur = duur;
}
// grote tekst (wat er geroepen wordt)
const groot = tekstVlak(9, 2.2, 1536); scene.add(groot);
function zegGroot(woord, onder, pos = null) {
  if (!pos) {                     // achter de katheder: boven de zaal; elders: een eind voor je uit
    if (modus === "katheder") pos = new THREE.Vector3(0, 4.2, -8.5);
    else { camera.getWorldPosition(_p); camera.getWorldQuaternion(_q); _f.set(0, 0, -1).applyQuaternion(_q); _f.y = 0; _f.normalize();
      pos = _p.clone().addScaledVector(_f, 7).add(new THREE.Vector3(0, 1.4, 0)); }
  }
  schrijf(groot, [{ tekst: woord, grootte: 120, serif: true, spatie: 14 }, ...(onder ? [{ tekst: onder, grootte: 38, spatie: 6, kleur: "#8d867a" }] : [])]);
  groot.position.copy(pos); groot.material.opacity = .95; kijkNaar(groot);
}
// kaartje: wie zei het, waar, en het citaat
const kaart = tekstVlak(1.1, .62, 1024); scene.add(kaart);
let kaartTot = 0;
function toonKaart(id, extra = "", pos = null) {
  const s = stemmen()[id] || {};
  const tekst = (s.tekst || "").replace(/\s+/g, " ");
  const i = tekst.toLowerCase().indexOf((s.woord || "").toLowerCase());
  const citaat = i >= 0 ? "…" + tekst.slice(Math.max(0, i - 120), i + 160) + "…" : tekst.slice(0, 260);
  const { c, ctx } = kaart.userData;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.fillStyle = "rgba(14,15,17,.9)"; ctx.beginPath(); ctx.roundRect(4, 4, c.width - 8, c.height - 8, 28); ctx.fill();
  schrijfOp(kaart, [
    { tekst: (s.spreker || "onbekende spreker").toUpperCase(), grootte: 30, spatie: 4 },
    { tekst: `${s.titel || ""} · ${s.moment ? datum(s.moment) : ""}`, grootte: 24, kleur: "#8d867a", max: 2 },
    { tekst: `“${citaat}”`, grootte: 30, serif: true, max: 6, marge: 1.4 },
    ...(extra ? [{ tekst: extra, grootte: 24, kleur: "#7fe3c4", spatie: 3 }] : []),
  ]);
  if (pos) kaart.position.copy(pos); else {
    camera.getWorldPosition(_p); camera.getWorldQuaternion(_q); _f.set(0, 0, -1).applyQuaternion(_q);
    kaart.position.copy(_p).addScaledVector(_f, 1.25); kaart.position.y -= .12;
  }
  kijkNaar(kaart); kaart.material.opacity = 1; kaartTot = klok() + 10;
}
function schrijfOp(m, regels) {    // zoals schrijf(), maar zonder te wissen (voor het kaartje)
  const { c, ctx, tex } = m.userData;
  ctx.textAlign = "left"; ctx.textBaseline = "middle";
  let y = 48;
  for (const r of regels) {
    const lh = r.grootte * (r.marge ?? 1.35);
    ctx.font = `${r.stijl || ""} ${r.grootte}px ${r.serif ? 'Georgia,"Noto Serif",serif' : 'system-ui,"Noto Sans",sans-serif'}`;
    ctx.fillStyle = r.kleur || "#efe8dc"; if ("letterSpacing" in ctx) ctx.letterSpacing = `${r.spatie || 0}px`;
    const max = c.width - 80, rij = []; let lijn = "";
    for (const w of String(r.tekst).split(" ")) { const t = lijn ? lijn + " " + w : w; if (ctx.measureText(t).width > max && lijn) { rij.push(lijn); lijn = w; } else lijn = t; }
    rij.push(lijn);
    for (const l of rij.slice(0, r.max || 6)) { ctx.fillText(l, 40, y + lh / 2); y += lh; }
    y += 10;
  }
  tex.needsUpdate = true;
}

// ═════════════════════════════════════════════════════════════════════
//  eigen stem: live verstaan (ElevenLabs realtime Scribe, sleutel via de server)
// ═════════════════════════════════════════════════════════════════════
const LIVE = "wss://api.elevenlabs.io/v1/speech-to-text/realtime";
let mic = null, werker = null, opnemen = false, ruw = [], wachtrij = [], rest = new Float32Array(0), opweg = 0;
let rij = [], ws = null, wsOpen = false, definitief = "", deel = "", opDef = null;
async function micToestemming() {
  if (mic) return true;
  try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }); return true; }
  catch { return false; }
}
const stemAan = () => !!mic && navigator.onLine;
async function micKlaar() {
  if (werker) return;
  await ac.audioWorklet.addModule("/kamer/werker.js");
  const bron = ac.createMediaStreamSource(mic);
  werker = new AudioWorkletNode(ac, "doorgeef");
  const stil = ac.createGain(); stil.gain.value = 0;
  bron.connect(werker).connect(stil).connect(ac.destination);
  werker.port.onmessage = e => { if (opnemen) { ruw.push(e.data); wachtrij.push(e.data); opweg += e.data.length; if (opweg >= ac.sampleRate / 10) verstuur(false); } };
}
function naar16k(stukken) {
  const r = ac.sampleRate / 16000, n0 = rest.length + stukken.reduce((a, s) => a + s.length, 0);
  const inn = new Float32Array(n0); inn.set(rest); let o = rest.length;
  for (const s of stukken) { inn.set(s, o); o += s.length; }
  const n = Math.floor(n0 / r), u = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * r), b = Math.max(a + 1, Math.floor((i + 1) * r));
    let som = 0; for (let j = a; j < b; j++) som += inn[j];
    const v = Math.max(-1, Math.min(1, som / (b - a))); u[i] = v < 0 ? v * 32768 : v * 32767;
  }
  rest = inn.slice(Math.floor(n * r)); return u;
}
function verstuur(commit) {
  const pcm = naar16k(wachtrij); wachtrij = []; opweg = 0;
  const u8 = new Uint8Array(pcm.buffer); let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  const m = JSON.stringify({ message_type: "input_audio_chunk", audio_base_64: btoa(s), commit, sample_rate: 16000 });
  if (wsOpen && ws) ws.send(m); else rij.push(m);
}
async function begSpreken() {
  if (opnemen || !stemAan()) return;
  audio(); await micKlaar();
  ruw = []; wachtrij = []; rij = []; opweg = 0; rest = new Float32Array(0); definitief = ""; deel = ""; wsOpen = false;
  opnemen = true; hud("spreek… laat los om te roepen");
  zegGroot("…", "", groot.position.lengthSq() ? groot.position : undefined);
  const token = await fetch("/kamer/sleutel", { method: "POST" }).then(r => r.ok ? r.json() : {}).then(j => j.token).catch(() => null);
  if (!token || !opnemen) return;
  const sock = new WebSocket(`${LIVE}?model_id=scribe_v2_realtime&language_code=nl&audio_format=pcm_16000&commit_strategy=manual&token=${encodeURIComponent(token)}`);
  ws = sock;
  sock.onopen = () => { if (ws !== sock) return; wsOpen = true; for (const b of rij) sock.send(b); rij = []; };
  sock.onmessage = e => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.message_type === "partial_transcript") { deel = m.text || ""; const t = (definitief + " " + deel).trim(); if (t) zegGroot(t); }
    else if (m.message_type === "committed_transcript") { definitief = (definitief + " " + (m.text || "")).trim(); opDef?.(definitief); }
    else if (m.error) opDef?.(null);
  };
  sock.onerror = sock.onclose = () => { if (ws === sock) { wsOpen = false; opDef?.(null); } };
}
async function eindSpreken() {
  if (!opnemen) return null;
  await wacht(150); opnemen = false; verstuur(true); hud("");
  const duur = ruw.reduce((a, s) => a + s.length, 0) / ac.sampleRate;
  const eigen = duur > .3 ? ac.createBuffer(1, Math.round(duur * ac.sampleRate), ac.sampleRate) : null;
  if (eigen) { let o = 0; for (const s of ruw) { eigen.copyToChannel(s, 0, o); o += s.length; } }
  const sock = ws;
  let tekst = sock ? await new Promise(k => { opDef = k; setTimeout(() => k(null), 2500); }) : null;
  opDef = null; ws = null; sock?.close();
  tekst = tekst || (definitief + " " + deel).trim();
  return { tekst, eigen };
}

// ═════════════════════════════════════════════════════════════════════
//  I · KATHEDER
// ═════════════════════════════════════════════════════════════════════
const K = {
  async begin() {
    rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
    U.uBasis.value = .045; zaal.visible = true; punten.visible = false; for (const l of themaLabels) l.visible = false;
    paneel.m.position.set(0, 1.12, -.5); paneel.m.rotation.set(-.85, 0, 0); paneel.m.scale.setScalar(.82); paneel.m.visible = true;
    this.menu();
    const mijn = ++bezig;
    await wacht(600);
    puls(VOORZITTER, 2.2); await voorzitter("open", 1, mijn);
    await voorzitter("tribune", 3, mijn, true);
  },
  menu() {
    paneel.zet([{ tekst: "ROEP VANAF DE KATHEDER", grootte: 30, spatie: 8 },
      { tekst: stemAan() ? "kies een uitspraak, of houd A / X ingedrukt en spreek" : "kies een uitspraak", grootte: 26, kleur: "#8d867a" }],
      [...voorbeeldKnoppen(150, v => this.koor(v.woord, v.stemmen, `${v.totaal.toLocaleString("nl-NL")}× letterlijk gezegd`)),
        { tekst: "↻  andere", x: 60, y: 440, w: 442, h: 70, grootte: 26, actie: () => this.menu() },
        ...(stemAan() ? [{ tekst: "●  SPREEK", x: 522, y: 440, w: 442, h: 70, grootte: 26, vol: true, actie: () => schakelSpreken() }] : []),
        ...modusKnoppen(540)]);
  },
  // een koor van Kamerleden vanaf hun zetels; daarna slijt de laatste stem weg in de zaal
  async koor(woord, ids, onder, items = null) {
    audio(); stilte("koor"); const mijn = ++bezig;
    zegGroot(woord, onder);
    const lijst = items || ids.map(id => ({ id, ...stemmen()[id] }));
    const bufs = lijst.map(s => laad(s.id).catch(() => null));
    let volgende = ac.currentTime + .25, laatste = null, n = 0;
    for (let i = 0; i < lijst.length && n < 9; i++) {
      const buf = await bufs[i];
      if (mijn !== bezig) return;
      if (!buf) continue;
      const z = zetelVan(lijst[i]), over = Math.max(0, volgende - ac.currentTime);
      speel(buf, z.pos, { over, soort: "koor", nat: .3 });
      puls(z.pos, 1.3, over); for (let k = 1; k <= 2; k++) puls(z.pos, .45, over + k * .3);
      setTimeout(() => { if (mijn === bezig) naam(z.pos, kaal(lijst[i].spreker)); }, over * 1000);
      laatste = { buf, eind: volgende + buf.duration }; volgende += .38 + n * .05; n++;
    }
    if (!laatste) { zegGroot(woord, "de Kamer bleef stil"); return; }
    await wacht((laatste.eind - ac.currentTime) * 1000 + 350);
    await slijt(laatste.buf, mijn, groot);
  },
  async ketting(r) {
    audio(); stilte("koor"); const mijn = ++bezig;
    zegGroot(r.woord, "nooit letterlijk gezegd · dan maar woord voor woord");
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
    if (eigen) { speel(eigen, KATHEDER.clone().add(new THREE.Vector3(0, .1, -.4)), { gain: .7, nat: 1.3, soort: "koor" }); puls(KATHEDER, 2); }
    if (!tekst) { zegGroot("…", "de zaal verstond je niet"); return; }
    zegGroot(tekst, "de Kamer zoekt…");
    const r = await fetch(`/kamer/zoek?gesproken=1&ui=vr&w=${encodeURIComponent(tekst)}`).then(r => r.json()).catch(() => ({ fout: "offline" }));
    if (r.fout) { zegGroot(tekst, r.schors ? "de vergadering is geschorst" : r.fout); if (r.schors) voorzitter("schors", 1, ++bezig); return; }
    if (r.stilte) { zegGroot("…", "de zaal verstond je niet"); return; }
    if (r.modus === "ketting") return this.ketting(r);
    this.koor(r.woord, null, `${(r.totaal || 0).toLocaleString("nl-NL")}× ${r.woord.includes(" ") ? "letterlijk " : ""}gezegd`, r.stemmen);
  },
  klik() {},
  tik() {},
  stop() { stilte(); },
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
    eind = Math.max(eind, ac.currentTime + buf.duration);
    await wacht(samen ? 520 : buf.duration * 1000 + 250);
  }
  await wacht(Math.max(0, eind - ac.currentTime) * 1000);
}

// ═════════════════════════════════════════════════════════════════════
//  II · ARCHIEF — de ruimte van uitspraken
// ═════════════════════════════════════════════════════════════════════
const S = 5.5;                                   // meters per standaarddeviatie
let punten = new THREE.Points(), puntIds = [], puntPos = [], themaLabels = [], themaPos = [], ster = null;
function bouwArchief() {
  const r = pakket.ruimte; if (!r?.plekken) return;
  const kleuren = r.clusters.map((c, i) => new THREE.Color().setHSL(i / r.clusters.length, .45, .68));
  const pos = [], kl = [], gr = [];
  for (const [id, p] of Object.entries(r.plekken)) {
    if (!stemmen()[id]) continue;
    const v = new THREE.Vector3(p.pos[0] * S, 1.5 + p.pos[1] * 1.5, p.pos[2] * S);
    puntIds.push(id); puntPos.push(v); pos.push(v.x, v.y, v.z);
    const k = kleuren[p.cluster]; kl.push(k.r, k.g, k.b); gr.push(.09 + Math.random() * .05);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aKleur", new THREE.Float32BufferAttribute(kl, 3));
  g.setAttribute("aGrootte", new THREE.Float32BufferAttribute(gr, 1));
  punten = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { ...U },
    vertexShader: `attribute vec3 aKleur; attribute float aGrootte; varying vec3 vW; varying vec3 vK;
      void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vK = aKleur; vec4 mv = viewMatrix * w;
        gl_Position = projectionMatrix * mv; gl_PointSize = clamp(aGrootte * 1100. / -mv.z, 2., 70.); }`,
    fragmentShader: `${ECHO} varying vec3 vW; varying vec3 vK;
      void main() { float r = length(gl_PointCoord - .5); if (r > .5) discard;
        float a = clamp(.16 + uBasis * 2. + echo(vW) * 1.3, 0., 1.) * smoothstep(.5, .05, r);
        gl_FragColor = vec4(mix(vec3(.94, .91, .86), vK, .55) * a, 1.); }`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  }));
  scene.add(punten);
  for (const c of r.clusters) {
    const m = tekstVlak(4, .7, 1024);
    schrijf(m, [{ tekst: c.naam.toUpperCase(), grootte: 70, spatie: 14 }, { tekst: `${c.n} uitspraken`, grootte: 30, kleur: "#8d867a", spatie: 4 }]);
    const p = new THREE.Vector3(c.pos[0] * S, 1.5 + c.pos[1] * 1.5 + 1.1, c.pos[2] * S);
    m.position.copy(p); m.userData.cluster = c; scene.add(m); themaLabels.push(m); themaPos.push(p);
  }
}
const vloer = (() => {   // een zachte cirkel aan je voeten, zodat je weet waar boven en onder is
  const s = []; for (const r of [.45, 1.4]) { const pts = []; for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI * 2; pts.push([Math.cos(a) * r, .01, Math.sin(a) * r]); } poly(pts, s); }
  const m = lijnen(s, new THREE.LineBasicMaterial({ color: 0x3a362f })); rig.add(m); m.visible = false; return m;
})();
const A = {
  laatst: new Map(), tik0: 0, baken0: 0,
  begin() {
    rig.position.set(0, 0, 10); rig.rotation.set(0, 0, 0);
    U.uBasis.value = .0; zaal.visible = false; punten.visible = true; vloer.visible = true;
    for (const l of themaLabels) l.visible = true;
    ++bezig; this.menu(); paneelVoor(.8, .3);
  },
  menu() {
    paneel.zet([{ tekst: "HET ARCHIEF", grootte: 30, spatie: 8 },
      { tekst: "loop naar een thema · trigger op een stip = luisteren · kies een uitspraak voor een sterrenbeeld", grootte: 22, kleur: "#8d867a" }],
      [...voorbeeldKnoppen(150, v => this.sterrenbeeld(v.woord)),
        { tekst: "↻  andere", x: 60, y: 440, w: 442, h: 70, grootte: 26, actie: () => this.menu() },
        ...(stemAan() ? [{ tekst: "●  SPREEK", x: 522, y: 440, w: 442, h: 70, grootte: 26, vol: true, actie: () => schakelSpreken() }] : []),
        ...modusKnoppen(540)]);
  },
  // dichtbij fluisteren de uitspraken; ver weg roept elk thema af en toe
  tik(nu) {
    if (!ac || !punten.visible) return;
    camera.getWorldPosition(_p);
    if (nu - this.tik0 > .25) {
      this.tik0 = nu;
      const dichtbij = [];
      for (let i = 0; i < puntPos.length; i++) { const d = puntPos[i].distanceToSquared(_p); if (d < 3.4 * 3.4) dichtbij.push([d, i]); }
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
          puls(puntPos[i], .9); naam(puntPos[i], kaal(stemmen()[id].spreker), 1.8);
        }).catch(() => {});
        break;
      }
    }
    if (nu - this.baken0 > 2.6 && themaPos.length) {
      this.baken0 = nu;
      const ver = themaPos.map((p, i) => [p.distanceTo(_p), i]).filter(([d]) => d > 5);
      if (!ver.length) return;
      const [, ci] = kies(ver), leden = puntIds.filter(id => pakket.ruimte.plekken[id].cluster === themaLabels[ci].userData.cluster.id);
      const id = kies(leden);
      laad(id).then(buf => {
        if (modus !== "archief") return;
        speel(buf, themaPos[ci], { soort: "baken", gain: .55, filter: 2400, ref: 3.5, rolloff: .7, nat: 1 });
        puls(themaPos[ci], .7);
      }).catch(() => {});
    }
  },
  klik(ray) {
    punten.geometry.computeBoundingSphere();
    ray.params.Points.threshold = .28;
    const hit = ray.intersectObject(punten)[0];
    if (!hit) return false;
    const id = puntIds[hit.index], pos = puntPos[hit.index];
    laad(id).then(buf => { speel(buf, pos, { soort: "koor", gain: 1.3, nat: .2, ref: 1.4 }); puls(pos, 1.8); }).catch(() => {});
    const c = pakket.ruimte.clusters[pakket.ruimte.plekken[id].cluster];
    toonKaart(id, c ? `thema: ${c.naam}` : "");
    return true;
  },
  // alle uitspraken die passen bij wat je zei of koos: na elkaar, met een lijn ertussen
  async sterrenbeeld(tekst) {
    audio(); const mijn = ++bezig; stilte("koor");
    const norm = t => (t || "").toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim();
    const q = norm(tekst), woorden = q.split(" ").filter(w => w.length > 2);
    const score = id => {
      const s = stemmen()[id], t = norm(s.tekst), w = norm(s.woord);
      return (w === q ? 5 : 0) + (t.includes(q) ? 3 : 0) + woorden.filter(x => t.includes(x)).length / Math.max(1, woorden.length);
    };
    const kandidaten = puntIds.map((id, i) => [score(id), i]).filter(([s]) => s > .99).sort((a, b) => b[0] - a[0]).slice(0, 10).map(([, i]) => i);
    camera.getWorldPosition(_p); camera.getWorldQuaternion(_q); _f.set(0, 0, -1).applyQuaternion(_q);
    zegGroot(tekst, kandidaten.length ? `${kandidaten.length} keer in het archief` : "niet in dit archief", _p.clone().addScaledVector(_f, 6).add(new THREE.Vector3(0, 1.2, 0)));
    if (ster) { scene.remove(ster); ster = null; }
    if (!kandidaten.length) return;
    const seg = []; for (let k = 0; k < kandidaten.length - 1; k++) seg.push(...puntPos[kandidaten[k]].toArray(), ...puntPos[kandidaten[k + 1]].toArray());
    ster = lijnen(seg, lijnMateriaal(0x7fe3c4, 0)); scene.add(ster);
    for (const i of kandidaten) {
      if (mijn !== bezig) return;
      const buf = await laad(puntIds[i]).catch(() => null); if (!buf) continue;
      speel(buf, puntPos[i], { soort: "koor", gain: 1.2, ref: 2.5, rolloff: .8, nat: .4 }); puls(puntPos[i], 2.2);
      naam(puntPos[i], kaal(stemmen()[puntIds[i]].spreker), 3);
      await wacht(buf.duration * 1000 * .7 + 250);
    }
  },
  async gesproken(tekst, eigen) {
    if (eigen) { camera.getWorldPosition(_p); speel(eigen, _p.clone().add(new THREE.Vector3(0, -.2, -.5)), { gain: .6, nat: 1.4 }); puls(_p, 2); }
    if (tekst) this.sterrenbeeld(tekst);
  },
  stop() { stilte(); if (ster) { scene.remove(ster); ster = null; } },
};

// ═════════════════════════════════════════════════════════════════════
//  III · GEHOOR — donker, iedereen praat, jij zoekt één stem met je hoofd
// ═════════════════════════════════════════════════════════════════════
const G = {
  doel: null, gevonden: 0, t0: 0, ronde: 0, babbel0: 0, herhaal: 0, actief: false, pool: [],
  begin() {
    rig.position.set(0, 0, -5.2); rig.rotation.set(0, 0, 0);
    zaal.visible = true; punten.visible = false; vloer.visible = false; for (const l of themaLabels) l.visible = false;
    U.uBasis.value = .03; this.actief = false; ++bezig;
    this.pool = Object.keys(stemmen());
    paneel.zet([{ tekst: "GEHOOR", grootte: 34, spatie: 10 },
      { tekst: "De hele Kamer praat door elkaar. Eén stem zegt steeds hetzelfde.", grootte: 25, kleur: "#c9c2b6", serif: true },
      { tekst: "Doe je ogen dicht. Draai je hoofd tot je hem verstaat: wie je aankijkt, hoor je.", grootte: 25, kleur: "#c9c2b6", serif: true },
      { tekst: "Wijs hem aan met de trigger. Knijp om met je stok te tikken.", grootte: 25, kleur: "#c9c2b6", serif: true }],
      [{ tekst: "BEGIN", x: 312, y: 360, w: 400, h: 84, grootte: 32, vol: true, actie: () => this.nieuweRonde() }, ...modusKnoppen(540)]);
    paneelVoor(.85, .2);
  },
  nieuweRonde() {
    audio(); stilte(); paneel.m.visible = false; kaart.material.opacity = 0; groot.material.opacity = 0;
    const mijn = ++bezig; this.ronde = mijn;
    const v = kies(pakket.voorbeelden.filter(v => v.stemmen.length >= 2));
    const leden = zetels.filter(z => z.soort === "lid");
    this.doel = { woord: v.woord, id: kies(v.stemmen), zetel: kies(leden) };
    this.uitzonderen = new Set(v.stemmen);
    this.actief = true; this.t0 = klok(); this.herhaal = klok() + 3;
    U.uBasis.value = 0;
    zegGroot(`“${v.woord}”`, "zoek wie dit zegt");
    setTimeout(() => { if (this.ronde === mijn) groot.material.opacity = 0; }, 4200);
  },
  tik(nu) {
    if (!this.actief || !ac) return;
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
    // aandacht: wie je aankijkt is helder en luid, de rest dof
    camera.getWorldPosition(_p); camera.getWorldQuaternion(_q); _f.set(0, 0, -1).applyQuaternion(_q);
    for (const v of actief) {
      if (v.soort !== "babbel" && v.soort !== "doel") continue;
      const cos = _u.copy(v.pos).sub(_p).normalize().dot(_f);
      const f = THREE.MathUtils.smoothstep(cos, .86, .985);
      v.g.gain.setTargetAtTime(v.basis * (.2 + 1.0 * f), ac.currentTime, .06);
      v.lp.frequency.setTargetAtTime(650 + 13000 * f * f, ac.currentTime, .06);
    }
  },
  klik(ray) {
    if (!this.actief) return false;
    const d = this.doel.zetel.pos.clone().sub(ray.ray.origin).normalize();
    const hoek = THREE.MathUtils.radToDeg(Math.acos(Math.min(1, d.dot(ray.ray.direction))));
    if (hoek > 11) { klik(ray.ray.origin.clone().addScaledVector(ray.ray.direction, 4), "mis"); return true; }
    this.vind(); return true;
  },
  async vind() {
    this.actief = false; this.gevonden++;
    const sec = Math.round(klok() - this.t0), mijn = ++bezig;
    for (const v of actief) if (v.soort === "babbel") v.g.gain.setTargetAtTime(0, ac.currentTime, .25);
    U.uBasis.value = .03;
    puls(this.doel.zetel.pos, 3.5); puls(this.doel.zetel.pos, 1.5, .5);
    camera.getWorldPosition(_p);                     // kaartje tussen jou en de stem in, op leesafstand
    const richting = this.doel.zetel.pos.clone().sub(_p).normalize();
    toonKaart(this.doel.id, `gevonden in ${sec} s · ${this.gevonden} gevonden`, _p.clone().addScaledVector(richting, 1.6));
    kaartTot = klok() + 9;
    // en dan zegt de hele Kamer het na
    const v = pakket.voorbeelden.find(x => x.woord === this.doel.woord);
    await wacht(1200);
    if (mijn !== bezig) return;
    stilte("babbel");
    await K.koor(this.doel.woord, v.stemmen, "", null);
    if (mijn !== bezig && bezig !== mijn + 1) return;
    paneel.zet([{ tekst: `GEVONDEN · ${sec} s`, grootte: 34, spatie: 8 },
      { tekst: `${kaal(stemmen()[this.doel.id]?.spreker)}: “${this.doel.woord}”`, grootte: 28, serif: true, kleur: "#c9c2b6" }],
      [{ tekst: "VOLGENDE STEM", x: 262, y: 300, w: 500, h: 84, grootte: 30, vol: true, actie: () => this.nieuweRonde() }, ...modusKnoppen(540)]);
    paneelVoor(.85, .2);
  },
  gesproken() {},
  stop() { this.actief = false; stilte(); },
};

// ═════════════════════════════════════════════════════════════════════
//  besturing: controllers (trigger, knijpen, A/X, B/Y, sticks) of muis en toetsen
// ═════════════════════════════════════════════════════════════════════
const MODI = { katheder: K, archief: A, gehoor: G };
const raycaster = new THREE.Raycaster();
const controllers = [0, 1].map(i => {
  const c = renderer.xr.getController(i);
  const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
  const straal = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x7fe3c4, transparent: true, opacity: .5 }));
  straal.scale.z = 2.5; c.add(straal); c.userData.straal = straal;
  c.addEventListener("connected", e => { c.userData.bron = e.data; });
  c.addEventListener("disconnected", () => { c.userData.bron = null; });
  c.addEventListener("selectstart", () => { raycaster.setFromXRController(c); kiezen(raycaster); });
  c.addEventListener("squeezestart", () => tikStok(c));
  rig.add(c); return c;
});
function kiezen(ray) {
  audio();
  if (paneel.m.visible) {
    const hit = ray.intersectObject(paneel.m)[0];
    if (hit) { const i = paneel.raak(hit.uv); if (i >= 0) paneel.knoppen[i].actie(); return; }
  }
  MODI[modus]?.klik?.(ray);
}
function tikStok(c) {
  audio();
  const pos = new THREE.Vector3();
  if (c) { c.getWorldPosition(pos); pos.y = Math.max(.05, pos.y - .9); } else { camera.getWorldPosition(pos); pos.y = .1; }
  klik(pos, "tik"); puls(pos, modus === "gehoor" ? 1.6 : 1.2);
}
let spreekt = false;
async function schakelSpreken(aan = !spreekt) {
  if (aan === spreekt || !stemAan()) return;
  spreekt = aan;
  if (aan) { stilte("koor"); ++bezig; begSpreken(); }
  else { const r = await eindSpreken(); if (r) MODI[modus]?.gesproken?.(r.tekst, r.eigen); }
}
const vorige = new Map();
function knoppenXR() {
  for (const c of controllers) {
    const bron = c.userData.bron, gp = bron?.gamepad; if (!gp) continue;
    const was = vorige.get(c) || [];
    const nu = gp.buttons.map(b => b.pressed);
    if (nu[4] && !was[4]) schakelSpreken(true);          // A / X ingedrukt: spreken
    if (!nu[4] && was[4]) schakelSpreken(false);
    if (nu[5] && !was[5]) { if (paneel.m.visible && modus !== "katheder") paneel.m.visible = false; else { MODI[modus].menu?.(); paneelVoor(); } }
    vorige.set(c, nu);
  }
}
// lopen en draaien
let draaiKlaar = true;
function bewegen(dt) {
  if (renderer.xr.isPresenting) {
    for (const c of controllers) {
      const bron = c.userData.bron, ax = bron?.gamepad?.axes; if (!ax || ax.length < 4) continue;
      const [x, y] = [ax[2], ax[3]];
      if (bron.handedness === "left" && Math.hypot(x, y) > .15) loop(x, -y, dt);
      if (bron.handedness === "right") {
        if (Math.abs(x) > .7 && draaiKlaar) { draai(-Math.sign(x) * Math.PI / 6); draaiKlaar = false; }
        if (Math.abs(x) < .3) draaiKlaar = true;
        if (modus === "archief" && Math.abs(y) > .2) rig.position.y = THREE.MathUtils.clamp(rig.position.y - y * dt * 1.2, -4, 5);
      }
    }
  } else {
    const x = (toets.d ? 1 : 0) - (toets.a ? 1 : 0), y = (toets.w ? 1 : 0) - (toets.s ? 1 : 0);
    if (x || y) loop(x, y, dt);
    if (modus === "archief") rig.position.y += ((toets.e ? 1 : 0) - (toets.q ? 1 : 0)) * dt * 1.2;
  }
}
function loop(x, y, dt) {
  if (modus === "katheder") return;               // achter de katheder blijf je staan
  camera.getWorldQuaternion(_q); _f.set(0, 0, -1).applyQuaternion(_q); _f.y = 0; _f.normalize();
  _u.set(-_f.z, 0, _f.x);
  rig.position.addScaledVector(_f, y * dt * 1.8).addScaledVector(_u, x * dt * 1.8);
}
function draai(hoek) {
  camera.getWorldPosition(_p);
  rig.position.sub(_p).applyAxisAngle(new THREE.Vector3(0, 1, 0), hoek).add(_p);
  rig.rotation.y += hoek;
}
// zonder bril: slepen = kijken, WASD = lopen, klik = kiezen
const toets = {}; let kijk = { yaw: 0, pitch: 0 }, sleep = null;
addEventListener("keydown", e => {
  if (!modus || renderer.xr.isPresenting) return;
  const k = e.key.toLowerCase(); toets[k] = true;
  if (e.code === "Space") { e.preventDefault(); if (!e.repeat) schakelSpreken(true); }
  if (k === "g" && !e.repeat) tikStok(null);
  if (k === "m" && !e.repeat) { if (paneel.m.visible && modus !== "katheder") paneel.m.visible = false; else { MODI[modus].menu?.(); paneelVoor(1.1, .2); } }
  if (k === "escape") stoppen();
});
addEventListener("keyup", e => { toets[e.key.toLowerCase()] = false; if (e.code === "Space" && modus) schakelSpreken(false); });
canvas.addEventListener("pointerdown", e => { sleep = { x: e.clientX, y: e.clientY, bewogen: 0 }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener("pointermove", e => {
  const muis = new THREE.Vector2(e.clientX / innerWidth * 2 - 1, -e.clientY / innerHeight * 2 + 1);
  if (!sleep) { raycaster.setFromCamera(muis, camera); const h = paneel.m.visible && raycaster.intersectObject(paneel.m)[0]; paneel.zweef(h ? paneel.raak(h.uv) : -1); return; }
  const dx = e.clientX - sleep.x, dy = e.clientY - sleep.y; sleep.x = e.clientX; sleep.y = e.clientY; sleep.bewogen += Math.abs(dx) + Math.abs(dy);
  kijk.yaw -= dx * .004; kijk.pitch = THREE.MathUtils.clamp(kijk.pitch - dy * .004, -1.3, 1.3);
  camera.rotation.set(kijk.pitch, kijk.yaw, 0, "YXZ");
});
canvas.addEventListener("pointerup", e => {
  if (sleep && sleep.bewogen < 6) { raycaster.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, -e.clientY / innerHeight * 2 + 1), camera); kiezen(raycaster); }
  sleep = null;
});

// ═════════════════════════════════════════════════════════════════════
//  de lus
// ═════════════════════════════════════════════════════════════════════
let vorigeT = klok();
renderer.setAnimationLoop(() => {
  const nu = klok(), dt = Math.min(.1, nu - vorigeT); vorigeT = nu;
  U.uTijd.value = nu;
  if (modus) {
    bewegen(dt);
    if (renderer.xr.isPresenting) {
      knoppenXR();
      for (const c of controllers) {          // stralen: alleen zichtbaar als ze iets raken (in gehoor: nooit)
        raycaster.setFromXRController(c);
        const h = paneel.m.visible && raycaster.intersectObject(paneel.m)[0];
        c.userData.straal.visible = modus !== "gehoor" || !!h;
        c.userData.straal.scale.z = h ? h.distance : 2.5;
        if (h) paneel.zweef(paneel.raak(h.uv));
      }
    }
    MODI[modus].tik?.(nu, dt);
    camera.getWorldPosition(_p);
    for (const m of namen) {     // naamkaartjes: altijd leesbaar, ook achter in de zaal
      const f = (nu - m.userData.t) / m.userData.duur;
      m.material.opacity = f < 0 || f > 1 ? 0 : Math.min(1, (1 - f) * 2.2) * .9;
      if (m.material.opacity) { kijkNaar(m); m.scale.setScalar(Math.max(1, m.position.distanceTo(_p) / 4.5)); }
    }
    if (kaart.material.opacity && nu > kaartTot) kaart.material.opacity = Math.max(0, kaart.material.opacity - dt);
    if (groot.material.opacity) kijkNaar(groot);
    if (modus === "archief") {
      camera.getWorldPosition(_p);
      themaLabels.forEach((l, i) => { const d = themaPos[i].distanceTo(_p); l.material.opacity = THREE.MathUtils.clamp(1.1 - d / 22, .18, .85); kijkNaar(l); });
    }
    if (ac) luisteraar();
  }
  renderer.render(scene, camera);
});

// ═════════════════════════════════════════════════════════════════════
//  starten, stoppen, lobby
// ═════════════════════════════════════════════════════════════════════
function hud(t) { $("hud").textContent = t; $("hud").hidden = !t || renderer.xr.isPresenting; }
async function start(m) {
  audio();
  if (modus) MODI[modus].stop?.();
  modus = m; kaart.material.opacity = 0; groot.material.opacity = 0;
  if (ster) { scene.remove(ster); ster = null; }
  if (!renderer.xr.isPresenting) { kijk = { yaw: 0, pitch: m === "katheder" ? -.12 : 0 }; camera.rotation.set(kijk.pitch, 0, 0, "YXZ"); camera.position.set(0, 1.6, 0); }
  await MODI[m].begin();
}
async function betreden(m) {
  if (!pakket) return;
  audio();
  if ($("stemaan").checked && !mic) micToestemming();      // niet wachten: de VR-sessie moet in dezelfde klik starten
  $("lobby").hidden = true;
  if (navigator.xr && await navigator.xr.isSessionSupported?.("immersive-vr").catch(() => false)) {
    try {
      const sessie = await navigator.xr.requestSession("immersive-vr", { optionalFeatures: ["local-floor", "bounded-floor", "hand-tracking"] });
      await renderer.xr.setSession(sessie);
      sessie.addEventListener("end", stoppen);
      camera.rotation.set(0, 0, 0);
    } catch (e) { console.warn("geen VR-sessie:", e); }
  }
  if (!renderer.xr.isPresenting) hud("slepen = kijken · WASD = lopen · klik = kiezen · G = tikken · M = menu · spatie = spreken · Esc = terug");
  start(m);
}
function stoppen() {
  if (modus) MODI[modus].stop?.();
  modus = null; ++bezig; $("lobby").hidden = false; $("hud").hidden = true;
  if (renderer.xr.isPresenting) renderer.xr.getSession()?.end();
  if (zaaltoon) zaaltoon.gain.gain.value = .05;
}
for (const b of document.querySelectorAll("[data-modus]")) b.addEventListener("click", () => betreden(b.dataset.modus));
$("stemaan").addEventListener("change", async e => { if (e.target.checked && !(await micToestemming())) { e.target.checked = false; $("stand").textContent = "Geen microfoon: geef toestemming in de browser."; } });

// pakket laden, en alles offline beschikbaar maken via de service worker
async function laden() {
  try { pakket = await (await fetch("/kamer/vr/pakket.json")).json(); }
  catch { $("stand").textContent = "Het pakket kon niet laden. Ben je online geweest op deze bril?"; return; }
  bouwArchief();
  const n = Object.keys(pakket.stemmen).length;
  $("stand").innerHTML = `<b>${n.toLocaleString("nl-NL")}</b> stemmen · <b>${pakket.voorbeelden.length}</b> uitspraken · ${pakket.ruimte?.clusters?.length || 0} thema's`;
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
window.ek = { pakket: () => pakket, start, betreden, K, A, G, puls, zetels };   // voor de console

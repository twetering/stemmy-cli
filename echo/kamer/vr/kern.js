// De motor onder Echokamer VR en De Tafel: een donkere ruimte van lijnen die alleen oplichten waar
// geluid ze raakt, binaurale stemmen (HRTF; de luisteraar is je hoofd), een polsmenu, knoppen die je
// kunt aanraken, trillen, lopen en draaien, en live verstaan van je eigen stem.
import * as THREE from "/kamer/vr/lib/three.module.js";
export { THREE };

export const $ = id => document.getElementById(id);
export const klok = () => performance.now() / 1000;
export const wacht = ms => new Promise(r => setTimeout(r, ms));
export const kies = a => a[Math.floor(Math.random() * a.length)];
export const schud = a => [...a].sort(() => Math.random() - .5);
export const datum = (iso, o = { day: "numeric", month: "long", year: "numeric" }) => new Date(iso).toLocaleDateString("nl-NL", o);
export const kaal = naam => (naam || "onbekende spreker").replace(/\s*\(.*$/, "");
export const SERIF = '"Iowan Old Style",Georgia,"Noto Serif",serif', SANS = 'system-ui,"Noto Sans",sans-serif';
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ═════════════════════════════════════════════════════════════════════
//  scène
// ═════════════════════════════════════════════════════════════════════
export const canvas = $("zaal");
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType("local-floor");
renderer.xr.setFoveation?.(.5);
export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050506);
export const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, .05, 300);
camera.position.set(0, 1.6, 0);
export const rig = new THREE.Group(); rig.add(camera); scene.add(rig);
addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
const _p = V(), _q = new THREE.Quaternion(), _f = V(), _u = V();
export const hoofd = () => camera.getWorldPosition(V());
// een plek voor je uit, op ooghoogte (± hoger), alleen horizontaal gedraaid
export function voorJe(afstand, hoger = 0) {
  camera.getWorldPosition(_p); camera.getWorldQuaternion(_q);
  _f.set(0, 0, -1).applyQuaternion(_q); _f.y = 0; _f.normalize();
  return _p.clone().addScaledVector(_f, afstand).add(V(0, hoger, 0));
}

// ── echolocatie: elke klank zendt een golf uit die de lijnen even laat oplichten ──
const N_PULS = 24;
export const U = {
  uTijd: { value: 0 },
  uPuls: { value: Array.from({ length: N_PULS }, () => new THREE.Vector4(0, -999, 0, -999)) },
  uSterk: { value: new Array(N_PULS).fill(0) },
  uBasis: { value: .04 },
};
let pulsI = 0;
export function puls(pos, sterk = 1, over = 0) {
  const zet = () => {
    U.uPuls.value[pulsI].set(pos.x, pos.y, pos.z, klok()); U.uSterk.value[pulsI] = sterk;
    pulsI = (pulsI + 1) % N_PULS;
  };
  over > 0 ? setTimeout(zet, over * 1000) : zet();
}
export const ECHO = `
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
export function lijnMateriaal(kleur = 0xefe8dc, eigen = 1) {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uKleur: { value: new THREE.Color(kleur) }, uEigen: { value: eigen } },
    vertexShader: `varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${ECHO} uniform vec3 uKleur; uniform float uEigen; varying vec3 vW;
      void main() { float a = clamp(uBasis * uEigen + echo(vW), 0., 1.); if (a < .003) discard; gl_FragColor = vec4(uKleur * a, 1.); }`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
}
export function lijnen(segmenten, materiaal) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(segmenten, 3));
  return new THREE.LineSegments(g, materiaal);
}
export function poly(punten, uit) { for (let i = 0; i < punten.length - 1; i++) uit.push(...punten[i], ...punten[i + 1]); }
export function cirkel(c, r, h, n = 48) { const p = []; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2; p.push([c.x + Math.cos(a) * r, h, c.z + Math.sin(a) * r]); } return p; }
export function doos(x0, x1, y0, y1, z0, z1, uit) {
  const p = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], q = p.map(([a, , c]) => [a, y1, c]);
  for (let i = 0; i < 4; i++) uit.push(...p[i], ...p[(i + 1) % 4], ...q[i], ...q[(i + 1) % 4], ...p[i], ...q[i]);
}
// stippen die oplichten als er geluid langskomt (de sterren van het archief, de zinnen boven de tafel)
export function stippenMateriaal(helder = .16) {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uHelder: { value: helder } },
    vertexShader: `attribute vec3 aKleur; attribute float aGrootte; varying vec3 vW; varying vec3 vK;
      void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vK = aKleur; vec4 mv = viewMatrix * w;
        gl_Position = projectionMatrix * mv; gl_PointSize = clamp(aGrootte * 1100. / -mv.z, 2., 70.); }`,
    fragmentShader: `${ECHO} uniform float uHelder; varying vec3 vW; varying vec3 vK;
      void main() { float r = length(gl_PointCoord - .5); if (r > .5) discard;
        float a = clamp(uHelder + uBasis * 2. + echo(vW) * 1.3, 0., 1.) * smoothstep(.5, .05, r);
        gl_FragColor = vec4(mix(vec3(.94, .91, .86), vK, .75) * a, 1.); }`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
}

// ── tekst op een vlak (canvas-textuur) ──
export function tekstVlak(b, h, px = 1024) {
  const c = document.createElement("canvas"); c.width = px; c.height = Math.round(px * h / b);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(b, h),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, opacity: 0 }));
  m.userData = { c, ctx: c.getContext("2d"), tex };
  m.renderOrder = 5;
  return m;
}
const font = r => `${r.stijl || ""} ${r.grootte}px ${r.serif ? SERIF : SANS}`;
function regelsVan(ctx, tekst, max) {
  const rij = []; let lijn = "";
  for (const w of String(tekst).split(" ")) { const t = lijn ? lijn + " " + w : w; if (ctx.measureText(t).width > max && lijn) { rij.push(lijn); lijn = w; } else lijn = t; }
  rij.push(lijn); return rij;
}
// gecentreerde regels (o.links = links uitgelijnd); r: {tekst, grootte, serif, stijl, kleur, spatie, max, marge}
export function schrijf(m, regels, o = {}) {
  const { c, ctx, tex } = m.userData;
  ctx.clearRect(0, 0, c.width, c.height);
  if (o.achter) { ctx.fillStyle = o.achter; ctx.beginPath(); ctx.roundRect(4, 4, c.width - 8, c.height - 8, o.rond ?? 28); ctx.fill(); }
  ctx.textAlign = o.links ? "left" : "center"; ctx.textBaseline = "middle";
  const x = o.links ? c.width * .05 : c.width / 2, max = c.width * (o.links ? .9 : .92);
  const blokken = regels.map(r => { ctx.font = font(r); if ("letterSpacing" in ctx) ctx.letterSpacing = `${r.spatie || 0}px`; const rij = regelsVan(ctx, r.tekst, max); return { r, rij: rij.slice(0, r.max || 6), af: rij.length > (r.max || 6) }; });
  const lh = r => r.grootte * (r.marge ?? 1.3);
  const totaal = blokken.reduce((a, b) => a + b.rij.length * lh(b.r) + (b.r.na ?? 0), 0);
  let y = o.boven ?? c.height / 2 - totaal / 2;
  for (const { r, rij, af } of blokken) {
    ctx.font = font(r); ctx.fillStyle = r.kleur || "#efe8dc"; if ("letterSpacing" in ctx) ctx.letterSpacing = `${r.spatie || 0}px`;
    rij.forEach((l, i) => { ctx.fillText(l + (af && i === rij.length - 1 ? "…" : ""), x, y + lh(r) / 2); y += lh(r); });
    y += r.na ?? 0;
  }
  tex.needsUpdate = true;
}
export function kijkNaar(m) { camera.getWorldPosition(_p); m.lookAt(_p); }

// ═════════════════════════════════════════════════════════════════════
//  geluid: binauraal (HRTF), de ruimte als galm, de luisteraar = je hoofd
// ═════════════════════════════════════════════════════════════════════
export let ac = null, uit = null, galmIn = null, ruis = null;
export const actief = new Set();
const buffers = new Map();
export const bron = { clip: id => `/kamer/clip/${id}`, galm: 2.7, ruis: .05 };
export function audio() {
  if (ac) { if (ac.state === "suspended") ac.resume(); return; }
  ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: "interactive" });
  uit = ac.createDynamicsCompressor(); uit.threshold.value = -16; uit.ratio.value = 3.5; uit.connect(ac.destination);
  const galm = ac.createConvolver(); galm.buffer = impuls(bron.galm);
  galmIn = ac.createGain(); const gg = ac.createGain(); gg.gain.value = .5;
  galmIn.connect(galm).connect(gg).connect(uit);
  // de ruimte is nooit helemaal stil: bruine ruis, ver weg
  const n = ac.sampleRate * 4, b = ac.createBuffer(2, n, ac.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let v = 0; for (let i = 0; i < n; i++) { v = (v + (Math.random() * 2 - 1) * .02) * .998; d[i] = v * 3; } }
  const s = ac.createBufferSource(); s.buffer = b; s.loop = true;
  const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 380;
  ruis = ac.createGain(); ruis.gain.value = bron.ruis; s.connect(lp).connect(ruis).connect(uit); s.start();
}
function impuls(sec) {
  const n = Math.round(ac.sampleRate * sec), b = ac.createBuffer(2, n, ac.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let lp = 0;
    for (let i = 0; i < n; i++) { const t = i / ac.sampleRate; lp = lp * .55 + (Math.random() * 2 - 1) * .45; d[i] = t < .018 ? 0 : lp * Math.exp(-t * 2.9 * 2.7 / sec) * .9; }
    for (const [ms, g] of [[19, .55], [31, .4], [44, .32], [67, .24], [93, .18], [131, .12]]) d[Math.round((ms + (c ? 3.7 : 0)) / 1000 * ac.sampleRate)] += g * (c ? -1 : 1);
  }
  return b;
}
export function laad(id) {
  if (!buffers.has(id)) buffers.set(id, fetch(bron.clip(id))
    .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
    .then(a => ac.decodeAudioData(a))
    .catch(e => { buffers.delete(id); throw e; }));
  return buffers.get(id);
}
export function zetPanner(p, pos) {
  if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; }
  else p.setPosition(pos.x, pos.y, pos.z);
}
// één stem op een plek; filter = lowpass (Hz); nat = hoeveel galm; soort = om later te kunnen stoppen of dempen
export function speel(buf, pos, o = {}) {
  const b = ac.createBufferSource(); b.buffer = buf;
  if (o.snelheid) b.playbackRate.value = o.snelheid;
  const g = ac.createGain(); g.gain.value = o.gain ?? 1;
  const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = o.filter ?? 18000;
  const p = ac.createPanner();
  p.panningModel = "HRTF"; p.distanceModel = "inverse"; p.refDistance = o.ref ?? 1.6; p.rolloffFactor = o.rolloff ?? 1; p.maxDistance = 80;
  zetPanner(p, pos);
  b.connect(lp).connect(g).connect(p).connect(uit);
  camera.getWorldPosition(_p);
  const nat = ac.createGain(); nat.gain.value = (o.nat ?? .3) * (1 + pos.distanceTo(_p) / 7);
  g.connect(nat).connect(galmIn);
  const start = ac.currentTime + (o.over ?? 0);
  b.start(start, o.vanaf ?? 0, o.duur);
  const v = { bron: b, g, lp, p, nat, pos: pos.clone(), basis: o.gain ?? 1, start, eind: start + (o.duur ?? buf.duration) / (o.snelheid || 1), soort: o.soort, id: o.id };
  actief.add(v); b.onended = () => { actief.delete(v); o.klaar?.(); };
  return v;
}
export function stilte(soort) { for (const v of actief) if (!soort || v.soort === soort) { try { v.bron.stop(); } catch {} actief.delete(v); } }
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
// korte klanken zonder clip: tik (stok), mis (dof), ding (goed), knop (klik)
export function klank(pos, soort = "tik", gain) {
  const lengte = { tik: .05, mis: .32, ding: 1.2, knop: .03, fout: .45, bonk: .16 }[soort];
  const n = Math.round(ac.sampleRate * lengte), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) {
    const t = i / ac.sampleRate, s = Math.sin;
    d[i] = soort === "bonk" ? (Math.random() * 2 - 1) * Math.exp(-t * 110) * .35 + s(t * 2 * Math.PI * (120 + 60 * Math.exp(-t * 30))) * Math.exp(-t * 32) * .9
      : soort === "tik" ? (Math.random() * 2 - 1) * Math.exp(-t * 140) + s(t * 2 * Math.PI * 1900) * Math.exp(-t * 90) * .5
      : soort === "knop" ? (Math.random() * 2 - 1) * Math.exp(-t * 400) * .6 + s(t * 2 * Math.PI * 3200) * Math.exp(-t * 300) * .3
      : soort === "ding" ? (s(t * 2 * Math.PI * 880) + s(t * 2 * Math.PI * 1320) * .5 + s(t * 2 * Math.PI * 1760) * .25) * Math.exp(-t * 3.5) * .35
      : soort === "fout" ? (s(t * 2 * Math.PI * 140) + s(t * 2 * Math.PI * 147)) * Math.exp(-t * 6) * .4
      : s(t * 2 * Math.PI * (95 - t * 120)) * Math.exp(-t * 9) * .9;
  }
  return speel(b, pos, { gain: gain ?? (soort === "tik" ? .9 : .7), nat: soort === "tik" ? 1.4 : .5, ref: 1 });
}

// ═════════════════════════════════════════════════════════════════════
//  panelen: polsmenu, borden in de ruimte, naamkaartjes, kaartjes, grote tekst
// ═════════════════════════════════════════════════════════════════════
export const panelen = [];
export class Paneel {
  constructor(b, h, px = 1024) {
    this.m = tekstVlak(b, h, px); this.m.material.opacity = 1; this.m.userData.paneel = this; this.m.visible = false;
    this.W = this.m.userData.c.width; this.H = this.m.userData.c.height;
    this.knoppen = []; this.hover = -1; this.kop = []; this.rand = true; panelen.push(this); scene.add(this.m);
  }
  zet(kop, knoppen) { this.kop = kop; this.knoppen = knoppen; this.hover = -1; this.teken(); return this; }
  teken() {
    const { ctx, tex } = this.m.userData, W = this.W, H = this.H;
    ctx.clearRect(0, 0, W, H);
    if (this.rand) { ctx.fillStyle = "rgba(12,13,15,.9)"; ctx.strokeStyle = "rgba(239,232,220,.18)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(4, 4, W - 8, H - 8, 30); ctx.fill(); ctx.stroke(); }
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    let y = this.kopY ?? 58;
    for (const r of this.kop) {
      ctx.font = font(r); ctx.fillStyle = r.kleur || "#efe8dc"; if ("letterSpacing" in ctx) ctx.letterSpacing = `${r.spatie || 0}px`;
      for (const l of regelsVan(ctx, r.tekst, W * .9).slice(0, r.max || 2)) { ctx.fillText(l, W / 2, y); y += r.grootte * 1.3; }
      y += r.na ?? 6;
    }
    this.knoppen.forEach((k, i) => {
      const aan = i === this.hover, x = k.x, y = k.y;
      ctx.fillStyle = k.kleur ? k.kleur : k.vol ? (aan ? "rgba(127,227,196,.34)" : "rgba(127,227,196,.16)") : aan ? "rgba(239,232,220,.16)" : "rgba(239,232,220,.04)";
      ctx.strokeStyle = k.gekozen ? "#7fe3c4" : aan ? "rgba(239,232,220,.85)" : "rgba(239,232,220,.28)"; ctx.lineWidth = k.gekozen ? 5 : 3;
      ctx.beginPath(); ctx.roundRect(x, y, k.w, k.h, Math.min(k.h / 2, 40)); ctx.fill(); ctx.stroke();
      ctx.font = `${k.italic ? "italic " : ""}${k.grootte || 34}px ${k.italic ? SERIF : SANS}`;
      if ("letterSpacing" in ctx) ctx.letterSpacing = k.italic ? "0px" : "3px";
      ctx.fillStyle = k.gekozen || aan ? "#7fe3c4" : k.dim ? "#8d867a" : "#efe8dc";
      const r = regelsVan(ctx, k.tekst, k.w - 30).slice(0, 2), lh = (k.grootte || 34) * 1.15;
      r.forEach((l, j) => ctx.fillText(l, x + k.w / 2, y + k.h / 2 + 2 + (j - (r.length - 1) / 2) * lh));
      if (k.onder) { ctx.font = `22px ${SANS}`; ctx.fillStyle = "#8d867a"; ctx.fillText(k.onder, x + k.w / 2, y + k.h - 18); }
    });
    tex.needsUpdate = true;
  }
  raak(uv) {
    const x = uv.x * this.W, y = (1 - uv.y) * this.H;
    return this.knoppen.findIndex(k => !k.geen && x >= k.x && x <= k.x + k.w && y >= k.y && y <= k.y + k.h);
  }
  zweef(i) { if (i !== this.hover) { this.hover = i; this.teken(); } }
}
// knoppen in een raster: rij van n knoppen over de breedte van een paneel
export function rij(knoppen, y, h, { W = 1024, marge = 50, tussen = 18 } = {}) {
  const w = (W - 2 * marge - tussen * (knoppen.length - 1)) / knoppen.length;
  return knoppen.map((k, i) => ({ grootte: 30, ...k, x: marge + i * (w + tussen), y, w, h }));
}

// het polsmenu: in de bril zweeft het boven je linkerhand, zonder bril staat het voor je
export const menu = new Paneel(.84, .63, 1024);
const grips = [0, 1].map(i => {
  const g = renderer.xr.getControllerGrip(i); rig.add(g);
  g.addEventListener("connected", e => { g.userData.hand = e.data.handedness; g.userData.bron = e.data; });
  g.addEventListener("disconnected", () => { g.userData.hand = null; g.userData.bron = null; });
  return g;
});
const greep = hand => grips.find(g => g.userData.hand === hand && g.userData.bron);
let menuPols = false;
export function toonMenu() {
  menu.m.visible = true;
  menuPols = renderer.xr.isPresenting && !!greep("left");
  if (menuPols) menu.m.scale.setScalar(.38);
  else { menu.m.scale.setScalar(renderer.xr.isPresenting ? .7 : 1); menu.m.position.copy(voorJe(renderer.xr.isPresenting ? .62 : 1.05, renderer.xr.isPresenting ? -.22 : -.05)); kijkNaar(menu.m); }
  toonHints();
}
export const verbergMenu = () => { menu.m.visible = false; };

// hints bij de controllers (zoals in Quest-spellen): welke knop wat doet, verdwijnen vanzelf
const hints = grips.map(() => { const m = tekstVlak(.2, .11, 512); scene.add(m); return m; });
let hintTot = 0;
export const hintTekst = { left: [], right: [] };
export function toonHints(sec = 14) { hintTot = klok() + sec; }

// naamkaartjes boven wie spreekt
const namen = Array.from({ length: 10 }, () => { const m = tekstVlak(1.4, .2, 512); scene.add(m); m.userData.t = -9; return m; });
let naamI = 0;
export const naamStijl = { schaal: 1, serif: false };
export function naam(pos, tekst, duur = 2.4, kleur) {
  const m = namen[naamI = (naamI + 1) % namen.length];
  schrijf(m, [naamStijl.serif ? { tekst, grootte: 44, serif: true, stijl: "italic", kleur } : { tekst: tekst.toUpperCase(), grootte: 32, spatie: 4, kleur }]);
  m.position.copy(pos).add(V(0, .38 * naamStijl.schaal, 0)); m.userData.t = klok(); m.userData.duur = duur;
  return m;
}
export const verbergNamen = () => { for (const m of namen) m.userData.t = -9; };
// grote tekst: wat er geroepen wordt
export const groot = tekstVlak(9, 2.2, 1536); scene.add(groot);
export function zegGroot(woord, onder, pos = null) {
  schrijf(groot, [{ tekst: woord, grootte: 116, serif: true, spatie: 6, max: 2 }, ...(onder ? [{ tekst: onder, grootte: 38, spatie: 6, kleur: "#8d867a" }] : [])]);
  groot.position.copy(pos || voorJe(7, 1.4)); groot.material.opacity = .95; kijkNaar(groot);
}
// kaartje met regels, op leesafstand
export const kaart = tekstVlak(1.1, .62, 1024); scene.add(kaart);
let kaartTot = 0;
export function toonKaart(regels, pos = null, sec = 10) {
  schrijf(kaart, regels, { links: true, achter: "rgba(12,13,15,.9)" });
  kaart.position.copy(pos || voorJe(1.25, -.12)); kijkNaar(kaart); kaart.material.opacity = 1; kaartTot = klok() + sec;
}

// knoppen in de ruimte die je kunt aanraken met je controller (of aanwijzen + trigger)
export const knoppen3d = [];   // {pos (wereld), r, actie, obj}

// ═════════════════════════════════════════════════════════════════════
//  besturing: controllers of muis en toetsen; de app vult `invoer` in
// ═════════════════════════════════════════════════════════════════════
export const invoer = {
  kies: ray => false,          // trigger op iets dat geen paneel is
  stok: pos => {},             // knijpen
  spreek: aan => {},           // A/X vast, of spatie
  menu: () => toonMenu(),      // B/Y of M
  tik: (nu, dt) => {},         // elke frame
  terug: () => {},             // Esc
  lopen: true, vliegen: false, draaien: true, snelheid: 1.8,
};
export const raycaster = new THREE.Raycaster();
export const controllers = [0, 1].map(i => {
  const c = renderer.xr.getController(i);
  const g = new THREE.BufferGeometry().setFromPoints([V(0, 0, 0), V(0, 0, -1)]);
  const straal = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x7fe3c4, transparent: true, opacity: .55 }));
  straal.scale.z = 2.5; c.add(straal); c.userData.straal = straal;
  c.addEventListener("connected", e => { c.userData.bron = e.data; });
  c.addEventListener("disconnected", () => { c.userData.bron = null; });
  c.addEventListener("selectstart", () => { raycaster.setFromXRController(c); kiezen(raycaster, c); });
  c.addEventListener("squeezestart", () => { const p = V(); c.getWorldPosition(p); p.y = Math.max(.05, p.y - .9); tril(c, .5, 30); invoer.stok(p); });
  rig.add(c); return c;
});
export function tril(c, sterk = .4, ms = 25) {
  const lijst = c ? [c] : controllers;
  for (const x of lijst) x.userData.bron?.gamepad?.hapticActuators?.[0]?.pulse?.(sterk, ms);
}
function raakPaneel(ray) {
  let best = null;
  for (const p of panelen) {
    if (!p.m.visible || !p.knoppen.length) continue;
    const h = ray.intersectObject(p.m)[0];
    if (h && (!best || h.distance < best.h.distance)) best = { p, h };
  }
  return best;
}
function kiezen(ray, c) {
  audio();
  const r = raakPaneel(ray);
  if (r) {
    const i = r.p.raak(r.h.uv);
    if (i >= 0) { tril(c, .35, 20); klank(r.h.point, "knop", .5); r.p.knoppen[i].actie(); }
    return;
  }
  for (const k of knoppen3d) {
    if (k.obj?.visible === false) continue;
    const d = ray.ray.distanceToPoint(k.pos);
    if (d < k.r * 1.4 && ray.ray.origin.distanceTo(k.pos) < 4) { tril(c, .5, 30); k.actie(); return; }
  }
  invoer.kies(ray, c);
}
const vorige = new Map();
function knoppenXR() {
  for (const c of controllers) {
    const gp = c.userData.bron?.gamepad; if (!gp) continue;
    const was = vorige.get(c) || [], nu = gp.buttons.map(b => b.pressed);
    if (nu[4] && !was[4]) { tril(c, .3, 20); invoer.spreek(true); }
    if (!nu[4] && was[4]) invoer.spreek(false);
    if (nu[5] && !was[5]) { tril(c, .25, 15); menu.m.visible ? verbergMenu() : invoer.menu(); }
    vorige.set(c, nu);
  }
  // aanraken: een knop in de ruimte indrukken met de punt van je controller
  for (const g of grips) {
    if (!g.userData.bron) continue;
    g.getWorldPosition(_p);
    for (const k of knoppen3d) {
      const binnen = k.obj?.visible !== false && _p.distanceTo(k.pos) < k.r;
      const sleutel = "in" + grips.indexOf(g);
      if (binnen && !k[sleutel]) { tril(controllers[grips.indexOf(g)], .7, 40); k.actie(); }
      k[sleutel] = binnen;
    }
  }
}
let draaiKlaar = true;
function bewegen(dt) {
  if (renderer.xr.isPresenting) {
    for (const c of controllers) {
      const b = c.userData.bron, ax = b?.gamepad?.axes; if (!ax || ax.length < 4) continue;
      const [x, y] = [ax[2], ax[3]];
      if (b.handedness === "left" && Math.hypot(x, y) > .15) loop(x, -y, dt);
      if (b.handedness === "right" && invoer.draaien) {
        if (Math.abs(x) > .7 && draaiKlaar) { draai(-Math.sign(x) * Math.PI / 6); draaiKlaar = false; }
        if (Math.abs(x) < .3) draaiKlaar = true;
        if (invoer.vliegen && Math.abs(y) > .25) rig.position.y = THREE.MathUtils.clamp(rig.position.y - y * dt * 1.2, invoer.minY ?? -4, 6);
      }
    }
  } else {
    const x = (toets.d ? 1 : 0) - (toets.a ? 1 : 0), y = (toets.w ? 1 : 0) - (toets.s ? 1 : 0);
    if (x || y) loop(x, y, dt);
    if (invoer.vliegen) rig.position.y = THREE.MathUtils.clamp(rig.position.y + ((toets.e ? 1 : 0) - (toets.q ? 1 : 0)) * dt * 1.2, invoer.minY ?? -4, 6);
  }
}
function loop(x, y, dt) {
  if (!invoer.lopen) return;
  camera.getWorldQuaternion(_q); _f.set(0, 0, -1).applyQuaternion(_q); _f.y = 0; _f.normalize();
  _u.set(-_f.z, 0, _f.x);
  rig.position.addScaledVector(_f, y * dt * invoer.snelheid).addScaledVector(_u, x * dt * invoer.snelheid);
}
export function draai(hoek) {
  camera.getWorldPosition(_p);
  rig.position.sub(_p).applyAxisAngle(V(0, 1, 0), hoek).add(_p);
  rig.rotation.y += hoek;
}
// zet je op een plek, met je blik in een richting (werkt ook in de bril: je echte hoofd telt mee)
export function plaats(pos, kijkNaarPunt = null) {
  rig.rotation.set(0, 0, 0); rig.position.set(0, 0, 0); rig.updateMatrixWorld(true);
  if (!renderer.xr.isPresenting) { kijk = { yaw: 0, pitch: kijk.pitch }; camera.rotation.set(kijk.pitch, 0, 0, "YXZ"); camera.position.set(0, 1.6, 0); }
  camera.updateMatrixWorld(true);
  if (kijkNaarPunt) {
    camera.getWorldQuaternion(_q); _f.set(0, 0, -1).applyQuaternion(_q); _f.y = 0; _f.normalize();
    const doel = kijkNaarPunt.clone().sub(pos); doel.y = 0; doel.normalize();
    const hoek = Math.atan2(_f.x, _f.z) - Math.atan2(doel.x, doel.z);
    rig.rotation.y = -hoek;
  }
  rig.updateMatrixWorld(true); camera.getWorldPosition(_p);
  rig.position.x += pos.x - _p.x; rig.position.z += pos.z - _p.z; rig.position.y = pos.y;
}
// zonder bril: slepen = kijken, WASD = lopen, klik = kiezen
export const toets = {}; let kijk = { yaw: 0, pitch: 0 }, sleep = null;
export const actiefSpel = { aan: false };
addEventListener("keydown", e => {
  if (!actiefSpel.aan || renderer.xr.isPresenting) return;
  const k = e.key.toLowerCase(); toets[k] = true;
  if (e.code === "Space") { e.preventDefault(); if (!e.repeat) invoer.spreek(true); }
  if (k === "g" && !e.repeat) { const p = hoofd(); p.y = .1; invoer.stok(p); }
  if (k === "m" && !e.repeat) menu.m.visible ? verbergMenu() : invoer.menu();
  if (k === "escape") invoer.terug();
});
addEventListener("keyup", e => { toets[e.key.toLowerCase()] = false; if (e.code === "Space" && actiefSpel.aan) invoer.spreek(false); });
canvas.addEventListener("pointerdown", e => { sleep = { x: e.clientX, y: e.clientY, bewogen: 0 }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener("pointermove", e => {
  const muis = new THREE.Vector2(e.clientX / innerWidth * 2 - 1, -e.clientY / innerHeight * 2 + 1);
  if (!sleep) { raycaster.setFromCamera(muis, camera); const r = raakPaneel(raycaster); for (const p of panelen) p.zweef(r && r.p === p ? p.raak(r.h.uv) : -1); return; }
  const dx = e.clientX - sleep.x, dy = e.clientY - sleep.y; sleep.x = e.clientX; sleep.y = e.clientY; sleep.bewogen += Math.abs(dx) + Math.abs(dy);
  kijk.yaw -= dx * .004; kijk.pitch = THREE.MathUtils.clamp(kijk.pitch - dy * .004, -1.3, 1.3);
  camera.rotation.set(kijk.pitch, kijk.yaw, 0, "YXZ");
});
canvas.addEventListener("pointerup", e => {
  if (sleep && sleep.bewogen < 6) { raycaster.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, -e.clientY / innerHeight * 2 + 1), camera); kiezen(raycaster, null); }
  sleep = null;
});
export function kijkOmlaag(pitch) { if (!renderer.xr.isPresenting) { kijk.pitch = pitch; camera.rotation.set(kijk.pitch, kijk.yaw, 0, "YXZ"); } }

// ═════════════════════════════════════════════════════════════════════
//  de lus
// ═════════════════════════════════════════════════════════════════════
let vorigeT = klok();
renderer.setAnimationLoop(() => {
  const nu = klok(), dt = Math.min(.1, nu - vorigeT); vorigeT = nu;
  U.uTijd.value = nu;
  if (actiefSpel.aan) {
    bewegen(dt);
    camera.getWorldPosition(_p);
    if (renderer.xr.isPresenting) {
      knoppenXR();
      const wijst = new Map();
      for (const c of controllers) {          // stralen: alleen zichtbaar als ze iets raken, of als het spel ze wil
        raycaster.setFromXRController(c);
        const r = raakPaneel(raycaster);
        c.userData.straal.visible = invoer.stralen !== false || !!r;
        c.userData.straal.scale.z = r ? r.h.distance : 2.5;
        if (r && !wijst.has(r.p)) wijst.set(r.p, r.p.raak(r.h.uv));
      }
      for (const p of panelen) p.zweef(wijst.get(p) ?? -1);
      if (menu.m.visible && menuPols) {
        const g = greep("left");
        if (g) { g.getWorldPosition(menu.m.position); menu.m.position.y += .17; kijkNaar(menu.m); }
      }
      grips.forEach((g, i) => {     // hints bij de controllers
        const h = hints[i], hand = g.userData.hand, regels = hand && hintTekst[hand];
        const aan = regels?.length && nu < hintTot;
        h.material.opacity = aan ? Math.min(1, (hintTot - nu) / 1.5) * .95 : 0;
        if (aan) {
          if (h.userData.voor !== regels.join("|")) { schrijf(h, regels.map(t => ({ tekst: t, grootte: 34 })), { links: true, achter: "rgba(12,13,15,.75)", rond: 18 }); h.userData.voor = regels.join("|"); }
          g.getWorldPosition(h.position); h.position.y += .09; kijkNaar(h);
        }
      });
    }
    invoer.tik(nu, dt);
    for (const m of namen) {     // naamkaartjes: altijd leesbaar, ook ver weg
      const f = (nu - m.userData.t) / m.userData.duur;
      m.material.opacity = f < 0 || f > 1 ? 0 : Math.min(1, (1 - f) * 2.2) * .9;
      if (m.material.opacity) { kijkNaar(m); m.scale.setScalar(naamStijl.schaal * THREE.MathUtils.clamp(m.position.distanceTo(_p) / 4.5, .4, 2.6)); }
    }
    if (kaart.material.opacity && nu > kaartTot) kaart.material.opacity = Math.max(0, kaart.material.opacity - dt);
    if (groot.material.opacity) kijkNaar(groot);
    if (ac) luisteraar();
  }
  renderer.render(scene, camera);
});

// ═════════════════════════════════════════════════════════════════════
//  de bril in en uit
// ═════════════════════════════════════════════════════════════════════
export function hud(t) { const h = $("hud"); if (!h) return; h.textContent = t; h.hidden = !t || renderer.xr.isPresenting; }
export const HUD = "slepen = kijken · WASD = lopen · klik = kiezen · G = tikken · M = menu · spatie = spreken · Esc = terug";
export async function bril(opEinde) {
  audio();
  if (navigator.xr && await navigator.xr.isSessionSupported?.("immersive-vr").catch(() => false)) {
    try {
      const sessie = await navigator.xr.requestSession("immersive-vr", { optionalFeatures: ["local-floor", "bounded-floor", "hand-tracking"] });
      await renderer.xr.setSession(sessie);
      sessie.addEventListener("end", opEinde);
      camera.rotation.set(0, 0, 0);
    } catch (e) { console.warn("geen VR-sessie:", e); }
  }
  actiefSpel.aan = true;
  if (!renderer.xr.isPresenting) hud(HUD);
}
export function uitBril() {
  actiefSpel.aan = false; verbergMenu(); hud("");
  if (renderer.xr.isPresenting) renderer.xr.getSession()?.end();
}

// ═════════════════════════════════════════════════════════════════════
//  eigen stem: live verstaan (ElevenLabs realtime Scribe, sleutel via de server)
// ═════════════════════════════════════════════════════════════════════
const LIVE = "wss://api.elevenlabs.io/v1/speech-to-text/realtime";
export const stem = { mic: null, staat: "uit", niveau: 0 };     // staat: uit | vraagt | aan | geweigerd
let werker = null, opnemen = false, ruw = [], wachtrij = [], rest = new Float32Array(0), opweg = 0;
let lokaal = false, pcm16 = [], rijtje = [], ws = null, wsOpen = false, definitief = "", deel = "", opDef = null, sleutel = null, spraak = 0, stil = 0, opStil = null;
export async function micAan() {
  if (stem.mic) return true;
  if (!navigator.mediaDevices?.getUserMedia) { stem.staat = "geweigerd"; return false; }
  stem.staat = "vraagt";
  try {
    stem.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    stem.staat = "aan"; localStorage.setItem("ek-mic", "aan"); haalSleutel();
    return true;
  } catch { stem.staat = "geweigerd"; return false; }
}
export const kanSpreken = () => !!stem.mic && navigator.onLine;
// eerder toestemming gegeven? dan meteen aan, zonder vraag
export async function micAlsToegestaan() {
  try { const p = await navigator.permissions?.query({ name: "microphone" }); if (p?.state === "granted") return micAan(); } catch {}
  return false;
}
function haalSleutel() {
  sleutel = { t: Date.now(), p: fetch("/kamer/sleutel", { method: "POST" }).then(r => r.ok ? r.json() : {}).then(j => j.token || null).catch(() => null) };
}
function neemSleutel() { const s = sleutel && Date.now() - sleutel.t < 12 * 60e3 ? sleutel : (haalSleutel(), sleutel); sleutel = null; return s.p; }
async function micKlaar() {
  if (werker) return;
  await ac.audioWorklet.addModule("/kamer/werker.js");
  const b = ac.createMediaStreamSource(stem.mic);
  werker = new AudioWorkletNode(ac, "doorgeef");
  const s = ac.createGain(); s.gain.value = 0;
  b.connect(werker).connect(s).connect(ac.destination);
  werker.port.onmessage = e => {
    let som = 0; for (const v of e.data) som += v * v;           // niveau op het ritme van de audio, ook als het beeld hapert
    const n = THREE.MathUtils.clamp((10 * Math.log10(som / e.data.length + 1e-12) + 62) / 40, 0, 1);
    stem.niveau = Math.max(n, stem.niveau * .9);
    if (!opnemen) return;
    ruw.push(e.data); wachtrij.push(e.data); opweg += e.data.length;
    if (opweg >= ac.sampleRate / 10) verstuur(false);
    if (opStil) {           // automatisch stoppen: eerst spraak, dan anderhalve seconde stilte
      const t = ac.currentTime;
      if (n > .35) { spraak = spraak || t; stil = 0; }
      else if (spraak && t - spraak > .35) { stil = stil || t; if (t - stil > 1.4) { const k = opStil; opStil = null; k(); } }
    }
  };
}
// hoe luid je nu praat (0..1)
export const micNiveau = () => stem.niveau;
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
  if (pcm.length) pcm16.push(pcm);
  if (lokaal) return;                  // geen live verstaan: alleen bewaren, straks in één keer naar de server
  const u8 = new Uint8Array(pcm.buffer); let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  const m = JSON.stringify({ message_type: "input_audio_chunk", audio_base_64: btoa(s), commit, sample_rate: 16000 });
  if (wsOpen && ws) ws.send(m); else rijtje.push(m);
}
// begin met luisteren; opDeel(tekst) bij elk tussenresultaat; opKlaar() als je even stil bent (alleen bij autoStop)
export async function begSpreken({ opDeel, autoStop } = {}) {
  if (opnemen || !kanSpreken()) return false;
  audio(); await micKlaar();
  ruw = []; wachtrij = []; rijtje = []; pcm16 = []; lokaal = false; opweg = 0; rest = new Float32Array(0); definitief = ""; deel = ""; wsOpen = false;
  spraak = 0; stil = 0; opStil = autoStop || null; opnemen = true;
  const token = await neemSleutel();
  if (!opnemen) return false;
  if (!token) { lokaal = true; rijtje = []; haalSleutel(); return true; }      // geen live verstaan: we nemen op en laten het straks verstaan
  const sock = new WebSocket(`${LIVE}?model_id=scribe_v2_realtime&language_code=nl&audio_format=pcm_16000&commit_strategy=manual&token=${encodeURIComponent(token)}`);
  ws = sock;
  sock.onopen = () => { if (ws !== sock) return; wsOpen = true; for (const b of rijtje) sock.send(b); rijtje = []; };
  sock.onmessage = e => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.message_type === "partial_transcript") { if (m.text) deel = m.text; const t = (definitief + " " + deel).trim(); if (t) opDeel?.(t); }
    else if (m.message_type === "committed_transcript") { definitief = (definitief + " " + (m.text || "")).trim(); deel = ""; opDef?.(definitief); }
    else if (m.error || m.message_type?.includes("error")) opDef?.(null);
  };
  sock.onerror = sock.onclose = () => { if (ws === sock) { wsOpen = false; opDef?.(null); } };
  haalSleutel();                       // alvast de volgende
  return true;
}
export async function eindSpreken() {
  if (!opnemen) return null;
  await wacht(150); opnemen = false; opStil = null; verstuur(true);
  const duur = ruw.reduce((a, s) => a + s.length, 0) / ac.sampleRate;
  const eigen = duur > .3 ? ac.createBuffer(1, Math.round(duur * ac.sampleRate), ac.sampleRate) : null;
  if (eigen) { let o = 0; for (const s of ruw) { eigen.copyToChannel(s, 0, o); o += s.length; } }
  const sock = ws, tussen = (definitief + " " + deel).trim();
  let tekst = sock ? await new Promise(k => { opDef = k; setTimeout(() => k(null), 2500); }) : null;
  opDef = null; ws = null; sock?.close();
  // de laatste definitieve tekst is soms maar het staartje: neem dan wat we tussendoor hoorden
  if (!tekst || tekst.length < tussen.length * .7) tekst = tussen.length > (tekst || "").length ? tussen : tekst;
  // live verstaan werkte niet (geen sleutel, tegoed op, storing): de opname in één keer naar de server
  if (!tekst && eigen) {
    const j = await fetch("/kamer/verstaan?ui=vr", { method: "POST", headers: { "Content-Type": "audio/wav" }, body: wav(pcm16) })
      .then(r => r.json()).catch(() => ({}));
    tekst = j.tekst || "";
  }
  return { tekst: (tekst || "").trim(), eigen };
}
export const neemtOp = () => opnemen;
// tijdens een lange speech: het verstaan tussendoor vastleggen, en weten of het live verstaan nog loopt
export function bevestig() { if (opnemen && !lokaal && wsOpen) verstuur(true); }
export const liveVerstaan = () => opnemen && !lokaal && !!ws && wsOpen;
export const lokaalOpname = () => opnemen && lokaal;
// de laatste sec seconden van je eigen stem (tijdens het opnemen), om als echo terug te laten komen
export function staart(sec) {
  if (!opnemen || !ruw.length || !ac) return null;
  const n = Math.round(sec * ac.sampleRate), uit = new Float32Array(n); let o = n;
  for (let k = ruw.length - 1; k >= 0 && o > 0; k--) { const s = ruw[k], m = Math.min(s.length, o); uit.set(s.subarray(s.length - m), o - m); o -= m; }
  if (n - o < ac.sampleRate * .2) return null;
  const b = ac.createBuffer(1, n - o, ac.sampleRate); b.copyToChannel(uit.subarray(o), 0); return b;
}
function wav(stukken) {
  const n = stukken.reduce((a, s) => a + s.length, 0), buf = new ArrayBuffer(44 + n * 2), d = new DataView(buf);
  const z = (o, t) => [...t].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0)));
  z(0, "RIFF"); d.setUint32(4, 36 + n * 2, true); z(8, "WAVEfmt "); d.setUint32(16, 16, true); d.setUint16(20, 1, true);
  d.setUint16(22, 1, true); d.setUint32(24, 16000, true); d.setUint32(28, 32000, true); d.setUint16(32, 2, true);
  d.setUint16(34, 16, true); z(36, "data"); d.setUint32(40, n * 2, true);
  let o = 44; for (const s of stukken) for (const v of s) { d.setInt16(o, v, true); o += 2; }
  return new Blob([buf], { type: "audio/wav" });
}

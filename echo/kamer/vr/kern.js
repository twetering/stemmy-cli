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
// één letter voor alles: Geist (OFL), dun en ruim gespatieerd; meegeleverd, zodat de Quest niet op Noto terugvalt
export const SANS = '"Geist",system-ui,"Helvetica Neue",sans-serif', SERIF = SANS;
export const lettersKlaar = document.fonts ? Promise.race([document.fonts.load('300 40px "Geist"'), wacht(3000)]).catch(() => {}) : Promise.resolve();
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
scene.background = new THREE.Color(0x040509);
// een telefoon rechtop is smal: dan kijken we hoger en lager, zodat je opzij nog genoeg ziet
const MOBIEL = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) && !/OculusBrowser|Quest/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const beeldhoek = () => MOBIEL && innerWidth < innerHeight ? 92 : 72;
export const camera = new THREE.PerspectiveCamera(beeldhoek(), innerWidth / innerHeight, .05, 300);
camera.position.set(0, 1.6, 0);
export const rig = new THREE.Group(); rig.add(camera); scene.add(rig);
addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight; camera.fov = beeldhoek(); camera.updateProjectionMatrix();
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
// zacht lichtpuntje (één textuur voor alles wat gloeit)
let _gloed = null;
export function gloed() {
  if (_gloed) return _gloed;
  const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d");
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(.18, "rgba(255,255,255,.75)"); g.addColorStop(.45, "rgba(255,255,255,.18)"); g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); _gloed = new THREE.CanvasTexture(c); return _gloed;
}
export function tekstVlak(b, h, px = 1024) {
  const c = document.createElement("canvas"); c.width = px; c.height = Math.round(px * h / b);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(b, h),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, opacity: 0 }));
  m.userData = { c, ctx: c.getContext("2d"), tex };
  m.renderOrder = 5;
  return m;
}
const font = r => `${r.gewicht ?? (r.serif ? 300 : 400)} ${r.grootte}px ${SANS}`;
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
let wereld = null, wereldGalm = null;
export let ac = null, uit = null, galmIn = null, ruis = null, meng = null;      // meng: alles wat je hoort (ook om op te nemen)
export const actief = new Set();
const buffers = new Map();
export const bron = { clip: id => `/kamer/clip/${id}${NIEUW ? ".h" : ""}`, galm: 2.7, ruis: .05 };
export function audio() {
  if (ac) { if (ac.state === "suspended") ac.resume(); return; }
  ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: "interactive" });
  meng = ac.createGain(); meng.connect(ac.destination);
  uit = ac.createDynamicsCompressor(); uit.threshold.value = -16; uit.ratio.value = 3.5; uit.connect(meng);
  wereld = ac.createGain(); wereld.connect(uit);           // alles behalve de verteller: wijkt als de telefoon gaat
  galmIn = ac.createGain(); galmNu = null; ruimte("zaal", 0);
  wereldGalm = ac.createGain(); wereldGalm.connect(galmIn);
  // de ruimte is nooit helemaal stil: bruine ruis, ver weg
  const n = ac.sampleRate * 4, b = ac.createBuffer(2, n, ac.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let v = 0; for (let i = 0; i < n; i++) { v = (v + (Math.random() * 2 - 1) * .02) * .998; d[i] = v * 3; } }
  const s = ac.createBufferSource(); s.buffer = b; s.loop = true;
  const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 380;
  ruis = ac.createGain(); ruis.gain.value = bron.ruis; s.connect(lp).connect(ruis).connect(uit); s.start();
}
// in welke ruimte sta je? De galm vloeit over van de ene naar de andere. Een getal van 0 tot 1: van de grote zaal naar de droge echokamer
const RUIMTES = { zaal: [null, .5], echokamer: [.32, .42], leeg: [5.5, .8], archief: [4.2, .55] };
let galmNu = null;
export function ruimte(naam = "zaal", sec = 1.5) {
  if (!ac || galmNu?.naam === naam) return;
  let [duur, sterk] = RUIMTES[naam] || RUIMTES.zaal; duur ??= bron.galm;
  if (typeof naam === "number") { duur = bron.galm * Math.pow(RUIMTES.echokamer[0] / bron.galm, naam); sterk = .5 + (RUIMTES.echokamer[1] - .5) * naam; }
  const c = ac.createConvolver(), g = ac.createGain(), t = ac.currentTime; c.buffer = impuls(duur);
  galmIn.connect(c).connect(g).connect(uit); g.gain.value = sec ? 0 : sterk;
  if (sec) g.gain.setTargetAtTime(sterk, t, sec / 3);
  const oud = galmNu; galmNu = { naam, c, g };
  if (oud) { oud.g.gain.setTargetAtTime(0, t, sec / 3); setTimeout(() => { try { galmIn.disconnect(oud.c); oud.g.disconnect(); } catch {} }, sec * 1000 + 2500); }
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
    .then(b => { if (NIEUW) for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] *= .7; } return b; })      // .h-clips zijn allemaal even luid, en iets luider dan de oude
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
  let kop = b;                // o.hoog: ook de lage tonen eraf (een telefoonspeakertje)
  if (o.hoog) { const hp = ac.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = o.hoog; hp.Q.value = .9; b.connect(hp); kop = hp; }
  const p = ac.createPanner();
  p.panningModel = "HRTF"; p.distanceModel = "inverse"; p.refDistance = o.ref ?? 1.6; p.rolloffFactor = o.rolloff ?? 1; p.maxDistance = 80;
  zetPanner(p, pos);
  const verteller = o.soort === "verteller";
  kop.connect(lp).connect(g).connect(p).connect(verteller ? uit : wereld);
  camera.getWorldPosition(_p);
  const nat = ac.createGain(); nat.gain.value = (o.nat ?? .3) * (1 + pos.distanceTo(_p) / 7);
  g.connect(nat).connect(verteller ? galmIn : wereldGalm);
  const start = ac.currentTime + (o.over ?? 0);
  b.start(start, o.vanaf ?? 0, o.duur);
  const v = { bron: b, g, lp, p, nat, pos: pos.clone(), basis: o.gain ?? 1, start, eind: start + (o.duur ?? buf.duration) / (o.snelheid || 1), soort: o.soort, id: o.id };
  actief.add(v); b.onended = () => { actief.delete(v); o.klaar?.(); };
  return v;
}
// ── sfeer: een zachte laag onder de stemmen, en een paar effecten (ElevenLabs, één keer gemaakt: geluid.py) ──
const geluiden = {};
const laadGeluid = n => geluiden[n] ||= fetch(`/kamer/vr/geluid/${n}.mp3`).then(r => r.ok ? r.arrayBuffer() : null).then(a => a && ac.decodeAudioData(a)).catch(() => null);
let sfeerNu = null, sfeerT = 0;
export async function sfeer(naam, gain = .14) {
  if (!ac) return;
  if (sfeerNu?.naam === naam) { sfeerNu.basis = gain; return; }
  const oud = sfeerNu; sfeerNu = null;
  if (oud) { oud.g.gain.setTargetAtTime(0, ac.currentTime, .9); setTimeout(() => { try { oud.bron.stop(); } catch {} }, 5000); }
  if (!naam) return;
  const buf = await laadGeluid(naam); if (!buf || sfeerNu) return;
  const bron = ac.createBufferSource(); bron.buffer = buf; bron.loop = true; bron.loopStart = .08; bron.loopEnd = buf.duration - .08;
  const g = ac.createGain(); g.gain.value = 0; bron.connect(g).connect(meng);
  bron.start(0, Math.random() * buf.duration * .8); g.gain.setTargetAtTime(gain, ac.currentTime, 2);
  sfeerNu = { naam, bron, g, basis: gain };
}
// de wereld zachter (de telefoon, een gedachte): f = 1 is gewoon, .15 is ver weg
let dempF = 1;
export function demp(f = 1, tc = .35) {
  dempF = f; if (!ac || !wereld) return;
  wereld.gain.setTargetAtTime(f, ac.currentTime, tc); wereldGalm.gain.setTargetAtTime(f, ac.currentTime, tc);
  if (sfeerNu) sfeerNu.g.gain.setTargetAtTime(sfeerNu.basis * f, ac.currentTime, tc);
}
// de sfeer wijkt voor stemmen: hoe meer er praten, hoe zachter (nooit helemaal weg)
function sfeerTik(nu) {
  if (!sfeerNu || nu - sfeerT < .25) return; sfeerT = nu;
  let n = 0; for (const v of actief) if (v.soort !== "effect" && v.soort !== "baken") n++;
  sfeerNu.g.gain.setTargetAtTime(sfeerNu.basis * dempF * (n ? Math.max(.35, 1 - .18 * n) : 1), ac.currentTime, n ? .3 : 1.6);
}
export function effect(naam, pos, gain = 1) { if (ac) laadGeluid(naam).then(buf => { if (buf) speel(buf, pos, { soort: "effect", gain, nat: .25, ref: 1.5 }); }); }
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
    if (this.rand) { ctx.fillStyle = "rgba(6,8,12,.8)"; ctx.strokeStyle = "rgba(233,238,252,.12)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(4, 4, W - 8, H - 8, 22); ctx.fill(); ctx.stroke(); }
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    let y = this.kopY ?? 58;
    for (const r of this.kop) {
      ctx.font = font(r); ctx.fillStyle = r.kleur || "#efe8dc"; if ("letterSpacing" in ctx) ctx.letterSpacing = `${r.spatie || 0}px`;
      for (const l of regelsVan(ctx, r.tekst, W * .9).slice(0, r.max || 2)) { ctx.fillText(l, W / 2, y); y += r.grootte * 1.3; }
      y += r.na ?? 6;
    }
    this.knoppen.forEach((k, i) => {
      const aan = i === this.hover, x = k.x, y = k.y;
      ctx.fillStyle = k.kleur ? k.kleur : aan ? "rgba(233,238,252,.10)" : k.vol ? "rgba(233,238,252,.045)" : "rgba(0,0,0,0)";
      ctx.strokeStyle = k.gekozen ? "rgba(232,200,122,.85)" : aan ? "rgba(233,238,252,.7)" : "rgba(233,238,252,.18)"; ctx.lineWidth = k.gekozen ? 3 : 2;
      if (k.neon) {          // neonknop: donker glas, een gloeiende rand en letters in dezelfde kleur
        ctx.fillStyle = k.neon.replace(/[\d.]+\)$/, aan ? ".22)" : ".09)"); ctx.strokeStyle = k.neon.replace(/[\d.]+\)$/, aan ? "1)" : ".85)");
        ctx.lineWidth = aan ? 4 : 3; ctx.shadowColor = k.neon.replace(/[\d.]+\)$/, "1)"); ctx.shadowBlur = aan ? 26 : 16;
      }
      ctx.beginPath(); ctx.roundRect(x, y, k.w, k.h, Math.min(k.h / 2, 40)); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0;
      const kap = k.tekst === k.tekst.toUpperCase();          // hoofdletters ruim gespatieerd, gewone woorden niet
      ctx.font = `${kap || k.neon ? 400 : 300} ${k.grootte || 34}px ${SANS}`;
      if ("letterSpacing" in ctx) ctx.letterSpacing = kap ? `${Math.round((k.grootte || 34) * .2)}px` : "0px";
      ctx.fillStyle = k.neon ? (aan ? "#ffffff" : k.neon.replace(/[\d.]+\)$/, "1)")) : k.gekozen ? "#e8c87a" : aan ? "#ffffff" : k.dim ? "#7d7a74" : "#e9e6df";
      const r = regelsVan(ctx, k.tekst, k.w - 30).slice(0, 2), lh = (k.grootte || 34) * 1.15;
      r.forEach((l, j) => ctx.fillText(l, x + k.w / 2, y + k.h / 2 + 2 + (j - (r.length - 1) / 2) * lh));
      if (k.onder) { ctx.font = `300 22px ${SANS}`; if ("letterSpacing" in ctx) ctx.letterSpacing = "1px"; ctx.fillStyle = "#7d7a74"; ctx.fillText(k.onder, x + k.w / 2, y + k.h - 18); }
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
// het uitklapvenster naast het menu (woordparen, en wat er later nog bij komt): hangt aan het menu, gaat mee
export const uitklap = new Paneel(.6, .63, 1024);
menu.m.add(uitklap.m); uitklap.m.position.set(.735, 0, 0);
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
  else {
    const xr = renderer.xr.isPresenting, breed = uitklap.m.visible;          // met het uitklapvenster erbij: iets verder weg en naar links
    menu.m.scale.setScalar(xr ? .7 : 1); menu.m.position.copy(voorJe((xr ? .62 : 1.05) + (breed ? .35 : 0), xr ? -.22 : -.05));
    if (breed) { camera.getWorldQuaternion(_q); menu.m.position.addScaledVector(V(1, 0, 0).applyQuaternion(_q), -(xr ? .26 : .37)); }
    kijkNaar(menu.m);
  }
  toonHints();
}
export const verbergMenu = () => { menu.m.visible = false; };

// hints bij de controllers (zoals in Quest-spellen): welke knop wat doet, verdwijnen vanzelf
const hints = grips.map(() => { const m = tekstVlak(.17, .17, 512); scene.add(m); return m; });
// een regel is [knop, wat] (knop: A B X Y trigger knijp stick mond lijf) of oude stijl "A vast · spreek"
function hintRegel(r) {
  if (Array.isArray(r)) return r;
  const [a, ...rest] = String(r).split(" · "), k = /^[ABXY]\b/.test(a) ? a[0] : /trigger/.test(a) ? "trigger" : /knijp|grip/.test(a) ? "knijp" : /stick/.test(a) ? "stick" : "";
  return k ? [k, rest.join(" · ") || a.replace(/^[ABXY]\s*/, "")] : ["", r];
}
// glazen kaartje zoals in Quest-menu's: per regel een rond knopsymbool en een werkwoord
export function tekenHint(m, regels) {
  const { c, ctx: x, tex } = m.userData, W = c.width, H = c.height, rijH = 104, pad = 18, rs = regels.map(hintRegel);
  const h = rs.length * rijH + pad * 2, y0 = (H - h) / 2;
  x.clearRect(0, 0, W, H);
  x.beginPath(); x.roundRect(4, y0, W - 8, h, 40); x.fillStyle = "rgba(14,16,22,.72)"; x.fill();
  x.lineWidth = 2; x.strokeStyle = "rgba(255,255,255,.16)"; x.stroke();
  rs.forEach(([k, t], i) => {
    const cy = y0 + pad + i * rijH + rijH / 2, cx = pad + 46;
    if (k) {
      x.beginPath(); x.arc(cx, cy, 34, 0, Math.PI * 2); x.fillStyle = "rgba(255,255,255,.09)"; x.fill(); x.strokeStyle = "rgba(255,255,255,.6)"; x.lineWidth = 2.5; x.stroke();
      x.strokeStyle = x.fillStyle = "#f4f1ea"; x.lineWidth = 3.5; x.lineCap = "round";
      if (/^[ABXY]$/.test(k)) { x.font = `500 36px ${SANS}`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(k, cx, cy + 2); }
      else if (k === "trigger") { x.beginPath(); x.moveTo(cx - 8, cy - 16); x.quadraticCurveTo(cx + 14, cy - 10, cx + 6, cy + 16); x.stroke(); x.beginPath(); x.arc(cx - 10, cy + 6, 4, 0, 7); x.fill(); }
      else if (k === "knijp") { x.beginPath(); x.roundRect(cx - 9, cy - 17, 18, 34, 9); x.stroke(); x.beginPath(); x.moveTo(cx - 20, cy); x.lineTo(cx - 13, cy); x.moveTo(cx + 13, cy); x.lineTo(cx + 20, cy); x.stroke(); }
      else if (k === "stick") { x.beginPath(); x.arc(cx, cy, 16, 0, 7); x.stroke(); x.beginPath(); x.arc(cx, cy, 6, 0, 7); x.fill(); }
      else if (k === "mond") { x.beginPath(); x.roundRect(cx - 6, cy - 16, 12, 22, 6); x.stroke(); x.beginPath(); x.arc(cx, cy - 2, 13, .15 * Math.PI, .85 * Math.PI); x.moveTo(cx, cy + 11); x.lineTo(cx, cy + 18); x.stroke(); }
      else if (k === "lijf") { x.beginPath(); x.arc(cx, cy - 12, 6, 0, 7); x.fill(); x.beginPath(); x.moveTo(cx, cy - 4); x.lineTo(cx, cy + 10); x.moveTo(cx - 20, cy + 2); x.lineTo(cx - 11, cy + 2); x.moveTo(cx + 11, cy + 2); x.lineTo(cx + 20, cy + 2); x.stroke(); }
      else if (k === "omhoog") { x.beginPath(); x.moveTo(cx, cy + 16); x.lineTo(cx, cy - 14); x.moveTo(cx - 10, cy - 4); x.lineTo(cx, cy - 15); x.lineTo(cx + 10, cy - 4); x.stroke(); }
    }
    let f = 34; x.font = `300 ${f}px ${SANS}`; const max = W - (k ? cx + 54 : pad + 20) - 24;
    while (x.measureText(t).width > max && f > 22) { f -= 1; x.font = `300 ${f}px ${SANS}`; }
    x.fillStyle = "#f2efe8"; x.textAlign = "left"; x.textBaseline = "middle"; x.fillText(t, k ? cx + 54 : pad + 20, cy + 1);
  });
  tex.needsUpdate = true;
}
let hintTot = 0;
export const hintTekst = { left: [], right: [] };
export function toonHints(sec = 14) { hintTot = klok() + sec; }

// naamkaartjes boven wie spreekt
const namen = Array.from({ length: 10 }, () => { const m = tekstVlak(1.4, .2, 512); scene.add(m); m.userData.t = -9; return m; });
let naamI = 0;
export const naamStijl = { schaal: 1, serif: false };
export function naam(pos, tekst, duur = 2.4, kleur) {
  const m = namen[naamI = (naamI + 1) % namen.length];
  schrijf(m, [naamStijl.serif ? { tekst, grootte: 44, serif: true, kleur } : { tekst: tekst.toUpperCase(), grootte: 30, gewicht: 300, spatie: 8, kleur }]);
  m.position.copy(pos).add(V(0, .38 * naamStijl.schaal, 0)); m.userData.t = klok(); m.userData.duur = duur;
  return m;
}
export const verbergNamen = () => { for (const m of namen) m.userData.t = -9; };
// grote tekst: wat er geroepen wordt
export const groot = tekstVlak(9, 2.2, 1536); scene.add(groot);
// (geen onderschrift meer: één woord, van stof, dat vanzelf weer uiteenwaait)
export function zegGroot(woord, onder, pos = null) { return stof(woord, pos || voorJe(7, 1.4), { hoogte: .55 }); }

// ── stof: tekst van lichtdeeltjes die samenwaait, even blijft hangen en weer uiteenwaait ──
const stoffen = new Set();
// blijf: true → het woord blijft; m.userData.bij(0..1) zet hoeveel het samengewaaid is (0 = losse stofwolk)
export function stof(tekst, pos, { hoogte = .5, duur = 3.2, kleur = 0xe6ecfb, spatie = .32, gewicht = 200, kap = true, blijf = false, stofje = .16, deeltjes = 7000 } = {}) {
  if (!tekst) return null;
  tekst = kap ? String(tekst).toUpperCase() : String(tekst);
  const F = 160, c = document.createElement("canvas"), x = c.getContext("2d");
  x.font = `${gewicht} ${F}px ${SANS}`; if ("letterSpacing" in x) x.letterSpacing = `${Math.round(F * spatie)}px`;
  const b = Math.ceil(x.measureText(tekst).width) + 80; c.width = Math.min(4096, b); c.height = Math.round(F * 1.5);
  x.font = `${gewicht} ${F}px ${SANS}`; if ("letterSpacing" in x) x.letterSpacing = `${Math.round(F * spatie)}px`;
  x.fillStyle = "#fff"; x.textBaseline = "middle"; x.textAlign = "center"; x.fillText(tekst, c.width / 2 + F * spatie / 2, c.height / 2);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 90) n++;
  const stap = Math.max(1, Math.sqrt(n / deeltjes)), s = hoogte / F, pos3 = [], zaad = [], rr = [];
  for (let py = 0; py < c.height; py += stap) for (let px = 0; px < c.width; px += stap) {
    if (d[(Math.floor(py) * c.width + Math.floor(px)) * 4 + 3] <= 90) continue;
    pos3.push((px - c.width / 2 + (Math.random() - .5) * stap) * s, (c.height / 2 - py + (Math.random() - .5) * stap) * s, (Math.random() - .5) * .02);
    const a = Math.random() * Math.PI * 2, z = Math.random() * 2 - 1, r = Math.sqrt(1 - z * z);
    zaad.push(Math.cos(a) * r, Math.sin(a) * r, z); rr.push(Math.random());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos3, 3));
  g.setAttribute("aZaad", new THREE.Float32BufferAttribute(zaad, 3));
  g.setAttribute("aR", new THREE.Float32BufferAttribute(rr, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...U, uT0: { value: klok() }, uDuur: { value: duur }, uMaat: { value: hoogte * .045 }, uKleur: { value: new THREE.Color(kleur) }, uVast: { value: blijf ? 1 : 0 }, uBij: { value: 0 }, uStofje: { value: stofje } },
    vertexShader: `uniform float uTijd, uT0, uDuur, uMaat, uVast, uBij, uStofje; attribute vec3 aZaad; attribute float aR; varying float vA; varying vec3 vW;
      void main() {
        float t = uTijd - uT0;
        float bij = smoothstep(0., 1., clamp((t - aR * .9) / 1.5, 0., 1.));
        float weg = smoothstep(0., 1., clamp((t - uDuur - aR * 1.1) / 2.4, 0., 1.));
        if (uVast > .5) { bij = smoothstep(0., 1., clamp(uBij * 1.35 - aR * .35, 0., 1.)) * min(1., t / 1.2); weg = 0.; }
        vec3 p = position + aZaad * vec3(1.8, 1.0, 1.4) * (1. - bij) * (1. - bij);
        p += (aZaad * vec3(.7, .35, .7) + vec3(.3, .75, 0.)) * weg * weg * 1.6;
        p += vec3(sin(uTijd * .7 + aR * 40.), cos(uTijd * .9 + aR * 30.), 0.) * .004;
        vec4 w = modelMatrix * vec4(p, 1.); vW = w.xyz; vec4 mv = viewMatrix * w;
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uMaat * (1. + (1. - bij) * 2.) * 900. / -mv.z, 1., 12.);
        vA = (uVast > .5 ? max(bij, uStofje * step(.82, fract(aR * 7.31))) : bij) * (1. - weg) * (.6 + .4 * sin(uTijd * 2.3 + aR * 61.));
      }`,
    fragmentShader: `${ECHO} uniform vec3 uKleur; varying float vA; varying vec3 vW;
      void main() { float r = length(gl_PointCoord - .5); if (r > .5 || vA < .004) discard;
        gl_FragColor = vec4(uKleur * vA * smoothstep(.5, 0., r) * (1. + echo(vW) * .9), 1.); }`,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true,
  });
  const m = new THREE.Points(g, mat); m.frustumCulled = false; m.renderOrder = 8;
  m.position.copy(pos); camera.getWorldPosition(_p); m.lookAt(_p); scene.add(m);
  m.userData.bij = b => { mat.uniforms.uBij.value = b; };
  if (blijf) return m;
  stoffen.add(m);
  setTimeout(() => stofWeg(m), (duur + 4.5) * 1000);
  return m;
}
export function stofWeg(m = null) {
  for (const x of m ? [m] : [...stoffen]) { if (!stoffen.has(x)) continue; stoffen.delete(x); scene.remove(x); x.geometry.dispose(); x.material.dispose(); }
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
  const straal = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xf2e6c8, transparent: true, opacity: .32, depthTest: false }));
  straal.scale.z = 2.5; straal.renderOrder = 9; c.add(straal); c.userData.straal = straal;
  const stip = new THREE.Sprite(new THREE.SpriteMaterial({ map: gloed(), color: 0xfff4d6, transparent: true, depthTest: false, blending: THREE.AdditiveBlending }));
  stip.visible = false; stip.renderOrder = 10; scene.add(stip); c.userData.stip = stip;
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
const zichtbaar = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
function raakPaneel(ray) {
  let best = null;
  for (const p of panelen) {
    if (!p.knoppen.length || !zichtbaar(p.m)) continue;
    const h = ray.intersectObject(p.m, false)[0];      // alleen het paneel zelf: kinderen (het speechblad) hebben eigen uv's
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
export function loop(x, y, dt) {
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
  if (!renderer.xr.isPresenting) { kijk = { yaw: 0, pitch: kijk.pitch }; gyro.y0 = -gyro.yaw; camera.rotation.set(kijk.pitch, 0, 0, "YXZ"); camera.position.set(0, 1.6, 0); }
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
// telefoon.js: de telefoon zelf als kijkvenster. yaw/pitch = waar hij heen wijst, y0/p0 = wat we daarbij optellen (slepen, plaats, kijkOmlaag)
export const gyro = { aan: false, yaw: 0, pitch: 0, y0: 0, p0: 0 };
export const bijTik = [];              // idem, maar vóór de microfoonvraag; alleen op de telefoon gevuld (telefoon.js)
export const bijStart = [];            // wat er in dezelfde tik als 'start' moet gebeuren (iOS vraagt alleen dan om toestemming)
// twee versies van dezelfde code: de publieke Echokamer (/kamer/vr/) en de speeltuin (/kamer/lab/) met alle experimenten
export const LAB = location.pathname.startsWith("/kamer/lab");
// versie 3 van de carrière ("Eén zin"): sinds 23 december 2026 ook openbaar. Terug naar de vorige versie: zet hier false
export const V3 = true;
// de ronde van eind december (nieuwe Voorlezen, krenten, helder geluid, aftellen in de proloog, telefoon): sinds 23 december 2026 ook openbaar.
// Terug naar de versie ervoor: zet hier LAB (dan alleen in de speeltuin)
export const NIEUW = true;
export const BASIS = LAB ? "/kamer/lab/" : "/kamer/vr/";

// ── meten (speltest): anoniem, zonder cookies of bewaarde id; je woorden alleen als je daar zelf een vinkje voor zet ──
export const toestemming = { get spraak() { return localStorage.getItem("ek-analyse") === "ja"; },
  set spraak(v) { v ? localStorage.setItem("ek-analyse", "ja") : localStorage.removeItem("ek-analyse"); meet("toestemming", { spraak: !!v }); } };
const SID = (crypto.randomUUID?.() || String(Math.random()).slice(2)).replace(/-/g, "").slice(0, 12), T0 = performance.now();
export const APPARAAT = /OculusBrowser|Quest/i.test(navigator.userAgent) ? "quest" : MOBIEL ? "mobiel" : "desktop";
let metingen = [], fouten = 0;
export const meetStand = { modus: null };
export const meetLuister = new Set();          // wie wil weten wat er gebeurt (de verteller in de speeltuin)
export function meet(soort, d = {}) {
  for (const f of meetLuister) try { f(soort, d); } catch {}
  metingen.push({ s: soort, t: Math.round(performance.now() - T0), m: meetStand.modus, vr: !!renderer?.xr?.isPresenting, ...d });
  if (metingen.length >= 40) meetVerstuur();
}
function meetVerstuur(einde = false) {
  if (!metingen.length) return;
  const body = JSON.stringify({ sid: SID, versie: LAB ? "lab" : "publiek", apparaat: APPARAAT, ev: metingen }); metingen = [];
  if (einde && navigator.sendBeacon) navigator.sendBeacon("/kamer/meet", new Blob([body], { type: "application/json" }));
  else fetch("/kamer/meet", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
}
setInterval(meetVerstuur, 15000);
addEventListener("pagehide", () => { meet("weg"); meetVerstuur(true); });
addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") meetVerstuur(true); });
addEventListener("error", e => { if (fouten++ < 8) meet("fout", { tekst: String(e.message || e.error).slice(0, 200), waar: `${(e.filename || "").split("/").pop()}:${e.lineno || ""}` }); });
addEventListener("unhandledrejection", e => { if (fouten++ < 8) meet("fout", { tekst: String(e.reason?.message || e.reason).slice(0, 200) }); });
queueMicrotask(async () => {
  const xr = await navigator.xr?.isSessionSupported?.("immersive-vr").catch(() => false);
  const mic = await navigator.permissions?.query({ name: "microphone" }).then(p => p.state).catch(() => "?");
  meet("sessie", { xr: !!xr, mic, spraak: toestemming.spraak, b: innerWidth, h: innerHeight, ref: document.referrer ? new URL(document.referrer).host : "" });
});
addEventListener("keydown", e => {
  if (!actiefSpel.aan || renderer.xr.isPresenting) return;
  const k = e.key.toLowerCase(); toets[k] = true;
  if (e.code === "Space") { e.preventDefault(); if (!e.repeat) invoer.spreek(true); }
  if (k === "g" && !e.repeat) { const p = hoofd(); p.y = .1; invoer.stok(p); }
  if (k === "m" && !e.repeat) menu.m.visible ? verbergMenu() : invoer.menu();
  if (k === "escape") invoer.terug();
  if (k === "h" && !e.repeat) hud(HUD);
});
addEventListener("keyup", e => { toets[e.key.toLowerCase()] = false; if (e.code === "Space" && actiefSpel.aan) invoer.spreek(false); });
canvas.addEventListener("pointerdown", e => { sleep = { x: e.clientX, y: e.clientY, bewogen: 0 }; canvas.setPointerCapture(e.pointerId); });
let muisNDC = null;
// zonder bril: waar de muis naar wijst (voor aanwijzen zonder te klikken)
export function muisStraal() { if (!muisNDC || renderer.xr.isPresenting) return null; const r = new THREE.Raycaster(); r.setFromCamera(muisNDC, camera); return r.ray; }
canvas.addEventListener("pointerleave", () => { muisNDC = null; });
canvas.addEventListener("pointermove", e => {
  const muis = new THREE.Vector2(e.clientX / innerWidth * 2 - 1, -e.clientY / innerHeight * 2 + 1); muisNDC = muis;
  if (!sleep) { raycaster.setFromCamera(muis, camera); const r = raakPaneel(raycaster); for (const p of panelen) p.zweef(r && r.p === p ? p.raak(r.h.uv) : -1); return; }
  const dx = e.clientX - sleep.x, dy = e.clientY - sleep.y; sleep.x = e.clientX; sleep.y = e.clientY; sleep.bewogen += Math.abs(dx) + Math.abs(dy);
  kijk.yaw -= dx * .004; kijk.pitch = THREE.MathUtils.clamp(kijk.pitch - dy * .004, -1.3, 1.3); gyro.y0 -= dx * .004; gyro.p0 = kijk.pitch - gyro.pitch;
  camera.rotation.set(kijk.pitch, kijk.yaw, 0, "YXZ");
});
canvas.addEventListener("pointerup", e => {
  if (sleep && sleep.bewogen < (e.pointerType === "touch" ? 16 : 6)) { raycaster.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, -e.clientY / innerHeight * 2 + 1), camera); kiezen(raycaster, null); }
  sleep = null;
});
export function kijkOmlaag(pitch) { if (!renderer.xr.isPresenting) { kijk.pitch = pitch; gyro.p0 = pitch - gyro.pitch; camera.rotation.set(kijk.pitch, kijk.yaw, 0, "YXZ"); } }

// ═════════════════════════════════════════════════════════════════════
//  de lus
// ═════════════════════════════════════════════════════════════════════
let vorigeT = klok();
const prestatie = { n: 0, som: 0, traag: 0, vorig: null };
renderer.setAnimationLoop(() => {
  const nu = klok(), dt = Math.min(.1, nu - vorigeT); vorigeT = nu;
  U.uTijd.value = nu;
  if (actiefSpel.aan) {
    if (gyro.aan && !renderer.xr.isPresenting) { kijk.yaw = gyro.yaw + gyro.y0; kijk.pitch = THREE.MathUtils.clamp(gyro.pitch + gyro.p0, -1.4, 1.4); camera.rotation.set(kijk.pitch, kijk.yaw, 0, "YXZ"); }
    bewegen(dt);
    camera.getWorldPosition(_p);
    // speltest: beeldjes per seconde (Quest wil 72+) en hoeveel meter je aflegt
    const P = prestatie; P.n++; P.som += dt; if (dt > 1 / 45) P.traag++;
    if (P.vorig) { const d = P.vorig.distanceTo(_p); if (d < 2) meetStand.meters = (meetStand.meters || 0) + d; } (P.vorig ||= _p.clone()).copy(_p);
    if (P.som > 10) { meet("fps", { fps: Math.round(P.n / P.som), traag: P.traag }); P.n = P.som = P.traag = 0; }
    if (renderer.xr.isPresenting) {
      knoppenXR();
      if (menu.m.visible && menuPols) {       // eerst het polsmenu verplaatsen, dán mikken: anders mik je op waar het vorig beeld stond
        const g = greep("left");
        if (g) { g.getWorldPosition(menu.m.position); menu.m.position.y += .17; kijkNaar(menu.m); menu.m.updateMatrixWorld(); }
      }
      const wijst = new Map();
      for (const c of controllers) {          // stralen: alleen zichtbaar als ze iets raken, of als het spel ze wil
        raycaster.setFromXRController(c);
        const r = raakPaneel(raycaster);
        const doel = !r && invoer.mikpunt?.(raycaster.ray, c);        // het spel zegt waar de straal eindigt (een geest, een figuur)
        c.userData.straal.visible = invoer.stralen !== false || !!r || !!doel;
        c.userData.straal.scale.z = r ? r.h.distance : doel ? doel.afstand : (invoer.straalLengte || 2.5);
        const st = c.userData.stip; st.visible = !!r || !!doel;     // een lichtpuntje waar de straal iets raakt
        if (r) { st.position.copy(r.h.point); st.scale.setScalar(.012 + r.h.distance * .006); }
        else if (doel) { st.position.copy(doel.punt); st.scale.setScalar(.05 + doel.afstand * .012); }
        if (r && !wijst.has(r.p)) wijst.set(r.p, r.p.raak(r.h.uv));
      }
      for (const p of panelen) p.zweef(wijst.get(p) ?? -1);
      grips.forEach((g, i) => {     // hints bij de controllers
        const h = hints[i], hand = g.userData.hand, regels = hand && hintTekst[hand];
        const aan = regels?.length && nu < hintTot;
        h.material.opacity = aan ? Math.min(1, (hintTot - nu) / 1.5) : 0;
        if (aan) {
          const sleutel = JSON.stringify(regels);
          if (h.userData.voor !== sleutel) { tekenHint(h, regels); h.userData.voor = sleutel; }
          // naast de controller, aan de buitenkant, iets omhoog: je hand zit er niet voor
          g.getWorldPosition(h.position); camera.getWorldQuaternion(_q);
          h.position.addScaledVector(_f.set(1, 0, 0).applyQuaternion(_q), hand === "left" ? -.12 : .12).y += .05; kijkNaar(h);
        }
      });
    }
    invoer.tik(nu, dt); if (ac) sfeerTik(nu); oorTik(nu);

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
let hudT = 0;
export function hud(t) {
  const h = $("hud"); if (!h) return; h.textContent = t; h.hidden = !t || renderer.xr.isPresenting;
  clearTimeout(hudT); if (t) hudT = setTimeout(() => { h.hidden = true; }, 9000);      // even zien, dan weg; H haalt hem terug
}
export const HUD = APPARAAT === "mobiel" ? "beweeg je telefoon om rond te kijken · tik = kiezen" : "slepen = kijken · WASD = lopen · klik = kiezen · spatie = spreken · M = menu · Esc = terug · H = deze hulp";
export async function bril(opEinde) {
  audio(); for (const f of bijStart) f();
  if (!bijTik.length && navigator.xr && await navigator.xr.isSessionSupported?.("immersive-vr").catch(() => false)) {
    try {
      const sessie = await navigator.xr.requestSession("immersive-vr", { optionalFeatures: ["local-floor", "bounded-floor", "hand-tracking"] });
      await renderer.xr.setSession(sessie);
      sessie.addEventListener("end", () => { meet("bril", { aan: false }); opEinde(); });
      meet("bril", { aan: true, hz: sessie.frameRate || null });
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
// iOS: 'playback' klinkt ook met het schuifje op stil, maar dan weigert de microfoon; dus vóór elke microfoonvraag omzetten
export function sessieGeluid(soort) { if (NIEUW) try { if (navigator.audioSession) navigator.audioSession.type = soort; } catch {} }
export async function micAan() {
  if (stem.mic) return true;
  if (!navigator.mediaDevices?.getUserMedia) { stem.staat = "geweigerd"; return false; }
  stem.staat = "vraagt";
  sessieGeluid("play-and-record");
  try {
    stem.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    stem.staat = "aan"; localStorage.setItem("ek-mic", "aan"); if (!verstaanBron.eigen) haalSleutel(); meet("mic", { staat: "aan" });
    return true;
  } catch { stem.staat = "geweigerd"; sessieGeluid("playback"); meet("mic", { staat: "geweigerd" }); return false; }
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
// ── verstaan: laten merken dát je verstaan wordt, en wanneer niet ──
// Een ringetje net onder je blikveld, alleen zolang de microfoon open is (en even daarna). Het ademt mee met je stem,
// licht op zodra er woorden binnenkomen, kleurt goud als wat je zei herkend is en schudt grijs als het niet herkend is.
// Ervaringen melden het oordeel met oorSignaal("herkend" | "mis", { verwacht, gehoord, score }).
const oorRing = new THREE.Group(), _oorP = new THREE.Vector3();
const ringRand = new THREE.Mesh(new THREE.RingGeometry(.015, .018, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
const ringHart = new THREE.Mesh(new THREE.CircleGeometry(.009, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
ringRand.renderOrder = ringHart.renderOrder = 30; oorRing.add(ringRand, ringHart); oorRing.position.set(0, -.2, -.8); oorRing.visible = false; camera.add(oorRing);
const WIT = new THREE.Color(0xf2efe8), ROOD = new THREE.Color(0xff3b30), GOUD = new THREE.Color(0xffd25a), GRIJS = new THREE.Color(0x8a857c);
const oorStaat = { flits: 0, kleur: WIT, tot: 0, schud: -9, spraakBegin: 0, stilT: 0, eerste: false, woorden: 0, ms: 0, bron: "", tekst: "", oordeel: null };
// de microfoon staat al open: knop of spatie doet dan niets nieuws, maar je ziet en hoort dat hij luistert
export const luistert = () => opnemen;
export function porMic() { if (!opnemen) return false; oorStaat.flits = 1; oorStaat.tot = klok() + .5; klank(oorRing.getWorldPosition(_oorP).clone(), "tik", .25); return true; }
export const oorLog = [];          // voor de ontwikkelaar (speeltuin): wat er gehoord en geoordeeld werd
export function oorSignaal(soort, info = {}) {
  const nu = klok();
  if (soort === "woorden") { oorStaat.flits = Math.max(oorStaat.flits, .5); oorStaat.tot = Math.max(oorStaat.tot, nu + .3); }
  else if (soort === "herkend") { oorStaat.kleur = GOUD; oorStaat.flits = 1; oorStaat.tot = nu + 1.2; if (info.klank !== false) klank(oorRing.getWorldPosition(_oorP).clone(), "ding", .18); }
  else if (soort === "mis") { oorStaat.kleur = GRIJS; oorStaat.flits = .9; oorStaat.schud = nu; oorStaat.tot = nu + 1.3; if (info.klank !== false) klank(oorRing.getWorldPosition(_oorP).clone(), "mis", .3); }
  if (soort === "herkend" || soort === "mis") oorStaat.oordeel = { soort, ...info, t: nu };
  if (soort !== "woorden") { oorLog.push({ t: nu, soort, ...info }); if (oorLog.length > 40) oorLog.shift(); }
  // speltest: hoe goed verstaat de Echokamer je? (wat je zei alleen met het vinkje)
  const bron = verstaanBron.eigen ? (heel ? "parakeet-heel" : "parakeet") : "scribe";
  if (soort === "latentie") meet("oor", { wat: "latentie", ms: info.ms, bron });
  else if (soort === "herkend" || soort === "mis")
    meet("oor", { wat: soort, waar: info.waar || null, bron, score: typeof info.score === "number" ? Math.round(info.score * 100) : null,
      verwacht: info.verwacht ? String(info.verwacht).slice(0, 160) : null, ...(toestemming.spraak && info.gehoord ? { gehoord: String(info.gehoord).slice(0, 240) } : {}) });

  oorDev(true);
}
// elk tussenresultaat: zijn er woorden bij gekomen? (en, voor de ontwikkelaar: hoe snel na je eerste klank)
function hoorWoorden(t) {
  oorStaat.tekst = t;
  const n = t.split(/\s+/).filter(Boolean).length;
  if (n > oorStaat.woorden) {
    oorSignaal("woorden");
    if (oorStaat.spraakBegin && !oorStaat.eerste) { oorStaat.eerste = true; oorSignaal("latentie", { ms: Math.round((klok() - oorStaat.spraakBegin) * 1000), bron: oorStaat.bron }); }
  }
  oorStaat.woorden = n;
}
function oorTik(nu) {
  const aan = opnemen, n = aan ? micNiveau() : 0;
  if (nu > oorStaat.tot) oorStaat.kleur = aan ? ROOD : WIT;        // open microfoon = rood, zoals het lampje in de Kamer
  oorStaat.flits = Math.max(0, oorStaat.flits - .02);
  const doel = Math.min(1, aan ? .3 + n * .5 + oorStaat.flits * .5 : (nu < oorStaat.tot ? oorStaat.flits : 0));
  const m = ringRand.material; m.opacity += (doel - m.opacity) * .25;
  ringHart.material.opacity = m.opacity * (.12 + oorStaat.flits * .75);
  m.color.copy(oorStaat.kleur); ringHart.material.color.copy(oorStaat.kleur);
  oorRing.scale.setScalar(1 + n * .7 + oorStaat.flits * .3);
  const sd = nu - oorStaat.schud; oorRing.position.x = sd < .45 ? Math.sin(sd * 60) * .007 * (1 - sd / .45) : 0;
  oorRing.visible = m.opacity > .01;
  // per uiting: wanneer begon je te praten (voor de latentie tot het eerste woord)
  if (aan && n > .3) { if (!oorStaat.spraakBegin) { oorStaat.spraakBegin = nu; oorStaat.eerste = false; } oorStaat.stilT = nu; }
  else if (nu - oorStaat.stilT > 1.2) oorStaat.spraakBegin = 0;
  if (OORDEV && nu - (oorDev.t || 0) > .25) oorDev();
}
// ontwikkelaar (speeltuin, vinkje in de lobby of ?oordev): wat hoort het oor, wat vindt de ervaring ervan
export const OORDEV = LAB && (localStorage.getItem("ek-oordev") === "1" || /[?&]oordev/.test(location.search));
let devEl = null, devVlak = null;
function oorDev(nu = false) {
  if (!OORDEV) return; oorDev.t = klok();
  const o = oorStaat.oordeel, lat = [...oorLog].reverse().find(x => x.soort === "latentie");
  const regels = [
    `OOR · ${verstaanBron.eigen ? "Parakeet (eigen server)" : "ElevenLabs Scribe"} · ${opnemen ? "mic open" : "mic dicht"} · ${"▮".repeat(Math.round((opnemen ? micNiveau() : 0) * 10)).padEnd(10, "·")}`,
    `hoort: ${oorStaat.tekst ? "“" + oorStaat.tekst.slice(-90) + "”" : "—"}`,
    `eerste woord na ${lat ? lat.ms + " ms" : "—"}${verstaanBron.eigen ? ` · verstaan ${oorStaat.ms} ms` : ""}`,
    o ? `${o.soort === "herkend" ? "✓ herkend" : "✗ niet herkend"}${o.score != null ? " " + Math.round(o.score * 100) + "%" : ""}${o.waar ? " · " + o.waar : ""}` : "nog geen oordeel",
    o?.verwacht ? `verwacht: ${String(o.verwacht).slice(0, 80)}` : "",
    o?.gehoord ? `gehoord:  ${String(o.gehoord).slice(0, 80)}` : "",
  ].filter(Boolean);
  if (renderer.xr.isPresenting) {
    if (!devVlak) { devVlak = tekstVlak(.42, .17, 1024); devVlak.position.set(-.05, .2, -.85); devVlak.renderOrder = 31; devVlak.material.depthTest = false; camera.add(devVlak); }
    devVlak.visible = true;
    schrijf(devVlak, regels.map((t, i) => ({ tekst: t, grootte: i ? 26 : 22, kleur: i === 3 ? (o?.soort === "herkend" ? "#ffd25a" : "#c9c4ba") : "#eceae4" })), { links: true, achter: "rgba(8,9,12,.82)", rond: 14 });
  } else {
    if (devVlak) devVlak.visible = false;
    if (!devEl) { devEl = document.createElement("pre"); devEl.id = "oorpaneel"; devEl.style.cssText = "position:fixed;left:12px;bottom:12px;z-index:50;margin:0;padding:10px 12px;max-width:min(620px,90vw);white-space:pre-wrap;font:12px/1.5 ui-monospace,Menlo,monospace;color:#eceae4;background:rgba(8,9,12,.82);border:1px solid rgba(255,255,255,.14);border-radius:10px;pointer-events:none"; document.body.appendChild(devEl); }
    devEl.textContent = regels.join("\n");
  }
}
// ── eigen oor (speeltuin): verstaan op onze eigen server; er gaat niets naar buiten en er wordt niets bewaard ──
// Iedereen verstaat via het eigen oor. Alleen in de speeltuin kun je ter vergelijking ElevenLabs Scribe kiezen.
export const verstaanBron = { get eigen() { return !LAB || localStorage.getItem("ek-stt") !== "scribe"; },
  set eigen(v) { v ? localStorage.removeItem("ek-stt") : localStorage.setItem("ek-stt", "scribe"); meet("stt", { eigen: !!v }); } };
let eigenOor = null, heel = null;      // eigenOor: { id, stukken, n, bezig, opDeel } · heel: terugval zonder live stroom
// Terugval bij drukte (de server heeft geen live stroom meer vrij): wij knippen zelf op stiltes, en elke uiting gaat
// na 0,7 s stilte in één keer naar /kamer/oor/heel. Ook dat blijft op onze eigen server; je krijgt per zin je woorden.
function heelStuur() {
  const h = heel; if (!h || !h.n) return h?.bezig || Promise.resolve();
  const alles = new Int16Array(h.n); let i = 0; for (const s of h.buf) { alles.set(s, i); i += s.length; } h.buf = []; h.n = 0; h.praat = false; h.stil = 0;
  if (alles.length < 16000 * .3) return h.bezig;
  h.bezig = h.bezig.then(() => fetch("/kamer/oor/heel", { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: alles.buffer }))
    .then(r => r?.ok ? r.json() : {}).then(j => { if (j.tekst) { definitief = `${definitief} ${j.tekst}`.trim(); h.opDeel?.(definitief); } }).catch(() => {});
  return h.bezig;
}
function oorStuur(eind = false) {
  const o = eigenOor; if (!o || o.bezig || (!o.n && !eind)) return o?.bezig || Promise.resolve();
  const buf = new Int16Array(o.n); let i = 0; for (const s of o.stukken) { buf.set(s, i); i += s.length; } o.stukken = []; o.n = 0;
  o.bezig = fetch(`/kamer/oor/${o.id}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: buf.buffer })
    .then(r => r.ok ? r.json() : null).then(j => {
      if (j) { definitief = j.def || ""; deel = j.deel || ""; oorStaat.ms = j.ms || oorStaat.ms; const t = (definitief + " " + deel).trim(); if (t) o.opDeel?.(t); }
    }).catch(() => {}).finally(() => { o.bezig = null; if (o.n >= 6400) oorStuur(); });
  return o.bezig;
}
function verstuur(commit) {
  const pcm = naar16k(wachtrij); wachtrij = []; opweg = 0;
  if (pcm.length) pcm16.push(pcm);
  if (eigenOor) { if (pcm.length) { eigenOor.stukken.push(pcm); eigenOor.n += pcm.length; } if (eigenOor.n >= 6400) oorStuur(); return; }
  if (heel) {
    if (pcm.length) { heel.buf.push(pcm); heel.n += pcm.length; }
    if (micNiveau() > .35) { heel.praat = true; heel.stil = 0; } else if (heel.praat) heel.stil += pcm.length / 16000;
    if ((heel.praat && heel.stil > .7) || heel.n > 16000 * 12) heelStuur();
    else if (!heel.praat && heel.n > 16000 * 2) { heel.buf = heel.buf.slice(-3); heel.n = heel.buf.reduce((a, s) => a + s.length, 0); }   // alleen stilte: niet bewaren
    return;
  }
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
  spraak = 0; stil = 0; opStil = autoStop || null; opnemen = true; eigenOor = null;
  const opDeel0 = opDeel; opDeel = t => { hoorWoorden(t); opDeel0?.(t); };          // het ringetje ziet elk woord binnenkomen
  heel = null;

  Object.assign(oorStaat, { woorden: 0, tekst: "", spraakBegin: 0, bron: verstaanBron.eigen ? "parakeet" : "scribe" });
  if (verstaanBron.eigen) {             // eigen oor: lukt het niet, dan géén terugval naar buiten; dan verstaan we niets
    const j = await fetch("/kamer/oor/begin", { method: "POST" }).then(r => r.ok ? r.json() : null).catch(() => null);
    if (!opnemen) return false;
    if (j?.id) eigenOor = { id: j.id, stukken: [], n: 0, bezig: null, opDeel };
    else heel = { buf: [], n: 0, praat: false, stil: 0, bezig: Promise.resolve(), opDeel };       // druk: per zin, na het loslaten
    meet("stt", { eigen: true, live: !!j?.id });
    return true;

  }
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
  if (verstaanBron.eigen) {             // eigen oor: het laatste stukje, dan de tekst; de stroom is daarna weg
    const o = eigenOor; let tekst = "";
    if (o) { await o.bezig; await oorStuur(true); tekst = await fetch(`/kamer/oor/${o.id}/einde`, { method: "POST" }).then(r => r.json()).then(j => j.tekst || "").catch(() => (definitief + " " + deel).trim()); }
    else if (heel) { await heelStuur(); await heel.bezig; tekst = definitief; }
    eigenOor = null; heel = null; pcm16 = [];
    meet("spraak", { sec: +duur.toFixed(1), woorden: tekst ? tekst.split(/\s+/).length : 0, live: !!o, eigen: true, ...(toestemming.spraak && tekst ? { tekst: tekst.slice(0, 600) } : {}) });
    return { tekst, eigen };
  }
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
  tekst = (tekst || "").trim();
  meet("spraak", { sec: +duur.toFixed(1), woorden: tekst ? tekst.split(/\s+/).length : 0, live: !!sock, ...(toestemming.spraak && tekst ? { tekst: tekst.slice(0, 600) } : {}) });
  return { tekst, eigen };
}
export const neemtOp = () => opnemen;
// tijdens een lange speech: het verstaan tussendoor vastleggen, en weten of het live verstaan nog loopt
export function bevestig() { if (opnemen && !lokaal && wsOpen) verstuur(true); }
export const liveVerstaan = () => opnemen && !lokaal && (!!eigenOor || (!!ws && wsOpen));
export const lokaalOpname = () => opnemen && lokaal;
// de laatste sec seconden van je eigen stem (tijdens het opnemen), om als echo terug te laten komen
export function staart(sec) {
  if (!opnemen || !ruw.length || !ac) return null;
  const n = Math.round(sec * ac.sampleRate), uit = new Float32Array(n); let o = n;
  for (let k = ruw.length - 1; k >= 0 && o > 0; k--) { const s = ruw[k], m = Math.min(s.length, o); uit.set(s.subarray(s.length - m), o - m); o -= m; }
  if (n - o < ac.sampleRate * .2) return null;
  const b = ac.createBuffer(1, n - o, ac.sampleRate); b.copyToChannel(uit.subarray(o), 0); return b;
}
// een AudioBuffer als WAV (16 kHz mono): om je eigen stem op te sturen
export function wavVan(buf) {
  const x = buf.getChannelData(0), r = buf.sampleRate / 16000, n = Math.floor(x.length / r), u = new Int16Array(n);
  for (let i = 0; i < n; i++) { const v = Math.max(-1, Math.min(1, x[Math.floor(i * r)])); u[i] = v < 0 ? v * 32768 : v * 32767; }
  return wav([u]);
}
// je ene zin nog eens, met de tijd van elk woord (altijd ons eigen oor): zo vindt de zaal de kern van een lang antwoord
export async function woordTijden(buf) {
  const r = await fetch("/kamer/oor/woorden", { method: "POST", headers: { "Content-Type": "audio/wav" }, body: (await wavVan(buf).arrayBuffer()).slice(44) });
  return r.ok ? (await r.json()).woorden : null;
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

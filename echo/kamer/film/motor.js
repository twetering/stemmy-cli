// De motor van de film: alles is stof en donker steen, en licht bestaat alleen als gevolg van geluid.
//   golven   een klank gaat als een schil door de ruimte en laat even na wat hij raakt
//   lampen   een stem licht zolang hij klinkt; lamp 0 kan schaduw werpen (en trekt zo stralen door het stof)
// Eén beeld = N keer dezelfde scène, telkens iets later (sluitertijd) en van een iets andere plek in de lens
// (scherptediepte), opgeteld in halve precisie. Daarna gloed, stralen, toon en korrel.
import * as THREE from "three";
export { THREE };
export const NG = 16, NL = 8, NS = 28;
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const doek = document.createElement("canvas"); document.body.append(doek);
export const R = new THREE.WebGLRenderer({ canvas: doek, antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
R.autoClear = false; R.outputColorSpace = THREE.LinearSRGBColorSpace;
export const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, 2.388, .02, 200);

const v4 = n => Array.from({ length: n }, () => new THREE.Vector4());
export const U = {
  uT: { value: 0 }, uG: { value: v4(NG) }, uGk: { value: v4(NG) }, uGv: { value: v4(NG) }, uL: { value: v4(NL) }, uLk: { value: v4(NL) }, uNg: { value: 0 }, uNl: { value: 0 },
  uSchaduw: { value: null }, uSchaduwAan: { value: 0 }, uTik: { value: V() }, uPas: { value: 0 }, uMist: { value: new THREE.Color(0, 0, 0) }, uBasis: { value: .0 },
  uFocus: { value: 5 }, uGat: { value: 0 }, uHoogte: { value: 804 }, uPx: { value: 1 }, uSpreid: { value: .3 }, uStofLicht: { value: 1 }, uNetLicht: { value: 1 },
  uLos: { value: 0 }, uLosHeld: { value: 0 }, uLosZaal: { value: 0 }, uLosRicht: { value: V(0, 1, 0) }, uRing: { value: new THREE.Vector4(0, 0, 0, 0) }, uRingAs: { value: V(0, .42, .9).normalize() },
};
export const LICHT = `
  #define NG ${NG}
  #define NL ${NL}
  uniform float uT, uSchaduwAan, uBasis; uniform vec4 uG[NG], uGk[NG], uGv[NG], uL[NL], uLk[NL]; uniform int uNg, uNl; uniform samplerCube uSchaduw; uniform vec3 uTik;
  uint hu(uint v) { v = v * 747796405u + 2891336453u; v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u; return (v >> 22u) ^ v; }   // geen sinus: die loopt bij hoge nummers uit zijn precisie
  float h11(float n) { return float(hu(floatBitsToUint(n)) >> 8u) / 16777216.; }
  vec3 h13(float n) { uint a = hu(floatBitsToUint(n) ^ 0x9e3779b9u), b = hu(a), c = hu(b); return vec3(a >> 8u, b >> 8u, c >> 8u) / 16777216.; }
  float zonder(vec3 p, vec3 n) {                     // schaduw van lamp 0
    if (uSchaduwAan < .5) return 1.;
    vec3 d = p + n * .035 - uL[0].xyz; float r = length(d); vec3 k = d / r + uTik * .012;
    float s = textureLod(uSchaduw, vec3(-k.x, k.y, k.z), 0.).r; return smoothstep(r - .16, r - .05, s);
  }
  // n = vec3(0) → los stof: dat vangt van alle kanten licht
  vec3 licht(vec3 p, vec3 n, vec3 oog, float metRand) {
    bool los = dot(n, n) < .1; vec3 som = vec3(uBasis) * vec3(.55, .65, .85); vec3 v = normalize(oog - p); float rnd = los ? 0. : pow(max(0., 1. - abs(dot(n, v))), 3.5) * metRand;
    for (int i = 0; i < NG; i++) { if (i >= uNg) break;
      vec3 d = uG[i].xyz - p; float r = length(d) + 1e-4, f = uGv[i].x * (uT - uG[i].w) - r; if (f < 0.) continue;
      float s = exp(-f * f / (uGv[i].y * uGv[i].y)) * 1.7 + exp(-f / uGv[i].z) * .34;
      float l = los ? .5 : .07 + .93 * max(dot(n, d / r), 0.) + rnd * .5; som += uGk[i].rgb * uGk[i].a * s * l / (1. + r * r / (uGv[i].w * uGv[i].w)); }
    for (int i = 0; i < NL; i++) { if (i >= uNl) break;
      vec3 d = uL[i].xyz - p; float r = length(d) + 1e-4; float l = los ? .4 : max(dot(n, d / r), 0.) + .03 + rnd * max(0., dot(d / r, v) * -.6 + .5);
      float a = 1. / (1. + r * r / (uL[i].w * uL[i].w)); if (i == 0) l *= zonder(p, n); som += uLk[i].rgb * uLk[i].a * l * a * a * 1.6; }
    return som;
  }
  vec3 wervel(vec3 p, float t) { return vec3(sin(p.y * .9 + t * .7) + .5 * sin(p.z * 2.3 - t), sin(p.z * .8 + t * .5) + .5 * sin(p.x * 2.1 + t * 1.3), sin(p.x * .85 - t * .6) + .5 * sin(p.y * 1.9 + t * .9)); }
`;
// waar iemand zit, hoe hij kijkt, of hij praat of klapt
const LIJF = `
  #ifdef MENS
    attribute vec4 iP, iH, iM;                       // plek+draai · hoofd: draai, knik, kaak, gloed · zicht, klap, zaad, hoogte van het hoofd (0 = lijf)
    varying float vGloed;
  #endif
  attribute vec3 normal2; attribute float ao, w;
  uniform mat4 uPlek; uniform float uLos, uLosZaal; uniform vec3 uLosRicht;
  mat3 dy(float a) { float c = cos(a), s = sin(a); return mat3(c, 0., -s, 0., 1., 0., s, 0., c); }
  mat3 dx(float a) { float c = cos(a), s = sin(a); return mat3(1., 0., 0., 0., c, s, 0., -s, c); }
  void plaats(inout vec3 p, inout vec3 n) {
    #ifdef MENS
      vGloed = iH.w;
      if (iM.w > .01) { p.y -= w * iH.z * .016; p.z -= w * iH.z * .006; vec3 as = vec3(0., -.11, -.03); mat3 m = dy(iH.x) * dx(iH.y); p = m * (p - as) + as; n = m * n; p.y += iM.w; }
      else { p.x -= w * iM.y * .105; p.y += w * w * iM.y * -.01; }
      p.y += .0035 * sin(uT * 1.5 + iM.z * 40.) * smoothstep(.5, 1.1, p.y);
      mat3 y = dy(iP.w); p = y * p + iP.xyz; n = y * n;
    #else
      p = (uPlek * vec4(p, 1.)).xyz; n = mat3(uPlek) * n;
    #endif
  }
`;
const nVS = LICHT + LIJF + `
  varying vec3 vP, vN; varying float vAo, vZ;
  void main() { vec3 p = position, n = normal2; plaats(p, n); vAo = ao; vP = p; vN = n; vZ = 1.;
    #ifdef MENS
      vZ = iM.x; if (iM.x < .01) { gl_Position = vec4(2., 2., 2., 1.); return; }
    #endif
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`;
const nFS = LICHT + `
  varying vec3 vP, vN; varying float vAo, vZ; uniform float uPas, uNetLicht, uLos, uLosZaal; uniform vec3 uKleur, uMist; uniform vec4 uRing; uniform vec3 uRingAs;
  #ifdef MENS
    varying float vGloed;
  #endif
  float hh(vec3 p) { uvec3 q = uvec3(ivec3(floor(p * 620.)) + 100000); return float(hu(q.x + hu(q.y + hu(q.z))) >> 8u) / 16777216.; }
  void main() {
    if (uPas > .5) { gl_FragColor = vec4(distance(vP, uL[0].xyz), 0., 0., 1.); return; }
    #ifdef MENS
      if (hh(vP) < uLos * 2.2) discard;
    #else
      if (hh(vP) < uLosZaal * 2.) discard;
    #endif
    vec3 n = normalize(vN), v = normalize(cameraPosition - vP); if (dot(n, v) < 0.) n = -n;
    float korrel = .82 + .36 * hh(vP * .68);
    vec3 c = uKleur * licht(vP, n, cameraPosition, 1.) * mix(.18, 1., vAo) * korrel * uNetLicht;
    #ifdef MENS
      c *= vZ;
    #endif
    if (uRing.w > 0.) { vec3 q = vP - uRing.xyz; float a = abs(dot(q, uRingAs)); if (a < .0034 && length(q) < .02) c += vec3(1., .16, .05) * uRing.w; }
    gl_FragColor = vec4(c, 1.);
  }`;
const PUNT = `
  uniform float uFocus, uGat, uHoogte, uPx, uSpreid; varying vec3 vK;
  void punt(vec3 p, float maat, vec3 k) {
    vec4 m = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * m; float z = max(-m.z, .02), f = projectionMatrix[1][1] * uHoogte * .5;
    float vaag = uGat * abs(z - uFocus) / uFocus / z * f * 2. * uSpreid;            // de vlek van dit punt in de lens
    float px = sqrt(pow(maat * f / z, 2.) + vaag * vaag) + .0001, s = clamp(px, 1.15 * uPx, 90. * uPx);
    float echt = maat * f / z; vK = k * (echt * echt) / (s * s) ; gl_PointSize = s * 1.6; gl_Position.z -= .0007 * gl_Position.w / max(z, .3);
    if (z < .06) gl_Position = vec4(2., 2., 2., 1.);
  }`;
const pFS = `varying vec3 vK; void main() { float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard; gl_FragColor = vec4(vK * (smoothstep(1., .35, r)), 1.); }`;
const pVS = LICHT + LIJF + PUNT + `
  uniform float uMaat, uStofLicht, uZaad; uniform vec3 uKleur; uniform vec4 uRing; uniform vec3 uRingAs;
  void main() { vec3 p = position, n = normal2; plaats(p, n); vec3 v = normalize(cameraPosition - p); if (dot(n, v) < 0.) n = -n;
    float id = float(gl_VertexID), r = h11(id * .731 + 3.1), glans = pow(h11(id * 1.37), 5.) * 2.6 + .45;
    vec3 k; float los = 0.;
    #ifdef MENS
      if (iM.x < .01) { gl_Position = vec4(2., 2., 2., 1.); vK = vec3(0.); return; } r = fract(r + iM.z); los = clamp(uLos * 1.75 - r * .75, 0., 1.);
    #else
      los = clamp(uLosZaal * 1.6 - r * .6, 0., 1.);
    #endif
    vec3 L = licht(p, n, cameraPosition, 1.) * mix(.25, 1., ao);
    k = uKleur * L * glans * uStofLicht;
    #ifdef MENS
      k = k * iM.x + vec3(1., .72, .38) * vGloed * (.10 + .5 * pow(max(0., 1. - abs(dot(n, v))), 2.)) * glans;
    #endif
    if (uRing.w > 0.) { vec3 q = p - uRing.xyz; if (abs(dot(q, uRingAs)) < .0036 && length(q) < .02) k += vec3(1., .13, .04) * uRing.w * 5.; }
    float maat = uMaat;
    if (los > 0.) {                                 // loslaten: eerst optrekken als as, dan een ster worden
      float e = los * los * (3. - 2. * los); vec3 s = h13(id * .917 + r * 77.);
      vec3 ster = vec3((s.x - .5) * 95., 7. + pow(s.y, 1.5) * 62., -6. + (s.z - .5) * 95.);
      p += wervel(p * 1.3 + r * 3., uT) * .34 * e * (1. + 3. * e) + uLosRicht * e * (1.2 + 3.5 * r) * los; p = mix(p, ster, pow(los, 3.4) * .9);
      float ster2 = step(h11(id * 2.113 + r * 9.), .006), kl = h11(id * 5.31 + r); k = mix(k, k * 1.5 + vec3(.10, .12, .15) * uStofLicht * .02, smoothstep(0., .3, los)) * mix(1. - smoothstep(.45, .95, los), 1., ster2); k = mix(k, mix(vec3(.75, .84, 1.), vec3(1., .78, .48), step(.66, kl)) * (.25 + 2.6 * pow(kl * 7. - floor(kl * 7.), 7.)) * uStofLicht * (.6 + .4 * sin(uT * 1.7 + r * 60.)), ster2 * smoothstep(.4, .9, los)) * mix(1., smoothstep(3., 11., distance(p, cameraPosition)), smoothstep(.6, 1., los)); maat = mix(maat, mix(maat, .06, ster2), pow(los, 3.));
    }
    punt(p, maat, k);
  }`;
const basis = extra => ({ ...U, uPlek: { value: new THREE.Matrix4() }, uKleur: { value: new THREE.Color(.5, .5, .52) }, uMaat: { value: .004 }, ...extra });
export const netMat = (mens, extra = {}) => new THREE.ShaderMaterial({ defines: mens ? { MENS: 1 } : {}, uniforms: basis(extra), vertexShader: nVS, fragmentShader: nFS, side: THREE.DoubleSide });
export const stofMat = (mens, extra = {}) => new THREE.ShaderMaterial({ defines: mens ? { MENS: 1 } : {}, uniforms: basis(extra), vertexShader: pVS, fragmentShader: pFS, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });

const haal = async u => (await fetch(u)).arrayBuffer();
function attr(g, buf) { const b = new THREE.InterleavedBuffer(buf, 8), a = (n, k, o) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(b, k, o)); a("position", 3, 0); a("normal2", 3, 3); a("ao", 1, 6); a("w", 1, 7); return g; }
export async function model(naam) {
  const [n, s] = await Promise.all([haal(`/model/${naam}.net`), haal(`/model/${naam}.stof`)]), kop = new Uint32Array(n, 0, 2);
  return { naam, V: new Float32Array(n, 8, kop[0] * 8), I: kop[1] ? new Uint32Array(n, 8 + kop[0] * 32, kop[1] * 3) : null, S: new Float32Array(s) };
}
// een model als net + stof; mens: n exemplaren met eigen plek en houding
export function lichaam(m, { mens = 0, kleur = [.5, .5, .52], maat = .004, held = false } = {}) {
  const eigen = held ? { uLos: U.uLosHeld } : {};
  const inst = mens ? ["iP", "iH", "iM"].map(k => [k, new THREE.InstancedBufferAttribute(new Float32Array(mens * 4), 4).setUsage(THREE.DynamicDrawUsage)]) : [];
  const maak = (buf, idx) => { const g = attr(mens ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry(), buf); if (idx) g.setIndex(new THREE.BufferAttribute(idx, 1)); for (const [k, a] of inst) g.setAttribute(k, a); return g; };
  const net = new THREE.Mesh(maak(m.V, m.I), netMat(mens, { ...eigen, uKleur: { value: new THREE.Color(...kleur) } })), stof = new THREE.Points(maak(m.S), stofMat(mens, { ...eigen, uKleur: { value: new THREE.Color(...kleur) }, uMaat: { value: maat } }));
  net.frustumCulled = stof.frustumCulled = false; net.renderOrder = 0; stof.renderOrder = 5; scene.add(net, stof);
  const n = m.S.length / 8;
  return { net, stof, n, a: Object.fromEntries(inst), k: 0, zicht(b) { net.visible = stof.visible = b; }, deel(d) { stof.geometry.setDrawRange(0, Math.floor(n * d)); stof.material.uniforms.uMaat.value = maat / Math.sqrt(Math.max(d, .04)); },
    plek(M) { net.material.uniforms.uPlek.value.copy(M); stof.material.uniforms.uPlek.value.copy(M); }, begin() { this.k = 0; },
    erbij(p, h, i) { const q = this.k++ * 4; if (this.k > mens) return; this.a.iP.array.set(p, q); this.a.iH.array.set(h, q); this.a.iM.array.set(i, q); },
    klaar() { net.geometry.instanceCount = stof.geometry.instanceCount = Math.min(this.k, mens); for (const k in this.a) this.a[k].needsUpdate = true; net.visible = stof.visible = this.k > 0; } };
}
// zwevend stof in de zaal
export function zweefstof(n) {
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const m = new THREE.ShaderMaterial({ uniforms: { ...U, uHart: { value: V() }, uDoos: { value: V(20, 9, 24) }, uSterk: { value: 1 }, uMaat: { value: .006 }, uTril: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, fragmentShader: pFS,
    vertexShader: LICHT + PUNT + `uniform vec3 uHart, uDoos; uniform float uSterk, uMaat, uTril; void main() { float id = float(gl_VertexID); vec3 s = h13(id * .37 + 5.), d = vec3(.035, .018, .03) * (h13(id * .91) - .4);
      vec3 p = uHart + (fract(s + d * uT / uDoos * 4. ) - .5) * uDoos; p += wervel(p * .8, uT * .3) * .05 + (h13(id + floor(uT * 60.)) - .5) * uTril; vec3 k = licht(p, vec3(0.), cameraPosition, 0.) * uSterk * (.3 + 2.2 * pow(h11(id * 1.7), 6.)); punt(p, uMaat, k); }` });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 6; scene.add(p); return p;
}
// zinnen als vonken met een staart: van wie ze zegt naar wie ze raakt
export function kometen(per = 2600) {
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(NS * per * 3), 3));
  const u = { ...U, uA: { value: v4(NS) }, uB: { value: v4(NS) }, uC: { value: v4(NS) } };     // van+t0 · naar+duur · kleur+sterkte
  const m = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, fragmentShader: pFS,
    vertexShader: LICHT + PUNT + `uniform vec4 uA[${NS}], uB[${NS}], uC[${NS}]; void main() { int i = gl_VertexID / ${per}; float id = float(gl_VertexID); vec4 A = uA[i], B = uB[i], C = uC[i]; if (C.a <= 0.) { gl_Position = vec4(2., 2., 2., 1.); vK = vec3(0.); return; }
      float r = h11(id * .77), s = r * r * .34, g = (uT - A.w) / B.w - s; float na = max(0., (uT - A.w) / B.w - 1.); if (g < 0. || g > 1.) { gl_Position = vec4(2., 2., 2., 1.); vK = vec3(0.); return; }
      vec3 p = mix(A.xyz, B.xyz, g); p.y += sin(g * 3.1416) * distance(A.xyz, B.xyz) * .11; vec3 q = h13(id * 1.3) - .5; p += q * (.02 + s * .42) + wervel(p * 2. + r, uT) * s * .12;
      punt(p, .0085, C.rgb * C.a * pow(1. - r, 2.) * .55 * smoothstep(0., .16, g) * (.12 + pow(h11(id), 6.) * 4.)); }` });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 7; scene.add(p); p.zet = l => { for (let i = 0; i < NS; i++) { const k = l[i]; if (!k) { u.uC.value[i].set(0, 0, 0, 0); continue; } u.uA.value[i].set(k.van.x, k.van.y, k.van.z, k.t0); u.uB.value[i].set(k.naar.x, k.naar.y, k.naar.z, k.duur); u.uC.value[i].set(...k.kleur, k.sterk); } p.visible = l.length > 0; }; return p;
}
// letters van sterren
export function letters(regels, n) {
  const c = document.createElement("canvas"); c.width = 2600; c.height = 760; const x = c.getContext("2d", { willReadFrequently: true }); x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "middle";
  for (const r of regels) { x.font = `${r.gewicht} ${r.px}px Geist`; x.letterSpacing = `${r.spatie}px`; x.fillText(r.t, c.width / 2 + r.spatie / 2, r.y); }
  const d = x.getImageData(0, 0, c.width, c.height).data, vol = []; for (let y = 0; y < c.height; y++) for (let q = 0; q < c.width; q++) if (d[(y * c.width + q) * 4 + 3] > 110) vol.push(q, y);
  const P = new Float32Array(n * 3); let z = 1; const rn = () => (z = (z * 16807) % 2147483647) / 2147483647; for (let i = 0; i < n; i++) { const k = Math.floor(rn() * vol.length / 2) * 2; P[i * 3] = (vol[k] + rn() - c.width / 2) / c.width; P[i * 3 + 1] = (c.height / 2 - vol[k + 1] - rn()) / c.width; P[i * 3 + 2] = vol[k + 1] > 560 ? 1 : 0; }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3));
  const m = new THREE.ShaderMaterial({ uniforms: { ...U, uM: { value: new THREE.Matrix4() }, uBij: { value: 0 }, uBij2: { value: 0 }, uWeg: { value: 0 }, uBreed: { value: 15.5 }, uMaat: { value: .012 }, uSterk: { value: 1 } }, transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, fragmentShader: pFS,
    vertexShader: LICHT + PUNT + `uniform mat4 uM; uniform float uBij, uBij2, uWeg, uBreed, uMaat, uSterk; void main() { float id = float(gl_VertexID), r = h11(id * .61); vec3 s = h13(id * .43 + 9.); float b0 = position.z > .5 ? uBij2 : uBij; float b = clamp(b0 * 1.7 - r * .7, 0., 1.); b = 1. - pow(1. - b, 3.);
      vec3 doel = vec3(position.xy * uBreed, 0.), ver = vec3((s.x - .5) * 24., (s.y - .5) * 12., (s.z - .75) * 16.); float a = (1. - b) * 2.4; vec3 v2 = ver; v2.xy = mat2(cos(a), -sin(a), sin(a), cos(a)) * ver.xy; vec3 p = mix(v2, doel, b) + wervel(doel * 1.4 + r * 6., uT) * (.004 + .5 * (1. - b) * b) + wervel(ver, uT * .8) * uWeg * uWeg * 2.2 * (.3 + r);
      float schit = .55 + .45 * sin(uT * 2.1 + r * 63.); vec3 k = mix(vec3(.75, .84, 1.), vec3(1., .86, .64), .55 + .45 * b) * schit * uSterk * mix(.05 + .5 * step(.965, r), 1., b * b) * smoothstep(0., .06, b0 + .02) * (1. - uWeg); punt((uM * vec4(p, 1.)).xyz, uMaat, k * (.35 + 1.8 * pow(h11(id * 2.3), 3.))); }` });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 9; p.visible = false; scene.add(p); return p;
}

// ── belichten: sluiter en lens, gloed, toon ──
const HF = THREE.HalfFloatType, rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: HF, format: THREE.RGBAFormat, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, ...o });
let B = 0, H = 0, T = {};
const vlak = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), vs = new THREE.Scene(), vc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); vs.add(vlak);
const pas = (fs, u, o = {}) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: `varying vec2 q; void main() { q = uv; gl_Position = vec4(position.xy, 0., 1.); }`, fragmentShader: `varying vec2 q; ${fs}`, depthTest: false, depthWrite: false, ...o });
const tex = () => ({ value: null });
const pOp = pas(`uniform sampler2D a; uniform float g; void main() { vec3 c = texture2D(a, q).rgb; if (!(c.r >= 0. && c.g >= 0. && c.b >= 0.)) c = vec3(0.); gl_FragColor = vec4(min(c, vec3(24.)) * g, 1.); }`, { a: tex(), g: { value: 1 } }, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
const pNeer = pas(`uniform sampler2D a; uniform vec2 d; uniform float eerst; void main() { vec3 s = vec3(0.); float n = 0.; for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) { float w = exp(-float(i * i + j * j) * .38); vec3 c = texture2D(a, q + vec2(i, j) * d).rgb; if (eerst > .5) { float l = max(c.r, max(c.g, c.b)); c *= 1. / (1. + l * .12); } s += c * w; n += w; } gl_FragColor = vec4(s / n, 1.); }`, { a: tex(), d: { value: new THREE.Vector2() }, eerst: { value: 0 } });
const pStraal = pas(`uniform sampler2D a; uniform vec2 c; void main() { vec3 s = vec3(0.); vec2 d = (c - q) * .86; float r = fract(sin(dot(gl_FragCoord.xy, vec2(12.98, 78.2))) * 43758.5); for (int i = 0; i < 56; i++) { float k = (float(i) + r) / 56.; s += max(texture2D(a, q + d * k).rgb - .06, 0.) * pow(1. - k * .75, 2.); } gl_FragColor = vec4(s / 56., 1.); }`, { a: tex(), c: { value: new THREE.Vector2(.5, .5) } });
const pEind = pas(`uniform sampler2D a, b0, b1, b2, b3, b4, st; uniform float gloed, straal, tijd, belicht, zwart, wit, vig; uniform vec2 px; uniform vec3 schaduwkleur;
  float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + tijd * 17.3) * 43758.5453); }
  vec3 aces(vec3 x) { return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
  void main() { vec2 m = q - .5; float r2 = dot(m * vec2(1., .6), m * vec2(1., .6)); vec2 ca = m * r2 * .006;
    vec3 c = vec3(texture2D(a, q + ca).r, texture2D(a, q).g, texture2D(a, q - ca).b);
    vec3 g = texture2D(b0, q).rgb * .30 + texture2D(b1, q).rgb * .26 + texture2D(b2, q).rgb * .22 + texture2D(b3, q).rgb * .20 + texture2D(b4, q).rgb * .22;
    c += g * gloed + texture2D(st, q).rgb * straal; c *= belicht * (1. - vig * smoothstep(.06, .42, r2)); c += wit;
    float l = dot(c, vec3(.3, .6, .1)); c = max(mix(c, vec3(l), -.16), 0.); c = aces(c); c = pow(c, vec3(1. / 2.2)); c = c + schaduwkleur * (1. - c) * (1. - c);
    float k = (h(gl_FragCoord.xy) + h(gl_FragCoord.xy + 31.7) - 1.); c += k * (.022 + .02 * (1. - l)) * smoothstep(-.02, .10, l + .035); c *= 1. - zwart; gl_FragColor = vec4(c, 1.); }`,
  { a: tex(), b0: tex(), b1: tex(), b2: tex(), b3: tex(), b4: tex(), st: tex(), gloed: { value: .5 }, straal: { value: 0 }, tijd: { value: 0 }, belicht: { value: 1 }, zwart: { value: 0 }, wit: { value: 0 }, vig: { value: .8 }, px: { value: new THREE.Vector2() }, schaduwkleur: { value: new THREE.Color(.006, .009, .016) } });
export const beeldU = pEind.uniforms, straalU = pStraal.uniforms;
function doe(m, naar, leeg = true) { vlak.material = m; R.setRenderTarget(naar); if (leeg) { R.setClearColor(0, 1); R.clear(); } R.render(vs, vc); }
export function formaat(b, h) {
  if (b === B && h === H) return; B = b; H = h; R.setPixelRatio(1); R.setSize(b, h); doek.style.width = b + "px"; for (const k in T) T[k].dispose?.();
  T = { ruw: rt(b, h, { depthBuffer: true, samples: 4 }), som: rt(b, h, { type: THREE.FloatType }), st: rt(b >> 2, h >> 2) }; for (let i = 0; i < 5; i++) T["g" + i] = rt(Math.max(2, b >> (i + 1)), Math.max(2, h >> (i + 1)));
  U.uHoogte.value = h; U.uPx.value = h / 804; cam.aspect = b / h;
}
R.extensions.get("EXT_color_buffer_float"); R.extensions.get("EXT_float_blend"); R.extensions.get("OES_texture_float_linear");
const kubus = new THREE.WebGLCubeRenderTarget(1024, { type: HF, format: THREE.RGBAFormat, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false }), kcam = new THREE.CubeCamera(.05, 60, kubus);
export function schaduwen(pos) {
  const weg = []; scene.traverse(o => { if (o.isPoints && o.visible) { o.visible = false; weg.push(o); } }); U.uSchaduw.value = null; U.uSchaduwAan.value = 0; U.uPas.value = 1; kcam.position.copy(pos); R.setClearColor(0xffffff, 1); const oud = R.autoClear; R.autoClear = true; scene.background = null; R.setClearColor(new THREE.Color(99, 99, 99), 1); kcam.update(R, scene); R.autoClear = oud; U.uPas.value = 0; for (const o of weg) o.visible = true; U.uSchaduw.value = kubus.texture; U.uSchaduwAan.value = 1;
}
// stel(t) zet de hele scène op tijd t en geeft de camera terug: {pos, kijk, hoek, scherp, gat, rol}
export function belicht(t, N, stel, duur = .5 / 24) {
  doeLeeg(T.som); let c, zaad = Math.floor(t * 24) * 7 + 1; const rn = () => { zaad = (zaad * 16807 + 11) % 2147483647; return zaad / 2147483647; }, draai = rn() * 6.283;
  for (let i = 0; i < N; i++) {
    const tt = t + duur * ((i + rn() * .8) / N); c = stel(tt, i === 0); U.uT.value = tt;
    const a = draai + i * 2.39996, r = Math.sqrt((i + .5) / N), gat = c.gat || 0; cam.fov = c.hoek; cam.up.set(Math.sin(c.rol || 0), Math.cos(c.rol || 0), 0);
    const f = V().subVectors(c.kijk, c.pos).normalize(), re = V().crossVectors(f, cam.up).normalize(), op = V().crossVectors(re, f), brand = c.pos.clone().addScaledVector(f, c.scherp);
    const dx = Math.cos(a) * r * gat, dy = Math.sin(a) * r * gat; cam.position.copy(c.pos).addScaledVector(re, dx).addScaledVector(op, dy); cam.lookAt(brand); 
    cam.updateProjectionMatrix(); cam.projectionMatrix.elements[8] += (rn() - .5) * 2 / B; cam.projectionMatrix.elements[9] += (rn() - .5) * 2 / H; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.updateMatrixWorld();
    U.uFocus.value = c.scherp; U.uGat.value = gat; U.uSpreid.value = Math.min(1, 1.5 / Math.sqrt(N)); U.uTik.value.set(rn() - .5, rn() - .5, rn() - .5).multiplyScalar(2);
    R.setRenderTarget(T.ruw); R.setClearColor(0, 1); R.clear(); R.render(scene, cam); pOp.uniforms.a.value = T.ruw.texture; pOp.uniforms.g.value = 1 / N; doe(pOp, T.som, false);
  }
  let van = T.som; for (let i = 0; i < 5; i++) { pNeer.uniforms.a.value = van.texture; pNeer.uniforms.d.value.set(1 / van.width, 1 / van.height); pNeer.uniforms.eerst.value = i ? 0 : 1; doe(pNeer, T["g" + i]); van = T["g" + i]; }
  if (beeldU.straal.value > 0) { pStraal.uniforms.a.value = T.g1.texture; doe(pStraal, T.st); }
  beeldU.a.value = T.som.texture; for (let i = 0; i < 5; i++) beeldU["b" + i].value = T["g" + i].texture; beeldU.st.value = T.st.texture; beeldU.tijd.value = (t * 24) % 97; doe(pEind, null);
}
function doeLeeg(r) { R.setRenderTarget(r); R.setClearColor(0, 1); R.clear(); }
export function pixels() { const gl = R.getContext(), a = new Uint8Array(B * H * 4); gl.readPixels(0, 0, B, H, gl.RGBA, gl.UNSIGNED_BYTE, a); return a; }

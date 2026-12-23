// HERBELEVEN: alle uitspraken als sterren, in ordeningen (onderwerp, zinnen, partijen; gevoel, tijd).
import {
  THREE, klok, wacht, kies, schud, datum, kaal, V, scene, camera, rig, U, puls, lijnMateriaal, lijnen, poly, cirkel,
  stippenMateriaal, tekstVlak, schrijf, kijkNaar, actief, audio, laad, speel, stilte, toonMenu, naam, verbergNamen,
  zegGroot, kaart, invoer, plaats, uitklap, voorJe, hoofd, stof,
} from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";
import { stemmen, staat, partijVan, isWoord, _p } from "/kamer/vr/staat.js";
import { fnv, lrKleur, MIDDEN_K, zaal, kaartVan, lrVan, zetelVan, C, VOORZITTER } from "/kamer/vr/zaal.js";
import { stil } from "/kamer/vr/scenes/katheder.js";
import { Spel } from "/kamer/vr/scenes/luisteren.js";
import * as spoor from "/kamer/vr/spoor.js";
import { luister, vraagZin, koorzin } from "/kamer/vr/regie.js";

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
let punten = new THREE.Points(), puntIds = [], puntPos = [], lagen = {}, overgang = null, zichtbaar = null;
const labels = { onderwerp: [], gevoel: [], tijd: [], zinnen: [], partijen: [], kamer: [] };     // [{m, pos, ids, kleur}]
const woordLabels = [];      // de woorden die een fractie bezit, in de ordening 'partijen'
const kabinetPunten = new Set();   // kabinet en voorzitter: geen fractie, dus geen woorden; zij blijven altijd hun zinnen fluisteren
const BASIS_LAGEN = ["onderwerp", "zinnen", "partijen"], MEER_LAGEN = ["gevoel", "tijd"];
const POOLKLEUR = { kwaad: "#ff6b5b", grof: "#ff9f43", spot: "#e8d35a", grappig: "#7fe3c4", geraakt: "#7fb4ff", plechtig: "#c9b6ff", ontwijkend: "#9a948a" };
const S = 5.5, R_GEVOEL = 7.5, L_TIJD = 40, R_ZIN = 9, R_PARTIJ = 8.5;
const vlagIds = w => puntIds.filter(id => stemmen()[id].vlag && stemmen()[id].woord === w);
// wat uit zichzelf mag klinken: krenten en hele zinnen. Losse woorden (kort) klinken alleen nog als jij ze roept
const boeit = id => { const s = stemmen()[id]; return !!s && (!!s.krent || !!s.soort || (s.duur || 0) >= 2.2); };
const soortNaam = sid => staat.pakket.zinsoorten?.find(z => z.id === sid)?.naam || sid;
function etiket(tekst, onder, kleur, b = 3.4) {
  const m = tekstVlak(b, .62, 1024);
  schrijf(m, [{ tekst: tekst.toUpperCase(), grootte: 62, gewicht: 200, spatie: 22, kleur, max: 2 }]);
  m.visible = false; scene.add(m); return m;
}
// de proloog telt af zonder cijfers: een boog van lichtjes laag voor je, die mee dwaalt. Van buiten naar binnen gaan ze uit;
// het laatste, in het midden, dooft als de telefoon bijna gaat
function aftellen(sec, nog) {
  const N = 23, H = .62, R = 2.1, geo = new THREE.CircleGeometry(.013, 12), g = new THREE.Group(), t0 = klok(), volg = [];
  for (let i = 0; i < N; i++) { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xe8c87a, transparent: true, opacity: 0, depthTest: false, depthWrite: false })); m.renderOrder = 6; g.add(m); volg.push(m); }
  const mid = (N - 1) / 2, rang = volg.map((_, i) => i).sort((a, b) => Math.abs(b - mid) - Math.abs(a - mid) || a - b);      // buitenste eerst
  const uit = new Map(rang.map((i, k) => [i, sec * (k + 1) / N])), q = new THREE.Euler(); let yaw = null, vorig = t0, weg = 0;
  scene.add(g);
  const tik = () => {
    const nu = klok(), dt = Math.min(.1, nu - vorig), h = hoofd(); vorig = nu; if (!nog()) weg += dt;
    q.setFromQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()), "YXZ");
    if (yaw === null) yaw = q.y; yaw += Math.atan2(Math.sin(q.y - yaw), Math.cos(q.y - yaw)) * Math.min(1, dt * 1.6);          // loom: je kijkt om, het licht volgt
    volg.forEach((m, i) => {
      const a = yaw - (i - mid) / mid * H, rest = uit.get(i) - (nu - t0);
      m.position.set(h.x - Math.sin(a) * R, h.y - .98, h.z - Math.cos(a) * R); m.lookAt(h);
      const op = Math.min(1, (nu - t0 - 1.5) / 3) * (rest > 0 ? .5 : Math.max(0, .5 + rest * .6)) * Math.max(0, 1 - weg * 2);
      m.scale.setScalar(rest > 0 && rest < .5 ? 1 + (1 - rest / .5) * .9 : rest <= 0 ? Math.max(.01, 1.9 + rest * 1.5) : 1); m.material.opacity = Math.max(0, op);
      if (rest <= 0 && !m.userData.uit) { m.userData.uit = true; if (uit.get(i) > sec * .8 && nog()) kern.klank(m.position.clone(), "tik", .1 + .12 * (uit.get(i) / sec - .8) * 5); }
    });
    if (weg > .6 || nu - t0 > sec + 1.5) { scene.remove(g); geo.dispose(); for (const m of volg) m.material.dispose(); return; }
    setTimeout(tik, 15);
  };
  tik();
}
function bouwArchief() {
  const r = staat.pakket.ruimte || {}, gv = staat.pakket.gevoel || {};
  puntIds = Object.keys(stemmen()).filter(id => !stemmen()[id].vz);
  const n = puntIds.length, hash = (id, k) => ((fnv(id + k) % 1000) / 1000 - .5);
  const kl = c => new THREE.Color().setHSL(c / Math.max(1, r.clusters?.length || 1), .45, .68);
  const nieuw = () => [new Float32Array(n * 3), new Float32Array(n * 3)];
  const grootte0 = puntIds.map(id => stemmen()[id].soort ? .13 + Math.random() * .05 : .09 + Math.random() * .05);
  const zicht = f => Float32Array.from(puntIds, (id, i) => f(id) ? grootte0[i] : 0);
  // partijen eerst: wie in een ordening niet meedoet, wacht onzichtbaar op zijn plek in het hoefijzer
  // het hoefijzer zoals de zaal vanaf de katheder: links in je linkeroor, rechts in je rechteroor
  const [pp, pk] = nieuw();
  const partijen = Object.keys(staat.pakket.lr || {}).filter(p => puntIds.some(id => partijVan(stemmen()[id]) === p)).sort((a, b) => staat.pakket.lr[a] - staat.pakket.lr[b]);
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
    (p === "overig" ? new THREE.Color(.5, .48, .45) : lrKleur(staat.pakket.lr[p])).toArray(pk, i * 3);
  });
  for (const p of [...partijen, "overig"]) {
    if (!tel[p]) continue;
    labels.partijen.push({ m: etiket(p === "overig" ? "kabinet · voorzitter" : p, "", p === "overig" ? "#8d867a" : "#" + lrKleur(staat.pakket.lr[p]).getHexString(), p === "overig" ? 3 : 2.2),
      pos: pc[p].clone().add(V(0, straal(p) + .9, 0)), ids: puntIds.filter(id => pv(id) === p) });
  }
  // woorden die een fractie 'bezit' (Fightin' Words), elk met een echte zin van die fractie
  const bezit = {};
  const volgorde = g => { const m = g.match(/^bezit:(.+):(.+)$/); return -(staat.pakket.spel.groepen[g]?.length || 0); };
  for (const g of Object.keys(staat.pakket.spel?.groepen || {}).sort((a, b) => volgorde(a) - volgorde(b))) { const ids = staat.pakket.spel.groepen[g], m = g.match(/^bezit:(.+):(.+)$/); if (m && pc[m[1]] && ids.length) (bezit[m[1]] ||= []).push({ w: m[2], id: ids[0] }); }
  // de woorden hangen niet boven de fractie maar tussen jou en haar in, op borsthoogte, als stof dat samenwaait als je nadert
  for (const [p, ws] of Object.entries(bezit)) ws.slice(0, 3).forEach((x, k) => {
    const pi = partijen.indexOf(p), th = Math.atan2(pc[p].x, -pc[p].z) + (k - 1) * .03, rr = R_PARTIJ - straal(p) - 1.0 - (k % 2) * .45;
    const pos = V(Math.sin(th) * rr, .8 + k * .5 + (pi % 2) * .25, -Math.cos(th) * rr);      // boven elkaar; de buren om en om hoger
    const m = stof(x.w, pos, { hoogte: .17, blijf: true, kap: false, gewicht: 300, spatie: .06, deeltjes: 1100, stofje: .22, kleur: lrKleur(staat.pakket.lr[p]).lerp(new THREE.Color(1, .97, .9), .35).getHex() });
    m.visible = false;
    const ids = (staat.pakket.spel.groepen[`bezit:${p}:${x.w}`] || []);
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
  const zs = (staat.pakket.zinsoorten || []).filter(z => puntIds.some(id => stemmen()[id].soort === z.id));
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
  const polen = (staat.pakket.polen || []).slice(0, 7), anker = polen.map((p, i) => { const a = i / polen.length * Math.PI * 2; return V(Math.sin(a), 0, -Math.cos(a)); });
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
// versie 3: de ordening waar alles in eindigt: elke uitspraak op de zetel van wie hem deed. Van dichtbij de Tweede Kamer
function kamerLaag() {
  const n = puntIds.length, p = new Float32Array(n * 3), k = new Float32Array(n * 3), g = new Float32Array(n);
  puntIds.forEach((id, i) => {
    const z = zetelVan({ id, ...stemmen()[id] }).pos;
    p.set([z.x + (Math.random() - .5) * .5, z.y + .1 + Math.random() * .55, z.z + (Math.random() - .5) * .4], i * 3); k.set([.95, .86, .7], i * 3); g[i] = .06 + Math.random() * .04;
  });
  lagen.kamer = [p, k, g]; lagen.weg = [p, k, new Float32Array(n)]; labels.weg = [];
}
// jouw zin als ster: warm goud, iets groter dan de rest. Kom je in de buurt, dan hoor je hem
const mijnSter = new THREE.Sprite(new THREE.SpriteMaterial({ map: kern.gloed(), color: 0xffd27a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
mijnSter.scale.setScalar(.55); mijnSter.visible = false; mijnSter.userData = { t: -99, buf: null }; scene.add(mijnSter);
const vloer = (() => {   // een zachte cirkel aan je voeten, zodat je weet waar boven en onder is
  const s = []; for (const r of [.45, 1.4]) poly(cirkel(V(), r, .01), s);
  const m = lijnen(s, new THREE.LineBasicMaterial({ color: 0x3a362f })); rig.add(m); m.visible = false; return m;
})();

const A = {
  laag: "onderwerp", meer: false, alleenSterren: true, laatst: new Map(), tik0: 0, baken0: 0, zcentra: [],
  // opt.epiloog: de carrière eindigt hier; je zweeft vanzelf langs wat we zeiden, en je binnenstem vertelt
  begin(opt = {}) {
    U.uBasis.value = 0; zaal.visible = false; punten.visible = true; vloer.visible = true;
    if (opt.epiloog === 3) { this.ordening("zinnen", true); return this.epiloog3(); }
    if (opt.epiloog) { const was = this.laag; invoer.lopen = false; invoer.vliegen = false; this.ordening("onderwerp", true); return this.epiloog(was); }
    if (opt.proloog === 3) { this.ordening("gevoel", true); this.plekVoor("gevoel"); return this.proloog3(); }
    if (opt.proloog) { this.ordening("gevoel", true); this.plekVoor("gevoel"); return this.proloog(); }
    this.ordening(this.laag, true);
    staat.bouwMenu(); toonMenu();
  },
  // ── PROLOOG (carrière): je dwaalt vrij tussen de gekleurde sterren; overal om je heen fluisteren stemmen, zacht en
  //    galmend, en niemand legt iets uit. Tot de telefoon gaat (dat regelt carriere.js)
  async proloog() {
    const run = this.epRun = (this.epRun || 0) + 1, nog = () => this.epRun === run && staat.modus === "archief";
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
  // ── versie 3 ──────────────────────────────────────────────────────────────────────────────────
  // BINNENKOMEN: wolken van stemmen. Van ver is het gemurmel; pas als je er vlakbij staat, versta je één mens (wolkTik).
  // Roep je iets, dan antwoorden de sterren. Dan trekken alle wolken samen, en worden de Tweede Kamer. De telefoon gaat.
  async proloog3() {
    const run = this.epRun = (this.epRun || 0) + 1, nog = () => this.epRun === run && staat.modus === "archief", X = staat.DEEL;
    this.inEpiloog = true; this.wolken = true; kern.ruimte("archief", 0);
    let binnen = true; const dwaalt = () => nog() && binnen;
    this.wolkStemmen(dwaalt); this.wolkRoep(dwaalt);
    if (kern.NIEUW) aftellen((this.dwaal ?? 45000) / 1000, dwaalt);
    await wacht(this.dwaal ?? 45000); if (!nog()) return;
    // de wolken worden de Kamer: je zweeft naar het midden, en elke stem gaat op zijn zetel zitten
    binnen = false; invoer.lopen = invoer.vliegen = false; kamerLaag(); zaal.visible = true; vloer.visible = false;
    if (staat.ster) { scene.remove(staat.ster); staat.ster = null; }
    this.ordening("kamer"); kern.ruimte("zaal", 4); kern.sfeer("zaal", .1);
    const weg = this.vlieg(V(0, 0, 0), C, 5.5, nog), t0 = klok();
    const rumoer = (async () => { for (let k = 0; k < 52 && nog(); k++) {        // iedereen komt binnen en praat door elkaar
      const i = Math.floor(Math.random() * puntIds.length); laad(puntIds[i]).then(b => { if (nog() && this.wolken) { speel(b, puntPos[i], { soort: "babbel", gain: .35 + k * .02, ref: 2.4, nat: .5 }); puls(puntPos[i], .9); } }).catch(() => {});
      U.uBasis.value = Math.min(.035, (klok() - t0) * .005); await wacht(Math.max(60, 230 - k * 6));
    } })();
    await Promise.all([weg, rumoer]); if (!nog()) return;
    this.wolken = false; kern.effect("hamer", VOORZITTER, 1.3); puls(VOORZITTER, 3.6); await wacht(180); stilte("babbel"); stilte("droom");
    await wacht(1500); if (!nog()) return;
    await koorzin(X, "proloog", nog, { pos: V(-5, 1.5, -6), gain: 1.9, nat: .4 }); if (!nog()) return;
    this.ordening("weg"); for (let k = 20; k >= 0; k--) { U.uBasis.value = .035 * k / 20; await wacht(50); } if (!nog()) return;
    await wacht(700); await vraagZin(X, nog, [], "c_gekozen"); if (!nog()) return;
    this.inEpiloog = false; X.klaar("archief");
  },
  async wolkStemmen(nog) {
    const hier = V();
    while (nog()) {
      let n = 0; for (const v of kern.actief) if (v.soort === "droom") n++;
      if (n < 9) {
        camera.getWorldPosition(hier); const [pos, , zien] = lagen[this.laag], ver = Math.random() < .35; let best = -1, bd = 99;
        for (let k = 0; k < 40; k++) {          // meestal iemand vlakbij, soms iemand in de verte
          const i = Math.floor(Math.random() * puntIds.length); if (!zien[i] || (kern.NIEUW && !boeit(puntIds[i]) && Math.random() < .93)) continue;
          const d = Math.hypot(pos[i * 3] - hier.x, pos[i * 3 + 1] - hier.y, pos[i * 3 + 2] - hier.z); if (d < .7 || d > 18) continue;
          if (ver) { best = i; break; } if (d < bd) { bd = d; best = i; }
        }
        if (best >= 0) { const p = V().fromArray(pos, best * 3); laad(puntIds[best]).then(b => { if (nog()) { speel(b, p, { soort: "droom", gain: .8, ref: 2.2, rolloff: .75, nat: .9, filter: 420, snelheid: .98 }); puls(p, 1.3); } }).catch(() => {}); }
      }
      await wacht(260 + Math.random() * 300);
    }
  },
  // de fluisterdrempel: van een stem ver weg hoor je alleen dat er iemand praat. Stap dichterbij, en hij staat naast je
  wolkTik() {
    const t = kern.ac.currentTime; let dicht = null, dd = 99;
    for (const v of actief) if (v.soort === "droom") { v.d = v.pos.distanceTo(_p); if (v.d < dd) { dd = v.d; dicht = v; } }
    const richt = 1 - THREE.MathUtils.smoothstep(dd, 1.1, 2.6);
    for (const v of actief) if (v.soort === "droom") {
      const bij = 1 - THREE.MathUtils.smoothstep(v.d, 1.2, 5.5);
      v.lp.frequency.setTargetAtTime(400 + 13000 * bij * bij, t, .12); v.nat.gain.setTargetAtTime(.12 + 1.1 * (1 - bij), t, .15);
      v.g.gain.setTargetAtTime(v.basis * (.55 + .85 * bij) * (v === dicht ? 1 : 1 - .72 * richt), t, .18);
    }
  },
  async wolkRoep(nog) {              // zeg je iets, dan antwoorden de sterren met wie dat ook zei
    while (nog() && kern.kanSpreken()) { const r = await luister(nog, 60, 6); if (!nog()) return; if (r?.tekst) await this.sterrenbeeld(r.tekst, true); await wacht(300); }
  },
  async naarStelsel(laag, naamL, afstand, nog, sec = 5) {
    if (this.laag !== laag) { this.ordening(laag); await wacht(3100); if (!nog()) return null; }
    const l = labels[laag].find(l => l.naam === naamL); if (!l) return null;
    const doel = V(l.pos.x, 0, l.pos.z), r = doel.clone().normalize();
    await this.vlieg(doel.clone().sub(r.multiplyScalar(afstand)).setY(1.1), doel.clone().setY(1.6), sec, nog); return nog() ? l : null;
  },
  async barst(ids, n, tussen, gain, nog) {
    const rij = schud(ids || []); if (kern.NIEUW) rij.sort((a, b) => !!stemmen()[b]?.krent - !!stemmen()[a]?.krent);      // de krenten eerst
    for (const id of rij.slice(0, n)) {
      if (!nog()) return; const i = puntIds.indexOf(id); if (i < 0) continue; const p = puntPos[i].clone();
      laad(id).then(b => { if (nog()) { speel(b, p, { soort: "koor", gain, ref: 2.5, rolloff: .8, nat: .45 }); puls(p, 1.8); } }).catch(() => {});
      await wacht(tussen);
    }
  },
  // HERBELEVEN: niemand vertelt meer iets. Vijf bewegingen (vragen, woede, lachen, dank, twijfel), dan jouw zin als ster tussen wie
  // iets vergelijkbaars zei. En dan laat de regie je los, zonder dat je het merkt: je kunt weer lopen
  async epiloog3() {
    const run = this.epRun = (this.epRun || 0) + 1, nog = () => this.epRun === run && staat.modus === "archief", X = staat.DEEL;
    this.inEpiloog = true; this.wolken = true; invoer.lopen = invoer.vliegen = false; kern.ruimte("archief", 3);
    await spoor.zorg(staat.pakket); plaats(V(0, 1, 0), this.zcentra[1] || V(0, 0, -5)); await wacht(1500); if (!nog()) return;
    if (await this.naarStelsel("zinnen", "waarom", 5.5, nog)) await this.sterrenbeeld("waarom", true); await wacht(900); if (!nog()) return;
    let l = await this.naarStelsel("gevoel", "kwaad", 4.5, nog); if (l) await this.barst(l.ids, 15, 230, 1.1, nog); await wacht(2200); if (!nog()) return;
    l = await this.naarStelsel("gevoel", "grappig", 4.5, nog); if (l) await this.barst(l.ids, 7, 620, 1.2, nog); await wacht(2200); if (!nog()) return;
    l = await this.naarStelsel("zinnen", "dank", 5, nog); if (l) await this.barst(l.ids, 9, 430, 1.15, nog); await wacht(3200); if (!nog()) return;
    for (let k = 0; k < 2; k++) { await koorzin(X, "slot", nog, { pos: voorJe(3.2, .3).add(V(k ? 1.6 : -1.6, 0, 0)), nat: .7 }); if (!nog()) return; await wacht(1300); }
    l = await this.naarStelsel("zinnen", "ikwil", 4.2, nog, 6); if (!nog()) return;
    const z = spoor.zin(), kern0 = l ? l.pos.clone().add(V(0, -2.8, 0)) : voorJe(4, 0), r = kern0.clone().setY(0).normalize();
    if (l) await this.barst(l.ids, 6, 1100, .95, nog); await wacht(1800); if (!nog()) return;
    if (z) {
      mijnSter.position.copy(kern0).sub(r.multiplyScalar(2)).setY(1.7); mijnSter.visible = true; mijnSter.userData.buf = z.buf; mijnSter.userData.t = klok() + z.buf.duration + 8;
      speel(z.buf, mijnSter.position, { soort: "koor", gain: 1.5, ref: 2.4, nat: .5 }); puls(mijnSter.position, 3); kern.meet("spel", { wat: "zin_ster" });
      await wacht(z.buf.duration * 1000 + 1500); if (!nog()) return;
    }
    // los
    this.wolken = false; this.inEpiloog = false; invoer.lopen = invoer.vliegen = true; this.bewogen = klok();
    X.klaar("archief");
  },
  sterTik(nu) {
    const u = mijnSter.userData; if (!mijnSter.visible) return;
    mijnSter.material.opacity += (.75 + Math.sin(nu * 1.3) * .15 - mijnSter.material.opacity) * .04;
    if (!this.inEpiloog && u.buf && nu > u.t && mijnSter.position.distanceTo(_p) < 3) { u.t = nu + u.buf.duration + 14; speel(u.buf, mijnSter.position, { soort: "koor", gain: 1.1, ref: 1.4, nat: .3 }); puls(mijnSter.position, 2); }
  },
  // ── EPILOOG (carrière): zes scènes, elk een ordening die er al is; de camera zweeft, de binnenstem vertelt ──
  async epiloog(was) {
    const run = this.epRun = (this.epRun || 0) + 1, nog = () => this.epRun === run && staat.modus === "archief";
    this.inEpiloog = true;
    const denk = async k => { await staat.VT?.gedachte(k, nog); await wacht(500); };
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
    const paar = (staat.pakket.vlag?.paren || []).find(([a, b]) => a === "vluchtelingen" && vlagIds(a).length && vlagIds(b).length)
      || (staat.pakket.vlag?.paren || []).find(([a, b]) => vlagIds(a).length >= 2 && vlagIds(b).length >= 2);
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
    staat.DEEL.klaar("archief");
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
    if ((this.inEpiloog && this.wolken) || laag === "kamer" || laag === "weg") return;                 // versie 3: je blijft waar je bent, de sterren bewegen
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
    this.laag = laag; if (staat.ster) { scene.remove(staat.ster); staat.ster = null; }
    if (laag === "partijen" && !meteen) this.paren = true;
    const at = punten.geometry.attributes;
    overgang = { t0: klok(), duur: meteen ? 0 : 2.8, van: [at.position.array.slice(), at.aKleur.array.slice(), at.aGrootte.array.slice()], naar: lagen[laag] };
    zichtbaar = lagen[laag][2];
    this.plekVoor(laag); this.etiketten();
    if (!meteen) {
      puls(hoofd(), 2.5);
      if (!this.inEpiloog) zegGroot({ onderwerp: "waarover", gevoel: "hoe", tijd: "wanneer", zinnen: "zinnen", partijen: "wie" }[laag]);
    }
    staat.bouwMenu();
  },
  etiketten() {
    for (const [laag, ls] of Object.entries(labels)) for (const l of ls) l.m.visible = staat.modus === "archief" && laag === this.laag && !this.alleenSterren;
    for (const l of woordLabels) { l.m.visible = staat.modus === "archief" && this.laag === "partijen" && this.woorden; }
  },
  menuRij: () => [
    ...BASIS_LAGEN.map(l => ({ tekst: l.toUpperCase(), gekozen: A.laag === l, actie: () => A.ordening(l) })),
    { tekst: A.meer ? "MEER ▴" : "MEER ▾", gekozen: !A.meer && MEER_LAGEN.includes(A.laag), dim: !A.meer, actie: () => { A.meer = !A.meer; staat.bouwMenu(); } },
  ],
  // de woordparen van Vlag: in het uitklapvenster naast je polsmenu
  paren: false,
  uitklap: () => A.laag !== "partijen" || !A.paren ? null
    : (staat.pakket.vlag?.paren || []).filter(([a, b]) => vlagIds(a).length + vlagIds(b).length >= 3).slice(0, 10)
      .map(([a, b]) => ({ tekst: `${a} · ${b}`, gekozen: A.vlagNu === a, actie: () => { A.vlagNu = a; staat.bouwMenu(); A.vlag(a, b); } })),
  // partijen: óf de zinnen van elke fractie, óf haar woorden (stof + woordkoor); nooit allebei door elkaar
  woorden: false,
  zetWoorden(aan) { this.woorden = aan; stilte("fluister"); stilte("baken"); this.etiketten(); puls(hoofd(), 1.5); staat.bouwMenu(); },
  menuRij2: () => [
    ...(A.laag === "partijen" && !A.meer ? [{ tekst: "WOORDWOLK", gekozen: A.woorden, actie: () => A.zetWoorden(!A.woorden) }] : []),
    ...(A.laag === "partijen" ? [{ tekst: A.paren ? "WOORDPAREN ◂" : "WOORDPAREN ▸", gekozen: A.paren, actie: () => { A.paren = !A.paren; staat.bouwMenu(); toonMenu(); } }] : []),
    ...(A.meer ? MEER_LAGEN.map(l => ({ tekst: l.toUpperCase(), gekozen: A.laag === l, actie: () => A.ordening(l) })) : []),
    { tekst: A.alleenSterren ? "TEKST UIT" : "TEKST AAN", gekozen: !A.alleenSterren, actie: () => { A.alleenSterren = !A.alleenSterren; A.etiketten(); if (A.alleenSterren) { verbergNamen(); kaart.material.opacity = 0; } staat.bouwMenu(); } },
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
    this.sterTik(nu); if (this.wolken) { if (kern.ac) this.wolkTik(); return; }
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
        if (nu - (this.laatst.get(id) || -99) < (kern.NIEUW && !boeit(id) ? 40 : 9) || Math.random() > (kern.NIEUW && !boeit(id) ? .06 : .3)) continue;
        this.laatst.set(id, nu);
        laad(id).then(buf => {
          if (staat.modus !== "archief") return;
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
      const l = kies(ver), b = kern.NIEUW ? l.ids.filter(boeit) : [], id = kies(b.length ? b : l.ids);
      laad(id).then(buf => {
        if (staat.modus !== "archief") return;
        speel(buf, l.pos, { soort: "baken", gain: .55 * (.22 + .78 * rust), filter: 2400, ref: 3.5, rolloff: .7, nat: 1 });
        puls(l.pos, .7);
      }).catch(() => {});
    }
  },
  zegWoord(l, nu = klok()) {       // dichtbij: de hele zin waar het woord in valt
    l.t = nu;
    const id = kies(l.ids.length ? l.ids : [l.id]);
    laad(id).then(buf => { if (staat.modus !== "archief") return; speel(buf, l.pos, { soort: "koor", gain: 1.4, ref: 2, nat: .3 }); puls(l.pos, 1.8); }).catch(() => {});
  },
  // bij een fractie: haar woorden, steeds weer, van verschillende monden ('boeren… boeren… boer… platteland'), soms een hele zin
  partijKoor(nu) {
    this.woord0 = nu;
    const dicht = woordLabels.filter(l => l.m.visible && l.pos.distanceTo(_p) < 4.2);
    if (!dicht.length) return;
    const l = kies(dicht.sort((a, b) => a.pos.distanceTo(_p) - b.pos.distanceTo(_p)).slice(0, 3));
    const id = kies(l.ids.length ? l.ids : [l.id]), it = staat.pakket.spel.items[id];
    if (!it || [...actief].filter(v => v.soort === "fluister").length >= 3) return;
    const heel = it.w0 == null || Math.random() < .22;
    const pos = l.pos.clone().add(V((Math.random() - .5) * 1.2, (Math.random() - .5) * .5, (Math.random() - .5) * 1.2));
    laad(id).then(buf => {
      if (staat.modus !== "archief" || this.laag !== "partijen") return;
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
      const c = staat.pakket.ruimte?.clusters?.[staat.pakket.ruimte.plekken?.[id]?.cluster];
      kaartVan(id, this.laag === "partijen" ? partijVan(s) || "" : "");
    }
    return true;
  },
  // alle uitspraken die passen bij wat je zei of koos: na elkaar, met een lijn ertussen
  async sterrenbeeld(tekst, stilOk = false) {
    audio(); const mijn = ++staat.bezig; stilte("koor");
    const norm = t => (t || "").toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim();
    const q = norm(tekst), woorden = q.split(" ").filter(w => w.length > 2);
    const score = id => { const s = stemmen()[id], t = norm(s.tekst), w = norm(s.woord); return (w === q ? 5 : 0) + (t.includes(q) ? 3 : 0) + woorden.filter(x => t.includes(x)).length / Math.max(1, woorden.length); };
    const kand = puntIds.map((id, i) => [zichtbaar[i] ? score(id) : 0, i]).filter(([s]) => s > .99).sort((a, b) => b[0] - a[0]).slice(0, 10).map(([, i]) => i);
    if (this.laag === "tijd") kand.sort((a, b) => puntPos[b].z - puntPos[a].z);     // in de tijd: van oud naar nieuw
    if (this.laag === "partijen") kand.sort((a, b) => (lrVan(puntIds[a]) ?? 9) - (lrVan(puntIds[b]) ?? 9));   // van links naar rechts
    if (staat.ster) { scene.remove(staat.ster); staat.ster = null; }
    if (!kand.length) return stilOk ? null : stil(voorJe(3));
    const seg = []; for (let k = 0; k < kand.length - 1; k++) seg.push(...puntPos[kand[k]].toArray(), ...puntPos[kand[k + 1]].toArray());
    staat.ster = lijnen(seg, lijnMateriaal(0x7fe3c4, 0)); scene.add(staat.ster);
    for (const i of kand) {
      if (mijn !== staat.bezig) return;
      const buf = await laad(puntIds[i]).catch(() => null); if (!buf) continue;
      speel(buf, puntPos[i], { soort: "koor", gain: 1.2, ref: 2.5, rolloff: .8, nat: .4 }); puls(puntPos[i], 2.2);
      if (!this.alleenSterren) naam(puntPos[i], kaal(stemmen()[puntIds[i]].spreker), 3);
      await wacht(buf.duration * 1000 * .7 + 250);
    }
  },
  // Vlag: eerst het ene woord, dan het andere; elke stem klinkt vanaf zijn partij, van links naar rechts
  async vlag(a, b) {
    audio(); stilte("koor"); const mijn = ++staat.bezig;
    for (const w of [a, b]) {
      const ids = vlagIds(w).sort((x, y) => (lrVan(x) ?? 0) - (lrVan(y) ?? 0));
      for (const id of ids) {
        const buf = await laad(id).catch(() => null);
        if (mijn !== staat.bezig) return;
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
  stop() { if (this.wolken || this.laag === "weg" || this.laag === "kamer") { this.laag = "onderwerp"; } this.wolken = false; mijnSter.visible = false; mijnSter.material.opacity = 0; mijnSter.userData.buf = null; kern.ruimte("zaal", 2);
    this.epRun = (this.epRun || 0) + 1; this.inEpiloog = false; stilte(); uitklap.m.visible = false; for (const l of woordLabels) l.m.visible = false; if (staat.ster) { scene.remove(staat.ster); staat.ster = null; } punten.visible = false; vloer.visible = false; for (const ls of Object.values(labels)) for (const l of ls) l.m.visible = false; },
};

export {
  A, bouwArchief,
};

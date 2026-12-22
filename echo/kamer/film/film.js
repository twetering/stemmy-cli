// DE FILM — regie. Alles is een functie van de tijd; de tijden komen uit de geluidsband (tijdlijn.json).
//   1 zetel   2 stappen   3 hamer   4 microfoon   5 ik hoor u   6 de machine   7 omgedraaid   8 stilte   9 stof   10 titel   11 neem gewoon op
import { THREE, V, U, NG, NL, R, scene, cam, model, lichaam, zweefstof, kometen, letters, formaat, belicht, schaduwen, pixels, beeldU, straalU } from "/motor.js";
const { clamp, lerp, smoothstep: ss } = THREE.MathUtils, S = (a, b, x) => ss(x, a, b), rnd = n => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const [E, PL] = await Promise.all(["/tijdlijn.json", "/model/plaatsen.json"].map(u => fetch(u).then(r => r.json())));
const env = (n, t) => { const e = E[n]; if (!e) return 0; const x = (t - e.t) * 60, i = Math.floor(x); if (i < 0 || i >= e.env.length - 1) return 0; return lerp(e.env[i], e.env[i + 1], x - i); };
const zachtEnv = (n, t) => (env(n, t) + env(n, t - .05) + env(n, t - .1) + env(n, t + .03)) / 4, eind = n => E[n].t + E[n].duur;
const WARM = [1, .585, .27], KOEL = [.62, .76, 1], GOUD = [1, .70, .38], ROOD = [1, .34, .16], WIT = [1, .93, .84];

// ── decor en spelers ──
const LIJVEN = ["zit1", "zit2", "zit3", "klap1", "klap2", "klap3", "sta", "sta2"], KOPPEN = ["h1", "h2", "h3", "h4", "h5", "h6"], STEEN = [.50, .50, .54];
const namen = ["zaal", "katheder", "stoel", ...LIJVEN, ...KOPPEN, ...KOPPEN.map(k => k + "_groot"), "zit1_groot", "zit2_groot", "sta_groot"], M = Object.fromEntries((await Promise.all(namen.map(model))).map(m => [m.naam, m]));
const zaal = lichaam(M.zaal, { kleur: [.40, .40, .45], maat: .011 }), gestoelte = lichaam(M.katheder, { kleur: [.46, .46, .5], maat: .0011 }), stoelen = lichaam(M.stoel, { mens: 170, kleur: [.36, .40, .52], maat: .006 });
const lijven = Object.fromEntries(LIJVEN.map(k => [k, lichaam(M[k], { mens: 260, kleur: STEEN, maat: .0052 })])), koppen = Object.fromEntries(KOPPEN.map(k => [k, lichaam(M[k], { mens: 260, kleur: [.62, .60, .60], maat: .0032 })]));
const groot = Object.fromEntries([...KOPPEN.map(k => k + "_groot"), "zit1_groot", "zit2_groot", "sta_groot"].map(k => [k, lichaam(M[k], { mens: 3, kleur: k[0] === "h" ? [.62, .60, .60] : STEEN, maat: k[0] === "h" ? .00055 : .0011, held: true })]));
const stof = zweefstof(160000), kom = kometen(), VROUW = new Set([1, 3, 5]);
await document.fonts.load("200 100px Geist"); const titel = letters([{ t: "DE TWEEDE", px: 92, gewicht: 300, spatie: 74, y: 175 }, { t: "ECHOKAMER", px: 260, gewicht: 200, spatie: 74, y: 385 }, { t: "echokamer.stemmy.nl", px: 62, gewicht: 300, spatie: 12, y: 660 }], 520000);

const mensen = []; { let i = 0; for (const s of ["lid", "kabinet", "voorzitter", "tribune"]) for (const [x, y, z, dr] of PL[s]) { const kop = Math.floor(rnd(i * 3.3) * 6), v = VROUW.has(kop); mensen.push({ i, s, x, y, z, dr, kop, zaad: rnd(i * 1.7), hh: 1.185 + (rnd(i * 9.1) - .5) * .05, lijf: s === "tribune" ? (v ? "klap2" : rnd(i * 5.1) < .5 ? "klap1" : "klap3") : v ? "zit2" : rnd(i * 5.1) < .6 ? "zit1" : "zit3" }); i++; } }
const leden = mensen.filter(m => m.s === "lid"), kabinet = mensen.filter(m => m.s === "kabinet"), tribune = mensen.filter(m => m.s === "tribune");
tribune.map(m => [m, Math.abs(m.x) * .8 + (m.y - 4.6) * 1.1 + rnd(m.i * 7.7) * 2.6]).sort((a, b) => a[1] - b[1]).forEach(([m], k) => (m.rang = k));
const kopVan = m => V(m.x, m.y + m.hh, m.z), naarVoren = (dr, a = 0) => V(Math.sin(dr + a), 0, Math.cos(dr + a)), mond = (p, dr, hh) => p.clone().add(V(0, hh - .065, 0)).addScaledVector(naarVoren(dr), .13);
const dichtbij = (x, z, l = leden) => l.reduce((a, m) => (Math.hypot(m.x - x, m.z - z) < Math.hypot(a.x - x, a.z - z) ? m : a));
const MIC = V(0, 1.482, .03), HAMER = V(.36, 1.95, 3.1), SPREKER = V(0, 0, .5), OM = V(0, 0, -.5);
const ZETEL = dichtbij(-1.4, -11.6), KOOR = E.koor.stemmen.map(([t, az], k) => { const l = leden.map(m => [m, Math.abs(Math.atan2(m.x, -m.z) * 57.3 - az) + rnd(m.i + k * 31) * 26]).sort((a, b) => a[1] - b[1]); return { t, m: l[0][0], k }; });

// ── wat de regisseur per beeld klaarzet ──
let G, L, K, C;                       // golven, lampen, kometen, stand van het decor
const golf = (p, t0, kleur, sterk, { snel = 11, breed = .5, na = 3, ver = 6 } = {}) => { if (C.t >= t0 && C.t < t0 + 9) G.push({ p, t0, kleur, sterk, snel, breed, na, ver }); };
const lamp = (p, kleur, sterk, r = 1) => { if (sterk > .0005) L.push({ p, kleur, sterk, r }); };
const komeet = (van, naar, t0, duur, kleur, sterk) => { if (C.t > t0 && C.t < t0 + duur * 1.4) K.push({ van, naar, t0, duur, kleur, sterk }); };
const beweeg = (t, a = .012, z = 0) => V(Math.sin(t * .9 + z) + .5 * Math.sin(t * 2.1 + z), Math.sin(t * 1.1 + 2 + z) + .4 * Math.sin(t * 2.7), Math.sin(t * .7 + 4 + z)).multiplyScalar(a);
const held = (lijf, kop, p, dr, o = {}) => { C.helden.push({ lijf, kop, p, dr, hh: lijf.startsWith("sta") ? 1.655 : 1.185, ja: 0, kn: 0, kaak: 0, gloed: 0, los: false, ...o }); };

// close-up van iemand die iets zegt: zijn eigen stem is de lamp
function dichtop(m, stemmen, t, o = {}) {
  const { az = .5, ver = 1.05, hoek = 24, op = .02, kop = m.kop, kleur = WARM, gat = .011, dein = .05, rand = .5, ja = 0, kn = .02, kant = -1, sterk = 1, naast = 0, t0 = t } = o, p = V(m.x, m.y, m.z), hh = 1.185, f = naarVoren(m.dr), gez = p.clone().add(V(0, hh - .01, 0)).addScaledVector(f, .08);
  let e = 0; for (const s of [].concat(stemmen)) e = Math.max(e, zachtEnv(s, t)); C.weg.add(m.i); held(VROUW.has(kop) ? "zit2" : "zit1", KOPPEN[kop], p, m.dr, { kaak: clamp(e * .85, 0, .9), ja: ja + Math.sin(t * .8 + m.i) * .02, kn: kn + e * .03 });
  lamp(gez.clone().addScaledVector(naarVoren(m.dr, (az < 0 ? 1 : -1) * .85), .40).add(V(0, -.13, 0)), kleur, e * 1.75 * sterk, .55); lamp(gez.clone().addScaledVector(naarVoren(m.dr, az), .5).add(V(0, -.3, 0)), kleur, e * .28 * sterk, .5); lamp(gez.clone().addScaledVector(naarVoren(m.dr, Math.PI + kant * .75), .75).add(V(0, .35, 0)), KOEL, rand * .55 + e * .25, .6);
  for (const s of [].concat(stemmen)) golf(mond(p, m.dr, hh), E[s].t, kleur, .30, { snel: 9, breed: .35, na: 1.6, ver: 4 });
  const a = m.dr + az + dein * (t - t0), pos = gez.clone().add(V(Math.sin(a) * ver, op, Math.cos(a) * ver)).add(beweeg(t, .004, m.i)), zij = V(Math.cos(a), 0, -Math.sin(a)).multiplyScalar(naast); C.deel = .5; C.stofHart = gez; C.stofDoos = V(5, 3, 5); C.stofMaat = .0028;
  return { pos, kijk: gez.clone().add(zij), hoek, scherp: ver - .055, gat };
}
const kabVoor = E => ({ ...E });
const nTribune = t => { let n = 3 * S(E.thuis.t - .4, E.thuis.t + .4, t); const st = [[E.s1.t + .9, 38], [E.s2.t + .7, 100], [E.s3.t + 1.2, 190], [E.vol.t - .5, 306]]; for (const [a, k] of st) n = lerp(n, k, S(a, a + 1.5, t)); return n; };
// de spreker, omgedraaid, met zijn gezicht naar de tribune
function omgedraaid(t, o = {}) {
  C.omgekeerd = true; let e = 0; for (const s of ["thuis", "s1", "s2", "s3", "s4"]) e = Math.max(e, zachtEnv(s, t)); held("sta", "h1", OM, 0, { kaak: clamp(e * 1.2, 0, 1.2), kn: -.10, ja: Math.sin(t * .6) * .03, ...o }); const mo = mond(OM, 0, 1.655);
  C.tribune = nTribune(t); C.klap = t > E.klap0.t ? 1 : 0;
  for (const [s, k] of [["thuis", .5], ["s1", 1.3], ["s2", 1.7], ["s3", 2.1], ["s4", 2.5]]) { golf(mo, E[s].t + .05, WARM, k, { snel: 13, breed: .55, na: 3.5, ver: 6 }); if (s !== "thuis") for (let q = 0; q < 3 + k * 2; q++) komeet(mo, V((rnd(q + k) - .5) * 14, 5.4 + rnd(q * 3 + k) * 3.4, 6 + rnd(q * 3 + k) * 5), E[s].t + .15 + q * E[s].duur / 8, .75, GOUD, 1.6); }
  lamp(mo.clone().add(V(0, -.22, .4)), WARM, e * 1.3, .6); return { e, mo };
}
const vast = (pos, kijk, hoek, scherp, gat = 0, rol = 0) => ({ pos, kijk, hoek, scherp: scherp ?? pos.distanceTo(kijk), gat, rol });

const B0 = E.m0.t, tel = b => B0 + b * .5;
const INT = PL.interruptie, vraagt = (n, k, kop, t, o = {}) => {       // iemand staat aan de interruptiemicrofoon
  const [x, , z, dr] = INT[k], p = V(x, 0, z).addScaledVector(naarVoren(dr), -.5), e = zachtEnv(n, t); held("sta", KOPPEN[kop], p, dr, { kaak: e * 1.2, kn: .03 }); const mo = mond(p, dr, 1.655);
  golf(mo, E[n].t, WARM, 1.3, { snel: 12, ver: 5 }); lamp(mo.clone().addScaledVector(naarVoren(dr), .34).add(V(0, -.18, 0)), WARM, e * 1.6, .6); lamp(p.clone().add(V(0, 2.1, 0)).addScaledVector(naarVoren(dr, 2.5), .9), KOEL, .6, .8); return { p, dr, mo, e }; };

const SHOTS = [
  // 1 · één lege zetel in het donker; alleen het geluid van een telefoon maakt hem zichtbaar
  [0, E.stap0.t - .13, (t) => {
    C.leden = 0; C.kabinet = 0; C.voorzitter = 0; const m = ZETEL, f = naarVoren(m.dr), blad = V(m.x, m.y + .80, m.z).addScaledVector(f, .52); let e = env("tril0", t) + env("tril1", t);
    for (const n of ["tril0", "tril1"]) { golf(blad, E[n].t, KOEL, .8, { snel: 2.6, breed: .5, na: 1.2, ver: 1.5 }); golf(blad, E[n].t + .42, KOEL, .6, { snel: 2.6, breed: .5, na: 1.2, ver: 1.5 }); }
    const g = zachtEnv("gekozen", t); lamp(blad.clone().add(V(.14, .10, .05)), WARM, .10 * S(3, 3.6, t) + g * .85, .75); lamp(blad.clone().add(V(0, 1.6, 0)).addScaledVector(f, -1.6), KOEL, .5 * S(5.4, 8.4, t), 1.3);
    C.stofHart = blad; C.stofDoos = V(4, 2.6, 4); C.stofMaat = .0032; C.trilt = e * .006; C.deel = .6; C.stoelMaat = .0035;
    const u = S(0, 9.4, t), a = m.dr + lerp(.62, .22, u), ver = lerp(2.5, 1.45, u), doel = V(m.x, m.y + .86, m.z); return vast(doel.clone().add(V(Math.sin(a) * ver, lerp(.62, .34, u), Math.cos(a) * ver)).add(beweeg(t, .004)), doel, 34, ver - .1, .016); }],
  // 2 · voetstappen zonder lichaam: elke stap tekent een kring in de vloer
  [E.stap0.t - .13, E.hamer.t, (t) => {
    C.leden = 1; C.voorzitter = 1; const T = [0, 1, 2, 3, 4, 5].map(i => E["stap" + i].t); let w = 0; T.forEach((s, i) => (w += S(s - .34, s + .3, t))); const z = -6.9 + w * .86;
    T.forEach((s, i) => golf(V(i % 2 ? -.16 : .16, .02, -6.9 + (i + .9) * .86 + .5), s, KOEL, 1.5 + i * .35, { snel: 7.5, breed: .30, na: 1.5, ver: 2.4 + i * .5 }));
    lamp(MIC.clone().add(V(0, .5, .2)), WARM, .5 * S(T[2], E.hamer.t, t), .7); C.deel = .6; const st = T.reduce((q, s) => q + Math.exp(-Math.max(0, t - s) * 7) * (t >= s), 0);
    return vast(V(.05 + Math.sin(w * Math.PI) * .03, 1.18 - st * .035, z), V(0, lerp(.55, 1.42, S(T[1], T[5], t)), z + 3.2), 46, lerp(3, Math.max(1.4, -.1 - z), S(T[1], T[5], t)), .012, Math.sin(w * Math.PI) * .006); }],
  // 3a · de hamer: de klap rolt van de voorzitter de zaal in en onthult honderdvijftig gezichten
  [E.hamer.t, E.hamer.t + 2.75, (t) => { const u = (t - E.hamer.t) / 2.75; const m = mensen.find(q => q.s === "voorzitter" && Math.abs(q.x) < .1);
    golf(HAMER, E.hamer.t, WIT, 1.9, { snel: 10.5, breed: .9, na: 8, ver: 11 }); golf(HAMER, E.hamer.t + .1, KOEL, .8, { snel: 8.5, breed: 1.2, na: 8, ver: 11 }); golf(mond(V(m.x, m.y, m.z), m.dr, m.hh), E.open.t, WARM, 1.6, { snel: 12, ver: 8 });
    C.deel = .34; return vast(V(lerp(1.0, .25, S(0, .8, u)), lerp(2.45, 3.35, S(0, 1, u)), lerp(4.1, 4.5, u)).add(beweeg(t * 5, Math.exp(-(t - E.hamer.t) * 4) * .02)), V(lerp(.25, 0, S(0, .5, u)), lerp(1.55, .35, S(0, .8, u)), lerp(0, -9, S(0, .5, u))), 56, lerp(2.2, 11, S(.05, .4, u)), .014); }],
  // 3b · de andere kant: over de schouders van de laatste rij, klein in de diepte het gestoelte
  [E.hamer.t + 2.75, 18.75, (t) => { const u = (t - E.hamer.t - 2.75) / 2.8; golf(HAMER, E.hamer.t, WIT, 2.6, { snel: 10.5, breed: 1.4, na: 15, ver: 12 }); golf(HAMER, E.hamer.t + 1.9, KOEL, 1.5, { snel: 10, breed: 1.4, na: 9, ver: 12 });
    lamp(MIC.clone().add(V(0, 1.1, .3)), WARM, 2.2 * S(0, .6, u), 1.5); C.deel = .5; C.tribune = 0; return vast(V(lerp(-1.7, -.7, u), lerp(4.35, 3.85, u), lerp(-18.2, -16.9, u)), V(0, 1.7, 0), 31, 17.6, .05); }],
  // 4 · de microfoon
  [18.75, E.hoor1.t - .2, (t) => { const u = S(18.75, 24.3, t), e = zachtEnv("vraag", t), ad = env("adem", t); C.ring = 1.0 * S(19.3, 19.42, t); C.voorzitter = 1; lamp(V(.13, 1.40, .36), WARM, e * 1.25 + ad * .18, .34); lamp(V(-.5, 1.75, -.55), KOEL, .75, .5); lamp(V(.35, 1.2, -.7), KOEL, .22, .6);
    golf(MIC, E.vraag.t + .35, WARM, .8, { snel: 8.5, breed: .5, na: 4, ver: 7 }); golf(MIC, E.vraag.t + 1.45, WARM, 1.1, { snel: 8.5, breed: .5, na: 5, ver: 8 }); C.basis = .012;
    C.stofHart = MIC; C.stofDoos = V(1.1, .7, 1.1); C.stofMaat = .0009; C.trilt = e * .0011; C.deel = .3; const a = lerp(.95, .30, u), ver = lerp(.42, .30, u), d = V(0, 1.462, -.012); return vast(d.clone().add(V(Math.sin(a) * ver, lerp(.055, .02, u), Math.cos(a) * ver)).add(beweeg(t, .0012)), d.clone().add(V(-.012, -.006, 0)), 26, ver - .012, .0062); }],
  // 5 · ik hoor u
  [E.hoor1.t - .2, E.hoor2.t - .16, t => dichtop(dichtbij(-5.4, -7.6), "hoor1", t, { kop: 0, az: .55, t0: E.hoor1.t, naast: .10 })],
  [E.hoor2.t - .16, E.luister.t - .12, t => dichtop(dichtbij(5.2, -8.8), "hoor2", t, { kop: 1, az: -.5, t0: E.hoor2.t, naast: -.10, kant: 1 })],
  [E.luister.t - .12, E.koor.t - .12, t => dichtop(dichtbij(.8, -12.6), "luister", t, { kop: 4, az: .12, ver: .8, t0: E.luister.t })],
  [E.koor.t - .12, E.hoorniet.t - .22, (t) => { const u = (t - E.koor.t) / 4, n = KOOR.filter(k => t > k.t).length; for (const k of KOOR) if (t >= k.t && t < k.t + 1.5) C.praat.set(k.m.i, Math.sin(Math.min(1, (t - k.t) / .62) * Math.PI) ** .6 * (t < k.t + .62) + .35 * Math.exp(-(t - k.t) * 1.6));
    KOOR.filter(k => t >= k.t && t < k.t + 2).slice(-13).forEach(k => golf(mond(V(k.m.x, k.m.y, k.m.z), k.m.dr, k.m.hh), k.t, WARM, .8, { snel: 9, breed: .35, na: 1.3, ver: 2.6 })); KOOR.filter((k, i) => i % 2 === 0).forEach(k => komeet(mond(V(k.m.x, k.m.y, k.m.z), k.m.dr, k.m.hh), MIC.clone().add(V((rnd(k.k) - .5) * .5, .1 + rnd(k.k * 3) * .3, -.1)), k.t, 1.05, GOUD, 1.1));
    golf(V(0, 3, -9), E.koor.t + 1.8, WARM, .5, { snel: 7, breed: 2.5, na: 10, ver: 9 }); C.basis = .012 + .02 * u; C.deel = .4; return vast(V(.25, lerp(1.75, 3.0, S(0, 1, u)), lerp(.9, -.9, S(0, 1, u))).add(beweeg(t, .01 + .012 * u)), V(0, lerp(1.7, 1.2, u), -9), lerp(52, 66, u), 7.5, .01); }],
  [E.hoorniet.t - .22, B0 - .04, t => dichtop(dichtbij(0, -11.4), "hoorniet", t, { kop: 3, az: .02, ver: .62, hoek: 24, t0: E.hoorniet.t, kleur: KOEL, rand: .3, gat: .010 })],
  // 6 · de machine
  [B0 - .04, tel(3), t => { const q = vraagt("m0", 1, 2, t), u = (t - B0) / 1.5; C.deel = .45; const a = q.dr + lerp(-.95, -.7, u), d = q.p.clone().add(V(0, 1.42, 0)); return vast(d.clone().add(V(Math.sin(a) * 1.75, .02, Math.cos(a) * 1.75)).add(beweeg(t, .006)), d.clone().add(V(.0, .02, 0)), 34, 1.7, .016); }],
  [tel(3), tel(5), t => dichtop(dichtbij(-6.4, -5.6), "m1", t, { kop: 3, az: -.35, ver: .74, t0: tel(3) })],
  [tel(5), tel(7), t => dichtop(kabinet[7], "m2", t, { kop: 4, az: .6, ver: .95, t0: tel(5), naast: .08 })],
  [tel(7), tel(9.5), t => { const q = vraagt("m3", 2, 1, t), u = (t - tel(7)) / 1.25; komeet(q.mo, mond(V(kabinet[8].x, 0, kabinet[8].z), Math.PI, 1.18), E.m3.t + .1, .8, GOUD, 2.2); komeet(q.mo, mond(V(kabinet[7].x, 0, kabinet[7].z), Math.PI, 1.18), E.m3.t + .5, .8, GOUD, 2.2); golf(V(kabinet[8].x, 1.2, 1), E.m3.t + .85, ROOD, 1.4, { snel: 9, ver: 3 }); C.deel = .5; C.basis = .015;
    return vast(V(lerp(-1.6, -.9, u), 1.55, lerp(-5.6, -4.9, u)), V(1.6, 1.25, 0), 40, 3.4, .02); }],
  [tel(9.5), tel(11), t => dichtop(dichtbij(3.2, -11.6), "m4", t, { kop: 1, az: .25, ver: .42, op: -.05, hoek: 25, gat: .007, t0: tel(9.5) })],
  [tel(11), tel(13.5), t => { const u = (t - tel(11)) / 1.25, e = zachtEnv("m5", t), M_ = kabinet.slice(6, 10); M_.forEach((m, i) => { C.weg.add(m.i); const p = V(m.x, m.y, m.z); if (i < 3) held(i === 1 ? "zit2" : "zit1", KOPPEN[[2, 5, 0][i]], p, m.dr, { kaak: e * 1.2, ja: .02 * i }); lamp(mond(p, m.dr, 1.185).add(V(0, -.16, -.36)), WARM, e * 1.0, .5); lamp(V(m.x + .3, 1.9, m.z + .7), KOEL, .4, .6); }); golf(V(3.2, 1.1, 1.1), E.m5.t, WARM, 1, { ver: 4 }); C.deel = .5;
    return vast(V(lerp(2.35, 3.15, u), 1.22, -.35), V(lerp(2.9, 3.5, u), 1.15, 1.2), 34, 1.45, .012); }],
  [tel(13.5), tel(15), t => dichtop(kabinet[8], "m6", t, { kop: 5, az: -.4, ver: .72, t0: tel(13.5) })],
  [tel(15), tel(17.25), t => dichtop(kabinet[7], "m7", t, { kop: 4, az: .08, ver: .62, t0: tel(15), ja: Math.sin((t - tel(15)) * 5) * .16, rand: .7 })],
  [tel(17.25), tel(19.75), t => { const q = vraagt("m8", 1, 2, t), u = (t - tel(17.25)) / 1.25; for (let i = 0; i < 5; i++) komeet(q.mo, V((i - 2) * 3.4, 1.6 + rnd(i) * 2, -10.5), E.m8.t + i * .12, .9, ROOD, 1.8); C.deel = .45; C.basis = .014; const a = q.dr + lerp(2.55, 2.9, u), d = q.p.clone().add(V(0, 1.5, 0)); return vast(d.clone().add(V(Math.sin(a) * 1.5, .30, Math.cos(a) * 1.5)), d.clone().addScaledVector(naarVoren(q.dr), 1.4).add(V(0, -.1, 0)), 44, 1.5, .012); }],
  [tel(19.75), tel(21.25), t => dichtop(dichtbij(-2.6, -10.2), "m9", t, { kop: 0, az: -.6, ver: .66, t0: tel(19.75), naast: -.05 })],
  // herhaling van zetten: steeds korter, steeds dichterbij, steeds hetzelfde
  ...[21.25, 22.75, 23.75, 24.5, 25, 25.5, 25.75, 26, 26.25, 26.5, 26.75, 27, 27.75].slice(0, -1).map((b, j, l) => [tel(b), tel(l[j + 1] ?? 27.75), t => { const wijd = j === 1 || j === 4; if (wijd) { const u = (t - tel(b)) / .5; for (let q = 0; q < 26; q++) { const m = leden[Math.floor(rnd(q * 3 + j) * 150)]; C.praat.set(m.i, zachtEnv("h" + j, t)); if (q < 12) golf(mond(V(m.x, m.y, m.z), m.dr, m.hh), tel(b) + q * .02, WARM, 1.3, { snel: 9, breed: .35, na: 1.4, ver: 3 }); if (q < 14) komeet(kopVan(m), V(0, 1.6, 0), tel(b) + q * .015, .5, GOUD, 1.6); } C.deel = .35; C.basis = .035; const a = (j === 1 ? .35 : -.55) + u * .4; return vast(V(Math.sin(a) * 6, 6.6, -6.5 + Math.cos(a) * 7.5), V(0, 1.2, -12), 50, 11, .01, .10 * (j === 1 ? 1 : -1)); }
    const m = leden[(j * 37 + 12) % 150]; return dichtop(m, "h" + j, t, { kop: [2, 0, 1, 5, 4, 3, 0, 2, 1, 5, 4, 3][j], az: .06 * (j % 2 ? 1 : -1), ver: lerp(.74, .34, j / 11), op: -.012 - .035 * (j / 11), hoek: 25, gat: .007, t0: tel(b), kleur: j > 7 ? ROOD : WARM, sterk: 1 + j * .05, dein: 0 }); }]),
  [tel(27.75), E.thuis.t - .85, () => { C.zwart = 1; return vast(V(0, 1, 0), V(0, 1, -1), 40, 1); }],
  // 7 · omgedraaid
  [E.thuis.t - .85, E.s1.t - .12, t => { const u = S(E.thuis.t - .85, E.s1.t, t); omgedraaid(t); C.deel = .5; lamp(V(0, 6.6, 6.4), GOUD, 2.2 * S(E.thuis.t - .3, E.thuis.t + 1.4, t), 2.0); lamp(V(1.4, 2.4, .9), KOEL, .5, .9); C.schaduw = 0; return vast(V(lerp(.95, .52, u), lerp(1.42, 1.5, u), lerp(-2.95, -2.35, u)).add(beweeg(t, .005)), V(.05, lerp(2.0, 2.35, u), 1.5), 48, 2.1, .012); }],
  [E.s1.t - .12, E.s1.t + 1.15, t => { const { mo } = omgedraaid(t); lamp(V(-.7, 2.2, -1.2), KOEL, .8, .8); C.deel = .4; return vast(V(.42, 1.60, .42).add(beweeg(t, .003)), V(.03, 1.60, -.42), 30, .86, .010); }],
  [E.s1.t + 1.15, E.s2.t - .1, t => { const u = (t - E.s1.t - 1.15) / 1.4; omgedraaid(t); golf(V(0, 6, 6.5), E.s1.t + 1.0, GOUD, 1.5, { snel: 8, breed: .9, na: 6, ver: 6 }); C.basis = .012; C.deel = .7; return vast(V(lerp(-3.8, -2.9, u), 5.75, lerp(3.7, 3.9, u)), V(.6, 6.1, 7.2), 38, 4.4, .022); }],
  [E.s2.t - .1, E.s2.t + 1.0, t => { const { mo } = omgedraaid(t); lamp(V(.9, 2.3, -.9), KOEL, .9, .8); C.deel = .4; return vast(V(-1.05, 1.62, -.30).add(beweeg(t, .003)), V(0, 1.60, -.36), 27, 1.05, .013); }],
  [E.s2.t + 1.0, E.s3.t - .1, t => { const u = (t - E.s2.t - 1) / 1.1; omgedraaid(t); golf(V(0, 6, 6.5), E.s2.t + .8, GOUD, 1.2, { snel: 9, breed: 1, na: 7, ver: 7 }); C.basis = .015; C.deel = .5; return vast(V(lerp(5.4, 4.3, u), 8.0, 4.6), V(-1.2, 6.6, 8.2), 42, 6.4, .03); }],
  [E.s3.t - .1, E.s4.t - .1, t => { const u = (t - E.s3.t + .1) / (E.s4.t - E.s3.t); omgedraaid(t); lamp(V(.5, 3.1, .5), WARM, 5.0, 1.3); lamp(V(0, 9.8, 4.6), GOUD, .28 + .2 * u, 2.4); golf(V(0, 6, 6.5), E.s3.t + 1.3, GOUD, .45, { snel: 8, breed: 1, na: 7, ver: 7 }); C.basis = .012; C.deel = .6; return vast(V(lerp(1.35, .55, u), 7.3, 6.95), V(0, 2.35, -.5), lerp(31, 27, u), 8.8, .028); }],
  [E.s4.t - .1, E.vol.t, t => { const u = S(E.s4.t - .1, E.vol.t, t); omgedraaid(t); lamp(V(0, 7.4, 7.6), GOUD, 2.4 + 2.6 * u, 3.0); lamp(V(1.6, 2.6, .6), KOEL, .5, 1); golf(V(0, 6, 6.5), E.s4.t + 1.8, GOUD, 3, { snel: 6, breed: 1.4, na: 9, ver: 9 }); C.basis = .014; C.deel = .5; return vast(V(lerp(-1.7, -.3, u), lerp(.55, .95, u), lerp(-3.4, -4.6, u)).add(beweeg(t, .006)), V(0, lerp(2.5, 3.6, u), 2), lerp(50, 58, u), 3.2, .012); }],
  // de climax: de tribune is een zon
  ...[[0, 1.25, (t, u) => vast(V(lerp(.9, .35, u), 1.15, lerp(-4.3, -3.3, u)).add(beweeg(t * 6, .008)), V(0, 3.2, 1.5), 54, 3, .008)],
    [1.25, 2.0, (t, u) => vast(V(lerp(-4.2, -3.2, u), 6.15, lerp(4.4, 4.5, u)), V(-1.2, 6.15, 7.2), 30, 3.1, .03)],
    [2.0, 2.85, (t, u) => vast(V(lerp(.32, .22, u), 1.52, .52).add(beweeg(t * 6, .006)), V(0, 1.64, -.42), 38, .93, .009)],
    [2.85, 4.02, (t, u) => vast(V(lerp(-1.5, 0, u), lerp(8.6, 9.6, u), lerp(-13, -15, u)).add(beweeg(t * 7, .012)), V(0, 3.6, 3), lerp(58, 70, u), 17, .02, lerp(-.12, .06, u))]].map(([a, b, f], j) => [E.vol.t + a, E.vol.t + b, t => { const v = S(0, 4, t - E.vol.t), sl = Math.exp(-((t - E.vol.t) % 1) * 4); omgedraaid(t, { kaak: .75 + .3 * Math.sin(t * 23), kn: -.18 }); C.tribune = 306; C.klap = 1.25; C.kamerKlapt = 1; const hart = V(0, 7.2 + .3 * Math.sin(t * 5), 6.9);
      L.unshift({ p: V(0, 7.6, 5.6), kleur: [1, .74, .42], sterk: (5 + 4 * v + 3 * sl) * [1, .16, .36, .75][j], r: 5.2 }); lamp(V(0, 6.5, 8.6), GOUD, (4 + 2 * v) * [1, .22, .5, .7][j], 4.5); lamp(V(-5.5, 7, 7), ROOD, 2.4, 3); lamp(V(5.5, 7, 7), ROOD, 2.4, 3); C.schaduw = 1; for (let k = 0; k < 4; k++) golf(hart, E.vol.t + k, WIT, [2.4, .5, 1.1, 1.8][j], { snel: 13, breed: 1.0, na: 3, ver: 14 });
      for (let q = 0; q < 24; q++) { const tr = tribune[Math.floor(rnd(q * 7 + j) * 306)]; komeet(kopVan(tr), V((rnd(q) - .5) * 9, 1.2 + rnd(q * 5) * 2.4, -7 - rnd(q * 9) * 6), E.vol.t + (rnd(q * 3) * 3.6), .9, q % 3 ? GOUD : ROOD, 2.4); }
      C.straal = j === 1 ? .12 : .75 + .5 * v; C.straalP = V(0, 7.2, 6); C.basis = .02; C.deel = .45; C.stofSterk = 1.3; C.stofDoos = V(22, 12, 26); C.stofMaat = .008; C.wit = .0; C.belicht = 1 + .25 * sl; return f(t, clamp((t - E.vol.t - a) / (b - a), 0, 1)); }]),
  [E.vol.t + 4.02, E.niemand.t - .95, () => { C.zwart = 1; return vast(V(0, 1, 0), V(0, 1, -1), 40, 1); }],
  // 8 · iedereen hoort het. niemand luistert.
  [E.niemand.t - .95, E.stof.t + .3, t => { const a0 = E.niemand.t - .95, u = (t - a0) / (E.stof.t + .3 - a0), e = zachtEnv("niemand", t); C.omgekeerd = true; C.leden = 1; C.tribune = 0; C.zwart = 1 - S(a0, a0 + 1.1, t); held("sta", "h1", OM, 0, { kn: .05 + .05 * u, los: true }); U.uLosHeld.value = .15 * S(E.niemand.t + 2.6, E.stof.t + .3, t) ** 1.5; U.uLosRicht.value.set(-.15, .55, -.8);
    lamp(V(-.75, 1.95, .35), KOEL, .85 + e * .5, .75); lamp(V(.9, 1.7, -1.15), WARM, .5, .7); C.deel = .3; C.stofHart = V(0, 1.6, -.3); C.stofDoos = V(2, 1.4, 2); C.stofMaat = .0014; const ver = lerp(.98, .72, u); return vast(V(ver * .22, 1.625, -.36 + ver), V(0, 1.625, -.36), 27, ver - .02, .014); }],
  // 9 · alles laat los
  [E.stof.t + .3, E.stof.t + 3.0, t => { const u = (t - E.stof.t - .3) / 2.7; C.omgekeerd = true; held("sta", "h1", OM, 0, { kn: .10 }); U.uLosHeld.value = lerp(.13, .56, u ** 1.1); U.uLosRicht.value.set(-.1, .9, -.6); lamp(V(-.9, 2.3, .4), KOEL, 1.3, 1.1); lamp(V(.9, 1.7, -1.6), WARM, 1.1, 1.0); C.stofLicht = 1.5; C.deel = .4; C.leden = 1; C.losKamer = .0; return vast(V(lerp(1.25, 1.55, u), lerp(1.62, 1.75, u), lerp(-.15, -.05, u)), V(lerp(.05, -.02, u), lerp(1.60, 1.8, u), -.55), 38, 1.42, .010); }],
  [E.stof.t + 3.0, E.titel.t, t => { const u = (t - E.stof.t - 3) / (E.titel.t - E.stof.t - 3); C.omgekeerd = true; U.uLosHeld.value = 1; U.uLos.value = lerp(.05, .98, S(0, 1, u) ** .8); U.uLosZaal.value = lerp(0, 1.0, S(.25, 1, u)); U.uLosRicht.value.set(0, 1, 0); golf(V(0, 1.5, -1), E.stof.t + 2.2, KOEL, .85 * (1 - .4 * u), { snel: 9, breed: 2, na: 14, ver: 11 }); golf(V(0, 1.5, -1), E.stof.t + 4.2, WARM, 1.0, { snel: 6, breed: 2, na: 12, ver: 9 }); C.basis = .02; C.deel = .55; C.stofLicht = 1.25; C.tribune = 0;
    const p = V(0, lerp(3.4, 6.5, S(0, 1, u)), lerp(3.4, 6.6, S(0, 1, u))); const kn = lerp(-.36, .62, S(.12, 1, u)); return vast(p, p.clone().add(V(0, Math.sin(kn) * 10, -Math.cos(kn) * 10)), lerp(56, 50, u), 11, .01); }],
  // 10 · de naam, van dezelfde sterren
  [E.titel.t, E.slottril.t - .35, t => { const u = t - E.titel.t; C.alleenSterren = true; const kn = .62, p = V(0, 6.5, 6.6 - u * .0), r = V(0, Math.sin(kn), -Math.cos(kn)); titel.visible = true; const q = p.clone().addScaledVector(r, 8.4 - u * .10), m = new THREE.Matrix4().lookAt(p, q, V(0, 1, 0)); m.setPosition(q); const tu = titel.material.uniforms; tu.uM.value.copy(m); tu.uBij.value = clamp(u / 2.3, 0, 1); tu.uBij2.value = clamp((u - 2.6) / 2.2, 0, 1); tu.uWeg.value = S(6.1, 7.4, u); tu.uSterk.value = .15 + .12 * Math.exp(-Math.abs(u - 1.6) * 2.4);
    U.uLosHeld.value = U.uLos.value = 1; U.uLosZaal.value = 1; U.uLosRicht.value.set(0, 1, 0); C.stofLicht = 1.25 * (1 - .55 * S(0, 2, u)) * (1 - S(5.9, 7.2, u)); C.deel = .55; C.basis = .02; C.tribune = 0; return vast(p, p.clone().add(r), 50, 8.4, .0); }],
  // 11 · in het donker trilt er weer iets, op een lege zetel
  [E.slottril.t - .35, E.einde.t + 1, t => { const m = ZETEL, f = naarVoren(m.dr), blad = V(m.x, m.y + .80, m.z).addScaledVector(f, .52); C.leden = 0; C.kabinet = 0; C.voorzitter = 0; golf(blad, E.slottril.t, KOEL, 1.2, { snel: 2.6, breed: .22, na: 1.0, ver: 1.7 }); golf(blad, E.slottril.t + .42, KOEL, .8, { snel: 2.6, breed: .2, na: .9, ver: 1.7 }); lamp(blad.clone().add(V(.14, .10, .05)), WARM, zachtEnv("neem", t) * 1.1, .75); C.trilt = env("slottril", t) * .006; C.zwart = S(E.neem.t + E.neem.duur - .1, E.neem.t + E.neem.duur + .05, t);
    C.stofHart = blad; C.stofDoos = V(4, 2.6, 4); C.stofMaat = .0032; C.deel = .6; const a = m.dr + .22, doel = V(m.x, m.y + .86, m.z); return vast(doel.clone().add(V(Math.sin(a) * 1.42, .33, Math.cos(a) * 1.42)), doel, 34, 1.32, .016); }],
];

const _m = new THREE.Matrix4(), _f = V(), _d = V();
function stel(t, eerst) {
  G = []; L = []; K = []; C = { t, leden: 1, kabinet: 1, voorzitter: 1, tribune: 0, klap: 0, deel: .5, basis: .004, stofHart: V(0, 3.5, -5), stofDoos: V(24, 9, 26), stofMaat: .0055, stofSterk: 1, stofLicht: 1, trilt: 0, ring: 0, zwart: 0, wit: 0, straal: 0, belicht: 1, schaduw: 0, helden: [], weg: new Set(), praat: new Map(), stoelMaat: 0 };
  titel.visible = false; U.uLos.value = U.uLosHeld.value = U.uLosZaal.value = 0; const sh = SHOTS.find(s => t >= s[0] && t < s[1]) || SHOTS[SHOTS.length - 1], c = sh[2](t);
  G.sort((a, b) => b.t0 - a.t0); G.length = Math.min(G.length, NG); L.length = Math.min(L.length, NL); U.uNg.value = G.length; U.uNl.value = L.length;
  G.forEach((g, i) => { U.uG.value[i].set(g.p.x, g.p.y, g.p.z, g.t0); U.uGk.value[i].set(...g.kleur, g.sterk); U.uGv.value[i].set(g.snel, g.breed, g.na, g.ver); }); L.forEach((l, i) => { U.uL.value[i].set(l.p.x, l.p.y, l.p.z, l.r); U.uLk.value[i].set(...l.kleur, l.sterk); });
  kom.zet(K.slice(0, 28)); U.uBasis.value = C.basis; U.uStofLicht.value = C.stofLicht; Object.assign(beeldU, {}); beeldU.zwart.value = C.zwart; beeldU.wit.value = C.wit; beeldU.straal.value = C.straal; beeldU.belicht.value = C.belicht * 1.15; beeldU.gloed.value = .55;
  const su = stof.material.uniforms; su.uHart.value.copy(C.stofHart); su.uDoos.value.copy(C.stofDoos); su.uMaat.value = C.stofMaat; su.uSterk.value = C.stofSterk; su.uTril.value = C.trilt; stof.visible = !C.alleenSterren;
  U.uRing.value.w = C.ring; _m.identity(); if (C.omgekeerd) _m.makeRotationY(Math.PI); gestoelte.plek(_m); U.uRing.value.set(0, 1.4613, -.0151, C.omgekeerd ? 0 : C.ring);
  if (!eerst) return c;
  // één keer per beeld: wie is er, en hoe kijkt hij
  zaal.deel(U.uLosZaal.value > 0 ? .7 : 1); zaal.net.visible = gestoelte.net.visible = U.uLosZaal.value < .5; const d = C.deel; for (const k in lijven) { lijven[k].deel(d); lijven[k].begin(); } for (const k in koppen) { koppen[k].deel(d); koppen[k].begin(); } for (const k in groot) groot[k].begin(); stoelen.begin();
  _f.subVectors(c.kijk, c.pos).normalize(); const kh = Math.cos(Math.min(1.5, Math.atan(Math.tan(c.hoek * .00873) * 2.6) + .1)), alle = U.uLos.value > 0;
  for (const m of mensen) {
    const zicht = m.s === "tribune" ? clamp(C.tribune - m.rang, 0, 1) : m.s === "lid" ? C.leden : m.s === "kabinet" ? C.kabinet : C.voorzitter; _d.set(m.x, m.y + .8, m.z).sub(c.pos); const af = _d.length(), binnen = alle || af < 1.5 || _d.dot(_f) / af > kh;
    if (!binnen) continue; if (m.s === "lid" || m.s === "kabinet") stoelen.erbij([m.x, m.y, m.z, m.dr], [0, 0, 0, 0], [1, 0, m.zaad, 0]); if (zicht < .01 || C.weg.has(m.i)) continue;
    const p = C.praat.get(m.i) || 0, kl = m.s === "tribune" ? C.klap : 0, fase = t * (3.2 + m.zaad * 1.4) * 6.283 + m.zaad * 60, open = kl ? kl * (.5 + .5 * Math.sin(fase)) * (rnd(m.i * 2.9) < .86 ? 1 : .1) : .55, ja = Math.sin(t * .35 + m.zaad * 40) * .10 + (rnd(m.i) - .5) * .16, kn = Math.sin(t * .5 + m.zaad * 70) * .03 + .03 + p * .04;
    lijven[m.lijf].erbij([m.x, m.y, m.z, m.dr], [0, 0, 0, p * .25], [zicht, open, m.zaad, 0]); koppen[KOPPEN[m.kop]].erbij([m.x, m.y, m.z, m.dr], [ja, kn, p, p * .8], [zicht, 0, m.zaad, m.hh]);
  }
  for (const h of C.helden) { const b = groot[h.lijf + "_groot"], k = groot[h.kop + "_groot"]; b.erbij([h.p.x, h.p.y, h.p.z, h.dr], [0, 0, 0, 0], [1, 0, .37, 0]); k.erbij([h.p.x, h.p.y, h.p.z, h.dr], [h.ja, h.kn, h.kaak, h.gloed], [1, 0, .37, h.hh]); }
  for (const o of [lijven, koppen, groot]) for (const k in o) o[k].klaar(); stoelen.klaar(); if (C.alleenSterren || U.uLos.value > .4) for (const o of [lijven, koppen]) for (const k in o) o[k].net.visible = false; stoelen.stof.material.uniforms.uMaat.value = C.stoelMaat || .006;
  if (C.schaduw && L.length) schaduwen(L[0].p); else U.uSchaduwAan.value = 0;
  if (C.straalP) { const cc = cam; cc.position.copy(c.pos); cc.fov = c.hoek; cc.up.set(Math.sin(c.rol || 0), Math.cos(c.rol || 0), 0); cc.lookAt(c.kijk); cc.updateProjectionMatrix(); cc.updateMatrixWorld(); const q = C.straalP.clone().project(cc); if (q.z < 1) straalU.c.value.set(clamp(q.x * .5 + .5, -.4, 1.4), clamp(q.y * .5 + .5, -.4, 1.6)); else beeldU.straal.value = 0; }
  return c;
}
window.beeld = async (t, N = 4, b = 960, h = 402, naar = "") => { formaat(b, h); belicht(t, N, stel); if (naar) await fetch(naar, { method: "POST", body: pixels() }); return SHOTS.findIndex(s => t >= s[0] && t < s[1]); };
window.reeks = async (van, tot, fps, N, b, h) => { const t0 = performance.now(); for (let i = van; i < tot; i++) await beeld(i / fps, N, b, h, `/beeld/${i}`); return (performance.now() - t0) / (tot - van); };
window.SHOTS = SHOTS.map(s => [s[0], s[1]]); window.DBG = { U, zaal, gestoelte, groot, stoelen, lijven, koppen, kom, stof }; window.klaar = true;

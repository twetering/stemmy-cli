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
  $, wacht, schud, V, scene, U, puls, kijkNaar, actief, audio, laad, speel, stilte, klank, Paneel, rij, menu,
  toonMenu, verbergMenu, hintTekst, toonHints, naamStijl, verbergNamen, groot, kaart, invoer, kijkOmlaag, bril,
  uitBril, plaats, stem, micAan, micAlsToegestaan, uitklap, voorJe, stof, stofWeg, lettersKlaar,
} from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";
import { maakSpelen } from "/kamer/vr/spelen.js";
import { normT, lijkt } from "/kamer/vr/match.js";
import { staat } from "/kamer/vr/staat.js";
import {
  zaal, figuren, knop, lamp, zetels, figurenReset, zetelVan, lrKleur, wijsStraal, GEEST_VORM, C, KATHEDER, lampTik,
  verdeelZetels, bouwFiguren, lampje,
} from "/kamer/vr/zaal.js";
import { startSpreken, stopSpreken } from "/kamer/vr/spreken.js";
import { lessenaar, monitor, K, bereidSpeech, SPEECHES, toonInZaal, zweef, voorzitter } from "/kamer/vr/scenes/katheder.js";
import { A, bouwArchief } from "/kamer/vr/scenes/archief.js";
import { intro, G, Spel } from "/kamer/vr/scenes/luisteren.js";

// ═════════════════════════════════════════════════════════════════════
//  de drie spelen (spelen.js) en het slot: na afloop nog eens, of terug
// ═════════════════════════════════════════════════════════════════════
const slotPaneel = new Paneel(.7, .13, 1024); slotPaneel.rand = false;
const DEEL = staat.DEEL = {
  pakket: () => staat.pakket, modus: () => staat.modus, bezig: () => staat.bezig, nieuw: () => ++staat.bezig, start: (m, opt) => start(m, opt), bouwMenu: () => bouwMenu(), spreekt: () => !!staat.opname,
  VT: () => staat.VT, heeft: m => !!MODI[m] && MAG(m), obj: m => MODI[m], stoppen: () => stoppen(), carriere: () => !!staat.CAR?.aan,
  // tussen twee scènes: alles uit, het donker in (de telefoon gaat zo)
  donker() {
    if (staat.modus) MODI[staat.modus].stop?.();
    ++staat.bezig; stilte(); stofWeg(); verbergMenu(); verbergNamen(); slotPaneel.m.visible = false; intro.m.visible = false;
    zaal.visible = false; U.uBasis.value = 0; for (const f of figuren) f.g.visible = false;
    lessenaar.m.visible = false; knop.visible = false; lamp.visible = false; kaart.material.opacity = 0; groot.material.opacity = 0;
  },
  // versie 3: tussen twee scènes is het donker, maar je blijft in de zaal. Hoe voller je loopbaan, hoe voller de bankjes (vol: 0..1)
  wissel(vol = 0, x = 0, z = 0) {
    DEEL.donker(); staat.modus = null; invoer.lopen = invoer.vliegen = false; invoer.mikpunt = null;
    zaal.visible = true; figurenReset(false); plaats(V(x, 0, z), C);
    [...figuren].sort((a, b) => a.fase - b.fase).slice(0, Math.round(vol * figuren.length)).forEach(f => { f.g.visible = true; f.m.material.opacity = .08; });
  },
  zetels, figuren, figurenReset, zetelVan, lrKleur, normT, lijkt, wijsStraal, GEEST_VORM, C, KATHEDER,
  toonZaal() { zaal.visible = true; knop.visible = false; lamp.visible = false; lessenaar.m.visible = false; monitor.material.opacity = 0; intro.m.visible = false; },
  zaalKleuren: () => zaal.children.filter(c => c.material?.uniforms?.uKleur).map(c => c.material.uniforms.uKleur.value),
  // het ene eindsignaal van elke ervaring: in de carrière door naar de volgende scène, in vrij spel het slotpaneel
  klaar(m, info) { return DEEL.einde(m, info); },
  einde(m, info) {
    if (staat.CAR?.aan) return staat.CAR.klaar(staat.modus, info);
    const welk = staat.modus, opt = startOpt; kern.meet("einde", { modus: welk });
    slotPaneel.zet([], rij([{ tekst: "NOG EENS", vol: true, actie: () => { slotPaneel.m.visible = false; start(welk, opt); } },
      { tekst: "SCÈNES", actie: () => { slotPaneel.m.visible = false; blad = "scenes"; bouwMenu(); toonMenu(); } },
      { tekst: "LOBBY", actie: () => { slotPaneel.m.visible = false; stoppen(); } }], 20, 100, { W: 1024 }));
    const toon = () => setTimeout(() => { if (staat.modus !== welk) return; slotPaneel.m.position.copy(voorJe(1.15, -.48)); kijkNaar(slotPaneel.m); slotPaneel.m.visible = true; }, 2500);
    staat.VT ? staat.VT.na(welk).then(toon, toon) : toon();
  },
  verbergZaal() { DEEL.toonZaal(); zaal.visible = false; },
};
const SP = maakSpelen(DEEL);

// ═════════════════════════════════════════════════════════════════════
//  het polsmenu, de hints, en de verbinding met de motor
// ═════════════════════════════════════════════════════════════════════
const MODI = staat.MODI = { katheder: K, archief: A, gehoor: G, ontwijk: SP.ontwijk, aanzet: SP.aanzet, zomer: SP.zomer, klok: SP.klok, scoren: SP.scoren };
// speeltuin: AANSCHUIVEN (de talkshowtafel) staat in een eigen bestand; weg = de tegel verdwijnt, de rest werkt door
import("/kamer/vr/aanschuif.js").then(x => { MODI.talkshow = x.maakAanschuiven(DEEL); window.ek && (window.ek.T = MODI.talkshow); })
  .catch(() => document.querySelector('[data-modus="talkshow"]')?.remove());
// speeltuin: ÉÉN ZIN, de proef van het hart van versie 3 (scenes/hart.js); weg = de tegel verdwijnt
import("/kamer/vr/scenes/hart.js").then(x => { MODI.hart = x.maakHart(DEEL); window.ek && (window.ek.HART = MODI.hart); })
  .catch(() => document.querySelector('[data-modus="hart"]')?.remove());
// VOORLEZEN: de minister houdt een speech die iedereen al kent (scenes/meezeggen.js; de vorige versie: scenes/voorlezen.js)
import(kern.NIEUW ? "/kamer/vr/scenes/meezeggen.js" : "/kamer/vr/scenes/voorlezen.js").then(x => { MODI.voorlezen = x.maakVoorlezen(DEEL); window.ek && (window.ek.VL = MODI.voorlezen); })
  .catch(() => document.querySelector('[data-modus="voorlezen"]')?.remove());
// DE RODE DRAAD (de voorlichter die belt, je binnenstem) staat los; weg = alles zoals het was
// speeltuin: de CARRIÈRE (carriere.js), het verhaal van begin tot eind; zonder dat bestand alleen vrij spel
if (kern.NIEUW && kern.APPARAAT === "mobiel") import("/kamer/vr/telefoon.js").catch(e => console.warn("telefoon", e));      // zonder bril, op je telefoon
import("/kamer/vr/carriere.js").then(x => { staat.CAR = x.maakCarriere(DEEL); window.ek && (window.ek.CAR = staat.CAR); toonStart(); })
  .catch(() => { document.body.classList.remove("carr"); document.body.classList.add("vrij"); });
import("/kamer/vr/verteller.js").then(x => { staat.VT = x.maakVerteller(DEEL); staat.VT.lobby(); window.ek && (window.ek.VT = staat.VT); }).catch(() => {});
const NAMEN = { gehoor: "LUISTEREN", katheder: "SPREKEN", archief: "HERBELEVEN", ontwijk: "ONTWIJKEN", aanzet: "AANZETTEN", zomer: "NA DE ZOMER", klok: "UITSTELLEN", scoren: "SCOREN", talkshow: "AANSCHUIVEN", hart: "ÉÉN ZIN", voorlezen: "VOORLEZEN" };
// Eén bladzij tegelijk, zodat het nooit een muur van knoppen wordt: het hoofdblad (wat bij deze scène hoort), alle scènes, en de instellingen
let blad = "hoofd";
const naarBlad = b => () => { blad = b; bouwMenu(); };
function bouwMenu() {
  if (!staat.modus && !staat.CAR?.aan) return;
  if (staat.CAR?.aan) { uitklap.m.visible = false; return menu.zet([{ tekst: "ECHOKAMER", grootte: 26, gewicht: 200, spatie: 18, na: 0 }], rij(staat.CAR.menuRij(), 200, 96)); }
  const m = MODI[staat.modus], k = [], terug = rij([{ tekst: "‹ TERUG", dim: true, actie: naarBlad("hoofd") }], 650, 80, { marge: 340 });
  if (blad === "scenes") {
    const nu = nuTegel(), lijst = VOLGORDE.filter(t => MAG(t) && MODI[TEGELS[t] ? TEGELS[t]()[0] : t]);
    for (let i = 0; i < lijst.length; i += 3) k.push(...rij(lijst.slice(i, i + 3).map(t => ({ tekst: TITELS[t], grootte: 26, gekozen: t === nu,
      actie: () => { blad = "hoofd"; const [mm, opt] = TEGELS[t]?.() || [t, {}]; start(mm, opt); } })), 120 + i / 3 * (lijst.length > 12 ? 100 : 124), lijst.length > 12 ? 86 : 104));
    k.push(...terug);
  } else if (blad === "inst") {
    const vink = (tekst, aan, actie) => ({ tekst: `${tekst} · ${aan ? "JA" : "NEE"}`, grootte: 26, gekozen: aan, actie: () => { actie(); zetVinkje(); bouwMenu(); } });
    const r = [stem.staat === "aan" ? { tekst: navigator.onLine ? "MICROFOON AAN" : "OFFLINE", grootte: 26, dim: true, geen: true }
      : { tekst: "MICROFOON AANZETTEN", grootte: 26, actie: async () => { await micAan(); bouwMenu(); K.lees?.(); } },
    vink("MIJN SPRAAK DELEN", kern.toestemming.spraak, () => { kern.toestemming.spraak = !kern.toestemming.spraak; }),
    ...(kern.LAB ? [vink("VERSTAAN OP EIGEN SERVER", kern.verstaanBron.eigen, () => { kern.verstaanBron.eigen = !kern.verstaanBron.eigen; })] : []),
    ...(staat.VT?.menuRij() || []).map(x => ({ ...x, grootte: 26 })), ...(m.instellingen?.() || [])];
    r.forEach((x, i) => k.push(...rij([x], 120 + i * 102, 84, { marge: 150 })));
    k.push(...terug);
  } else {
    const eigen = [m.menuRij?.(), m.menuRij2?.()].filter(r => r?.length), y0 = eigen.length > 1 ? 130 : eigen.length ? 170 : 210;
    eigen.forEach((r, i) => k.push(...rij(r, y0 + i * 100, 84)));
    const y1 = y0 + eigen.length * 100 + (eigen.length ? 50 : 0);
    k.push(...rij([{ tekst: "SCÈNES", vol: true, actie: naarBlad("scenes") }, { tekst: "OPNIEUW", vol: true, actie: () => start(staat.modus, startOpt) }], y1, 104),
      ...rij([{ tekst: "INSTELLINGEN", dim: true, actie: naarBlad("inst") }, { tekst: "LOBBY", dim: true, actie: () => stoppen() }], y1 + 126, 84));
  }
  for (const x of k) if (x.actie && !x.gemeten) { const a = x.actie; x.gemeten = true; x.actie = (...r) => { kern.meet("menu", { knop: x.tekst }); return a(...r); }; }
  menu.zet([{ tekst: { scenes: "SCÈNES", inst: "INSTELLINGEN" }[blad] || "ECHOKAMER", grootte: 26, gewicht: 200, spatie: 18, na: 0 }], k);
  const u = blad === "hoofd" ? m.uitklap?.() : null;
  uitklap.m.visible = !!u?.length;
  if (u?.length) uitklap.zet([], u.map((x, i) => ({ grootte: 34, ...x, x: 40, y: 40 + i * (960 / Math.max(10, u.length)), w: 944, h: 960 / Math.max(10, u.length) - 16 })));
}
staat.bouwMenu = bouwMenu;
invoer.menu = () => { blad = "hoofd"; bouwMenu(); toonMenu(); };
invoer.kies = (ray, c) => MODI[staat.modus]?.klik?.(ray, c);
invoer.stok = pos => { audio(); klank(pos, "tik"); puls(pos, staat.modus === "gehoor" ? 1.6 : 1.2); };
invoer.spreek = aan => !staat.modus ? null : (aan && !staat.opname && staat.modus !== "zomer" && kern.porMic()) ? null : MODI[staat.modus]?.spreek ? MODI[staat.modus].spreek(aan) : aan ? startSpreken(false) : (staat.opname && !staat.opname.knop && stopSpreken());
invoer.tik = (nu, dt) => { if (staat.CAR?.gepauzeerd) return; MODI[staat.modus]?.tik?.(nu, dt); staat.CAR?.tik?.(nu); lampTik(); if (staat.modus) staat.VT?.tik(nu); };
invoer.terug = () => stoppen();
// alleen bij de controllers, en ze verdwijnen vanzelf: zo doen Quest-spellen het ook
const HINTS = staat.HINTS = {
  katheder: { left: [["X", "ingedrukt: spreek"], ["Y", "menu"]], right: [["trigger", "kies"], ["A", "ingedrukt: spreek"]] },
  archief: { left: [["stick", "loop rond"], ["X", "ingedrukt: roep"]], right: [["trigger", "luister naar een stem"], ["B", "menu"]] },
  spel: { left: [["lijf", "klief de woorden opzij"]], right: [["lijf", "klief de woorden opzij"]] },
  gehoor: { left: [["stick", "loop rond"], ["Y", "menu"]], right: [["trigger", "wijs een stem aan"], ["B", "menu"]] },
  ontwijk: { left: [["lijf", "duik weg, stap opzij"], ["mond", "zeg je antwoord"]], right: [["trigger", "kies een antwoord"], ["B", "menu"]] },
  aanzet: { left: [["mond", "zeg de aanzet"]], right: [["trigger", "zonder microfoon"], ["B", "menu"]] },
  zomer: { left: [["knijp", "houd je vast"], ["mond", "roep om hulp"]], right: [["knijp", "houd je vast"], ["omhoog", "trek je op"]] },
  talkshow: { left: [["mond", "antwoord, of zwijg"]], right: [["B", "menu"]] },
  klok: { left: [["mond", "stel het uit"]], right: [["trigger", "zonder microfoon"], ["B", "menu"]] },
  voorlezen: { left: [["mond", "lees voor"]], right: [["B", "menu"]] },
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
  meetEinde(staat.modus === m ? "opnieuw" : "wissel");
  meetModus.m = m; meetModus.t = performance.now(); kern.meetStand.modus = m; kern.meetStand.meters = 0;
  const SFEER = { katheder: ["zaal", .16], archief: ["dwalen", .12], gehoor: ["zaal", .09], ontwijk: ["spanning", .09], aanzet: ["zaal", .14], zomer: [null], klok: ["spanning", .06], scoren: ["zaal", .06], talkshow: ["zaal", .1], voorlezen: ["zaal", .1] };
  queueMicrotask(() => kern.sfeer(...(SFEER[m] || [null])));
  kern.meet("modus_start", { modus: m });
  audio();
  if (staat.modus) MODI[staat.modus].stop?.();
  // de geesten horen bij Luisteren en de spelen; Spreken en Herbeleven beginnen zonder (Herbeleven is alleen de ruimte van uitspraken)
  if (m === "archief" || m === "katheder") for (const f of figuren) f.g.visible = false;
  staat.modus = m; ++staat.bezig; staat.opname = null;

  kaart.material.opacity = 0; groot.material.opacity = 0; verbergMenu(); verbergNamen();
  if (staat.ster) { scene.remove(staat.ster); staat.ster = null; }
  invoer.lopen = MODI[m].lopen ?? m !== "katheder"; invoer.vliegen = MODI[m].vliegen ?? m !== "katheder"; invoer.minY = m === "gehoor" ? 0 : -4; invoer.stralen = MODI[m].stralen ?? true;
  invoer.mikpunt = MODI[m].mikpunt?.bind(MODI[m]) || null; invoer.straalLengte = MODI[m].straalLengte || 2.5;
  slotPaneel.m.visible = false; if (m !== "katheder" && MODI[m] !== K) { knop.visible = false; lamp.visible = false; }
  naamStijl.schaal = m === "archief" ? .55 : 1; naamStijl.serif = m === "archief";
  Object.assign(hintTekst, HINTS[m]); toonHints(16); stofWeg();
  const mijn = staat.bezig;        // de titel: één werkwoord, van stof, dat samenwaait en weer uiteenwaait
  setTimeout(() => { if (staat.bezig === mijn && staat.modus === m && !/^#(beeld|film)/.test(location.hash)) if (opt.titel !== "") stof(opt.titel || NAMEN[m], voorJe(4.5, m === "zomer" ? 2.6 : 1.0), { hoogte: .34, duur: 2.4 }); }, 650);
  // de rode draad: voor een nieuw hoofdstuk gaat eerst de telefoon, in het donker (in de carrière regelt carriere.js dat)
  if (!staat.CAR?.aan && staat.VT?.heeftVoor(m) && !/^#(beeld|film)/.test(location.hash)) {
    zaal.visible = false; U.uBasis.value = 0; for (const f of figuren) f.g.visible = false;
    await staat.VT.voor(m, () => staat.bezig === mijn && staat.modus === m);
    if (staat.bezig !== mijn || staat.modus !== m) return;
  }
  await MODI[m].begin(opt);
}
const MET_MIC = new Set(["katheder", "speechen", "ontwijk", "aanzet", "zomer", "scoren", "talkshow", "hart", "voorlezen"]);
// vrij spel: wat op zichzelf staat heeft een eigen tegel; die wijst naar een ruimte met opties
const TEGELS = {
  gehoor: () => ["gehoor", { direct: "zoek" }],
  herkennen: () => ["gehoor", { direct: "lr", titel: "HERKENNEN" }],
  katheder: () => ["katheder", K.stand === "speech" ? { stand: "woorden" } : {}],
  speechen: () => ["katheder", { stand: "speech", titel: "SPEECHEN" }],
  hart: () => ["hart", { titel: "" }],
  zomer: () => ["klok", {}],          // de tegel Uitstellen: de klok (het oude hangen blijft bereikbaar als modus zomer)
};
// alle scènes, in de volgorde van de carrière: zo staan ze in de lobby en in het polsmenu
const VOLGORDE = ["gehoor", "herkennen", "katheder", "speechen", "ontwijk", "scoren", "talkshow", "voorlezen", "zomer", "archief", "aanzet", "hart"];
const TITELS = { gehoor: "LUISTEREN", herkennen: "HERKENNEN", katheder: "SPREKEN", speechen: "SPEECHEN", ontwijk: "ONTWIJKEN", scoren: "SCOREN", talkshow: "AANSCHUIVEN", voorlezen: "VOORLEZEN", zomer: "UITSTELLEN", archief: "HERBELEVEN", aanzet: "AANZETTEN", hart: "ÉÉN ZIN" };
const nuTegel = () => staat.modus === "klok" ? "zomer" : staat.modus === "gehoor" && startOpt.direct === "lr" ? "herkennen" : staat.modus === "katheder" && K.stand === "speech" ? "speechen" : staat.modus;
// publiek: alles wat in de carrière zit, ook los te spelen; de proeven (Aanzetten, Eén zin) staan alleen in de speeltuin (/kamer/lab/)
const PUBLIEK = VOLGORDE.filter(t => t !== "aanzet" && t !== "hart").concat("klok"), MAG = m => kern.LAB || PUBLIEK.includes(m) || !!staat.CAR?.aan;
if (!kern.LAB) for (const b of document.querySelectorAll("[data-modus]")) if (!MAG(b.dataset.modus)) b.remove();
if (kern.LAB) document.body.classList.add("lab");
// op de telefoon is er geen bril: geluid en bewegingssensor in deze ene tik, dan de microfoonvraag, en meteen door
async function opTelefoon() { if (!kern.bijTik.length) return; kern.audio(); for (const f of kern.bijTik) await f(); }
async function betreden(tegel) {
  if (!staat.pakket) return;
  const [m, opt] = TEGELS[tegel]?.() || [tegel, {}];
  // de microfoon vragen we hier, in de lobby: midden in de bril kan de Quest geen toestemmingsvraag tonen
  await opTelefoon();
  if (MET_MIC.has(tegel) && !stem.mic && stem.staat !== "geweigerd") {
    stem.staat = "vraagt"; toonMic(); await micAan(); toonMic();
    if (!kern.bijTik.length && navigator.userActivation && !navigator.userActivation.isActive) return;      // de vraag duurde te lang voor de bril: tik nog een keer
  }
  $("lobby").hidden = true;
  await bril(stoppen);
  start(m, opt);
}
// de carrière: de microfoon één keer vragen (in de lobby, zie hierboven), dan het verhaal in
async function betredenCarriere(vanaf) {
  if (!staat.pakket || !staat.CAR) return;
  await opTelefoon();
  if (!stem.mic && stem.staat !== "geweigerd") {
    stem.staat = "vraagt"; toonMic(); await micAan(); toonMic();
    if (!kern.bijTik.length && navigator.userActivation && !navigator.userActivation.isActive) return;
  }
  $("lobby").hidden = true;
  await bril(stoppen);
  staat.CAR.start(vanaf);
}
function toonStart() {
  if (!staat.CAR) return;
  const v = staat.CAR.voortgang(), bezig = typeof v === "number" && v > 0;
  $("carstand").textContent = bezig ? "verder" : v === "klaar" ? "nog eens" : "± 20 minuten";
  $("opnieuw").hidden = !bezig;
}
$("carriere").addEventListener("click", () => { const v = staat.CAR?.voortgang(); betredenCarriere(typeof v === "number" ? v : 0); });
$("opnieuw").addEventListener("click", () => betredenCarriere(0));
$("vrijspel").addEventListener("click", () => { document.body.classList.toggle("vrij"); $("vrijspel").textContent = document.body.classList.contains("vrij") ? "‹ terug" : "vrij spel"; });
function stoppen() {
  staat.CAR?.stop(); toonStart();
  meetEinde("lobby"); kern.meetStand.modus = null; kern.sfeer(null);
  if (staat.modus) MODI[staat.modus].stop?.();
  staat.VT?.stil(); staat.VT?.lobby();
  staat.modus = null; ++staat.bezig; $("lobby").hidden = false; stofWeg();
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

// de krenten (krenten.py) worden sterren als alle andere, met een eigen plek en gevoel; clips met te veel ruis doen niet meer mee
function krentenErbij(p) {
  for (const k of p.krenten || []) {
    const { id, plek, gevoel, ...s } = k; if (!plek) continue;
    p.stemmen[id] = s; (p.ruimte.plekken ||= {})[id] = plek; if (gevoel) p.gevoel[id] = gevoel;
  }
  const weg = new Set(p.dof || []); for (const id of weg) delete p.stemmen[id];
  for (const v of p.voorbeelden || []) v.stemmen = v.stemmen.filter(id => !weg.has(id));
}
// pakket laden, en alles offline beschikbaar maken via de service worker
async function laden() {
  try { staat.pakket = await (await fetch("/kamer/vr/pakket.json")).json(); }
  catch { $("stand").textContent = "Het pakket kon niet laden. Ben je online geweest op deze bril?"; return; }
  if (kern.NIEUW) krentenErbij(staat.pakket);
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
  (navigator.serviceWorker.controller || reg.active)?.postMessage({ soort: "bewaar", ids: [...Object.keys(staat.pakket.stemmen), ...Object.values(staat.pakket.stemmen).filter(s => s.zin).map(s => "z" + s.zin.id)].map(id => kern.NIEUW ? id + ".h" : id) });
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
 vz: s => voorzitter(s, 1, ++staat.bezig) };
window.ek = { film, pakket: () => staat.pakket, start, betreden, K, A, G, Spel, SP, puls, zetels, figuren, bereidSpeech, SPEECHES, actief, stem, startSpreken, stopSpreken, menu, kern };

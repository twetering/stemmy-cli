// CARRIÈRE — één doorlopend verhaal: je wordt gekozen, leert de zaal, houdt je maidenspeech, stelt als Kamerlid
// vragen, knipt soundbites voor de tijdlijn, wordt minister, schuift aan bij een talkshow, ontwijkt Kamervragen, stelt alles uit, en valt.
// Daarna zweef je door wat er van al die woorden over is (Herbeleven als epiloog).
//
// Je kiest niets en klikt bijna niets: deze regisseur start elke scène met de juiste opties (zie app.js start(m, opt)),
// laat vooraf de voorlichter bellen (verteller.js), en gaat door zodra de scène 'klaar' meldt (DEEL.klaar).
// Het polsmenu heeft hier maar drie knoppen: pauze, scène overslaan, stoppen.
// Voortgang: localStorage 'ek-carriere' (scène-index), zodat je verder kunt waar je was.
// Los te halen: zonder dit bestand is er alleen vrij spel.
import * as kern from "/kamer/vr/kern.js";
import { wacht } from "/kamer/vr/kern.js";
import * as spoor from "/kamer/vr/spoor.js";
import { telefoon, koorzin, koorOpnieuw } from "/kamer/vr/regie.js";

// Kamertaal om te oefenen voor je maidenspeech: eerst losse woorden, dan twee soorten zinnen
const OEFEN = [     // Kamertaal: vier tegelijk op het blad, steeds een nieuwe erbij (wat het pakket niet heeft, valt weg)
  { woord: "dank u wel voorzitter" }, { zin: "waarom", zeg: "waarom", toon: "waarom?" }, { woord: "via de voorzitter" }, { woord: "poppenkast" },
  { zin: "bereid", zeg: "is de minister bereid" }, { woord: "ik zie een interruptie" }, { woord: "glashelder" }, { zin: "nietwaar", zeg: "dat is niet waar" },
  { woord: "te zijner tijd" }, { zin: "sorry", zeg: "sorry", toon: "sorry" }, { woord: "onacceptabel" }, { zin: "dank", zeg: "dank u wel" }];

const VERSIE2 = [
  // eerst dwalen tussen de sterren (Herbeleven, zonder uitleg); na een halve minuut gaat de telefoon
  { id: "gekozen", modus: "archief", opt: { proloog: true, titel: "" }, dwaal: 32000, bel: ["proloog_1", "proloog_2"] },
  { id: "luisteren", modus: "gehoor", opt: { direct: "zoek", vinden: 2 }, bel: ["voor_gehoor"] },
  { id: "herkennen", modus: "gehoor", opt: { direct: "lr", rondes: 8, titel: "HERKENNEN" }, bel: ["c_herkennen"] },
  { id: "oefenen", modus: "katheder", opt: { oefen: OEFEN, titel: "OEFENEN" }, bel: ["c_oefenen"] },
  { id: "speech", modus: "katheder", opt: { speech: 0, titel: "SPREKEN" }, bel: ["c_speech"], mic: true },
  { id: "vragen", modus: "ontwijk", opt: { fase: "andersom", schoten: 5, andersomDuur: 80, titel: "VRAGEN" }, bel: ["c_vragen"] },
  // het medialandschap: niemand kijkt naar debatten, ze kijken filmpjes. Wat je knipt, maakt je minister
  { id: "scoren", modus: "scoren", opt: { titel: "SCOREN" }, bel: ["c_scoren"] },
  { id: "benoemd", modus: "talkshow", opt: { tafel: 25032, titel: "AANSCHUIVEN" }, bel: ["c_benoemd"], denk: "d_benoemd", mic: true },
  { id: "uitstellen", modus: "klok", opt: { duur: 60 }, bel: ["c_uitstellen"] },
  { id: "apb", modus: "ontwijk", opt: { fase: "vragen", duur: 75, val: true, titel: "ONTWIJKEN" }, bel: ["c_apb"] },
  { id: "afscheid", bel: ["c_val", "c_einde"] },
  { id: "herbeleven", modus: "archief", opt: { epiloog: true, titel: "HERBELEVEN" } },
];

// VERSIE 3 (speeltuin): één zin van jou loopt door alles heen (spoor.js), en de zaal wordt nooit zwart.
// vol: hoe vol de bankjes zitten terwijl de telefoon gaat · plek: waar je staat · koor: een Kamerlid over de Kamer, vóór het
// telefoontje · na: idem, erna · meteen: geen telefoontje, de scène regelt het zelf
const VERSIE3 = [
  { id: "gekozen", modus: "archief", opt: { proloog: 3, titel: "" }, meteen: true },
  { id: "eerste-dag", modus: "gehoor", opt: { dag: true, vinden: 2 }, bel: ["voor_gehoor"], koor: "dag", vol: .3, plek: [0, -4.4] },
  { id: "oefenen", modus: "katheder", opt: { oefen: OEFEN, titel: "OEFENEN" }, bel: ["c_oefenen"], vol: .4 },
  { id: "speech", modus: "katheder", opt: { speech: "zin", titel: "SPREKEN" }, bel: ["c_speech"], vol: .6 },
  { id: "vragen", modus: "ontwijk", opt: { fase: "andersom", schoten: 5, andersomDuur: 80, titel: "VRAGEN" }, bel: ["c_vragen"], vol: .7 },
  { id: "scoren", modus: "scoren", opt: { titel: "SCOREN" }, bel: ["c_scoren"], koor: "vragen", na: "scoren", vol: .8 },
  { id: "benoemd", modus: "talkshow", opt: { tafel: 25032, titel: "AANSCHUIVEN" }, bel: ["c_benoemd"], mic: true, vol: .8 },
  { id: "voorlezen", modus: "voorlezen", opt: { titel: "VOORLEZEN" }, bel: ["c_voorlezen"], vol: 1 },
  { id: "uitstellen", modus: "klok", opt: { duur: 45 }, bel: ["c_uitstellen_3"], koor: "tekst", vol: 1 },
  { id: "apb", modus: "ontwijk", opt: { fase: "vragen", duur: 70, val: true, titel: "ONTWIJKEN" }, bel: ["c_apb"], koor: "val", vol: 1 },
  { id: "afscheid", modus: "hart", opt: { afscheid: true, titel: "" }, meteen: true },
  { id: "herbeleven", modus: "archief", opt: { epiloog: 3, titel: "HERBELEVEN" }, meteen: true },
];
export const SCENES = kern.LAB ? VERSIE3 : VERSIE2;
const STAND = kern.LAB ? "ek-carriere-3" : "ek-carriere";

export function maakCarriere(X) {
  const C = {
    aan: false, i: 0, run: 0, gepauzeerd: false, scenes: SCENES, objNu: () => X.obj?.(X.modus()),
    voortgang() { const v = localStorage.getItem(STAND); return v === "klaar" ? "klaar" : v == null ? null : Math.min(+v || 0, SCENES.length - 1); },
    async start(vanaf = 0) {
      C.aan = true; C.i = vanaf; C.gepauzeerd = false;
      if (vanaf === 0) X.VT()?.nieuweRun?.();
      if (kern.LAB) { koorOpnieuw(); if (vanaf === 0) spoor.wis(); }
      kern.meet("carriere", { wat: "begin", scene: SCENES[vanaf].id });
      return C.speel();
    },
    async speel() {
      const s = SCENES[C.i], run = ++C.run, geldig = () => C.aan && C.run === run;
      localStorage.setItem(STAND, String(C.i));
      kern.meet("carriere", { wat: "scene", scene: s.id, i: C.i });
      if (kern.LAB) return C.overgang(s, geldig);
      X.donker();
      if (s.modus && !X.heeft(s.modus)) { if (geldig()) C.volgende("ontbreekt"); return; }   // (nog) niet gebouwd: door
      // zonder microfoon: het verhaal hoor je wel (het telefoontje), de scène zelf slaan we over; dat zegt hij één keer
      const zonder = s.mic && !kern.kanSpreken();
      if (s.dwaal) {           // de proloog: eerst de ruimte, dan pas het verhaal (de wereld wijkt voor de telefoon)
        await wacht(300); if (!geldig()) return;
        X.start(s.modus, { ...(s.opt || {}), carriere: true });
        await wacht(s.dwaal); if (!geldig()) return;
        await X.VT()?.bel(s.bel, geldig, { altijd: true }); if (!geldig()) return;
        await wacht(600); if (geldig()) C.volgende();
        return;
      }
      await wacht(900); if (!geldig()) return;
      if (s.bel?.length) await X.VT()?.bel(zonder && !C.geenMicGezegd ? [...s.bel, "c_geen_mic"] : s.bel, geldig, { altijd: true });
      if (zonder) { C.geenMicGezegd = true; if (geldig()) C.volgende("geen_mic"); return; }
      if (!geldig()) return;
      if (s.denk) { await wacht(700); await X.VT()?.gedachte(s.denk, geldig); if (!geldig()) return; }
      if (!s.modus) { await wacht(1200); if (geldig()) C.volgende(); return; }
      X.start(s.modus, { ...(s.opt || {}), carriere: true });
    },
    // versie 3: donker, maar niet zwart. Een Kamerlid zegt iets, de telefoon gaat (licht door de zaal), en de volgende scène staat er al
    async overgang(s, geldig) {
      const opt = { ...(s.opt || {}), carriere: true };
      X.wissel(s.vol || 0, ...(s.plek || []));
      if (!X.heeft(s.modus)) { if (geldig()) C.volgende("ontbreekt"); return; }
      const zonder = s.mic && !kern.kanSpreken();
      await wacht(500); if (!geldig()) return;
      if (!s.meteen) {
        if (s.koor) { await (s.koor === "tekst" ? koorzin(X, null, geldig, { groep: "tekst" }) : koorzin(X, s.koor, geldig)); await wacht(650); if (!geldig()) return; }
        await X.VT()?.bel(zonder && !C.geenMicGezegd ? [...s.bel, "c_geen_mic"] : s.bel, geldig, { altijd: true, kort: true, licht: telefoon }); if (!geldig()) return;
        if (zonder) { C.geenMicGezegd = true; return C.volgende("geen_mic"); }
        if (s.na) { await koorzin(X, s.na, geldig); await wacht(400); if (!geldig()) return; }
      }
      X.start(s.modus, opt);
    },
    tik() { if (kern.LAB && C.aan) telefoon.tik(); },
    // een scène meldt zich klaar (DEEL.klaar): even ademen, dan de volgende
    async klaar(m, info) {
      const s = SCENES[C.i]; if (!C.aan || (s.modus && s.modus !== m)) return;
      kern.meet("carriere", { wat: "klaar", scene: s.id });
      const run = C.run; await wacht(kern.LAB ? 900 : 2200); if (C.aan && C.run === run) C.volgende();
    },
    volgende(waarom) {
      if (waarom) kern.meet("carriere", { wat: waarom, scene: SCENES[C.i].id });
      C.i++;
      if (C.i >= SCENES.length) return C.einde();
      return C.speel();
    },
    overslaan() { kern.meet("carriere", { wat: "overgeslagen", scene: SCENES[C.i].id }); C.hervat(); X.VT()?.stil(); C.volgende(); },
    pauze() {
      C.gepauzeerd = !C.gepauzeerd;
      if (C.gepauzeerd) kern.ac?.suspend(); else kern.ac?.resume();
      kern.meet("carriere", { wat: C.gepauzeerd ? "pauze" : "hervat", scene: SCENES[C.i].id });
    },
    hervat() { if (C.gepauzeerd) C.pauze(); },
    einde() {
      kern.meet("carriere", { wat: "einde" });
      localStorage.setItem(STAND, "klaar");
      C.aan = false; C.run++;
      if (kern.LAB) return X.bouwMenu();        // versie 3: niemand zet je eruit; je dwaalt zo lang je wilt
      X.stoppen();
    },
    stop() {
      if (kern.LAB) spoor.wis();                // wat je zei, verdwijnt als je stopt
      if (!C.aan) return;
      kern.meet("carriere", { wat: "gestopt", scene: SCENES[C.i].id });
      C.hervat(); C.aan = false; C.run++;
    },
    menuRij: () => [
      { tekst: C.gepauzeerd ? "HERVATTEN" : "PAUZE", gekozen: C.gepauzeerd, actie: () => { C.pauze(); X.bouwMenu(); } },
      { tekst: "SCÈNE OVERSLAAN", actie: () => { kern.verbergMenu(); C.overslaan(); } },
      { tekst: "STOPPEN", actie: () => { kern.verbergMenu(); C.stop(); X.stoppen(); } }],
  };
  return C;
}

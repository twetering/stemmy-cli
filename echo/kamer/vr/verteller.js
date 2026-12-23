// DE RODE DRAAD — de reis als één politieke loopbaan, in vier hoofdstukken:
//   Luisteren (je eerste dag)  ·  Spreken (je maidenspeech)  ·  Ontwijken (bewindspersoon)  ·  Herbeleven (wat overblijft)
//
// Twee stemmen, elk met een eigen plek, zodat je nooit hoeft te raden waar een stem vandaan komt:
//   de BELLER   je voorlichter (dezelfde als in Aanschuiven). Altijd door de telefoon, links tegen je oor.
//               Hij legt uit en duwt je naar het volgende hoofdstuk. Na Herbeleven belt hij niet meer.
//   BINNEN      je binnenstem: midden in je hoofd, droog, zacht. Alleen op scharniermomenten, nooit uitleg.
// De ruimte zelf blijft van de Kamer: alles wat van buiten je hoofd en buiten de telefoon komt, is echt gezegd.
//
// Spelregels: elke zin klinkt één keer per apparaat; nooit terwijl jij praat; nooit twee stemmen tegelijk;
// tussen twee gedachten minstens twaalf seconden. Uit te zetten in het menu (en de reis opnieuw beginnen).
// Los te halen: zonder dit bestand (of zonder verteller.py op de server) werkt alles zoals het was.
import { V, speel, wacht, klok, hoofd, puls, klank } from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";

const VOLGORDE = ["gehoor", "katheder", "ontwijk", "archief"];
const ARCHIEF_T = [70, 145, 220];          // Herbeleven: na zoveel seconden een gedachte

export function maakVerteller(X) {
  // drie standen: 'carriere' (het verhaal; elke run opnieuw), 'vrij' (speeltuin, vrij spel: alleen korte uitleg, één keer),
  // 'reis' (publiek, zolang daar nog geen carrière is: de oude rode draad over de vier tegels)
  const stand = () => X.carriere?.() ? "carriere" : "vrij";        // (de oude "reis" zonder carrière: niet meer in gebruik)
  const sleutel = k => "ek-vt-" + k;
  let runGehoord = new Set();
  const gehoord = k => stand() === "carriere" ? runGehoord.has(k) : localStorage.getItem(sleutel(k)) === "1";
  const markeer = k => stand() === "carriere" ? runGehoord.add(k) : localStorage.setItem(sleutel(k), "1");
  const binnenAan = () => !kern.V3 && (stand() !== "vrij" || localStorage.getItem("ek-binnen") === "aan");       // versie 3: geen binnenstem meer
  const aan = () => localStorage.getItem("ek-verteller") !== "uit";
  const kleur = () => localStorage.getItem("ek-binnenstem") || "zacht";
  let script = null;
  const klaar = fetch("/kamer/verteller/script.json").then(r => r.ok ? r.json() : null).then(j => (script = j)).catch(() => null);
  const bufs = new Map();
  // een nieuwe versie van een zin (sleutel + "_b") klinkt eerst alleen in de speeltuin
  const nu_ = k => kern.NIEUW && script?.[k + "_b"] ? k + "_b" : k;
  const naam = k0 => { const k = nu_(k0), s = script?.[k]; if (!s) return null; return s.kleuren ? `${k}__${s.kleuren.includes(kleur()) ? kleur() : s.kleuren[0]}` : k; };
  const laad = k => {
    const n = naam(k); if (!n) return Promise.resolve(null);
    if (!bufs.has(n)) bufs.set(n, fetch(`/kamer/verteller/${n}`).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status))
      .then(a => kern.ac.decodeAudioData(a)).catch(() => { bufs.delete(n); return null; }));
    return bufs.get(n);
  };
  const heeft = k => !!script?.[nu_(k)] && !gehoord(k);

  // ── geluid ──
  let nu = null;                     // wat er nu klinkt (om te kunnen stoppen)
  let praat = false, laatst = 0;
  const hoorn = () => hoofd().add(V(-.12, -.02, .01));
  const binnen = () => hoofd().add(V(0, .03, -.05));
  let belBuf = null, tuutBuf = null;
  function toon(sec, f, cadans) {
    const sr = kern.ac.sampleRate, n = Math.floor(sr * sec), b = kern.ac.createBuffer(1, n, sr), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) { const s = i / sr, env = Math.min(1, s * 80, (sec - s) * 80); d[i] = (Math.sin(2 * Math.PI * f * s) * .5 + Math.sin(2 * Math.PI * f * 2 * s) * .1) * env * cadans(s) * .45; }
    return b;
  }
  // je wereld zakt even weg als je opneemt (en komt terug als je ophangt)
  const geduikt = new Map();
  // de wereld wijkt: via de wereldbus in kern (ook stemmen die tijdens het gesprek beginnen), anders stem voor stem
  function duik(ja, hoeveel = .25) {
    if (kern.demp) return kern.demp(ja ? hoeveel : 1, ja ? .35 : .9);
    for (const v of kern.actief) {
      if (v.soort === "verteller") continue;
      if (ja && !geduikt.has(v)) { geduikt.set(v, v.g.gain.value); v.g.gain.setTargetAtTime(v.g.gain.value * hoeveel, kern.ac.currentTime, .3); }
    }
    if (!ja) { for (const [v, g] of geduikt) if (kern.actief.has(v)) v.g.gain.setTargetAtTime(g, kern.ac.currentTime, .8); geduikt.clear(); }
  }
  async function klinkt(buf, pos, o, geldig) {
    const v = speel(buf, pos, { soort: "verteller", nat: o.nat ?? 0, ref: o.ref ?? .5, gain: o.gain ?? 1.2 });
    if (o.hoorn) { v.lp.type = "bandpass"; v.lp.frequency.value = 1500; v.lp.Q.value = .6; } else v.lp.frequency.value = o.filter ?? 7000;
    nu = v; o.licht?.spreekt(v);
    const eind = klok() + buf.duration;
    while (klok() < eind) { await wacht(120); if (!geldig()) { try { v.bron.stop(); } catch {} nu = null; return false; } }
    nu = null; return true;
  }

  // de telefoon: twee keer overgaan, opnemen, hij praat, ophangen
  // o.licht: het licht van de telefoon (regie.js) · o.na[k]: na die zin wachten (op jouw antwoord); geeft hij een sleutel terug, dan zegt hij die ook nog
  async function bel(keys, geldig = () => true, o = {}) {
    await klaar;
    if (!aan() || !keys.length || praat) return false;
    const lijst = keys.filter(o.altijd ? k => !!script?.[k] : heeft); if (!lijst.length) return false;
    praat = true; kern.audio();
    try {
      const bs = lijst.map(laad);
      belBuf ||= toon(1.05, 425, s => (Math.sin(2 * Math.PI * 25 * s) > -.2 ? 1 : .35));
      tuutBuf ||= toon(.28, 425, () => 1);
      duik(true, .14); o.licht?.begin();
      for (let r = 0; r < (o.kort ? 1 : 2); r++) {
        speel(belBuf, hoorn().add(V(-.25, -.35, .1)), { soort: "verteller", gain: .5, nat: .05, ref: .8 }); o.licht ? o.licht.rinkel(r) : puls(hoofd(), .35);
        await wacht(r || o.kort ? 1700 : 2300); if (!geldig()) return false;
      }
      klank(hoorn(), "knop", .5); await wacht(450);
      for (let i = 0; i < lijst.length; i++) {      // de lijst kan groeien: hij reageert op wat je zei
        const k = lijst[i], buf = await (bs[i] ||= laad(k)); if (!geldig()) return false; if (!buf) continue;
        markeer(k);
        if (!await klinkt(buf, hoorn(), { hoorn: true, gain: 1.3, nat: .02, ref: .6, licht: o.licht }, geldig)) return false;
        const meer = await o.na?.[k]?.(); if (!geldig()) return false;
        for (const x of [meer].flat()) if (x && script?.[x]) lijst.push(x);
        await wacht(i < lijst.length - 1 ? 450 : 300); if (!geldig()) return false;
      }
      klank(hoorn(), "knop", .4); await wacht(180);
      speel(tuutBuf, hoorn(), { soort: "verteller", gain: .25, nat: 0, ref: .6 });
      await wacht(600);
      return true;
    } finally { praat = false; laatst = klok(); duik(false); o.licht?.einde(); kern.meet("verteller", { wat: "bel", regels: lijst.join(",") }); }
  }

  // een gedachte: midden in je hoofd, droog, kort. Alleen als het stil is aan jouw kant
  let wachtrij = null;
  async function denk(k, o = {}) {
    if (!aan() || !binnenAan() || !heeft(k)) return;
    if (!o.dwing && (praat || X.spreekt?.() || (!o.later && klok() - laatst < (o.snel ? 4 : 12)))) { if (!o.later) wachtrij = { k, t: klok() }; return; }
    praat = true;
    const m = X.modus(), geldig = o.geldig || (() => X.modus() === m && aan());     // een gedachte loopt door, ook als de zaal verder gaat
    try {
      const buf = await laad(k); if (!buf) return;
      markeer(k); kern.meet("verteller", { wat: "denk", regel: k });
      duik(true, .55);
      await klinkt(buf, binnen(), { gain: 1.45, nat: 0, ref: .35, filter: 6500 }, geldig);
    } finally { praat = false; laatst = klok(); duik(false); }
  }

  // ── wat er gebeurt (alles komt langs via kern.meet) ──
  const tel = {};
  let modus = null, modusT0 = 0, roepIdle = null;
  kern.meetLuister.add((soort, d) => {
    if (soort === "modus_start") { modus = d.modus; modusT0 = klok(); for (const k in tel) delete tel[k]; wachtrij = null; return; }
    const n = w => (tel[w] = (tel[w] || 0) + 1);
    if (soort === "spel") {
      if (d.wat === "mis" && modus === "gehoor" && n("mis") === 1) denk("gehoor_mis");
      if (d.wat === "gevonden") { const g = n("gevonden"); if (g <= 2) setTimeout(() => denk(`gehoor_gevonden_${g}`, { snel: true }), 900); }
      if (d.wat === "geraakt" && n("geraakt") === 1) denk("ontwijk_geraakt", { snel: true });
      if (d.wat === "ontweken") { const o = n("ontweken"); if (o === 1 || o === 6) setTimeout(() => denk(`ontwijk_ontweken_${o}`), 600); }
      if (d.wat === "kleur_mis" && n("kleur") === 1) denk("ontwijk_kleur", { snel: true });
      if (d.wat === "speech_mis" && n("speech_mis") === 1) denk("katheder_speech_mis", { snel: true });
    }
    if (soort === "oor" && d.wat === "herkend" && d.waar === "roepen" && modus === "katheder") {
      const r = n("roepen");
      if (r === 1) setTimeout(() => denk("katheder_herkend"), 2600);      // na de echo, niet erdoorheen
      if (r === 5 && stand() === "reis" && volgendeOpen("katheder")) roepIdle = klok() + 3;     // bellen zodra het stil is
    }
  });
  const volgendeOpen = m => { const i = VOLGORDE.indexOf(m); return i >= 0 && i < VOLGORDE.length - 1 && !gehoord("voor_" + VOLGORDE[i + 1]) && !gehoord("laatste"); };
  const stilOmJeHeen = () => ![...kern.actief].some(v => v.soort === "koor" || v.soort === "vraag" || v.soort === "show");

  const V_ = {
    // het begin van een hoofdstuk: (de eerste keer ooit) de felicitatie, en dan wat er van je verwacht wordt
    heeftVoor(m) {
      if (!aan() || !script || stand() === "carriere") return false;
      return (stand() === "reis" && !gehoord("proloog") && VOLGORDE.includes(m)) || this.voorSleutel(m) != null;
    },
    voorSleutel(m) {
      const k = "voor_" + m;
      if (!heeft(k)) return null;
      if (stand() === "vrij") return k;
      if (gehoord("laatste")) return null;
      if (m === "archief" && VOLGORDE.slice(0, 3).filter(x => gehoord("voor_" + x)).length < 2) return null;   // de laatste belronde bewaar je voor het eind
      return k;
    },
    async voor(m, geldig) {
      await klaar; if (!this.heeftVoor(m)) return;
      const keys = [];
      if (stand() === "reis" && !gehoord("proloog") && VOLGORDE.includes(m)) keys.push("proloog_1", "proloog_2");
      const k = this.voorSleutel(m); if (k) keys.push(k);
      await wacht(900); if (!geldig()) return;
      const ok = await bel(keys, geldig);
      if (ok) { markeer("proloog"); if (m === "archief") markeer("laatste"); this.lobby(); }
      await wacht(500);
    },
    // het eind van een hoofdstuk: hij belt om je verder te sturen (alleen als je daar nog niet was)
    async na(m, n = 0) {
      await klaar; if (stand() !== "reis") return;
      if (m === "gehoor" && n >= 3 && volgendeOpen("gehoor")) await bel(["na_gehoor"]);
      if (m === "ontwijk" && volgendeOpen("ontwijk")) await bel(["na_ontwijk"]);
    },
    async speechKlaar(o = {}) {
      await wacht(1200);
      await denk("katheder_speech_klaar", { snel: true });
      await wacht(900);
      if (!o.alleenDenk && stand() === "reis" && volgendeOpen("katheder")) await bel(["na_katheder_speech"]);
    },
    // de carrière: de voorlichter belt (elke run opnieuw), en de gedachten van de epiloog (wachten tot ze uit zijn)
    bel, gedachte: (k, geldig) => denk(k, { dwing: true, geldig }),
    nieuweRun() { runGehoord = new Set(); wachtrij = null; },
    tik(t) {
      if (!aan() || !script) return;
      if (wachtrij && !praat && t - laatst > 8 && !X.spreekt?.()) { const w = wachtrij; wachtrij = null; if (t - w.t < 10) denk(w.k, { later: true }); }
      if (modus === "archief" && X.modus() === "archief" && !praat && stand() !== "carriere") {
        const i = ARCHIEF_T.findIndex((s, j) => t - modusT0 > s && heeft(`archief_${j + 1}`));
        if (i >= 0 && ARCHIEF_T.slice(0, i).every((s, j) => !heeft(`archief_${j + 1}`))) denk(`archief_${i + 1}`);
      }
      if (roepIdle && t > roepIdle && !praat && !X.spreekt?.() && stilOmJeHeen()) { roepIdle = null; bel(["na_katheder_roep"], () => X.modus() === "katheder"); }
    },
    stil() { if (nu) { try { nu.bron.stop(); } catch {} nu = null; } wachtrij = null; roepIdle = null; duik(false); },
    // de lobby: het volgende hoofdstuk licht zacht op
    lobby() {
      const volgende = stand() !== "reis" || gehoord("laatste") ? null : VOLGORDE.find(m => !gehoord("voor_" + m));
      for (const b of document.querySelectorAll("[data-modus]")) b.classList.toggle("volgende", aan() && b.dataset.modus === volgende);
    },
    menuRij: () => [
      { tekst: aan() ? "VOORLICHTER · AAN" : "VOORLICHTER · UIT", grootte: 20, gekozen: aan(), actie: () => { localStorage.setItem("ek-verteller", aan() ? "uit" : "aan"); if (!aan()) V_.stil(); X.bouwMenu(); V_.lobby(); } },
      ...(kern.V3 ? [] : [{ tekst: kleur() === "zacht" ? "BINNEN · ZACHT" : "BINNEN · LAAG", grootte: 20, actie: () => { localStorage.setItem("ek-binnenstem", kleur() === "zacht" ? "laag" : "zacht"); X.bouwMenu(); } },
      stand() === "vrij"
        ? { tekst: binnenAan() ? "GEDACHTEN · AAN" : "GEDACHTEN · UIT", grootte: 20, gekozen: binnenAan(), actie: () => { localStorage.setItem("ek-binnen", binnenAan() ? "uit" : "aan"); X.bouwMenu(); } }
        : { tekst: "REIS OPNIEUW", grootte: 20, actie: () => { V_.opnieuw(); X.bouwMenu(); } }])],
    opnieuw() { for (const k of Object.keys(localStorage)) if (k.startsWith("ek-vt-")) localStorage.removeItem(k); this.lobby(); },
  };
  return V_;
}

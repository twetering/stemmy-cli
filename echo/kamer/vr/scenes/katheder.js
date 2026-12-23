// SPREKEN: achter het spreekgestoelte. Roep iets, zeg een zin, of houd langzaam een speech.
import {
  THREE, klok, wacht, kies, schud, kaal, V, scene, camera, U, puls, tekstVlak, schrijf, kijkNaar, audio, laad, speel,
  stilte, klank, Paneel, verbergMenu, naam, plaats, kijkOmlaag, micAan, kanSpreken, begSpreken, eindSpreken,
  micNiveau, voorJe, bevestig, stof,
} from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";
import { normT, lijkt, oordeel, dekking } from "/kamer/vr/match.js";
import * as spoor from "/kamer/vr/spoor.js";
import { maakEcho } from "/kamer/vr/echo.js";
import { staat, stemmen, STRENG, isWoord, _p } from "/kamer/vr/staat.js";
import {
  MIDDEN, C, zaal, knop, lamp, VOORZITTER, KATHEDER, zetelVan, slijt, zetels, figuren, figurenReset,
} from "/kamer/vr/zaal.js";

// ═════════════════════════════════════════════════════════════════════
//  I · KATHEDER
// ═════════════════════════════════════════════════════════════════════
// normT, lijkt, oordeel: gedeeld met spelen.js en de oortest (match.js)
const STOPZIN = new Set("waarom minister staatssecretaris bereid voorzitter excuses sorry dank niet waar".split(" "));
const zinSoorten = () => (staat.pakket.zinsoorten || []).filter(z => Object.values(stemmen()).filter(s => s.soort === z.id).length >= 3);
// wat voor zin zei je? (alleen soorten die er zijn)
function soortVan(tekst) {
  const t = normT(tekst), ruw = tekst.trim().toLowerCase(), er = new Set(zinSoorten().map(z => z.id));
  const sid = /^waarom\b/.test(t) ? "waarom" : /\bbereid\b/.test(t) ? "bereid" : /^ik wil\b/.test(t) ? "ikwil"
    : /\b(niet waar|klopt niet|onjuist)\b/.test(t) ? "nietwaar" : /^(dank|bedankt|merci)\b/.test(t) ? "dank"
    : /\b(sorry|excuses|excuus)\b/.test(t) ? "sorry"
    : /\?$/.test(ruw) || /^(wie|wat|waar|wanneer|hoe|welke|hoeveel|is|kan|kunt|mag|zou|bent|heeft|klopt|wil|wilt)\b/.test(t) ? "vraag"
    : /!$/.test(ruw) || t.split(" ").length <= 2 ? "uitroep" : null;
  return er.has(sid) ? sid : null;
}
const lessenaar = new Paneel(.46, .3, 1024);
lessenaar.rand = false;
// de monitor op de vloer, zoals op een podium: ondertitels om te verstaan wat de zaal zegt, laag en zacht; uit te zetten
const monitor = tekstVlak(1.5, .3, 1024); monitor.position.set(0, .5, -1.8); scene.add(monitor);
let ondertitels = localStorage.getItem("ek-ondertitels") === "aan";      // standaard uit: je hoort het al
const noem = (pos, tekst, duur) => { if (ondertitels) naam(pos, tekst, duur); };
const stil = (pos = MIDDEN) => klank(pos, "mis", .8);                   // niets: dat hoor je, je leest het niet
function zeg(tekst, klein = "", altijd = false) {
  if (!tekst || !(ondertitels || altijd)) { monitor.material.opacity = 0; return; }
  schrijf(monitor, [{ tekst, grootte: tekst.length > 70 ? 36 : tekst.length > 40 ? 44 : 54, serif: true, max: 2, kleur: "#d8d1c4", marge: 1.2 },
    ...(klein ? [{ tekst: klein, grootte: 26, kleur: "#6f695f", spatie: 3 }] : [])]);
  kijkNaar(monitor); monitor.material.opacity = .8;
}
// alleen als er echt iets mis is (geen microfoon, offline): één woord van stof, klein, voor je
const melding = t => stof(t, voorJe(3.2, .2), { hoogte: .16, duur: 2.2 });
const E = maakEcho({ figuren });
const K = {
  // opt.stand: 'woorden' | 'zinnen' | 'speech' (vrij spel) · opt.speech: meteen die speech (carrière) · opt.oefen: de oefenreeks (carrière)
  async begin(opt = {}) {
    plaats(V(0, 0, 0), C);
    kijkOmlaag(-.4);
    U.uBasis.value = .045; zaal.visible = true; knop.visible = true; lamp.visible = true;
    lessenaar.m.position.set(-.07, 1.12, -.45); lessenaar.m.rotation.set(-1.22, 0, 0); lessenaar.m.visible = true;
    if (opt.stand) this.stand = opt.stand;
    const geregisseerd = opt.speech != null || opt.oefen;
    if (geregisseerd) lessenaar.zet([], []); else this.lees();
    const mijn = staat.bezig;
    await wacht(600);
    puls(VOORZITTER, 2.2); await voorzitter("open", 1, mijn);
    if (mijn !== staat.bezig) return;
    if (opt.speech != null) return this.speech(opt.speech);
    if (opt.oefen) return this.oefen(opt.oefen, mijn);
    await voorzitter("tribune", 3, mijn, true);
  },
  // ── OEFENEN (carrière): één stukje Kamertaal tegelijk op het blad. Zeg het (of tik erop), en de zaal zegt het je na.
  //    Zeg je niets, dan zegt de zaal het je na een tijdje voor. Daarna het volgende; aan het eind is de scène klaar.
  async oefen(lijst, mijn0) {
    const run = this.oefenRun = (this.oefenRun || 0) + 1, nogDit = () => this.oefenRun === run && staat.modus === "katheder" && staat.bezig >= mijn0;
    this.oefenBezig = true;
    // vier tegelijk op het blad: zeg (of tik) wat je wilt, de zaal echoot meteen en er schuift een nieuwe in. Snel mag: echo's lopen door elkaar
    const maak = x => {
      const zin = x.zin && zinSoorten().find(z => z.id === x.zin), v = !x.zin && staat.pakket.voorbeelden.find(v => v.woord === x.woord);
      return zin || v ? { x, zin, v, tekst: zin ? (x.toon || zin.naam) : v.woord, zeg: normT(zin ? (x.zeg || zin.naam) : v.woord) } : null;
    };
    const rij = lijst.map(maak).filter(Boolean);
    for (const v of schud(staat.pakket.voorbeelden.filter(v => v.stemmen.length >= 2 && !rij.some(o => o.v === v)))) { if (rij.length >= 8) break; rij.push(maak({ woord: v.woord })); }
    const MAX = Math.min(rij.length, kern.V3 && staat.CAR?.aan ? 7 : 10), blad = rij.splice(0, 4), t0 = klok();
    let gedaan = 0, laatst = klok(), gezien = 0, einde; const af = new Promise(k => (einde = k));
    const teken = () => {
      lessenaar.zet([], blad.map((o, i) => o && { tekst: o.tekst, italic: true, grootte: o.tekst.length > 18 ? 36 : 46, x: 40 + (i % 2) * 482, y: 100 + Math.floor(i / 2) * 200, w: 462, h: 180, vol: true, actie: () => raak(i, "tik") }).filter(Boolean));
      if (lessenaar.m.material) lessenaar.m.material.opacity = 1;
    };
    const raak = (i, hoe) => {
      const o = blad[i]; if (!o || !nogDit()) return;
      kern.meet("spel", { wat: "oefen", hoe, tekst: o.tekst }); gedaan++; laatst = klok();
      if (hoe === "gezegd") kern.oorSignaal("herkend", { waar: "oefen", verwacht: o.tekst, klank: false });
      puls(KATHEDER, 1.2);
      this.overlap = true; o.zin ? this.zinnen(o.zin.id, o.x.zeg || null) : this.koor(o.v.woord, o.v.stemmen); this.overlap = false;
      blad[i] = rij.shift() || null; teken();
      if (gedaan >= MAX || !blad.some(Boolean)) einde("klaar");
    };
    teken(); puls(KATHEDER, 1.2);
    const luistert = kanSpreken() && await begSpreken({ opDeel: t => {
      const w = normT(t).split(" ").filter(Boolean), nieuw = w.slice(Math.min(gezien, w.length)).join(" ");
      if (!nieuw) return;
      let best = -1, s = 0;
      blad.forEach((o, i) => { const d = o ? dekking(o.zeg, nieuw).score : 0; if (d >= .5 && d > s) { s = d; best = i; } });
      if (best >= 0) { gezien = w.length; raak(best, "gezegd"); }
    } });
    // klaar na tien, of als het stil blijft (25 s), of na anderhalve minuut
    while (nogDit() && !(await Promise.race([af, wacht(500).then(() => null)])) && klok() - t0 < 90 && klok() - laatst < 25);
    if (luistert) await eindSpreken().catch(() => null);
    if (!nogDit()) return;
    lessenaar.zet([], []);
    await wacht(3500);
    this.oefenBezig = false;
    if (nogDit()) staat.DEEL.klaar("katheder");
  },
  // het leesvlak: vier uitspraken (of vier soorten zinnen) om te roepen, en het ezelsbruggetje voor je eigen stem
  stand: "woorden",
  lees() {
    if (this.stand === "speech") return this.leesSpeech();
    const zin = this.stand === "zinnen" && zinSoorten().length;
    const v = zin ? schud(zinSoorten()).slice(0, 4).map(z => ({ tekst: z.naam, actie: () => this.zinnen(z.id) }))
      : schud(staat.pakket.voorbeelden).slice(0, 4).map(x => ({ tekst: x.woord, actie: () => this.koor(x.woord, x.stemmen) }));
    lessenaar.zet([],
      [...v.map((x, i) => ({ ...x, italic: true, grootte: zin ? 40 : 46, x: 40 + (i % 2) * 482, y: 100 + Math.floor(i / 2) * 150, w: 462, h: 130 })),
        { tekst: "↻  andere", x: 40, y: 410, w: 300, h: 90, grootte: 30, dim: true, actie: () => this.lees() },
        ...(zinSoorten().length ? [{ tekst: zin ? "losse woorden ›" : "hele zinnen ›", x: 624, y: 410, w: 360, h: 90, grootte: 30, actie: () => this.wissel() }] : [])]);
    if (lessenaar.m.material) lessenaar.m.material.opacity = 1;
  },
  wissel(stand) { this.speechStop(); this.stand = stand || (this.stand === "zinnen" ? "woorden" : "zinnen"); this.lees(); staat.bouwMenu(); },
  menuRij: () => [
    { tekst: "WOORDEN", gekozen: K.stand === "woorden", actie: () => K.wissel("woorden") },
    ...(zinSoorten().length ? [{ tekst: "ZINNEN", gekozen: K.stand === "zinnen", actie: () => K.wissel("zinnen") }] : []),
    { tekst: "SPEECH", gekozen: K.stand === "speech", actie: () => K.wissel("speech") }],
  menuRij2: () => [
    { tekst: "↻ ANDERE", actie: () => K.lees() },
    ...(kern.LAB ? [{ tekst: "LEEN JE STEM", actie: () => { verbergMenu(); K.leen(); } }] : [])],
  instellingen: () => [{ tekst: ondertitels ? "ONDERTITELS · JA" : "ONDERTITELS · NEE", grootte: 26, gekozen: ondertitels, actie: () => {
    ondertitels = !ondertitels; localStorage.setItem("ek-ondertitels", ondertitels ? "aan" : "uit"); if (!ondertitels) zeg(""); staat.bouwMenu(); } }],
  // hele zinnen van één soort, vanaf de zetels: korte zinnen als canon, lange na elkaar; de laatste slijt weg
  async zinnen(sid, tekst = null) {
    audio(); if (!this.overlap) stilte("koor"); const mijn = ++staat.bezig;
    const dicht = ["dank", "nietwaar", "uitroep"].includes(sid);
    const woorden = tekst ? normT(tekst).split(" ").filter(w => w.length > 3 && !STOPZIN.has(w)) : [];
    const ids = schud(Object.keys(stemmen()).filter(id => stemmen()[id].soort === sid))
      .map(id => [woorden.filter(w => normT(stemmen()[id].tekst).includes(w)).length, id]).sort((a, b) => b[0] - a[0])
      .slice(0, dicht ? 9 : 6).map(([, id]) => id);
    if (!ids.length) return stil();
    const bufs = ids.map(id => laad(id).catch(() => null));
    let volgende = kern.ac.currentTime + .3, laatste = null, n = 0;
    for (let i = 0; i < ids.length; i++) {
      const buf = await bufs[i];
      if (mijn !== staat.bezig) return;
      if (!buf) continue;
      const s = stemmen()[ids[i]], z = zetelVan({ id: ids[i], ...s }), over = Math.max(0, volgende - kern.ac.currentTime);
      speel(buf, z.pos, { over, soort: "koor", nat: .3 });
      puls(z.pos, 1.3, over); for (let k = 1; k <= 2; k++) puls(z.pos, .45, over + k * .3);
      setTimeout(() => {
        if (mijn !== staat.bezig) return;
        noem(z.pos, kaal(s.spreker), Math.max(2.4, buf.duration));
        zeg(`“${s.tekst}”`);
      }, over * 1000);
      laatste = { buf, eind: volgende + buf.duration };
      volgende += dicht ? .5 + n * .05 : Math.max(.7, buf.duration - .25); n++;
    }
    if (!laatste) return stil();
    await wacht((laatste.eind - kern.ac.currentTime) * 1000 + 350);
    await slijt(laatste.buf, mijn, monitor);
  },
  // een koor van Kamerleden vanaf hun zetels; daarna slijt de laatste stem weg in de zaal
  async koor(woord, ids, onder, items = null) {
    audio(); if (!this.overlap) stilte("koor"); const mijn = ++staat.bezig;
    zeg(woord);
    const lijst = items || ids.map(id => ({ id, ...stemmen()[id] }));
    const bufs = lijst.map(s => laad(s.id).catch(() => null));
    let volgende = kern.ac.currentTime + .25, laatste = null, n = 0;
    for (let i = 0; i < lijst.length && n < 9; i++) {
      const buf = await bufs[i];
      if (mijn !== staat.bezig) return;
      if (!buf) continue;
      const z = zetelVan(lijst[i]), over = Math.max(0, volgende - kern.ac.currentTime);
      speel(buf, z.pos, { over, soort: "koor", nat: .3 });
      puls(z.pos, 1.3, over); for (let k = 1; k <= 2; k++) puls(z.pos, .45, over + k * .3);
      setTimeout(() => { if (mijn === staat.bezig) noem(z.pos, kaal(lijst[i].spreker)); }, over * 1000);
      laatste = { buf, eind: volgende + buf.duration }; volgende += .38 + n * .05; n++;
    }
    if (!laatste) return stil();
    await wacht((laatste.eind - kern.ac.currentTime) * 1000 + 350);
    await slijt(laatste.buf, mijn, monitor);
  },
  async ketting(r) {
    audio(); stilte("koor"); const mijn = ++staat.bezig;
    zeg(r.woord);
    let laatste = null;
    for (const stuk of r.ketting) {
      let buf = null, s = null;
      for (const kand of stuk.stemmen.slice(0, 2)) { try { buf = await laad(kand.id); s = kand; break; } catch {} }
      if (mijn !== staat.bezig) return;
      if (!buf) continue;
      const z = zetelVan(s); speel(buf, z.pos, { soort: "koor" }); puls(z.pos, 1.3); noem(z.pos, `${stuk.woord} — ${kaal(s.spreker)}`);
      laatste = buf; await wacht(buf.duration * 1000 + 60);
    }
    if (laatste) { await wacht(400); await slijt(laatste, mijn, monitor); }
  },
  async gesproken(tekst, eigen) {
    if (eigen) { speel(eigen, KATHEDER.clone().add(V(0, .1, -.4)), { gain: .7, nat: 1.3, soort: "koor" }); puls(KATHEDER, 2); }
    if (!tekst) { if (eigen) kern.oorSignaal("mis", { waar: "roepen", gehoord: "" }); return stil(); }
    const sid = this.stand === "zinnen" && soortVan(tekst);
    if (sid) return this.zinnen(sid, tekst);           // 'waarom…?' → de Kamer antwoordt met haar waarom-zinnen
    zeg(tekst);
    const r = await fetch(`/kamer/zoek?gesproken=1&ui=vr&ok=${kern.toestemming.spraak ? 1 : 0}&w=${encodeURIComponent(tekst)}`).then(r => r.json()).catch(() => ({ fout: "offline" }));
    // vrij roepen: herkend = het archief kent het (de zaal antwoordt), niet herkend = het blijft stil
    if (r.fout || r.stilte) kern.oorSignaal("mis", { waar: "roepen", gehoord: tekst, klank: false });
    else kern.oorSignaal("herkend", { waar: "roepen", gehoord: tekst, verwacht: r.woord || "", klank: false });
    if (r.fout) { if (r.schors) voorzitter("schors", 1, ++staat.bezig); else stil(); return; }
    if (r.stilte) return stil();
    if (r.modus === "ketting") return this.ketting(r);
    this.koor(r.woord, null, "", r.stemmen);
  },
  stop() { E.leeg(); this.speechStop(); this.oefenRun = (this.oefenRun || 0) + 1; this.oefenBezig = false; stilte(); lessenaar.m.visible = false; knop.visible = false; lamp.visible = false; monitor.material.opacity = 0; },

  // ── SPEECH: traag, regel voor regel van de katheder. Na elke regel geeft de zaal je eigen stem terug,
  //    en waar je zegt wat de Kamer eerder zei, antwoorden één of twee Kamerleden vanaf hun zetel.
  //    Sommige gouden woorden hangen niet op het blad maar in de zaal, boven wie ze ooit zei: zoek ze.
  sp: null,
  leesSpeech() {
    blad.visible = false;
    lessenaar.zet([],
      [...SPEECHES.map((x, i) => ({ tekst: x.titel, grootte: 44, x: 40 + (i % 2) * 482, y: 110, w: 462, h: 150, actie: () => this.speech(i) })),
        { tekst: "‹ woorden", x: 40, y: 410, w: 300, h: 90, grootte: 30, dim: true, actie: () => this.wissel("woorden") }]);
    if (lessenaar.m.material) lessenaar.m.material.opacity = 1;
  },
  async speech(i) {
    audio(); this.speechStop(); stilte(); const mijn = ++staat.bezig;
    const auto = i === "zin" && !kanSpreken();       // versie 3, zonder microfoon: de speech loopt vanzelf, met een geleende zin
    if (!auto && !kanSpreken() && !(await micAan())) { melding(navigator.onLine ? "geen microfoon" : "offline"); return; }
    if (i === "zin") { await spoor.zorg(staat.pakket); spoor.slijtage(); if (mijn !== staat.bezig) return; }
    const S = this.sp = bereidSpeech(i === "zin" ? MET_ZIN : SPEECHES[i]);
    Object.assign(S, { auto, mijn, i: -1, r: null, aan: false, echo: 0, af: 0, vzT: -99, laatst: [], t0: 0 });
    for (const r of S.regels) if (r.e) for (const id of [r.e.a, r.e.b]) if (id) laad(id).catch(() => {});
    lessenaar.zet([], [{ tekst: "◼ stoppen", x: 362, y: 560, w: 300, h: 76, grootte: 26, dim: true, actie: () => { this.speechStop(); this.lees(); } }]);
    tekenBlad(S); blad.visible = true;
    await wacht(500);
    await vzZeg("woord", mijn);
    if (mijn !== staat.bezig) return;
    const ok = auto || await begSpreken({ opDeel: t => this.volg(t) });
    if (!ok || mijn !== staat.bezig) { stil(); return; }
    S.aan = true; S.t0 = klok();
    this.regel(0);
  },
  regel(i) {
    const S = this.sp; if (!S?.aan) return;
    if (i >= S.regels.length) return this.speechEinde();
    const r = S.regels[i];
    Object.assign(S, { i, r, t: klok(), stem: 0, begin: 0, spraak: 0, basis: S.laatst.length, raak: new Set(), nieuw: 0, klaar: false, vz: false, hulpT: klok(), foutRegel: 0, misT: 0 });
    bevestig();                                   // wat er nog hing (ook de echo van de zaal) vastleggen: de nieuwe regel begint schoon
    if (r.zaal) toonInZaal(r);
    tekenBlad(S);
  },
  // wat je zei naast de regel leggen; de eerste ~0,9 s na het verschijnen telt niet (dan hoor je nog de zaal)
  volg(tekst) {
    const S = this.sp; if (!S?.aan || !S.r) return;
    const w = normT(tekst).split(" ").filter(Boolean); S.laatst = w;
    if (S.klaar || klok() - S.t < .9) { S.basis = w.length; return; }
    const nieuw = w.slice(Math.min(S.basis, w.length)), voor = S.raak.size;
    S.r.toks.forEach((t, k) => { if (!S.raak.has(k) && nieuw.some(x => lijkt(x, t))) S.raak.add(k); });
    S.nieuw = nieuw.length;
    if (S.raak.size !== voor) tekenBlad(S);
  },
  tik(nu, dt) {
    E.tik(nu);
    const S = this.sp; if (!S) return;
    zaalTik(nu, dt);
    if (!S.aan || !S.r || S.klaar) return;
    const r = S.r, n = r.toks.length, raak = S.raak.size;
    if (S.auto) { if (nu - S.t > 1.2 + n * .34) this.klaar(nu); return; }
    const praat = micNiveau() > .32 && nu - S.t > .6;
    if (praat) { S.stem = nu; S.spraak += dt; S.begin ||= nu; }
    const stil = nu - (S.stem || nu);
    if (r.mijn) { if (S.spraak > .7 && stil > .9 || nu - S.t > 12) this.klaar(nu); return; }      // je eigen zin mag je zeggen zoals je wilt
    const genoeg = raak >= Math.max(1, Math.ceil(n * .6)) && (raak === n || S.raak.has(n - 1) || S.raak.has(n - 2));
    const gesproken = S.spraak >= Math.max(.45, n * .2), anders = S.nieuw >= 8 && raak === 0;
    if (S.stem && genoeg && stil > .35) return this.herkend(nu);
    // uitgesproken, maar niet (genoeg) wat er staat. Publiek: we laten het gaan, zoals altijd.
    // Speeltuin (STRENG): met een lage drempel moet je wél ongeveer zeggen wat er staat; anders bloost de regel,
    // het oor-ringetje schudt, en na twee keer grijpt de voorzitter in.
    if (S.stem && gesproken && (STRENG() || !anders) && stil > 1.2) {
      const gehoord = S.laatst.slice(Math.min(S.basis, S.laatst.length)), o = oordeel(r.toks, gehoord, { drempel: .3 });
      if (o.goed) return this.herkend(nu, o);
      if (!STRENG()) return this.klaar(nu);
      if (o.leeg) { if (stil > 2.6) return this.klaar(nu); }      // nog niets verstaan: dan kunnen we niet oordelen, en houden we je niet op
      else if (o.anders || o.score === 0 || stil > 2.6) return this.nietHerkend(nu, o, gehoord);   // op de goede weg maar nog niet genoeg: misschien adem je even
    }

    // helemaal iets anders dan er staat: de voorzitter, maar zelden
    if (!STRENG() && anders && stil > .8 && nu - S.vzT > 20) {

      kern.oorSignaal("mis", { waar: "speech", verwacht: r.toks.join(" "), gehoord: S.laatst.slice(Math.min(S.basis, S.laatst.length)).join(" "), score: 0 });
      S.basis = S.laatst.length; S.nieuw = 0; S.spraak = 0; S.stem = 0; S.begin = 0; S.af++;
      vzZeg(kies(["vraag", "orde", "vraag"]), S.mijn, "houd u aan de tekst");
    }
    // stil: bij een regel in de zaal eerst een hint (de zetel klopt zacht), pas na lange stilte de voorzitter
    const sinds = nu - Math.max(S.t, S.stem || 0, S.vzT);
    if (r.zaal && !S.stem && sinds > 4.5 && nu - S.hulpT > 3) { S.hulpT = nu; klank(r.plek.pos, "tik", .5); puls(r.plek.pos, 1.4); }
    if (!S.vz && sinds > (r.zaal ? 11 : 6) && nu - S.vzT > 15) { S.vz = true; vzZeg("verder", S.mijn); }
  },
  // goed gelezen: het ringetje kleurt goud (de zaal antwoordt meteen erna, dus zonder eigen klank)
  herkend(nu, o = null) {
    const S = this.sp, r = S.r; S.fout = 0;
    kern.oorSignaal("herkend",
 { klank: false, waar: "speech", verwacht: r.toks.join(" "), gehoord: S.laatst.slice(Math.min(S.basis, S.laatst.length)).join(" "), score: o ? o.score : S.raak.size / r.toks.length });
    return this.klaar(nu);
  },
  // niet wat er staat: de regel bloost, het ringetje schudt; twee keer achter elkaar: de voorzitter.
  // Na drie keer op dezelfde regel laten we je toch door, want het oor kan zich ook vergissen.
  nietHerkend(nu, o, gehoord) {
    const S = this.sp, r = S.r;
    S.fout = (S.fout || 0) + 1; S.foutRegel = (S.foutRegel || 0) + 1; S.misT = nu;
    kern.oorSignaal("mis", { waar: "speech", verwacht: r.toks.join(" "), gehoord: gehoord.join(" "), score: o.score });
    kern.meet("spel", { wat: "speech_mis", score: Math.round(o.score * 100), regel: S.i });
    // wat je al goed zei blijft staan: zeg je het daarna alsnog, dan telt alles sinds het begin van de regel
    Object.assign(S, { spraak: 0, stem: 0, begin: 0 });

    tekenBlad(S); setTimeout(() => { if (this.sp === S) tekenBlad(S); }, 1500);
    if (S.foutRegel >= 3) { S.foutRegel = 0; return this.klaar(nu); }
    if (S.fout >= 2 && nu - S.vzT > 10) { S.fout = 0; vzZeg(kies(["vraag", "vraag", "afronden"]), S.mijn, "houd u aan de tekst"); }
  },
  async klaar(nu) {
    const S = this.sp, r = S.r, mijn = S.mijn;
    S.klaar = true; for (let k = 0; k < r.toks.length; k++) S.raak.add(k);
    tekenBlad(S);
    const eigen = kern.staart(THREE.MathUtils.clamp(nu - (S.begin || nu) + .35, .6, 4.5));
    if (r.e) S.echo++;
    await (r.mijn ? this.zinEcho(mijn) : galm(r, eigen, mijn));
    if (mijn !== staat.bezig || this.sp !== S || !S.aan) return;
    await wacht(S.regels[S.i + 1]?.pauze ? 1300 : 250);       // een tactische pauze, waar het script die vraagt
    if (mijn === staat.bezig && this.sp === S) this.regel(S.i + 1);
  },
  // het hoogtepunt: de zaal neemt jouw zin over, zetel voor zetel, tot ze alle 150 van jou zijn (echo.js)
  async zinEcho(mijn) {
    const G = await spoor.slijtage(); if (!G || mijn !== staat.bezig) return;
    const geldig = () => mijn === staat.bezig;
    figurenReset(false); E.leeg(); blad.visible = false; kern.meet("spel", { wat: "zin_speech" });
    await E.heen(G, geldig, { toon: false }); if (!geldig()) return;
    await wacht(1400); if (geldig() && this.sp) blad.visible = true;
  },
  async speechEinde() {
    const S = this.sp; if (!S?.aan) return;
    S.aan = false; const mijn = S.mijn, duur = Math.round(klok() - S.t0);
    eindSpreken().catch(() => {});
    blad.visible = false;
    await wacht(900); if (mijn !== staat.bezig) return;
    // geroffel op de bankjes, en dan de felicitaties
    const leden = zetels.filter(z => z.soort === "lid");
    for (let k = 0; k < 140; k++) setTimeout(() => { if (mijn !== staat.bezig) return; const z = kies(leden); klank(z.pos, "bonk", .25 + Math.random() * .35); puls(z.pos, .35); }, k * 22 + Math.random() * 60);
    await wacht(3400); if (mijn !== staat.bezig) return;
    const fel = schud(Object.keys(stemmen()).filter(id => isWoord(id) && normT(stemmen()[id].woord) === "van harte gefeliciteerd")).slice(0, 5);
    if (fel.length) await this.koor("van harte gefeliciteerd", fel);
    if (this.sp === S && staat.modus === "katheder") {
      this.sp = null;
      if (staat.CAR?.aan) { await staat.VT?.speechKlaar({ alleenDenk: true }); if (staat.modus === "katheder") staat.DEEL.klaar("katheder"); return; }
      this.lees(); staat.VT?.speechKlaar();
    }
  },
  // leen je stem (ElevenLabs, demo): wat jij zegt klinkt terug in een Kamerstem; daarna zegt de Kamer haar eigen woorden in jóuw stem
  async leen() {
    audio(); this.speechStop(); stilte(); const mijn = ++staat.bezig;
    if (!kanSpreken() && !(await micAan())) { melding(navigator.onLine ? "geen microfoon" : "offline"); return; }
    stof("spreek", voorJe(3, .35), { hoogte: .2, duur: 2.4 });
    await wacht(1100); if (mijn !== staat.bezig) return;
    const klaar = new Promise(k => { this.leenKlaar = k; });
    if (!(await begSpreken({ autoStop: () => this.leenKlaar?.() }))) return;
    await Promise.race([klaar, wacht(9000)]); this.leenKlaar = null;
    const r = await eindSpreken(); if (mijn !== staat.bezig) return;
    if (!r?.eigen || r.eigen.duration < 1.2) return stil();
    // vier plekken, verspreid door de zaal: links, midden-links, midden-rechts, rechts
    const leden = zetels.filter(z => z.soort === "lid").sort((a, b) => Math.atan2(a.pos.x, -a.pos.z) - Math.atan2(b.pos.x, -b.pos.z));
    const plekken = [.12, .38, .62, .88].map(f => leden[Math.floor(f * leden.length)]?.pos).filter(Boolean);
    const wachten = setInterval(() => puls(kies(plekken), .6), 320);      // de zaal haalt adem
    const j = await fetch("/kamer/leen", { method: "POST", headers: { "Content-Type": "audio/wav" }, body: kern.wavVan(r.eigen) })
      .then(x => x.ok ? x.json() : null).catch(() => null);
    clearInterval(wachten);
    if (mijn !== staat.bezig) return;
    if (!j?.stemmen?.length) return stil();
    const dec = b64 => kern.ac.decodeAudioData(Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer).catch(() => null);
    const bufs = (await Promise.all(j.stemmen.map(dec))).filter(Boolean); if (mijn !== staat.bezig) return;
    // eerst om de beurt (de volgende valt in voor de vorige klaar is), dan alle vier tegelijk
    for (const [i, b] of bufs.entries()) {
      if (mijn !== staat.bezig) return;
      speel(b, plekken[i % plekken.length], { soort: "koor", gain: 1.35, nat: .35, ref: 2.2 }); puls(plekken[i % plekken.length], 1.8);
      await wacht(b.duration * 1000 * .8);
    }
    await wacht(1400); if (mijn !== staat.bezig) return;
    bufs.forEach((b, i) => { speel(b, plekken[i % plekken.length], { soort: "koor", gain: 1.1, nat: .5, ref: 2.2 }); puls(plekken[i % plekken.length], 2.4); });
  },
  speechStop() {
    const S = this.sp; if (!S) return;
    if (S.aan) eindSpreken().catch(() => {});
    S.aan = false; this.sp = null; blad.visible = false; zweef.userData.doel = 0; zweef.material.opacity = 0; stilte("echo");
  },
};

// ═════════════════════════════════════════════════════════════════════
//  de speeches. Eén regel = één adem. [haken] = wat de Kamer zelf al eens zei: daar antwoordt de zaal.
//  *[ster] = dat hangt niet op je blad maar in de zaal, boven wie het zei.  / = eerst een lange stilte.
// ═════════════════════════════════════════════════════════════════════
const SPEECHES = [
  { titel: "maidenspeech", onder: "± 3 minuten", tekst: `[Dank u wel, voorzitter].
[Goedemorgen].
Aan [de publieke tribune].
En aan *[de mensen thuis].
/[U kent mij] nog niet.
[Mijn moeder] zei altijd:
zeg wat je denkt. En doe wat je zegt.
/Mensen hebben [zorgen].
Over *[stikstof].
Over [klimaatverandering].
Over *[verdriet].
/En wat krijgen ze?
[Nader onderzoek].
*[Een taskforce].
[Maatwerk].
/[Voor de zomer].
*[Na de zomer].
[Voor het kerstreces].
*[Te zijner tijd].
/Voorzitter. Dit is [onacceptabel].
Het is *[ongehoord].
/[Er is geen geld], zeggen ze.
*[Het is niet anders].
/Ik vraag het kabinet, [heel kort]:
*[ja of nee]?
/[Tot slot].
Laten we [lessen trekken].
En stoppen met *[langs elkaar heen praten].
/[Dank u wel].` },
  { titel: "het debat", onder: "± 2 minuten", tekst: `[Dank u wel, voorzitter].
/[Dit kabinet]
gaf [geen antwoord op mijn vraag].
Het was een simpele vraag:
*[ja of nee].
/En wat kreeg ik?
[Zoals ik al zei].
*[Herhaling van zetten].
/[Dat klopt niet].
[Dat heb ik niet gezegd], zegt de minister.
*[Flauwekul].
/Dit is [niet normaal].
Het is een *[circus].
Een [gekkenhuis].
*[Schandalig].
/En dan zegt de minister:
[het spijt me].
*[Mijn excuses].
/Maar [ik schaam me].
[Heel kort], voorzitter.
*[Nog één vraag].
/[Hoe durft u]?
/[Dank u wel].` },
];
// versie 3: dezelfde maidenspeech, maar aan het eind staat er waarom je hier bent
const MET_ZIN = { titel: "maidenspeech", tekst: SPEECHES[0].tekst.replace(/\/\[Dank u wel\]\.$/, "/Ik sta hier om één reden.\n{zin}\n/[Dank u wel].") };
function bereidSpeech(sp) {
  const per = new Map();
  for (const [id, s] of Object.entries(stemmen())) {
    if (s.soort || s.vz || s.vlag) continue;
    const k = normT(s.woord); if (!per.has(k)) per.set(k, []); per.get(k).push(id);
  }
  const regels = [];
  for (let regel of sp.tekst.split("\n")) {
    regel = regel.trim(); if (!regel) continue;
    if (regel === "{zin}") { const t = spoor.zinTekst() || "Waarom?"; regels.push({ delen: [{ t, goud: true }], pauze: true, zaal: false, e: null, mijn: true, toks: normT(t).split(" ").filter(Boolean) }); continue; }
    const pauze = regel.startsWith("/"); if (pauze) regel = regel.slice(1).trim();
    const m = regel.match(/(\*?)\[([^\]]+)\]/), ids = m ? schud(per.get(normT(m[2])) || []) : [];
    const delen = m ? [{ t: regel.slice(0, m.index) }, { t: m[2], goud: !!ids.length }, { t: regel.slice(m.index + m[0].length) }].filter(d => d.t) : [{ t: regel }];
    let e = null;
    if (ids.length) {
      const a = ids[0], b = ids.find(id => kaal(stemmen()[id].spreker) !== kaal(stemmen()[a].spreker));
      e = { a, b: b && Math.random() < .3 ? b : null };            // één stem, soms twee; nooit een koor
    }
    regels.push({ delen, pauze, zaal: !!(m?.[1] && ids.length), e, toks: normT(delen.map(d => d.t).join(" ")).split(" ").filter(Boolean) });
  }
  return { regels };
}
// de zaal antwoordt: eerst je eigen stem van achter uit de zaal, dan één Kamerlid, soms nog een tweede, verder weg
const TERUG = V(0, 4.6, -15);
async function galm(r, eigen, mijn) {
  const ac = kern.ac, t0 = ac.currentTime + .2;
  let eind = t0, t = t0, eigenEind = t0;
  // de Kamer heeft voorrang: zegt een Kamerlid deze woorden ooit zelf, dan hoor je dát (en niet jezelf).
  // Alleen waar de Kamer zwijgt, kaatst je eigen stem terug van achter uit de zaal.
  const kamer = r.e && (r.e.a || r.e.b);
  if (kamer) eigen = null;
  if (eigen) { speel(eigen, TERUG, { over: .2, soort: "echo", gain: .85, filter: 3200, nat: 1, ref: 3, rolloff: .5 }); eind = eigenEind = t0 + eigen.duration; t = t0 + Math.min(eigen.duration * .4, .7); }
  if (r.e) {
    for (const [id, k] of [[r.e.a, 0], [r.e.b, 1]]) {
      if (!id) continue;
      const buf = await laad(id).catch(() => null); if (mijn !== staat.bezig) return;
      if (!buf) continue;
      if (k) t = Math.max(t, eigenEind + .1);                          // nooit meer dan twee stemmen tegelijk
      const s = stemmen()[id], z = k === 0 && r.zaal ? r.plek : zetelVan({ id, ...s }), over = Math.max(0, t - ac.currentTime);
      speel(buf, z.pos, { over, soort: "echo", gain: k ? 1.05 : 1.6, nat: k ? .55 : .3 }); puls(z.pos, k ? .8 : 1.4, over);
      setTimeout(() => { if (mijn === staat.bezig) naam(z.pos, kaal(s.spreker), Math.max(2.2, buf.duration + .6)); }, over * 1000);
      if (k === 0 && r.zaal) setTimeout(() => { zweef.userData.weg = klok(); }, over * 1000);
      eind = Math.max(eind, t + buf.duration * (k ? .7 : .85)); t += buf.duration * .75;
    }
  }
  await wacht(Math.max(0, eind - ac.currentTime) * 1000);       // de volgende regel verschijnt al terwijl de laatste stem uitklinkt
}
// de voorzitter grijpt in: gaat u verder, wat is uw vraag (zelden)
async function vzZeg(soort, mijn, onder = "") {
  const ids = staat.pakket.vz?.[soort]; if (!ids?.length) return;
  const sp = K.sp; if (sp) sp.vzT = klok();
  const id = kies(ids), buf = await laad(id).catch(() => null); if (!buf || mijn !== staat.bezig) return;
  const z = zetels.find(z => z.soort === "voorzitter" && Math.abs(z.pos.x) < .1) || zetels[0];
  speel(buf, z.pos, { soort: "koor", gain: 1.1, nat: .4 }); puls(z.pos, 1.8);
  noem(z.pos, "de voorzitter", Math.max(2.4, buf.duration));
  zeg(`“${stemmen()[id].tekst}”`);
  if (sp) sp.vzT = klok();
  await wacht(buf.duration * 1000 + 200);
  if (sp) sp.vzT = klok();
  setTimeout(() => { if (K.sp === sp) monitor.material.opacity = 0; }, 2500);
}
// het blad op de katheder: je kijkt omlaag om te lezen. Gelezen woorden doven, goud is wat de zaal terugzegt.
const blad = tekstVlak(.44, .22, 1024); blad.visible = false; blad.renderOrder = 6;
lessenaar.m.add(blad); blad.position.set(0, .035, .002);
function tekenBlad(S) {
  const { c, ctx, tex } = blad.userData, W = c.width, H = c.height, r = S.r || S.regels[0], vorige = S.regels[S.i - 1];
  ctx.clearRect(0, 0, W, H); ctx.textBaseline = "middle"; if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
  if (vorige) {
    ctx.font = `300 30px ${kern.SERIF}`; ctx.fillStyle = "rgba(141,134,122,.55)"; ctx.textAlign = "center";
    ctx.fillText(vorige.delen.map(d => d.t).join("").replace(/\s+/g, " "), W / 2, 42, W - 80);
  }
  if (!S.r) { ctx.font = `300 40px ${kern.SERIF}`; ctx.fillStyle = "#8d867a"; ctx.textAlign = "center"; ctx.fillText("wacht op de voorzitter…", W / 2, H / 2); tex.needsUpdate = true; blad.material.opacity = 1; return; }
  // de woorden van deze regel; wat in de zaal hangt, staat hier als ‘↑’
  const stukken = []; let k = 0;
  for (const d of r.delen) {
    if (d.goud && r.zaal) { stukken.push({ w: "↑", zaal: true }); k += normT(d.t).split(" ").filter(Boolean).length; continue; }
    for (const w of d.t.trim().split(/\s+/).filter(Boolean)) {
      if (!normT(w) && stukken.length) { stukken.at(-1).w += w; continue; }        // leestekens horen aan het woord ervoor
      const n = normT(w) ? 1 : 0; stukken.push({ w, goud: d.goud, k: n ? k : -1 }); k += n;
    }
  }
  let F = 72, regels;
  for (;;) {
    ctx.font = `${F}px ${kern.SERIF}`; regels = [[]]; let x = 0;
    for (const st of stukken) { const b = ctx.measureText(st.w + " ").width; if (x + b > W - 90 && regels.at(-1).length) { regels.push([]); x = 0; } regels.at(-1).push([st, x]); x += b; }
    if (regels.length <= 3 || F <= 44) break;
    F -= 6;
  }
  const y0 = H / 2 + 24 - (regels.length - 1) * F * 1.2 / 2;
  ctx.textAlign = "left";
  regels.forEach((rr, j) => {
    const laatst = rr.at(-1), breed = laatst[1] + ctx.measureText(laatst[0].w).width, x0 = (W - breed) / 2;
    for (const [st, x] of rr) {
      const gelezen = S.klaar || (st.k >= 0 && S.raak.has(st.k));
      const mis = klok() - (S.misT || -9) < 1.4;           // net niet herkend: de regel bloost even
      ctx.fillStyle = st.zaal ? (S.klaar ? "rgba(232,200,122,.35)" : "#e8c87a") : gelezen ? "rgba(141,134,122,.5)" : mis ? "#e0a08f" : st.goud ? "#e8c87a" : "#efe8dc";
      ctx.fillText(st.w, x0 + x, y0 + j * F * 1.2);
    }
  });
  // voortgang: een dunne lijn onderaan
  ctx.fillStyle = "rgba(239,232,220,.12)"; ctx.fillRect(60, H - 14, W - 120, 3);
  ctx.fillStyle = "rgba(232,200,122,.6)"; ctx.fillRect(60, H - 14, (W - 120) * (S.i + (S.klaar ? 1 : 0)) / S.regels.length, 3);
  tex.needsUpdate = true; blad.material.opacity = 1;
}
// het gouden woord in de zaal: het hangt boven de zetel van wie het zei, tot je het zegt; dan stijgt het weg
const zweef = tekstVlak(2.4, .42, 1024); zweef.renderOrder = 6; zweef.userData.doel = 0; scene.add(zweef);
function toonInZaal(r) {
  const s = stemmen()[r.e.a];
  r.plek = zetelVan({ id: r.e.a, ...s });
  const goud = r.delen.find(d => d.goud).t;
  schrijf(zweef, [{ tekst: goud, grootte: goud.length > 18 ? 78 : 96, serif: true, stijl: "italic", kleur: "#e8c87a" }]);
  zweef.position.copy(r.plek.pos).add(V(0, .75, 0)); zweef.userData.y = zweef.position.y;
  zweef.material.opacity = 0; zweef.userData.doel = 1; zweef.userData.weg = 0;
  camera.getWorldPosition(_p); zweef.scale.setScalar(THREE.MathUtils.clamp(zweef.position.distanceTo(_p) / 6.5, .6, 2));
  puls(r.plek.pos, 1.6);
}
function zaalTik(nu, dt) {
  const u = zweef.userData;
  if (u.weg) { const f = Math.min(1, (nu - u.weg) / 2.4); zweef.position.y = u.y + f * .6; zweef.material.opacity = (1 - f) * .95; if (f >= 1) { u.weg = 0; u.doel = 0; } }
  else zweef.material.opacity += ((u.doel ? .8 + Math.sin(nu * 2.1) * .15 : 0) - zweef.material.opacity) * Math.min(1, dt * 2.5);
  if (zweef.material.opacity > .01) kijkNaar(zweef);
}
async function voorzitter(soort, max, mijn, samen = false) {
  const v = staat.pakket.voorzitter?.[soort]; if (!v || !v.stemmen.length) return;
  const ids = schud(v.stemmen).slice(0, max), bufs = ids.map(id => laad(id).catch(() => null));
  let eind = 0;
  for (let i = 0; i < ids.length; i++) {
    const buf = await bufs[i]; if (mijn !== staat.bezig) return; if (!buf) continue;
    const z = zetelVan({ id: ids[i], ...stemmen()[ids[i]] }, "voorzitter");
    speel(buf, z.pos, { soort: "koor", nat: .4 }); puls(z.pos, 1.4);
    if (i === 0 && soort !== "tribune") kern.effect("hamer", z.pos.clone().add(V(0, -.3, 0)), .9);    // de hamer, net voor het woord
    noem(z.pos, kaal(stemmen()[ids[i]]?.spreker) + " · voorzitter");
    eind = Math.max(eind, kern.ac.currentTime + buf.duration);
    await wacht(samen ? 520 : buf.duration * 1000 + 250);
  }
  await wacht(Math.max(0, eind - kern.ac.currentTime) * 1000);
}

export {
  K, melding, zeg, stil, lessenaar, monitor, bereidSpeech, SPEECHES, toonInZaal, zweef, voorzitter, blad, tekenBlad, vzZeg,
};

// REGIE — wat er tussen de scènes gebeurt: het licht van de telefoon, het koor in de coulissen, en de vraag om jouw ene zin.
// Het is donker, maar niet zwart: elke keer dat de telefoon overgaat rolt er licht door de zaal, en terwijl de
// voorlichter praat ademt er één lamp mee met zijn stem. Licht is hier altijd geluid.
import { THREE, V, scene, puls, hoofd, gloed, klok, wacht, laad, speel, kanSpreken, begSpreken, eindSpreken, micNiveau } from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";
import * as spoor from "/kamer/vr/spoor.js";

const lamp = new THREE.Sprite(new THREE.SpriteMaterial({ map: gloed(), color: 0xffd9a0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
lamp.scale.setScalar(.5); lamp.visible = false; scene.add(lamp);
let meter = null, meet = null, stem = null, niveau = 0, laatst = 0, aan = false;

export const telefoon = {
  // de lamp staat op de vloer van de zaal, links voor je: aan de kant waar je de hoorn houdt
  begin() { aan = true; const h = hoofd(); lamp.position.copy(h).add(V(-1.5, -.55, -2.6)); lamp.visible = true; },
  rinkel(n = 0) { puls(lamp.position, 2.6 + n * .6); niveau = Math.max(niveau, .7); },
  spreekt(v) {                              // v: de stem die nu klinkt (kern.speel)
    stem = v; if (!v) return;
    meter ||= new AnalyserNode(kern.ac, { fftSize: 512 }); meet ||= new Float32Array(512); v.g.connect(meter);
  },
  einde() { aan = false; stem = null; },
  niveau: () => niveau,
  tik() {
    let doel = 0;
    if (stem && kern.actief.has(stem)) {
      meter.getFloatTimeDomainData(meet); let s = 0; for (const x of meet) s += x * x;
      doel = Math.min(1, Math.sqrt(s / meet.length) * 7);
      if (doel > .3 && klok() - laatst > .55) { laatst = klok(); if (aan) puls(lamp.position, .35 + doel * .8); }      // zijn stem tast de zaal af
    }
    niveau += (doel - niveau) * (doel > niveau ? .35 : .07);
    const o = aan ? .1 + niveau * .75 : Math.max(0, lamp.material.opacity - .02); lamp.material.opacity = o; lamp.visible = o > .004; lamp.scale.setScalar(.42 + niveau * .5);
  },
};

// ── het koor: een Kamerlid over de Kamer zelf, uit de coulissen, tussen twee scènes. Eén zin, nooit uitgelegd.
//    Zoals in de Griekse tragedie: iemand van de zaal zelf, die even opzij stapt en zegt wat er gebeurt.
const COULISSEN = [V(-6.5, 1.7, 1.2), V(6.5, 1.7, 1.2), V(-8.5, 2.2, -4), V(8.5, 2.2, -4), V(0, 3.2, -15)];
let gezegd = new Set(), partijen = {}, plek = 0;
export const koorOpnieuw = () => { gezegd = new Set(); partijen = {}; };
export function koorKies(pakket, groep, soort, n = 1) {          // wat je nog niet hoorde, en geen fractie vaker dan twee keer
  const items = pakket?.spel?.items || {}, uit = [];
  const ids = kern.schud((pakket?.spel?.groepen?.[groep] || []).filter(id => items[id] && (!soort || items[id].soort === soort) && !gezegd.has(id)))
    .sort((a, b) => (partijen[items[a].partij] || 0) - (partijen[items[b].partij] || 0));
  for (const id of ids) {
    if (uit.length >= n) break;
    const p = items[id].partij; if (p && (partijen[p] || 0) >= 2 && ids.length > n) continue;
    uit.push(id); gezegd.add(id); if (p) partijen[p] = (partijen[p] || 0) + 1;
  }
  return uit;
}
export async function koorzin(X, soort, geldig, { groep = "koor", pos = null, gain = 1.7, nat = .45 } = {}) {
  const [id] = koorKies(X.pakket(), groep, soort); if (!id) return false;
  const buf = await laad(id).catch(() => null); if (!buf || !geldig()) return false;
  const waar = pos || COULISSEN[plek++ % COULISSEN.length];
  const v = speel(buf, waar, { soort: "koor", gain, nat, ref: 3 });
  puls(waar, 2.6); for (let t = .7; t < buf.duration; t += .7) puls(waar, .9, t);      // de stem tast de zaal af: zo zie je even waar je bent
  kern.meet("spel", { wat: "koor", soort });
  const eind = klok() + buf.duration; while (klok() < eind) { await wacht(80); if (!geldig()) { try { v.bron.stop(); } catch {} return false; } }
  return true;
}

// ── jouw ene zin: hij belt, vraagt waarom, en wacht op je antwoord ──
export async function vraagZin(X, geldig, na = [], vraag = "hart_vraag") {
  await X.VT()?.bel([vraag], geldig, { altijd: true, licht: telefoon, na: { [vraag]: async () => {
    const r = await luister(geldig); if (!geldig()) return;
    const z = r && spoor.onthoud("zin", { ...r, scene: "begin" });
    if (!z) { await wacht(900); await spoor.leen(X.pakket()); }
    spoor.slijtage(); return [z ? "hart_mooi" : "hart_zelf", ...na];
  } } });
  if (!geldig()) return;
  if (!spoor.zin()) await spoor.leen(X.pakket());           // voorlichter uit in het menu: dan een geleende zin
  kern.meet("spel", { wat: "zin", geleend: !!spoor.zin()?.geleend });
}
// luisteren tot je uitgesproken bent: ruim, want over deze vraag denken mensen na (en ze haperen)
export async function luister(geldig, begin = 10, max = 20) {
  if (!kanSpreken()) { await wacht(2600); return null; }
  let tekst = "", tekstT = 0;
  if (!await begSpreken({ opDeel: t => { if (t !== tekst) { tekst = t; tekstT = klok(); } } })) return null;
  const t0 = klok(); let praat = 0, laatst = 0, sinds = 0;
  while (geldig()) {
    await wacht(80); const nu = klok();
    if (micNiveau() > .4) { praat += .08; laatst = nu; }
    const begonnen = praat > .4 || tekst;
    if (!begonnen && nu - t0 > begin) break;
    if (begonnen && nu - laatst > 1.9 && nu - tekstT > 1.2) break;
    if (tekst && nu - tekstT > 3.2) break;                   // rumoerige kamer: er komen geen woorden meer bij
    if (begonnen ? nu - (sinds ||= nu) > max : false) break;
  }
  const r = await eindSpreken();
  return geldig() && r?.eigen ? r : null;
}

// SPOOR — wat jij die avond zei. De rode draad van de carrière: één zin van jou, die in elke scène terugkomt en slijt.
//
// Alles staat alleen in het geheugen van dit apparaat, zolang de pagina open is. Er wordt niets verstuurd of bewaard.
// Zonder microfoon (of als je niets zegt) krijg je een geleende zin: iemand uit de Kamer legt je woorden in de mond.
//
// slijtage() is Alvin Luciers "I Am Sitting in a Room": je zin wordt in de zaal afgespeeld, dat wordt opgenomen en
// weer afgespeeld, en zo verder. Elke keer blijven de tonen van de zaal over en verdwijnen de woorden.
import * as kern from "/kamer/vr/kern.js";

export const ZAALTONEN = [131, 220, 349, 554, 880, 1397];
// wie iets wíl, en geen partij twee keer (clips uit het pakket, soort 'ikwil')
const GELEEND = ["17d631cfa6b16231", "34785fe2c229d8d1", "635afa72b92036b7"];
// per keer door de zaal: hoeveel kaatsing, zaaltoon en staart. Afgestemd met een spraakherkenner: na één keer versta je alles,
// na twee keer bijna alles, daarna hoort hij alleen nog 'zang en muziek'
const GENERATIES = [[.2, .12, .25], [.35, .3, .5], [.5, .5, .65], [1, 1.4, 1], [1, 2.5, 1.2]];

let lijst = [], gesleten = null;
export const wis = () => { lijst = []; gesleten = null; };
export const alles = soort => lijst.filter(x => !soort || x.soort === soort);
export const zin = () => lijst.findLast(x => x.soort === "zin") || null;
export const vragen = () => alles("vraag");
export const zorg = async pakket => zin() || await leen(pakket);        // er ís altijd een zin: de jouwe, of een geleende
// zoals hij op je blad staat (over deze vraag praten mensen soms lang)
export function zinTekst(n = 14) {
  const w = (zin()?.tekst || "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  return w.length > n ? w.slice(0, n).join(" ") + "…" : w.join(" ");
}
// de laatste woorden, los van waar het over ging: precies genoeg om bij te juichen
export function flard() {
  const z = zin(); if (!z) return null;
  const w = z.tekst.replace(/[^\p{L}\p{N}' -]+/gu, " ").trim().split(/\s+/).filter(Boolean), n = w.length >= 6 ? 3 : w.length >= 3 ? 2 : w.length;
  const deel = w.length ? Math.min(1, n / w.length + .06) : .4, sr = z.buf.sampleRate, van = Math.floor(z.buf.length * (1 - deel)), lang = z.buf.length - van;
  const buf = kern.ac.createBuffer(1, lang, sr), d = buf.getChannelData(0); d.set(z.buf.getChannelData(0).subarray(van));
  for (let i = 0; i < Math.min(lang, sr * .03); i++) d[i] *= i / (sr * .03);
  return { tekst: w.slice(-n).join(" "), buf };
}

// bewaar wat je zei; geeft null als er geen stem in zat
export function onthoud(soort, { eigen, tekst = "", scene = null, geleend = null }) {
  const buf = eigen && bijsnijden(eigen); if (!buf) return null;
  const x = { soort, buf, tekst, scene, geleend, t: kern.klok() };
  lijst.push(x); if (soort === "zin") gesleten = null;
  return x;
}
export async function leen(pakket) {
  const S = pakket?.stemmen || {}, rest = Object.keys(S).filter(i => S[i].soort === "ikwil" && S[i].duur > 1.4 && !GELEEND.includes(i));
  for (const id of [...kern.schud(GELEEND.filter(i => S[i])), ...kern.schud(rest).slice(0, 4)]) {
    try { return onthoud("zin", { eigen: await kern.laad(id), tekst: S[id].woord, geleend: id }); } catch (e) { console.warn("geleende zin", id, e); }
  }
  return null;
}

// stilte aan de randen eraf, en altijd even luid: een fluisteraar moet ook 150 zetels kunnen vullen
function bijsnijden(b) {
  const x = b.getChannelData(0), sr = b.sampleRate, stap = Math.round(sr * .02), n = Math.floor(x.length / stap), e = [];
  for (let i = 0; i < n; i++) { let s = 0; for (let j = i * stap; j < (i + 1) * stap; j++) s += x[j] * x[j]; e.push(Math.sqrt(s / stap)); }
  const top = [...e].sort((a, c) => c - a)[Math.floor(n * .05)] || 0, drempel = Math.max(.004, top * .12);
  const luid = e.filter(v => v > drempel).length * .02; if (luid < .3) return null;
  let a = e.findIndex(v => v > drempel), z = e.findLastIndex(v => v > drempel);
  a = Math.max(0, a - 5) * stap; z = Math.min(x.length, (z + 13) * stap);
  const uit = kern.ac.createBuffer(1, z - a, sr), d = uit.getChannelData(0); d.set(x.subarray(a, z));
  const rand = Math.min(Math.round(sr * .03), d.length >> 1);
  for (let i = 0; i < rand; i++) { d[i] *= i / rand; d[d.length - 1 - i] *= i / rand; }
  return even(d) && uit;
}
function even(d, doel = .1, piek = .85) {          // zelfde gemiddelde sterkte, zonder te knippen
  let s = 0, n = 0, p = 0; for (const v of d) { const a = Math.abs(v); if (a > .002) { s += v * v; n++; } if (a > p) p = a; }
  if (!n) return false;
  const g = Math.min(doel / Math.sqrt(s / n), piek / p); for (let i = 0; i < d.length; i++) d[i] *= g;
  return true;
}

// de zaal als kamer: het directe geluid, de eerste kaatsingen, een staart, en daarin de tonen die de zaal vasthoudt
function kamer(sr, [kaats, toon, staart], sec = 1.3) {
  const n = Math.round(sr * sec), b = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: sr }), d = b.getChannelData(0);
  d[0] = 1;
  for (const [ms, g] of [[19, .5], [31, .38], [44, .3], [67, .22], [93, .16]]) d[Math.round(ms / 1000 * sr)] += g * kaats;
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr; lp = lp * .7 + (Math.random() * 2 - 1) * .3;
    let v = lp * Math.exp(-t * 6) * .05 * staart;
    for (const [k, f] of ZAALTONEN.entries()) v += Math.sin(2 * Math.PI * f * t + k) * Math.exp(-t * (3 + k * .5)) * .011 * toon / (1 + k * .25);
    d[i] += v * Math.min(1, t / .012);
  }
  return b;
}
// → [heel, 1x, 2x, … 5x door de zaal]. Eén keer uitgerekend per zin
export function slijtage() {
  const z = zin(); if (!z) return Promise.resolve(null);
  return gesleten ||= (async () => {
    const uit = [z.buf], sr = z.buf.sampleRate, n = z.buf.length + Math.round(sr * 1.6);
    for (const [g, hoe] of GENERATIES.entries()) {
      const o = new OfflineAudioContext(1, n, sr), b = o.createBufferSource(), c = o.createConvolver();
      b.buffer = uit[g]; c.buffer = kamer(sr, hoe); b.connect(c).connect(o.destination); b.start();
      const r = await o.startRendering(), d = r.getChannelData(0), staart = Math.round(sr * .7);
      for (let i = 0; i < staart; i++) d[n - 1 - i] *= i / staart;
      even(d); uit.push(r);
    }
    return uit;
  })();
}

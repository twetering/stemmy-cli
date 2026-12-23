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
// ── de kern van een lang antwoord ──
// Op "waarom wil je dit eigenlijk?" zeggen mensen soms "Ik wil Nederland redden", en soms een halve minuut van alles met "zeg maar" erin.
// De zaal herhaalt dan alleen de kern: het stuk dat op zichzelf staat, met zo min mogelijk aanloop. Het hele antwoord bewaren we voor het afscheid.
const kaal = w => w.toLowerCase().normalize("NFD").replace(/[^a-z0-9'-]/g, "");
const VULSEL = new Set("eh ehm uh uhm hm nou ja tja gewoon eigenlijk ofzo enzo zeg maar weet soort beetje best wel denk even dus toch goh oke".split(" "));
const ZWAK = new Set("de het een van en of maar om te ik je we wij hij zij ze die dat dit is zijn was wil wilde kan kunnen moet moeten mag zou zouden heb hebben heeft wat als dan dus want omdat voor met in op aan bij naar uit door over tot er daar hier ook nog wel niet geen mijn onze ons zo heel meer iets".split(" "));
const START = [[/^ik wil /, 6], [/^ik wilde /, 5], [/^(om|voor) /, 3.5], [/^omdat /, 2.5], [/^(ik geloof|ik hoop|ik vind|ik droom) /, 4], [/^(we|wij) (moeten|kunnen|willen) /, 4], [/^(iedereen|niemand|mensen|nederland) /, 3], [/^(dat|zodat) /, 1.5], [/^ik /, 2]];
const VOEG = new Set("en maar want omdat zodat dus om dat die als terwijl".split(" "));
const einde = (ws, j) => j === ws.length - 1 || /[.,!?;:]$/.test(ws[j]);
function besteStuk(ws, min, max, punten) {
  let best = null, top = -1e9;
  for (let i = 0; i < ws.length; i++) for (let j = i + min - 1; j < Math.min(ws.length, i + max); j++) {
    const s = punten(ws.slice(i, j + 1).map(kaal), i, j); if (s > top) { top = s; best = [i, j]; }
  }
  return best;
}
export function kernVan(ws, max = 12) {               // [eerste, laatste] woord van de kern
  if (ws.length <= max) return [0, ws.length - 1];
  return besteStuk(ws, 3, max, (w, i, j) => {
    const zin = w.join(" ") + " ", n = w.length, inhoud = w.filter(x => x.length > 3 && !ZWAK.has(x) && !VULSEL.has(x)).length;
    let s = inhoud * 1.3 - Math.max(0, n - 8) * .5 - Math.max(0, 5 - n) * .5 - w.filter(x => VULSEL.has(x)).length * 2.2;
    s += Math.max(0, ...START.map(([p, g]) => p.test(zin) ? g : 0));
    if (einde(ws, j)) s += 3; else if (VOEG.has(kaal(ws[j + 1]))) s += 2; else s -= 1.5;
    if (i === 0 || einde(ws, i - 1)) s += 1.2;
    if (ZWAK.has(w.at(-1)) || VULSEL.has(w.at(-1))) s -= 6;
    for (let k = i; k < j; k++) if (/[.!?]$/.test(ws[k])) s -= 4;           // niet over een punt heen
    for (let k = 1; k < n; k++) if (w[k] === w[k - 1]) s -= 3;                // gehakkel
    return s;
  });
}
// twee tot vier woorden om bij te juichen: het eind van de kern, zonder kleine woordjes aan de randen
export function flardVan(ws) {
  if (ws.length <= 2) return [0, ws.length - 1];
  return besteStuk(ws, Math.min(2, ws.length), 4, (w, i, j) => {
    let s = w.filter(x => x.length > 3 && !ZWAK.has(x) && !VULSEL.has(x)).length * 2 - (w.length - 2) * .9 + j / ws.length * 2.5;
    if (j === ws.length - 1) s += 1.5;
    if (ZWAK.has(w[0]) || VULSEL.has(w[0])) s -= 3; if (ZWAK.has(w.at(-1)) || VULSEL.has(w.at(-1))) s -= 6;
    return s - w.filter(x => VULSEL.has(x)).length * 2;
  });
}
const split = t => (t || "").replace(/\s+/g, " ").trim().split(" ").filter(w => kaal(w));
const schoon = ws => { const t = ws.join(" ").replace(/[,;:]$/, ""); return t[0].toUpperCase() + t.slice(1) + (/[.!?]$/.test(t) ? "" : "."); };
// een stuk uit de opname, van woord i tot en met j. Zonder woordtijden schatten we op lengte
function stuk(x, [i, j]) {
  const n = x.ws.length, sr = x.buf.sampleRate, L = x.buf.length; let a, z;
  if (x.tijden) { const T = x.tijden; a = Math.max(i ? (T[i - 1][2] + T[i][1]) / 2 : 0, T[i][1] - .09); z = Math.min(j < n - 1 ? Math.max(T[j][2], T[j + 1][1] - .02) : L / sr, T[j][2] + .2); }
  else { const c = [0]; for (const w of x.ws) c.push(c.at(-1) + kaal(w).length + 1.5); a = c[i] / c[n] * L / sr - .08; z = c[j + 1] / c[n] * L / sr + .1; }
  a = Math.max(0, Math.floor(a * sr)); z = Math.min(L, Math.ceil(z * sr)); if (z - a < sr * .25) return x.buf;
  const b = kern.ac.createBuffer(1, z - a, sr), d = b.getChannelData(0), r = Math.round(sr * .025); d.set(x.buf.getChannelData(0).subarray(a, z));
  for (let k = 0; k < r; k++) { d[k] *= k / r; d[d.length - 1 - k] *= k / r; }
  return b;
}
async function zoekKern(x) {
  x.ws = split(x.tekst);
  if (!x.geleend && x.ws.length > 4) {               // waar valt elk woord? Dat weet ons eigen oor (in één keer, en dan weg)
    const T = await Promise.race([kern.woordTijden(x.buf), kern.wacht(6000).then(() => null)]).catch(() => null);
    if (T?.length >= 3) { x.tijden = T; x.ws = T.map(t => t[0]); }
  }
  if (!x.ws.length) return;
  const k = kernVan(x.ws), lang = k[1] - k[0] + 1 < x.ws.length || x.buf.duration > 6.5;
  x.kern = lang ? { tekst: schoon(x.ws.slice(k[0], k[1] + 1)), buf: stuk(x, k) } : { tekst: schoon(x.ws), buf: x.buf };
  const f = flardVan(x.ws.slice(k[0], k[1] + 1)), g = [f[0] + k[0], f[1] + k[0]];
  x.flard = { tekst: x.ws.slice(g[0], g[1] + 1).join(" ").replace(/[.,;:!?]+$/, ""), buf: stuk(x, g) };
}
export const kernBuf = () => zin()?.kern?.buf || zin()?.buf;

// zoals hij op je blad staat (over deze vraag praten mensen soms lang)
export function zinTekst(n = 14) {
  if (zin()?.kern) return zin().kern.tekst;
  const w = (zin()?.tekst || "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  return w.length > n ? w.slice(0, n).join(" ") + "…" : w.join(" ");
}
// de laatste woorden, los van waar het over ging: precies genoeg om bij te juichen
export function flard() {
  const z = zin(); if (!z) return null;
  if (z.flard) return z.flard;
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
  lijst.push(x); if (soort === "zin") { gesleten = null; if (kern.NIEUW) x.kernKlaar = zoekKern(x).catch(e => console.warn("kern", e)); }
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
    await z.kernKlaar;
    const b0 = z.kern?.buf || z.buf, uit = [b0], sr = b0.sampleRate, n = b0.length + Math.round(sr * 1.6); uit.heel = z.buf;       // de zaal herhaalt de kern; heel hoor je hem pas weer aan het eind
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

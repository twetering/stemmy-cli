// Wat je zegt naast wat er verwacht wordt leggen. Gedeeld door de ervaringen (app.js, spelen.js) en de oortest,
// zodat wat je op /kamer/lab/oor ziet precies is wat er in de bril gebeurt.
//
// De Echokamer hoeft niet letterlijk te transcriberen: je activeert iets wat al eens gezegd is. Dus: hoeveel van de
// verwachte woorden kwamen voorbij (in welke volgorde dan ook), met wat speling voor verspreken en verkeerd verstaan.

export const normT = t => (t || "").toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim();
export const woorden = t => normT(t).split(" ").filter(Boolean);

// bijna hetzelfde woord: gelijk, zelfde begin (5 letters), of 1 (lange woorden: 2) letters anders
export function lijkt(a, b) {
  if (a === b) return true;
  if (a.length < 4 || b.length < 4) return false;
  if (a.startsWith(b.slice(0, 5)) || b.startsWith(a.slice(0, 5))) return true;
  return afstand(a, b) <= (Math.min(a.length, b.length) >= 8 ? 2 : 1);
}
function afstand(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let v = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const w = [i];
    for (let j = 1; j <= b.length; j++) w[j] = Math.min(v[j] + 1, w[j - 1] + 1, v[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    v = w;
  }
  return v[b.length];
}
// kleine woorden die bijna altijd wel ergens voorbijkomen: tellen niet mee als bewijs
const LOS = new Set(("de het een en of in op te van voor met aan om dat die dit deze is ik u je we wij ze er dan nu ook maar wel niet al zo "
  + "over bij naar uit door als wat hoe wie zijn was heeft hebben ga gaat gaan mijn uw ons onze hun eh ehm nou ja nee").split(" "));


// dekking: welk deel van de verwachte woorden hoorden we? → { score 0..1, raak: indexen, n, inhoud: geraakte inhoudswoorden, vreemd }
export function dekking(verwacht, gehoord) {
  const v = Array.isArray(verwacht) ? verwacht : woorden(verwacht), g = Array.isArray(gehoord) ? gehoord : woorden(gehoord);
  const raak = []; let inhoud = 0;
  v.forEach((t, k) => { if (g.some(x => lijkt(x, t))) { raak.push(k); if (!LOS.has(t)) inhoud++; } });
  const vreemd = g.filter(x => !LOS.has(x) && !v.some(t => lijkt(x, t))).length;
  const nInhoud = v.filter(t => !LOS.has(t)).length;
  // de score weegt de inhoudswoorden; zonder inhoudswoorden (een kort zinnetje) tellen alle woorden
  const score = nInhoud ? inhoud / nInhoud : (v.length ? raak.length / v.length : 0);
  return { score, raak, n: v.length, inhoud, nInhoud, vreemd, gehoord: g.length };
}

// het oordeel bij een uitgesproken regel: lage drempel, want verstaan is nooit perfect en je mag je verspreken.
// 'anders' = je zei duidelijk iets (genoeg woorden) en bijna niets daarvan staat er.
export function oordeel(verwacht, gehoord, { drempel = .3 } = {}) {
  const d = dekking(verwacht, gehoord);
  const genoegGezegd = d.gehoord >= Math.min(4, Math.max(2, Math.ceil(d.n * .5)));
  const goed = d.score >= drempel || (d.nInhoud <= 2 && d.inhoud >= 1);
  return { ...d, goed, anders: !goed && genoegGezegd, leeg: d.gehoord === 0 };
}

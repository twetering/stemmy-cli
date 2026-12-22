// De drie spelen van de Echokamer: de metafoor eerst, de data als spelregel.
//
//   ontwijk  NEEN, VOORZITTER  jij bent de minister. Echte vragen vliegen op je af; vang je er een, dan heb je
//                              geantwoord en dat kost je. Ontwijk met je lijf, of met een formule die je hardop
//                              zegt (Bull & Mayer: terugkomen, niet vooruitlopen, goede vraag, zoals ik al zei,
//                              daar ga ik niet over). Daarna andersom. Wat je ontweek, landt op de tribune.
//   aanzet   DE AANZET         de Kamerpraatschool (formules nazeggen, melodie en tempo gemeten) en de dirigent:
//                              jij zegt de aanzet, wijst iemand aan, die maakt af. Tot de laatste aanzet.
//   klok     DE KLOK           (Uitstellen, nieuw) jij bent minister: stel elke eis uit tot na het zomerreces;
//                              na de zomer komt alles terug.
//   scoren   SCOREN            met je rug naar de Kamer: zeg de soundbites van collega's na, recht naar de publieke
//                              tribune; die groeit en zegt je na. Inhoud laat hem leeglopen. Daarna één zin van jezelf.
//   zomer    NA DE ZOMER       (oud) je hangt aan de rand. Je roept om hulp; het kabinet komt erop terug. Elk antwoord
//                              kost tijd. Een toezegging, een hamer, een schorsing. En dan loslaten.
//
// Alle stemmen zijn echt: Debat Direct via gehoord.de, geknipt door spel.py.
import { maakKist } from "/kamer/vr/kist.js";
import { maakOntwijk } from "/kamer/vr/scenes/ontwijk.js";
import { maakAanzet } from "/kamer/vr/scenes/aanzet.js";
import { maakZomer } from "/kamer/vr/scenes/zomer.js";
import { maakKlok } from "/kamer/vr/scenes/klok.js";
import { maakScoren } from "/kamer/vr/scenes/scoren.js";

// X: wat app.js deelt (zaal, zetels, figuren, pakket, …); zie DEEL in app.js
export function maakSpelen(X) {
  const kist = maakKist(X);          // elke scène legt in de kist wat een latere nodig heeft
  for (const maak of [maakOntwijk, maakAanzet, maakZomer, maakKlok, maakScoren]) Object.assign(kist, maak(X, kist));
  const { O, A, Z, KL, SC, gehaald, NODIG, meet, vergelijk } = kist;
  return { ontwijk: O, aanzet: A, zomer: Z, klok: KL, scoren: SC, gehaald, NODIG, meet, vergelijk };
}

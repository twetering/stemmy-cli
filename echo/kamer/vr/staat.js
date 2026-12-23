// Wat alle scènes delen en wat onderweg verandert: het pakket, de modus, het rondenummer, je lopende opname.
// Eén object, zodat elk bestand dezelfde stand ziet (een geïmporteerde let kun je niet toewijzen).
import {
  THREE, V,
} from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";

export const staat = {
  pakket: null, modus: null, opname: null,
  bezig: 0,          // rondenummer; een nieuwe actie laat oude lussen afhaken
  VT: null, CAR: null,          // de voorlichter (verteller.js) en de carrière (carriere.js); laden los
  ster: null,          // de zwevende ster van je eigen woord in Herbeleven
  DEEL: null, MODI: null, HINTS: null, bouwMenu: null,          // gevuld door app.js
};
const STRENG = () => kern.LAB || (kern.V3 && !!staat.CAR?.aan);      // speeltuin en de carrière: bij een speech moet je ongeveer zeggen wat er staat (zie K.tik)
    // bezig: rondenummer; een nieuwe actie laat oude lussen afhaken
const stemmen = () => staat.pakket.stemmen;
const _p = V(), _q = new THREE.Quaternion(), _f = V(), _u = V();
const partijVan = s => (s?.spreker || "").match(/\(([^)]*)\)\s*$/)?.[1];
const isWoord = id => { const s = stemmen()[id]; return !s.soort && !s.vlag && !s.vz; };

export {
  stemmen, partijVan, _q, STRENG, isWoord, _p, _f, _u,
};

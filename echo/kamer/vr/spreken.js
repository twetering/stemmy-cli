// Eigen stem: de spreekknop op de katheder, of A/X ingedrukt houden.
import {
  audio, stilte, knoppen3d, micAan, kanSpreken, begSpreken, eindSpreken,
} from "/kamer/vr/kern.js";
import { staat } from "/kamer/vr/staat.js";
import { KNOP, knop } from "/kamer/vr/zaal.js";
import { K, melding, zeg, stil } from "/kamer/vr/scenes/katheder.js";
knoppen3d.push({ pos: KNOP, r: .07, obj: knop, actie: () => startSpreken(true) });

// ═════════════════════════════════════════════════════════════════════
//  eigen stem: spreekknop (drukken, praten, stil zijn of nog eens drukken) of A/X ingedrukt houden
// ═════════════════════════════════════════════════════════════════════
async function startSpreken(knopModus) {
  audio();
  if (staat.opname) { if (knopModus) stopSpreken(); return; }
  if (staat.modus === "katheder" && (K.sp || K.oefenBezig)) return;
  if (!staat.modus || !staat.MODI[staat.modus].gesproken) return;
  if (!kanSpreken()) {
    if (!navigator.onLine) { melding("offline"); return; }
    if (!(await micAan())) { melding("geen microfoon"); return; }
    if (staat.modus === "katheder") K.lees();
  }
  stilte("koor"); ++staat.bezig; staat.opname = { knop: knopModus };
  const ok = await begSpreken({ opDeel: t => { if (staat.modus === "katheder") zeg(t); }, autoStop: knopModus ? () => stopSpreken() : null });
  if (!ok && staat.opname) { staat.opname = null; stil(); }
}
async function stopSpreken() {
  if (!staat.opname) return;
  staat.opname = null;
  const r = await eindSpreken();
  if (r) staat.MODI[staat.modus]?.gesproken?.(r.tekst, r.eigen);
}

export {
  startSpreken, stopSpreken,
};

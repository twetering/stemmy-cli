// ÉÉN ZIN — het hart van versie 3, los te spelen; en het afscheid aan het eind van de carrière (opt.afscheid).
// De voorlichter belt: waarom wil je dit eigenlijk? Je geeft één zin. De zaal neemt hem over, in jouw eigen stem (echo.js).
// De hamer. Niets. Dan belt hij nog één keer, en uit de tonen komt je zin terug, tot je hem hoort zoals je hem zei.
import { V, wacht, plaats, kijkOmlaag, U, stilte, invoer, eindSpreken } from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";
import * as spoor from "/kamer/vr/spoor.js";
import { telefoon, vraagZin } from "/kamer/vr/regie.js";
import { maakEcho } from "/kamer/vr/echo.js";

export function maakHart(X) {
  const E = maakEcho(X);
  const H = {
    lopen: false, vliegen: false, stralen: false, fase: null,
    async begin(opt = {}) {
      const m = X.nieuw(), geldig = () => X.bezig() === m; this.opt = opt;
      X.toonZaal(); stilte(); X.figurenReset(false); plaats(V(0, 0, 0), X.C); kijkOmlaag(-.04); U.uBasis.value = 0; E.leeg();
      if (opt.afscheid) return this.afscheid(geldig);
      spoor.wis(); this.fase = "vraag";
      await wacht(1600); if (!geldig()) return;
      await vraagZin(X, geldig); if (!geldig()) return;
      const G = await spoor.slijtage(); if (!geldig()) return;
      if (!G) return X.klaar("hart");
      await wacht(1400); if (!geldig()) return;
      this.fase = "echo"; kern.sfeer("zaal", .05);
      await E.heen(G, geldig); if (!geldig()) return;
      this.fase = "hamer"; await E.hamer(geldig); if (!geldig()) return;
      return this.terug(G, geldig);
    },
    // de carrière: de zaal is leeg. Hij hangt op. En belt dan toch nog een keer
    async afscheid(geldig) {
      this.fase = "leeg"; kern.ruimte("leeg", 2);
      if (!spoor.zin()) await spoor.leen(X.pakket());
      const G = await spoor.slijtage(); await wacht(1200); if (!geldig()) return;
      await X.VT()?.bel(["c_val", "c_einde"], geldig, { altijd: true, licht: telefoon }); if (!geldig()) return;
      await wacht(6500); if (!geldig()) return;
      if (!G) return X.klaar("hart");
      return this.terug(G, geldig);
    },
    async terug(G, geldig) {
      this.fase = "terug";
      await X.VT()?.bel(["hart_terug"], geldig, { altijd: true, licht: telefoon }); if (!geldig()) return;
      await wacht(900); if (!geldig()) return;
      await E.weer(G, geldig); if (!geldig()) return;
      this.fase = "klaar"; await wacht(3500); if (geldig()) X.klaar("hart");
    },
    tik(nu) { if (!X.carriere()) telefoon.tik(); E.tik(nu); },
    spreek(aan) { if (aan) kern.porMic(); },
    klik() {},
    stop() {
      telefoon.einde(); if (kern.neemtOp()) eindSpreken();
      E.leeg(); X.figurenReset(false); stilte("koor"); invoer.stralen = true; kern.ruimte("zaal");
      if (kern.ruis) kern.ruis.gain.setTargetAtTime(kern.bron.ruis, kern.ac.currentTime, .3);
      if (!X.carriere()) spoor.wis();
    },
  };
  return H;
}

// De gereedschapskist van de spelen: clips op hun plek, ondertitel, luisteren zonder knop, geesten, de tribune.
import {
  THREE, klok, wacht, datum, kaal, V, scene, puls, tekstVlak, schrijf, kijkNaar, laad, speel, Paneel, micAan,
  kanSpreken, begSpreken, eindSpreken, micNiveau, voorJe, bevestig, gloed,
} from "/kamer/vr/kern.js";

export function maakKist(X) {
  // tekstvlakken die niets in de diepte schrijven: onzichtbaar mogen ze niets afdekken
  const vlak = (...a) => { const m = tekstVlak(...a); m.material.depthWrite = false; return m; };
  // X: wat app.js deelt (zaal, zetels, figuren, pakket, …); zie onderaan app.js
  const P = () => X.pakket().spel;
  const it = id => P()?.items?.[id] || {};
  const groep = g => (P()?.groepen?.[g] || []).filter(id => P().items[id]);
  const normT = X.normT, mijn = () => X.bezig(), nieuw = () => X.nieuw();
  const _p = V(), _q = new THREE.Quaternion(), _f = V();
  const wie = id => { const s = it(id).spreker || ""; const r = s.match(/\(([^)]*)\)\s*$/)?.[1] || ""; return kaal(s) + (r ? " · " + (/minister|staatssecretaris/i.test(r) ? r.replace(/ van .*$/, "").toLowerCase() : r) : ""); };
  const wanneer = id => it(id).moment ? datum(it(id).moment, { month: "long", year: "numeric" }) : "";
  async function klinkt(id, pos, o = {}) {
    const buf = await laad(id).catch(() => null);
    if (!buf) return null;
    const v = speel(buf, pos, { soort: o.soort || "spel", gain: o.gain ?? 1.1, nat: o.nat ?? .35, ref: o.ref ?? 1.8, ...o });
    puls(pos, o.puls ?? 1.3, o.over || 0);
    return { buf, v };
  }

  // ── ondertitel: wat er gezegd wordt, laag voor je, met wie het zei ──
  const sub = vlak(2.3, .36, 1024); sub.renderOrder = 7; scene.add(sub);
  let subTot = 0;
  function ondertitel(tekst, klein = "", sec = 4, pos = null) {
    schrijf(sub, [{ tekst, grootte: tekst.length > 80 ? 34 : tekst.length > 45 ? 40 : 48, serif: true, stijl: "italic", max: 3, kleur: "#efe8dc", marge: 1.2 },
      ...(klein ? [{ tekst: klein, grootte: 24, kleur: "#8d867a", spatie: 3 }] : [])], { achter: "rgba(8,8,10,.55)", rond: 22 });
    sub.position.copy(pos || voorJe(1.9, -.42)); kijkNaar(sub); sub.material.opacity = .95; subTot = klok() + sec;
  }
  function subTik(dt) { if (sub.material.opacity && klok() > subTot) sub.material.opacity = Math.max(0, sub.material.opacity - dt * 1.5); }

  // ── luisteren zonder knop: je stem doorlopend verstaan (live), en weten wanneer je iets af had ──
  // de microfoon wordt in de lobby gevraagd; in de bril kan de Quest geen vraag tonen, dus hier nooit lang wachten
  const micKort = () => Promise.race([micAan(), wacht(3000).then(() => false)]);
  const oor = {
    aan: false, tekst: "", gezien: 0, spraak: 0, stil: 0, opZin: null, drempel: .3,
    async start(opZin, drempel = .3) {
      if (this.aan) return true;
      if (!kanSpreken()) return false;
      Object.assign(this, { opZin, drempel, tekst: "", gezien: 0, spraak: 0, stil: 0, aantal: 0, gevuurd: 0, laatst: 0, veranderd: 0 });
      this.aan = await begSpreken({ opDeel: t => { this.tekst = t; } });
      return this.aan;
    },
    // woorden sinds de vorige keer
    nieuw() { const w = normT(this.tekst).split(" ").filter(Boolean); return w.slice(Math.min(this.gezien, w.length)); },
    verbruik() { this.gezien = normT(this.tekst).split(" ").filter(Boolean).length; bevestig(); },
    // spraak → stilte: dan is er een zin af. Of: er kwamen woorden binnen, en daarna even niets nieuws
    tik(nu, dt) {
      if (!this.aan) return;
      const n = micNiveau(), aantal = normT(this.tekst).split(" ").filter(Boolean).length;
      if (aantal !== this.aantal) { this.aantal = aantal; this.veranderd = nu; }
      if (nu - this.laatst < 2) this.gevuurd = Math.max(this.gevuurd, aantal);       // late woorden van dezelfde zin tellen niet opnieuw
      const vuur = s => { this.laatst = nu; this.gevuurd = aantal; this.spraak = 0; this.stil = 0; this.opZin?.(s); };
      if (n > this.drempel) { this.spraak += dt; this.stil = 0; }
      else if (this.spraak > .25) { this.stil += dt; if (this.stil > .7 && nu - this.laatst > 1) return vuur(this.spraak); }
      if (aantal > this.gevuurd && nu - this.veranderd > .9 && nu - this.laatst > 2) vuur(1);
    },
    async stop() { if (!this.aan) return null; this.aan = false; this.opZin = null; return eindSpreken().catch(() => null); },
  };

  // ── een geest buiten de zetels (de minister, het kabinet, de tribune) ──
  function geest(kleur = 0xc9d4e0, schaal = 1, opacity = .5) {
    const m = new THREE.Points(X.GEEST_VORM, new THREE.PointsMaterial({ map: gloed(), size: .03, vertexColors: true, color: kleur, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
    const g = new THREE.Group(); g.add(m); m.position.y = .26; g.scale.setScalar(schaal); g.visible = false; scene.add(g);
    return { g, m };
  }
  const zacht = (() => {      // een zacht rondje, voor mist en vonken
    const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d");
    const r = x.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(.4, "rgba(255,255,255,.35)"); r.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = r; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); return t;
  })();
  function bol(kleur, r = .1) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: zacht, color: kleur, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.scale.setScalar(r * 4); scene.add(m); return m;
  }
  const GOUD = 0xe8c87a, css = (h, a) => `rgba(${h >> 16},${(h >> 8) & 255},${h & 255},${a})`;
  const tribune = { g: new THREE.Group(), mensen: [], mist: null, n: 0 };
  const minister = geest(0xd6dcef, 1.7, 0);
  const lessen = new Paneel(.46, .3, 1024);

  return {
    geest, tribune, zacht, vlak, lessen, nieuw, groep, mijn, klinkt, micKort, oor, css, GOUD, bol, subTik, _p,
    minister, it, sub, normT, P, wie,
  };
}

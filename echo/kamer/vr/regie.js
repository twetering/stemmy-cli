// REGIE — wat er tussen de scènes gebeurt. Nu: het licht van de telefoon.
// Het is donker, maar niet zwart: elke keer dat de telefoon overgaat rolt er licht door de zaal, en terwijl de
// voorlichter praat ademt er één lamp mee met zijn stem. Licht is hier altijd geluid.
import { THREE, V, scene, puls, hoofd, gloed, klok } from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";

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

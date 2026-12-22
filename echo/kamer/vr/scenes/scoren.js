// SCOREN: met je rug naar de Kamer de soundbites van collega's nazeggen, recht naar de publieke tribune.
import {
  THREE, klok, wacht, kies, schud, V, scene, U, puls, laad, speel, stilte, klank, tril, plaats, kijkOmlaag,
  kanSpreken, begSpreken, eindSpreken, micNiveau, hoofd, controllers, stof,
} from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";
import { dekking } from "/kamer/vr/match.js";

export function maakScoren(X, kist) {
  const {
    nieuw, tribune, groep, it, normT, mijn, klinkt, bol, micKort, figurenRust,
  } = kist;

  // ══════════════════════════════════════════════════════════════════════════════════════════════════
  //  V · SCOREN — met je rug naar de Kamer, je gezicht naar de mensen thuis
  // ══════════════════════════════════════════════════════════════════════════════════════════════════
  // Naar Utrecht Data School, 'Spelen met vuur' (2023): wat Kamerleden delen zijn fragmenten van zichzelf en
  // partijgenoten; hoe feller, emotioneler en sensationeler, hoe meer bereik. De Kamer als bühne.
  // Je staat achter het spreekgestoelte, maar omgedraaid: voor je de publieke tribune, de Kamer achter je rug.
  // Een succesvolle collega zegt het voor (een echte soundbite, van achteren); de zin hangt als autocue van stof
  // voor de tribune. Jij leest hem voor, recht naar de tribune. Het gaat niet om wát, maar hoe: hoe harder, feller
  // en meer met uithalen, hoe verder je zin komt en hoe voller de tribune: die zegt jou na.
  // Eén keer is het voorbeeld inhoud (procenten, een amendement): dan loopt de tribune leeg.
  // Tot slot één zin van jezelf. Fel of hard: de hele zaal zegt hem na. Inhoud: stilte.
  const SNIJ = /schand|schaam|bizar|absurd|walg|poppenkast|circus|toneel|theater|klucht|onacceptabel|onzin|ja of nee|stap op|opstappen|aftreden|naar huis|mensen thuis|den haag|elite|leugen|gelogen|lieg|hypocriet|puinhoop|chaos|schande|te gek|belachelijk|ongelooflijk|verraad|corrupt|zat\b|genoeg|nooit|niemand|iedereen/;
  const RONDES = ["verontwaardiging", "klem", "theater", "inhoud", "wijzij", "aanval"];
  const TRIBUNE = V(0, 3.3, 4.1);
  const SC = {
    fase: null, lopen: false, vliegen: false, stralen: true, schoten: [], fans: 0,
    async begin(opt = {}) {
      const m = nieuw(); this.opt = opt;
      X.toonZaal(); stilte(); plaats(V(0, 0, -.35), TRIBUNE); kijkOmlaag(.22); U.uBasis.value = .028; X.figurenReset(true);
      tribune.g.visible = true; for (const t of tribune.mensen) { t.m.material.opacity = 0; t.doel = 0; }
      tribune.mist.geometry.attributes.position.array.fill(-999); tribune.mist.geometry.attributes.position.needsUpdate = true; tribune.n = 0;
      this.volgorde = schud(tribune.mensen.map((_, i) => i)).sort((a, b) => Math.abs(tribune.mensen[a].g.position.x) - Math.abs(tribune.mensen[b].g.position.x) + (Math.random() - .5) * 3);
      Object.assign(this, { fase: "intro", schoten: [], fans: 0, ronde: 0, krachten: [], klikt: null });
      this.zetFans(3);
      // de voorbeelden: per soort een korte, voor te zeggen soundbite; één keer inhoud
      const per = {}; for (const id of groep("viraal")) (per[it(id).soort] ||= []).push(id);
      const kort = l => schud(l || []).sort((a, b) => (it(a).duur || 9) - (it(b).duur || 9) + (Math.random() - .5) * 1.5)[0];
      const al = new Set(), nieuwZin = i => !al.has(normT(it(i).zin || ""));
      this.lijst = RONDES.map(s => {
        const id = s === "inhoud" ? kort(groep("inhoud").filter(i => (it(i).duur || 9) < 7)) || kort(groep("inhoud"))
          : kort((per[s] || []).filter(nieuwZin)) || kort(groep("viraal").filter(nieuwZin));
        if (id) al.add(normT(it(id).zin || "")); return id;
      }).filter(Boolean);
      for (const id of this.lijst) laad(id).catch(() => {});
      await wacht(1800); if (m !== mijn()) return;
      for (const id of this.lijst) {
        await this.speelRonde(id, m); if (m !== mijn()) return;
        await wacht(1100); if (m !== mijn()) return;
      }
      return this.eigen(m);
    },
    // de autocue: de zin hangt van goudstof onder de tribune, tussen jou en de mensen thuis (in regels van ±24 tekens)
    cue(tekst, bij = 1) {
      this.cueWeg();
      const woorden = String(tekst).replace(/\s+/g, " ").trim().split(" "), regels = [""];
      for (const w of woorden) { const r = regels[regels.length - 1]; if (r && (r + " " + w).length > 24) regels.push(w); else regels[regels.length - 1] = r ? r + " " + w : w; }
      // op ooghoogte, net onder de tribune: je leest en kijkt de mensen thuis tegelijk aan
      const h = hoofd(), boven = h.clone().lerp(TRIBUNE, .42).setY(h.y + .1), H = .135, stap = H * 1.35;
      this.cueStof = regels.map((r, i) => stof(r, boven.clone().add(V(0, -i * stap, 0)),
        { hoogte: H, blijf: true, kap: false, gewicht: 300, spatie: .03, deeltjes: 3500, stofje: .1, kleur: 0xf0d69a }));
      this.cueBij(bij);
    },
    cueBij(b) { for (const c of this.cueStof || []) c.userData.bij(b); },
    cueWeg() {
      const cs = this.cueStof; if (!cs) return; this.cueStof = null;
      for (const c of cs) { c.userData.bij(0); setTimeout(() => { scene.remove(c); c.geometry.dispose(); c.material.dispose(); }, 2000); }
    },
    // de tribune: n mensen, vanuit het midden naar de randen; ze komen en gaan zacht (zie tik)
    zetFans(n) {
      this.fans = THREE.MathUtils.clamp(Math.round(n), 0, tribune.mensen.length);
      this.volgorde.forEach((i, k) => { tribune.mensen[i].doel = k < this.fans ? .5 + .25 * Math.random() : 0; });
    },
    applaus(n, sterk = 1, over = 0) {
      const m = mijn(), aan = this.volgorde.slice(0, Math.max(1, this.fans)).map(i => tribune.mensen[i]);
      for (let j = 0; j < n; j++) setTimeout(() => { if (m !== mijn()) return; const t = kies(aan); klank(t.g.position, "bonk", (.1 + Math.random() * .2) * sterk); puls(t.g.position, .35 * sterk); },
        over + j * (35 + 120 / (1 + n / 8)) + Math.random() * 260);
    },
    // een collega zegt het voor, van achter je; dan ben jij
    async speelRonde(id, m) {
      this.ronde++; this.fase = "voor";
      const inhoud = !groep("viraal").includes(id), p = it(id).partij;
      const achter = X.figuren.filter(f => f.z.pos.z < -2), eigen = achter.filter(f => f.z.partij === p), f = kies(eigen.length ? eigen : achter);
      f.m.material.opacity = .95;
      this.cue(it(id).zin || it(id).tekst || "", .8);
      const r = await klinkt(id, f.z.pos.clone().add(V(0, .3, 0)), { soort: "zaal", gain: 1.35, ref: 2.4, nat: .3, puls: 1.5 });
      if (!r || m !== mijn()) return;
      await wacht(r.buf.duration * 1000 + 250); if (m !== mijn()) return;
      f.m.material.opacity = X.RUST ?? .42;
      // de tribune op het voorbeeld: een soundbite landt (een paar handen), inhoud niet
      if (!inhoud) this.applaus(5, .5); else klank(TRIBUNE, "mis", .15);
      await wacht(450); if (m !== mijn()) return;
      this.fase = "jij"; this.cueBij(1); klank(hoofd().add(V(0, -.1, .6)), "tik", .35);
      const h = await this.luister(m, 9); if (m !== mijn()) return;
      this.fase = "vlucht"; this.cueWeg();
      // de voordracht telt, niet de inhoud: wel de zin (ongeveer) voorlezen, maar dan hard, met uithalen
      let kracht, dek = null, luid = 0, uithaal = 0;
      if (h.klik) kracht = .6;
      else if (!h.sprak) kracht = 0;
      else {
        dek = h.tekst ? dekking(normT(it(id).zin || it(id).tekst || ""), normT(h.tekst)).score : null;
        luid = THREE.MathUtils.clamp((h.piek - .3) / .45, 0, 1);
        uithaal = THREE.MathUtils.clamp((h.spreiding - .04) / .14, 0, 1);
        const voordracht = .65 * luid + .35 * uithaal;
        kracht = dek === null ? .15 + .75 * voordracht : dek < .3 ? .25 * voordracht : .2 + .2 * dek + .6 * voordracht;
        kracht = THREE.MathUtils.clamp(kracht, 0, 1);
      }
      kern.meet("spel", { wat: "scoor", soort: inhoud ? "inhoud" : it(id).soort, kracht: +kracht.toFixed(2), klik: !!h.klik, dek: dek === null ? null : +dek.toFixed(2), luid: +luid.toFixed(2), uithaal: +uithaal.toFixed(2) });
      this.krachten.push(kracht);
      await this.schiet(kracht, h.eigen || (h.klik ? r.buf : null), inhoud, m);
    },
    // luisteren naar één zin: tot je spreekt en weer stil bent (zonder microfoon: tot je klikt)
    async luister(m, max) {
      if (!kanSpreken()) {
        const k = await Promise.race([new Promise(res => (this.klikt = res)), wacht(max * 1000).then(() => false)]); this.klikt = null;
        return { klik: !!k };
      }
      const aan = await begSpreken({}); if (!aan) return { sprak: false };
      let spraak = 0, stil = 0, piek = 0; const t0 = klok(), niv = [];
      while (m === mijn() && klok() - t0 < max) {
        const n = micNiveau(); if (spraak > .1) piek = Math.max(piek, n);
        if (n > .26) niv.push(n);
        if (n > .26) { spraak += .05; stil = 0; } else if (spraak > .25) stil += .05;
        if (spraak > .25 && stil > .9) break;
        if (spraak === 0 && klok() - t0 > 5.5) break;
        await wacht(50);
      }
      const r = await eindSpreken().catch(() => null);
      const gem = niv.reduce((a, b) => a + b, 0) / (niv.length || 1), spreiding = Math.sqrt(niv.reduce((a, b) => a + (b - gem) ** 2, 0) / (niv.length || 1));
      return { sprak: spraak > .25, piek, spreiding, tekst: r?.tekst || "", eigen: r?.eigen ? bijgesneden(r.eigen) : null };
    },
    klik() { if (this.fase === "jij" && this.klikt) { this.klikt(true); return true; } return false; },
    spreek(aan) { if (aan) this.klik(); },
    // je zin vliegt de tribune in: hoe krachtiger, hoe verder en feller; de tribune zegt je na
    async schiet(kracht, buf, inhoud, m, finale = false) {
      const van = hoofd().add(V(0, -.2, .35)), raak = inhoud || kracht < .2 ? .55 : 1;
      const naar = TRIBUNE.clone().add(V((Math.random() - .5) * (finale ? 0 : 5), (Math.random() - .5) * .4, 0));
      const doel = van.clone().lerp(naar, raak);
      const b = bol(inhoud ? 0x9aa3b4 : 0xffd9a8, .05 + kracht * .1 + (finale ? .12 : 0)); b.material.opacity = .95; b.position.copy(van);
      const s = { b, van, naar: doel, t0: klok(), duur: .75 + (1 - kracht) * .4, valt: raak < 1 };
      this.schoten.push(s); klank(van, "tik", .5); puls(van, .8);
      for (const c of controllers) tril(c, .3 + kracht * .5, 90);
      await wacht(s.duur * 1000); if (m !== mijn()) return;
      if (raak < 1) {                         // komt niet aan: valt, en er gaan er een paar weg
        klank(doel, "mis", .45); puls(doel, .5);
        this.zetFans(this.fans - (inhoud ? 7 : 2));
        await wacht(1200); return;
      }
      puls(naar, 1 + kracht * 2.5); klank(naar, "bonk", .3 + kracht * .5);
      this.zetFans(this.fans + (finale ? 99 : Math.round(3 + kracht * 13)));
      this.applaus(Math.round(6 + kracht * 26), .6 + kracht * .6, 120);
      // de mensen thuis zeggen je na: eerst een paar, met elke ronde meer
      const n = finale ? 0 : Math.round(1 + kracht * (2 + this.ronde * .8));
      if (buf) for (let j = 0; j < n; j++) setTimeout(() => {
        if (m !== mijn()) return; const t = tribune.mensen[kies(this.volgorde.slice(0, Math.max(1, this.fans)))];
        speel(buf, t.g.position.clone().add(V(0, .5, 0)), { soort: "na", gain: .4 + kracht * .25, nat: .6, ref: 1.8, snelheid: .97 + Math.random() * .06 }); puls(t.g.position, .8);
      }, 600 + j * (300 + Math.random() * 260));
      await wacht(900 + n * 330 + (buf ? buf.duration * 1000 : 0)); if (m !== mijn()) return;
    },
    // het slot: geen voorbeeld meer. Eén zin van jezelf
    async eigen(m) {
      this.fase = "stil"; await wacht(900); if (m !== mijn()) return;
      for (const f of X.figuren) f.m.material.opacity = .12;
      U.uBasis.value = .02; klank(TRIBUNE, "tik", .5); puls(TRIBUNE, 1.2);
      if (!kanSpreken()) await micKort();
      if (m !== mijn()) return;
      if (!kanSpreken()) return this.slot(m);
      this.fase = "jij";
      const h = await this.luister(m, 9); if (m !== mijn()) return;
      this.fase = "vlucht";
      const tekst = normT(h.tekst || ""), woorden = tekst ? tekst.split(" ").length : 0;
      const fel = h.sprak && (SNIJ.test(tekst) || h.piek > .75 || (woorden && woorden <= 6 && h.piek > .5));
      kern.meet("spel", { wat: "scoren_jij", fel: !!fel, woorden });
      if (!h.sprak || !h.eigen) return this.slot(m);
      if (fel) {
        await this.schiet(1, null, false, m, true); if (m !== mijn()) return;
        // de echokamer: jouw zin van de hele tribune, en dan ook van de Kamer achter je
        const buf = h.eigen, plekken = [...this.volgorde.slice(0, 40).map(i => tribune.mensen[i].g.position), ...schud(X.figuren).slice(0, 22).map(f => f.z.pos)];
        plekken.forEach((pos, i) => setTimeout(() => {
          if (m !== mijn()) return;
          speel(buf, pos.clone().add(V(0, .4, 0)), { soort: "na", gain: .32 + i * .01, nat: .6, ref: 1.6, snelheid: .95 + Math.random() * .1 }); puls(pos, 1);
        }, 300 + i * Math.max(70, 360 - i * 12)));
        this.applaus(60, 1.2, 400);
        await wacht(300 + plekken.length * 140 + buf.duration * 1000 + 800); if (m !== mijn()) return;
      } else {
        await this.schiet(.4, null, true, m); if (m !== mijn()) return;
        for (let k = this.fans; k > 0; k -= 3) { if (m !== mijn()) return; this.zetFans(k - 3); await wacht(110); }
        await wacht(1500); if (m !== mijn()) return;
      }
      return this.slot(m);
    },
    async slot(m) {
      this.fase = "slot"; stilte(); kern.sfeer(null);
      await wacht(1800); if (m !== mijn()) return;
      await X.VT?.()?.gedachte("d_scoren", () => m === mijn());
      if (m !== mijn()) return;
      const k = this.krachten || [];
      kern.meet("spel", { wat: "scoren_einde", fans: this.fans, kracht: k.length ? +(k.reduce((a, b) => a + b, 0) / k.length).toFixed(2) : null });
      this.opruimen(); X.verbergZaal(); tribune.g.visible = false; U.uBasis.value = 0;
      await wacht(1500); if (m !== mijn()) return;
      this.fase = "uit"; X.einde(this);
    },
    tik(nu, dt) {
      figurenRust(nu);
      for (const t of tribune.mensen) {
        const o = t.m.material.opacity, d = t.doel || 0;
        if (o !== d) t.m.material.opacity = Math.abs(d - o) < .01 ? d : o + (d - o) * Math.min(1, dt * (d > o ? 2.5 : 1.2));
        if (t.m.material.opacity > 0) t.m.position.y = .26 + Math.sin(nu * 1.7 + t.fase) * .025;
      }
      for (const s of this.schoten) {
        const g = Math.min(1, (nu - s.t0) / s.duur);
        s.b.position.lerpVectors(s.van, s.naar, s.valt ? g : 1 - Math.pow(1 - g, 2)).add(V(0, Math.sin(g * Math.PI) * (s.valt ? .3 : .7) - (s.valt ? g * g * 1.2 : 0), 0));
        s.b.material.opacity = g < 1 ? .95 : Math.max(0, s.b.material.opacity - dt * 2.5);
        if (g < 1 && Math.random() < .3) puls(s.b.position, .25);
      }
      this.schoten = this.schoten.filter(s => { if (s.b.material.opacity > 0) return true; scene.remove(s.b); s.b.material.dispose(); return false; });
    },
    opruimen() {
      for (const s of this.schoten || []) { scene.remove(s.b); s.b.material.dispose(); } this.schoten = [];
      this.klikt?.(false); this.klikt = null; this.cueWeg();
    },
    stop() {
      const luistert = kern.luistert?.(); this.fase = null; if (luistert) eindSpreken().catch(() => {});
      this.opruimen(); tribune.g.visible = false; for (const t of tribune.mensen) { t.m.material.opacity = 0; t.doel = 0; }
    },
  };
  function bijgesneden(buf) {        // je opname zonder de stilte ervoor en erna
    const d = buf.getChannelData(0), sr = buf.sampleRate, drempel = .02;
    let a = 0, b = d.length - 1;
    while (a < d.length && Math.abs(d[a]) < drempel) a++;
    while (b > a && Math.abs(d[b]) < drempel) b--;
    a = Math.max(0, a - sr * .08); b = Math.min(d.length, b + sr * .25);
    if (b - a < sr * .3) return null;
    const uit = kern.ac.createBuffer(1, b - a, sr); uit.copyToChannel(d.subarray(a, b), 0); return uit;
  }

  return {
    SC,
  };
}

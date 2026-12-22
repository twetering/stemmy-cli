// DE AANZET: de Kamerpraatschool (formules nazeggen, melodie en tempo gemeten) en de dirigent.
import {
  THREE, klok, wacht, kies, schud, kaal, V, scene, U, puls, laad, speel, stilte, klank, Paneel, naam, plaats,
  kijkOmlaag, kanSpreken, begSpreken, eindSpreken, voorJe, hoofd, SERIF, SANS, stof,
} from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";

export function maakAanzet(X, kist) {
  const {
    vlak, normT, P, nieuw, groep, wie, mijn, it, klinkt, lessen, knop, micKort, oor, figurenRust, subTik, sub,
  } = kist;

  // ══════════════════════════════════════════════════════════════════════════════════════════════════
  //  II · DE AANZET — de Kamerpraatschool en de dirigent
  // ══════════════════════════════════════════════════════════════════════════════════════════════════
  const VOORTGANG = "ek-school", DREMPEL = 60, NODIG = 20;
  const voortgang = () => { try { return JSON.parse(localStorage.getItem(VOORTGANG) || "{}"); } catch { return {}; } };
  const gehaald = () => Object.values(voortgang()).filter(s => s >= DREMPEL).length;
  const scherm = vlak(1.9, .82, 1024); scherm.renderOrder = 6; scene.add(scherm);
  const autocue = vlak(2.6, .42, 1536); autocue.renderOrder = 7; scene.add(autocue);
  const keuze = new Paneel(.84, .44, 1024);

  // toonhoogte (autocorrelatie), luidheid en duur van een stem; genoeg om melodie en tempo te vergelijken
  function meet(buf) {
    const x = buf.getChannelData(0), sr = buf.sampleRate, D = Math.max(1, Math.round(sr / 16000)), n = Math.floor(x.length / D);
    const y = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < D; j++) s += x[i * D + j]; y[i] = s / D; }
    const fs = sr / D, W = Math.round(fs * .04), H = Math.round(fs * .01), lo = Math.floor(fs / 420), hi = Math.ceil(fs / 70);
    const rms = [], f0 = [];
    for (let s = 0; s + W + hi < n; s += H) { let e = 0; for (let k = 0; k < W; k++) e += y[s + k] * y[s + k]; rms.push(Math.sqrt(e / W)); }
    const max = Math.max(...rms, 1e-6);
    for (let i = 0, s = 0; i < rms.length; i++, s += H) {
      if (rms[i] < max * .12) { f0.push(NaN); continue; }
      let best = 0, bl = 0;
      for (let l = lo; l <= hi; l++) {
        let a = 0, b = 0, c = 0;
        for (let k = 0; k < W; k += 2) { const u = y[s + k], v = y[s + k + l]; a += u * v; b += u * u; c += v * v; }
        const r = a / Math.sqrt(b * c + 1e-12); if (r > best) { best = r; bl = l; }
      }
      f0.push(best > .5 ? fs / bl : NaN);
    }
    const stem = f0.map((v, i) => [v, i]).filter(([v]) => v > 0);
    if (stem.length < 5) return null;
    const med = [...stem.map(([v]) => v)].sort((a, b) => a - b)[stem.length >> 1];
    const a = stem[0][1], b = stem.at(-1)[1];
    const st = f0.slice(a, b + 1).map(v => v > 0 ? 12 * Math.log2(v / med) : NaN);
    for (let i = 0; i < st.length; i++) if (isNaN(st[i])) { let j = i; while (j < st.length && isNaN(st[j])) j++; const l = st[i - 1] ?? st[j] ?? 0, r = st[j] ?? l; for (let k = i; k < j; k++) st[k] = l + (r - l) * (k - i + 1) / (j - i + 1); i = j; }
    const env = rms.slice(a, b + 1), em = env.reduce((s, v) => s + v, 0) / env.length, es = Math.sqrt(env.reduce((s, v) => s + (v - em) ** 2, 0) / env.length) || 1;
    return { st, env: env.map(v => (v - em) / es), duur: (b - a) * H / fs, med };
  }
  const herbemonster = (a, n = 48) => Array.from({ length: n }, (_, i) => { const t = i / (n - 1) * (a.length - 1), k = Math.floor(t), f = t - k; return a[k] * (1 - f) + (a[Math.min(k + 1, a.length - 1)]) * f; });
  const corr = (a, b) => { const n = a.length, ma = a.reduce((s, v) => s + v) / n, mb = b.reduce((s, v) => s + v) / n; let x = 0, y = 0, z = 0; for (let i = 0; i < n; i++) { x += (a[i] - ma) * (b[i] - mb); y += (a[i] - ma) ** 2; z += (b[i] - mb) ** 2; } return x / Math.sqrt(y * z + 1e-9); };
  function vergelijk(ref, jij, tekst, formule) {
    const doel = normT(formule).split(" "), w = normT(tekst || "").split(" ").filter(Boolean);
    const woorden = tekst ? doel.filter(d => w.some(x => X.lijkt(x, d))).length / doel.length : null;
    if (!ref || !jij) return { score: Math.round((woorden ?? 0) * 100 * .6), woorden, tip: "Ik hoorde je stem niet goed. Nog eens, iets luider?" };
    const r = herbemonster(ref.st), j = herbemonster(jij.st);
    const rmse = Math.sqrt(r.reduce((s, v, i) => s + (v - j[i]) ** 2, 0) / r.length);
    const melodie = .5 * Math.max(0, corr(r, j)) + .5 * Math.exp(-rmse / 3.5);
    const q = jij.duur / ref.duur, tempo = Math.exp(-Math.abs(Math.log(q)) * 1.6);
    const ritme = .5 * Math.max(0, corr(herbemonster(ref.env), herbemonster(jij.env))) + .5 * tempo;
    const delen = [[.35, melodie], [.25, ritme], ...(woorden != null ? [[.4, woorden]] : [])];
    // woorden en tempo zijn poorten: de goede melodie met de verkeerde woorden, of twee keer zo snel, is geen Kamerpraat
    const score = Math.round(100 * delen.reduce((s, [g, v]) => s + g * v, 0) / delen.reduce((s, [g]) => s + g, 0)
      * (woorden != null ? .35 + .65 * Math.min(1, woorden / .8) : 1) * (.4 + .6 * Math.exp(-Math.max(0, Math.abs(Math.log(q)) - .15) * 2.5)));
    const span = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length * .9)] - s[Math.floor(s.length * .1)]; };
    const slot = a => { const n = a.length, e = a.slice(Math.floor(n * .75)), m = a.slice(Math.floor(n * .35), Math.floor(n * .65)); return e.reduce((s, v) => s + v, 0) / e.length - m.reduce((s, v) => s + v, 0) / m.length; };
    const sr = span(r), sj = span(j), er = slot(r), ej = slot(j);
    const tip = woorden != null && woorden < .6 ? `Precies dezelfde woorden: “${formule}”.`
      : q > 1.3 ? `Sneller: het Kamerlid deed er ${ref.duur.toFixed(1)} s over, jij ${jij.duur.toFixed(1)} s.`
      : q < .75 ? "Trager. Neem de tijd: die heeft de Kamer."
      : er < -1.2 && ej > 0 ? "Laat het einde zakken: het is een bewering, geen vraag."
      : er > 1.2 && ej < 0 ? "Laat het einde stijgen: het is een vraag."
      : sj < sr * .55 ? "Meer melodie: laat je stem stijgen en dalen zoals het Kamerlid."
      : sj > sr * 1.8 ? "Minder zingen: Kamertaal is vlakker."
      : score >= 80 ? "Kamerwaardig." : "Luister nog eens waar de nadruk valt.";
    return { score, woorden, melodie, ritme, q, r, j, tip };
  }
  function tekenScherm(S, uit = null, coach = "") {
    const { c, ctx, tex } = scherm.userData, W = c.width, H = c.height;
    ctx.clearRect(0, 0, W, H);
    const gl = ctx.createRadialGradient(W / 2, H * .55, 20, W / 2, H * .55, W * .55); gl.addColorStop(0, "rgba(40,48,70,.35)"); gl.addColorStop(1, "rgba(40,48,70,0)");
    ctx.fillStyle = gl; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "left"; ctx.textBaseline = "middle"; if ("letterSpacing" in ctx) ctx.letterSpacing = "3px";
    const niv = P().school[S.niveau];
    ctx.textAlign = "center"; ctx.font = `300 22px ${SANS}`; if ("letterSpacing" in ctx) ctx.letterSpacing = "9px"; ctx.fillStyle = "#8d8a84"; ctx.fillText(niv.naam.toUpperCase(), W / 2, 40);
    if ("letterSpacing" in ctx) ctx.letterSpacing = "1px";
    ctx.shadowColor = "rgba(240,230,210,.6)"; ctx.shadowBlur = 12;
    ctx.font = `200 62px ${SANS}`; ctx.fillStyle = "#f3ecdf"; ctx.fillText(S.formule, W / 2, 110, W - 80); ctx.shadowBlur = 0;
    if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
    // wie aan de beurt is: een stip, goud als de Kamer spreekt, rood als jij
    if (S.stand === "luister" || S.stand === "opname") { ctx.fillStyle = S.stand === "opname" ? "#ff6b5b" : "#e8c87a"; ctx.globalAlpha = .6 + .4 * Math.sin(klok() * 6); ctx.beginPath(); ctx.arc(W / 2, 170, 9, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; }
    if (uit?.r) {
      const x0 = 60, x1 = W - 300, y0 = 200, y1 = H - 40, ym = (y0 + y1) / 2, sy = (y1 - y0) / 18;
      ctx.strokeStyle = "rgba(239,232,220,.12)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0, ym); ctx.lineTo(x1, ym); ctx.stroke();
      for (const [a, kl] of [[uit.r, "#e8c87a"], [uit.j, "#e9ecf5"]]) { ctx.shadowColor = kl; ctx.shadowBlur = 16; ctx.strokeStyle = kl; ctx.lineWidth = 4; ctx.lineJoin = ctx.lineCap = "round"; ctx.beginPath(); a.forEach((v, i) => { const x = x0 + i / (a.length - 1) * (x1 - x0), y = ym - THREE.MathUtils.clamp(v, -9, 9) * sy; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke(); }
      ctx.shadowBlur = 0;
      // geen cijfers: twee lijnen, de zijne in goud, de jouwe in wit; als ze samenvallen, klonk je als de Kamer
      if (uit.score >= DREMPEL) { ctx.strokeStyle = "rgba(232,200,122,.5)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(W - 150, 290, 58, 0, Math.PI * 2); ctx.stroke(); }
      ctx.font = `300 30px ${SANS}`; ctx.fillStyle = "#c9c4ba"; ctx.fillText(uit.tip, (x0 + x1) / 2, H - 22, x1 - x0);
      if (coach) { ctx.font = `300 26px ${SERIF}`; ctx.fillStyle = "#c9c4ba"; ctx.fillText(coach, W - 150, 420, 280); }
    } else if (uit?.tip) { ctx.font = `300 34px ${SERIF}`; ctx.fillStyle = "#c9c4ba"; ctx.fillText(uit.tip, W / 2, 300, W - 100); }
    tex.needsUpdate = true; scherm.material.opacity = 1;
  }
  function wavVan(buf) {
    const x = buf.getChannelData(0), r = buf.sampleRate / 16000, n = Math.floor(x.length / r), ab = new ArrayBuffer(44 + n * 2), d = new DataView(ab);
    const z = (o, t) => [...t].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0)));
    z(0, "RIFF"); d.setUint32(4, 36 + n * 2, true); z(8, "WAVEfmt "); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
    d.setUint32(24, 16000, true); d.setUint32(28, 32000, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); z(36, "data"); d.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) { const v = Math.max(-1, Math.min(1, x[Math.floor(i * r)])); d.setInt16(44 + i * 2, v < 0 ? v * 32768 : v * 32767, true); }
    return new Blob([ab], { type: "audio/wav" });
  }
  let coachKan = kern.LAB;      // de stemcoach (OpenAI) alleen in de speeltuin
  // stilte voor en achter een opname weg (de opname loopt nog anderhalve seconde door na je laatste woord)
  function knipStil(buf) {
    const x = buf.getChannelData(0); let top = 0; for (let i = 0; i < x.length; i += 4) top = Math.max(top, Math.abs(x[i]));
    const d = top * .08; let a = 0, b = x.length - 1;
    while (a < b && Math.abs(x[a]) < d) a++; while (b > a && Math.abs(x[b]) < d) b--;
    const r = buf.sampleRate; if (b - a < r * .3) return null;
    return knipBuf(buf, Math.max(0, a / r - .06), Math.min(buf.duration, b / r + .12));
  }
  function knipBuf(buf, a, b) {           // een stukje van een clip (de aanzet zonder het slot)
    const sr = buf.sampleRate, i = Math.floor(a * sr), j = Math.min(buf.length, Math.floor(b * sr));
    const uit = kern.ac.createBuffer(1, Math.max(1, j - i), sr); uit.copyToChannel(buf.getChannelData(0).subarray(i, j), 0); return uit;
  }
  // de dirigeerstok: een draad van licht van je hand naar wie je aanwijst
  const stok = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(), V()]), new THREE.LineBasicMaterial({ color: 0xe8c87a, transparent: true, opacity: 0, depthWrite: false }));
  stok.frustumCulled = false; scene.add(stok);
  const halos = [];

  const A = {
    deel: null, lopen: false, vliegen: false, stralen: true,
    async begin() {
      X.toonZaal(); stilte(); U.uBasis.value = .04; X.figurenReset(true);
      plaats(V(0, 0, -.9), X.C); kijkOmlaag(-.05);
      this.deel = null; scherm.material.opacity = 0; autocue.material.opacity = 0;
      await wacht(900);
      this.dirigent();
    },
    menuRij: () => [{ tekst: "AANZETTEN", gekozen: A.deel === "dirigent", actie: () => { kern.verbergMenu(); A.dirigent(); } },
      { tekst: "OEFENEN", gekozen: A.deel === "school", actie: () => { kern.verbergMenu(); A.school(); } }],
    menuRij2: () => A.deel === "school" ? [{ tekst: A.S?.tegelijk ? "TEGELIJK" : "NA ELKAAR", gekozen: !!A.S?.tegelijk, actie: () => { A.S.tegelijk = !A.S.tegelijk; X.bouwMenu(); } },
      { tekst: "‹", actie: () => A.niveau(-1) }, { tekst: "›", actie: () => A.niveau(1) }] : null,

    // ── de school ──
    school() {
      this.stopDelen(); this.deel = "school"; nieuw(); keuze.m.visible = false;
      plaats(V(0, 0, 0), X.C); kijkOmlaag(-.2);
      const v = voortgang();
      let niv = 0; while (niv < P().school.length - 1 && this.lijstVan(niv).filter(f => (v[f] || 0) >= DREMPEL).length >= Math.min(7, this.lijstVan(niv).length)) niv++;
      this.S = { niveau: niv, i: 0, tegelijk: this.S?.tegelijk || false };
      scherm.position.set(0, 1.95, -2.1); scherm.lookAt(0, 1.6, 0);
      this.formule(0); X.bouwMenu();
    },
    lijstVan(niv) { return P().school[niv].formules.filter(f => groep("school:" + f).length); },
    niveau(d) { const S = this.S; if (!S) return; S.niveau = THREE.MathUtils.clamp(S.niveau + d, 0, P().school.length - 1); this.formule(0); },
    async formule(i) {
      const S = this.S; S.lijst = this.lijstVan(S.niveau); S.i = (i + S.lijst.length) % S.lijst.length;
      S.formule = S.lijst[S.i]; S.id = kies(groep("school:" + S.formule)); S.wie = wie(S.id); S.stand = "luister"; S.uit = null;
      this.lessenaar(); tekenScherm(S);
      const m = mijn(); const z = X.zetelVan({ id: S.id, ...it(S.id) });
      await wacht(400); if (m !== mijn() || this.S !== S) return;
      const r = await klinkt(S.id, z.pos, { gain: 1.3 });
      if (r) { naam(z.pos, kaal(it(S.id).spreker), r.buf.duration + 1); S.ref = r.buf; await wacht(r.buf.duration * 1000 + 300); }
      if (this.S === S && S.stand === "luister") { S.stand = "klaar"; tekenScherm(S); this.lessenaar(); S.pogingen = 0; this.nadoen(); }
    },
    lessenaar() {
      const S = this.S, v = voortgang(), beste = v[S.formule];
      lessen.m.position.set(-.07, 1.12, -.45); lessen.m.rotation.set(-1.22, 0, 0); lessen.m.visible = true;
      lessen.zet([{ tekst: S.formule, grootte: 44, serif: true, max: 2 }],
        [knop("LUISTER", 30, 330, 300, 120, () => this.luister()), knop("NADOEN", 352, 330, 320, 120, () => this.nadoen(), { vol: true }),
          knop("VOLGENDE", 694, 330, 300, 120, () => this.formule(S.i + 1)),
          ...(S.uit && coachKan && S.uit.score != null ? [knop("COACH", 352, 470, 320, 70, () => this.coach(), { grootte: 22, dim: true })] : [])]);
    },
    async luister() { const S = this.S; if (!S || S.stand === "opname") return; const z = X.zetelVan({ id: S.id, ...it(S.id) }); const r = await klinkt(S.id, z.pos, { gain: 1.3 }); if (r) S.ref = r.buf; },
    async nadoen() {
      const S = this.S; if (!S || S.stand === "opname") return;
      if (!kanSpreken() && !(await micKort())) { S.uit = { tip: "geen microfoon" }; tekenScherm(S, S.uit); return; }
      S.ref ||= await laad(S.id).catch(() => null);
      S.stand = "opname"; tekenScherm(S); const m = mijn(), knipper = setInterval(() => { if (S.stand === "opname") tekenScherm(S); else clearInterval(knipper); }, 120);
      if (kern.neemtOp()) { await eindSpreken().catch(() => {}); }        // nog een opname open (van de dirigent)? eerst dicht
      klank(hoofd().add(V(0, -.3, -.5)), "tik", .35); await wacht(300);
      if (m !== mijn()) return;
      const klaar = new Promise(k => { this.opKlaar = k; });
      const ok = await begSpreken({ autoStop: () => this.opKlaar?.() });
      if (!ok) { S.stand = "klaar"; klank(hoofd(), "mis"); tekenScherm(S); return; }
      if (S.tegelijk && S.ref) speel(S.ref, hoofd().add(V(0, 0, -.12)), { soort: "spel", gain: .8, nat: 0, ref: .3 });
      await Promise.race([klaar, wacht(((S.ref?.duration || 3) + 3) * 1000)]); this.opKlaar = null;
      const r = await eindSpreken();
      if (m !== mijn() || this.S !== S) return;
      S.stand = "klaar";
      const uit = vergelijk(S.ref ? meet(S.ref) : null, r?.eigen ? meet(r.eigen) : null, r?.tekst, S.formule);
      kern.oorSignaal(uit.woorden != null && uit.woorden >= .5 ? "herkend" : "mis", { waar: "aanzetten", verwacht: S.formule, gehoord: r?.tekst || "", score: uit.woorden ?? 0, klank: false });
      S.uit = uit; S.eigen = r?.eigen;
      const v = voortgang(); v[S.formule] = Math.max(v[S.formule] || 0, uit.score); localStorage.setItem(VOORTGANG, JSON.stringify(v));
      tekenScherm(S, uit); this.lessenaar();
      if (r?.eigen) speel(r.eigen, X.KATHEDER.clone().add(V(0, 3, -8)), { soort: "echo", gain: .5, nat: 1.4, filter: 3000 });
      // goed: de zaal roffelt en de volgende formule komt vanzelf; niet goed: nog eens horen en nog eens proberen (twee keer)
      if (uit.score >= DREMPEL) {
        klank(hoofd().add(V(0, .3, -1)), "ding"); puls(X.KATHEDER, 2);
        const leden = X.zetels.filter(z => z.soort === "lid");
        for (let k = 0; k < 26; k++) setTimeout(() => { if (m === mijn()) { const z = kies(leden); klank(z.pos, "bonk", .2 + Math.random() * .25); puls(z.pos, .3); } }, 600 + k * 30 + Math.random() * 60);
        setTimeout(() => { if (m === mijn() && this.S === S && S.stand === "klaar") this.formule(S.i + 1); }, 4500);
      } else if ((S.pogingen = (S.pogingen || 0) + 1) < 3) {
        setTimeout(async () => { if (m !== mijn() || this.S !== S || S.stand !== "klaar") return; await this.luister(); if (S.ref) await wacht(S.ref.duration * 1000 + 300); if (m === mijn() && this.S === S && S.stand === "klaar") this.nadoen(); }, 3500);
      }
    },
    async coach() {
      const S = this.S; if (!S?.eigen) return;
      tekenScherm(S, S.uit, "luistert…");
      const r = await fetch(`/kamer/coach?ref=${S.id}&formule=${encodeURIComponent(S.formule)}`, { method: "POST", headers: { "Content-Type": "audio/wav" }, body: wavVan(S.eigen) }).catch(() => null);
      if (!r || r.status === 503) { coachKan = false; tekenScherm(S, S.uit, ""); this.lessenaar(); return; }
      const j = await r.json().catch(() => ({}));
      tekenScherm(S, S.uit, j.tip || "");
    },

    // ── de aanzet: jij staat achter de katheder. Eerst zegt een Kamerlid hem; dan zeg jij hem, steeds opnieuw,
    //    en steeds maakt iemand anders in de zaal hem af. Hoe goed je aanzet was, hoor je aan de zaal (geroffel of gemompel).
    dirigent() {
      this.stopDelen(); this.deel = "dirigent"; nieuw(); keuze.m.visible = false;
      plaats(V(0, 0, 0), X.C); kijkOmlaag(-.1);
      for (const f of X.figuren) { const lr = X.pakket().lr?.[f.z.partij]; f.m.material.color.copy(X.lrKleur(lr)).lerp(new THREE.Color(1, 1, 1), .4); f.m.material.opacity = .3; }
      const az = P().aanzetten.filter(a => groep("aanzet:" + a.id).length >= 4);
      this.D = { rondes: [...az.filter(a => ["eens", "kantoch"].includes(a.id)), ...schud(az.filter(a => !["eens", "kantoch"].includes(a.id))).slice(0, 2)], r: -1, n: 0 };
      this.ronde();
      X.bouwMenu();
    },
    // de aanzet hangt boven de zaal, van goudstof
    cue(tekst) {
      this.cueWeg();
      this.cueStof = stof(tekst, voorJe(3.3, .5), { hoogte: tekst.length > 26 ? .13 : .16, blijf: true, kap: false, gewicht: 300, spatie: .04, deeltjes: 6000, stofje: .1, kleur: 0xf0d69a });
      this.cueDoel = 1; this.cueBij = 0;
    },
    cueWeg() { const c = this.cueStof; if (!c) return; this.cueStof = null; c.userData.bij(0); setTimeout(() => { scene.remove(c); c.geometry.dispose(); c.material.dispose(); }, 2500); },
    async ronde() {
      const D = this.D; D.r++; D.n = 0;
      if (D.r >= D.rondes.length) return this.finale();
      const a = D.rondes[D.r], m = mijn(); D.a = a; D.stand = "voor"; lessen.m.visible = false;
      D.items = schud(groep("aanzet:" + a.id)); D.gebruikt = new Set();
      for (const id of D.items) laad(id).catch(() => {});
      this.cue(`${a.tekst}…`);
      await wacht(1500); if (m !== mijn()) return;
      // het origineel: een Kamerlid zegt de aanzet, en alleen de aanzet, vanaf zijn eigen plek
      const id = D.items[0], s = it(id), z = X.zetelVan({ id, ...s }); D.voorbeeld = id; D.gebruikt.add(id);
      const buf = await laad(id).catch(() => null); if (m !== mijn()) return;
      if (buf) {
        speel(buf, z.pos, { soort: "spel", duur: (s.vanaf || 1.5) + .05, gain: 1.5, nat: .3, ref: 2.4 }); puls(z.pos, 1.8);
        const f = X.figuren.find(f => f.z === z); if (f) { f.m.material.opacity = 1; setTimeout(() => { f.m.material.opacity = .3; }, (s.vanaf || 1.5) * 1000 + 600); }
        D.ref = knipBuf(buf, 0, s.vanaf || 1.5);
        await wacht(((s.vanaf || 1.5) + .9) * 1000); if (m !== mijn()) return;
      }
      this.beurt();
    },
    // jouw beurt: zeg de aanzet (de zaal wacht; de microfoon luistert vanzelf)
    async beurt() {
      const D = this.D, m = mijn(); if (this.deel !== "dirigent" || !D) return;
      D.stand = "zeg"; this.cueDoel = 1;
      klank(hoofd().add(V(0, -.35, -.45)), "tik", .35);
      if (!kanSpreken()) await micKort();
      if (!kanSpreken() || m !== mijn()) return;          // zonder microfoon: klik, en een echte aanzet komt uit jouw mond
      const klaar = new Promise(k => { this.opKlaar = k; });
      if (!(await begSpreken({ autoStop: () => this.opKlaar?.() }))) return;
      D.opname = true;
      await Promise.race([klaar, wacht(11000)]); this.opKlaar = null;
      D.opname = false;
      if (m !== mijn() || D.stand !== "zeg") { eindSpreken().catch(() => {}); return; }
      this.antwoord(eindSpreken());
    },
    async lip() {          // zonder microfoon: een echte aanzet door jouw mond
      const D = this.D; if (D?.stand !== "zeg" || D.opname) return;
      const id = kies(D.items), buf = await laad(id).catch(() => null);
      D.stand = "lip";
      if (buf) speel(buf, hoofd().add(V(0, -.15, -.2)), { soort: "spel", duur: it(id).vanaf, gain: 1, nat: .6 });
      await wacht(Math.max(400, (it(id).vanaf || 1) * 1000 + 150)); this.antwoord(null);
    },
    async antwoord(eind) {
      const D = this.D, m = mijn(); D.stand = "af"; this.cueDoel = .3;
      const vrij = D.items.filter(id => !D.gebruikt.has(id));
      if (!vrij.length) return this.ronde();
      const id = vrij[0]; D.gebruikt.add(id);
      const p = it(id).partij, zs = X.figuren.filter(f => f.z.partij === p), f = zs.length ? kies(zs) : kies(X.figuren);
      laad(id).catch(() => {});
      const r = eind ? await eind.catch(() => null) : null; if (m !== mijn()) return;
      // jouw aanzet komt terug als echo uit de zaal, en daar meteen achteraan maakt het archief de zin af: één zin, twee monden
      const echo = r?.eigen ? knipStil(r.eigen) : null;
      if (echo) {
        speel(echo, X.C.clone().add(V(0, 2.2, -1.5)), { soort: "echo", gain: 1.5, nat: .55, ref: 3 }); puls(X.C, 1.2);
        await wacht(Math.max(0, echo.duration * 1000 - 40)); if (m !== mijn()) return;
      }
      await this.afmaken({ id, f }); if (m !== mijn()) return;
      // geen cijfer: de zaal laat horen hoe je aanzet klonk
      let score = 55;
      if (r?.eigen && D.ref) score = vergelijk(meet(D.ref), meet(r.eigen), r.tekst, D.a.tekst).score;
      await this.oordeel(score, f); if (m !== mijn()) return;
      if (r?.eigen && D.n === 1 && coachKan) this.coachAanzet(r.eigen);
      D.n++;
      await wacht(700); if (m !== mijn()) return;
      if (D.n >= 4) return this.ronde();
      this.beurt();
    },
    async afmaken(k) {
      const s = it(k.id), pos = k.f.z.pos.clone().add(V(0, .2, 0));
      k.f.m.material.opacity = 1; k.f.m.material.color.set(0xffe0a0);
      const r = await klinkt(k.id, pos, { vanaf: s.vanaf, gain: 1.45, ref: 2.6, rolloff: .7, puls: 1.6 });
      if (r) await wacht(Math.max(0, r.buf.duration - (s.vanaf || 0)) * 1000);
      k.f.m.material.color.copy(X.lrKleur(X.pakket().lr?.[k.f.z.partij])).lerp(new THREE.Color(1, 1, 1), .4); k.f.m.material.opacity = .3;
    },
    // de zaal oordeelt: een stellige aanzet krijgt geroffel op de bankjes, een slappe gemompel
    async oordeel(score, f) {
      const leden = X.zetels.filter(z => z.soort === "lid"), m = mijn();
      if (score >= 68) {
        const dicht = leden.filter(z => z.pos.distanceTo(f.z.pos) < 4.5), n = score >= 80 ? 60 : 34;
        klank(f.z.pos, "ding", .35);
        for (let k = 0; k < n; k++) setTimeout(() => { if (m !== mijn()) return; const z = kies(Math.random() < .6 && dicht.length ? dicht : leden); klank(z.pos, "bonk", .2 + Math.random() * .3); puls(z.pos, .35); }, k * 26 + Math.random() * 60);
        await wacht(n * 26 + 500);
      } else if (score >= 45) {
        for (let k = 0; k < 7; k++) setTimeout(() => { if (m !== mijn()) return; const z = kies(leden); klank(z.pos, "bonk", .15); puls(z.pos, .25); }, k * 140 + Math.random() * 90);
        await wacht(1200);
      } else {
        for (let k = 0; k < 4; k++) { const z = kies(leden); setTimeout(() => { if (m === mijn()) klank(z.pos, "mis", .35); }, k * 260); }
        await wacht(1300);
      }
    },
    // de coach (Astra) luistert één keer per aanzet mee; zijn tip ligt op je katheder, waar je omlaag kijkt
    async coachAanzet(eigen) {
      const D = this.D, a = D.a;
      const r = await fetch(`/kamer/coach?soort=aanzet&ref=${D.voorbeeld}&formule=${encodeURIComponent(a.tekst)}`, { method: "POST", headers: { "Content-Type": "audio/wav" }, body: wavVan(eigen) }).catch(() => null);
      if (!r || r.status === 503) { coachKan = false; return; }
      const j = await r.json().catch(() => ({}));
      if (!j.tip || this.D !== D || D.a !== a) return;
      lessen.m.position.set(-.07, 1.12, -.45); lessen.m.rotation.set(-1.22, 0, 0); lessen.m.visible = true;
      lessen.zet([{ tekst: j.tip, grootte: 46, gewicht: 300, kleur: "#ead9b0", max: 3 }], []);
    },
    async finale() {
      const D = this.D; D.stand = "finale"; const m = mijn();
      for (const f of X.figuren) { f.m.material.color.set(0xd8d2c8); f.m.material.opacity = .08; }
      this.cue("Willen jullie meer of…");
      // alle geesten kijken naar jou, de zaal wordt lichter, en wacht
      for (let k = 0; k < 30; k++) { if (m !== mijn()) return; for (const f of X.figuren) f.m.material.opacity = .08 + k / 30 * .5; await wacht(80); }
      const ac = kern.ac, o = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = 55; o2.frequency.value = 55.7; g.gain.value = 0; o.connect(g); o2.connect(g); g.connect(kern.uit); o.start(); o2.start();
      g.gain.setTargetAtTime(.09, ac.currentTime, 2);
      D.drone = { o, o2, g };
      await oor.stop();
      let r = null;
      if (kanSpreken()) {
        const klaar = new Promise(k => { this.opKlaar = k; });
        if (await begSpreken({ autoStop: () => this.opKlaar?.() })) { await Promise.race([klaar, wacht(12000)]); r = await eindSpreken().catch(() => null); }
      } else await wacht(9000);
      this.opKlaar = null; if (m !== mijn()) return;
      g.gain.setTargetAtTime(0, ac.currentTime, .4); setTimeout(() => { try { o.stop(); o2.stop(); } catch {} }, 2000);
      this.cueDoel = 0;
      const tekst = r?.tekst?.trim();
      if (r?.eigen && (tekst || r.eigen.duration > .6)) {       // wat jij zei, uit honderd monden
        const zs = schud(X.figuren).slice(0, 28);
        zs.forEach((f, i) => { const v = speel(r.eigen, f.z.pos, { soort: "koor", over: Math.random() * .35, snelheid: .92 + Math.random() * .16, gain: .5, nat: .6, ref: 2 }); puls(f.z.pos, 1.2, .1); f.m.material.opacity = .9; });
        await wacht(r.eigen.duration * 1000 + 2200);
      } else await wacht(1500);
      if (m !== mijn()) return;
      X.einde(this);
    },
    tik(nu, dt) {
      figurenRust(nu); subTik(dt);
      if (this.cueStof) { this.cueBij += ((this.cueDoel ?? 1) - this.cueBij) * Math.min(1, dt * 2); this.cueStof.userData.bij(this.cueBij); }
      if (this.deel === "school") this.schoolTik?.(nu, dt);
    },
    klik(ray) {
      const D = this.D;
      if (this.deel !== "dirigent" || !D) return false;
      if (D.stand === "zeg" && !D.opname) this.lip();
      return true;
    },
    spreek(aan) {
      if (this.deel === "school" && aan) return this.nadoen();
      if (this.deel === "dirigent" && aan && this.D?.stand === "zeg" && !this.D.opname) this.lip();
    },
    toets(k) { if (k === "arrowright" && this.S) this.formule(this.S.i + 1); if (k === "arrowleft" && this.S) this.formule(this.S.i - 1); },
    stopDelen() {
      const luisterde = oor.aan; oor.stop(); if (!luisterde && kern.neemtOp()) eindSpreken().catch(() => {});
      stilte(); lessen.m.visible = false; scherm.material.opacity = 0; autocue.material.opacity = 0; sub.material.opacity = 0; stok.material.opacity = 0; this.cueWeg?.();
      for (const h of halos) { scene.remove(h); h.material.dispose(); } halos.length = 0;
      if (this.D?.drone) { try { this.D.drone.o.stop(); this.D.drone.o2.stop(); } catch {} }
      if (this.opKlaar) { this.opKlaar(); this.opKlaar = null; }
      this.D = null; this.S = null; X.figurenReset(true);
    },
    stop() { this.stopDelen(); keuze.m.visible = false; this.deel = null; },
  };

  return {
    A, gehaald, NODIG, meet, vergelijk,
  };
}

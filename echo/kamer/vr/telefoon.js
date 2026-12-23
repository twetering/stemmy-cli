// OP JE TELEFOON — zonder bril, maar wel erin: de telefoon is een raam op de Kamer. Draai hem om je heen en je kijkt rond.
//
//   kijken   de bewegingssensor (iOS vraagt daar één keer toestemming voor, in dezelfde tik als 'start'); slepen kan ook
//   kiezen   tikken
//   lopen    een duimstokje linksonder, alleen als er iets te lopen valt
//   spreken  een ronde knop rechtsonder, ingedrukt houden (in de carrière luistert de scène meestal vanzelf)
//   ☰ en ✕   menu en terug, rechtsboven
// Los te halen: zonder dit bestand werkt slepen en tikken nog steeds.
import { THREE, invoer, gyro, bijTik, bijStart, menu, verbergMenu, actiefSpel, loop, renderer, klok } from "/kamer/vr/kern.js";
import * as kern from "/kamer/vr/kern.js";
import { knop as spreekknop } from "/kamer/vr/zaal.js";

const STIJL = `
canvas#zaal { touch-action:none; -webkit-user-select:none; user-select:none; -webkit-touch-callout:none; }
#tel { position:fixed; inset:0; z-index:4; pointer-events:none; font-family:inherit; }
#tel[hidden] { display:none; }
#tel button, #tel .stok { position:absolute; pointer-events:auto; touch-action:none; -webkit-user-select:none; user-select:none; -webkit-tap-highlight-color:transparent;
  border:1px solid rgba(243,236,224,.28); background:rgba(12,10,8,.28); color:rgba(243,236,224,.8); border-radius:50%; padding:0; display:grid; place-items:center; }
#tel .klein { width:44px; height:44px; font-size:17px; top:calc(12px + env(safe-area-inset-top)); }
#tel .klein svg { width:20px; height:20px; }
#hud { bottom:calc(42px + env(safe-area-inset-bottom)); width:38vw; letter-spacing:.1em; white-space:normal; }
#tel .menu { right:calc(66px + env(safe-area-inset-right)); } #tel .terug { right:calc(14px + env(safe-area-inset-right)); }
#tel .spreek { width:76px; height:76px; right:calc(22px + env(safe-area-inset-right)); bottom:calc(26px + env(safe-area-inset-bottom)); transition:background .15s, transform .15s; }
#tel .spreek svg { width:26px; height:26px; }
#tel .spreek.aan { background:rgba(232,200,122,.55); transform:scale(1.08); }
#tel .stok { width:104px; height:104px; left:calc(20px + env(safe-area-inset-left)); bottom:calc(22px + env(safe-area-inset-bottom)); opacity:0; transition:opacity .5s; pointer-events:none; }
#tel .stok.mag { opacity:1; pointer-events:auto; }
#tel .stok i { width:40px; height:40px; border-radius:50%; background:rgba(243,236,224,.35); }`;

document.head.appendChild(Object.assign(document.createElement("style"), { textContent: STIJL }));
const tel = Object.assign(document.createElement("div"), { id: "tel", hidden: true });
tel.innerHTML = `<button class="klein menu" aria-label="Menu"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M5 7.5h14M5 12h14M5 16.5h14"/></svg></button><button class="klein terug" aria-label="Terug"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg></button><div class="stok" aria-label="Lopen"><i></i></div>
<button class="spreek" aria-label="Ingedrukt houden om te spreken"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg></button>`;
document.body.appendChild(tel);
const $ = s => tel.querySelector(s), knop = $(".spreek"), stok = $(".stok"), dop = $(".stok i");
for (const d of spreekknop.children) d.visible = false;          // één spreekknop is genoeg: de grote onder je duim
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));

$(".menu").addEventListener("click", () => menu.m.visible ? verbergMenu() : invoer.menu());
$(".terug").addEventListener("click", () => invoer.terug());
let praat = false;
const spreek = aan => { if (aan === praat) return; praat = aan; knop.classList.toggle("aan", aan); invoer.spreek(aan); };
knop.addEventListener("pointerdown", e => { e.preventDefault(); knop.setPointerCapture(e.pointerId); spreek(true); });
for (const s of ["pointerup", "pointercancel"]) knop.addEventListener(s, () => spreek(false));
tel.addEventListener("contextmenu", e => e.preventDefault());

const loopt = { id: null, x: 0, y: 0 };
const duim = e => {
  const r = stok.getBoundingClientRect(), v = new THREE.Vector2(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2).clampLength(0, 34);
  loopt.x = v.x / 34; loopt.y = -v.y / 34; dop.style.transform = `translate(${v.x}px,${v.y}px)`;
};
stok.addEventListener("pointerdown", e => { e.preventDefault(); stok.setPointerCapture(e.pointerId); loopt.id = e.pointerId; duim(e); });
stok.addEventListener("pointermove", e => { if (e.pointerId === loopt.id) duim(e); });
for (const s of ["pointerup", "pointercancel"]) stok.addEventListener(s, () => { loopt.id = null; loopt.x = loopt.y = 0; dop.style.transform = ""; });

// de telefoon als raam: stand van het toestel → waar je kijkt. Zonder rol: de horizon blijft recht
const e_ = new THREE.Euler(), q_ = new THREE.Quaternion(), naarVoren = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), scherm = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), v_ = new THREE.Vector3();
let gehoord = 0;
function draait(e) {
  if (e.alpha == null && e.beta == null) return;
  const R = Math.PI / 180, hoek = (screen.orientation?.angle ?? window.orientation ?? 0) * R;
  e_.set((e.beta || 0) * R, (e.alpha || 0) * R, -(e.gamma || 0) * R, "YXZ"); q_.setFromEuler(e_).multiply(naarVoren).multiply(scherm.setFromAxisAngle(Z, -hoek));
  v_.set(0, 0, -1).applyQuaternion(q_); const plat = Math.hypot(v_.x, v_.z);
  if (plat > .08) gyro.yaw = Math.atan2(-v_.x, -v_.z);                    // recht omhoog of omlaag heeft geen richting
  gyro.pitch = Math.atan2(v_.y, plat);
  if (++gehoord === 3) { gyro.y0 = -gyro.yaw; gyro.p0 = -gyro.pitch; gyro.aan = true; }     // hoe je hem nu vasthoudt, is recht vooruit
}
let gevraagd = false, dicht = false;
async function kijkAan() {
  if (gevraagd) return; gevraagd = true;
  try { if (typeof DeviceOrientationEvent !== "undefined" && DeviceOrientationEvent.requestPermission && await DeviceOrientationEvent.requestPermission() !== "granted") { dicht = true; return; } }
  catch { dicht = true; return; }
  removeEventListener("deviceorientation", draait); addEventListener("deviceorientation", draait);
}
let slot = null;
const wakker = async () => { try { if (actiefSpel.aan && document.visibilityState === "visible") slot = await navigator.wakeLock?.request("screen"); } catch {} };
document.addEventListener("visibilitychange", () => { wakker(); if (document.visibilityState === "visible" && kern.ac?.state !== "running") kern.ac?.resume?.().catch(() => {}); });
bijTik.push(kijkAan);
bijStart.push(() => {
  kern.sessieGeluid(kern.stem.mic ? "play-and-record" : "playback");      // iOS: ook geluid met het schuifje op stil
  setTimeout(() => { wakker(); if (dicht) kern.hud("sleep om rond te kijken · tik = kiezen"); }, 500);
});

let vorig = klok();
(function tik() {
  const nu = klok(), dt = Math.min(.1, nu - vorig); vorig = nu;
  if (tel.hidden === actiefSpel.aan) { tel.hidden = !actiefSpel.aan; if (tel.hidden) { slot?.release?.().catch(() => {}); slot = null; spreek(false); } }
  stok.classList.toggle("mag", !!invoer.lopen);
  if (loopt.id !== null && actiefSpel.aan) loop(loopt.x, loopt.y, dt);
  requestAnimationFrame(tik);
})();

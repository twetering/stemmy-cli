// De lobby: ECHOKAMER van lichtdeeltjes die samenwaaien, zacht flonkeren en wijken voor je muis.
// En de hulp achter het vraagteken.
const c = document.getElementById("kop"), x = c.getContext("2d"), lobby = document.getElementById("lobby");
const hulp = document.getElementById("hulp");
document.getElementById("hulpknop").addEventListener("click", () => { hulp.hidden = false; });
hulp.addEventListener("click", () => { hulp.hidden = true; });
addEventListener("keydown", e => { if (e.key === "Escape") hulp.hidden = true; });

// een zacht lichtje, één keer getekend
const gloed = (() => {
  const g = document.createElement("canvas"); g.width = g.height = 32; const k = g.getContext("2d");
  const r = k.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, "rgba(236,241,255,1)"); r.addColorStop(.25, "rgba(220,230,255,.55)"); r.addColorStop(1, "rgba(200,215,255,0)");
  k.fillStyle = r; k.fillRect(0, 0, 32, 32); return g;
})();

let stof = [], t0 = 0, muis = null, dpr = 1;
async function bouw() {
  await Promise.race([document.fonts.load('200 100px "Geist"'), new Promise(r => setTimeout(r, 2500))]).catch(() => {});
  if (lobby.hidden || !c.clientWidth || !c.clientHeight) return;        // verborgen: niets te tekenen
  dpr = Math.min(2, devicePixelRatio || 1);
  const W = c.width = Math.round(c.clientWidth * dpr), H = c.height = Math.round(c.clientHeight * dpr);
  const o = document.createElement("canvas"); o.width = W; o.height = H; const k = o.getContext("2d");
  let F = H * .62;
  const zet = () => { k.font = `200 ${F}px "Geist",system-ui,sans-serif`; if ("letterSpacing" in k) k.letterSpacing = `${Math.round(F * .42)}px`; };
  zet(); while (k.measureText("ECHOKAMER").width > W * .94 && F > 10) { F *= .95; zet(); }
  k.fillStyle = "#fff"; k.textAlign = "center"; k.textBaseline = "middle"; k.fillText("ECHOKAMER", W / 2 + F * .21, H / 2);
  const d = k.getImageData(0, 0, W, H).data;
  let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 80) n++;
  const stap = Math.max(1.5, Math.sqrt(n / 2400));        // weinig, fijn stof: de letters moet je zelf zien
  stof = [];
  for (let y = 0; y < H; y += stap) for (let xx = 0; xx < W; xx += stap) {
    if (d[(Math.floor(y) * W + Math.floor(xx)) * 4 + 3] <= 80) continue;
    const a = Math.random() * Math.PI * 2, r = (.3 + Math.random()) * W * .5;
    stof.push({ x: xx + (Math.random() - .5) * stap, y: y + (Math.random() - .5) * stap, sx: W / 2 + Math.cos(a) * r, sy: H / 2 + Math.sin(a) * r * .5,
      r: Math.random(), f: Math.random() * 7, dx: 0, dy: 0, m: .6 + Math.random() * .9 });
  }
  t0 = performance.now() / 1000;
}
c.addEventListener("pointermove", e => { const b = c.getBoundingClientRect(); muis = [(e.clientX - b.left) * dpr, (e.clientY - b.top) * dpr]; });
c.addEventListener("pointerleave", () => { muis = null; });
lobby.addEventListener("pointermove", e => { if (e.target !== c) muis = null; });

function teken() {
  requestAnimationFrame(teken);
  if (lobby.hidden || !stof.length) return;
  const nu = performance.now() / 1000, t = nu - t0;
  x.clearRect(0, 0, c.width, c.height); x.globalCompositeOperation = "lighter";
  const R = 70 * dpr;
  for (const p of stof) {
    const g = Math.min(1, Math.max(0, (t - p.r * 1.6) / 2.4)), e = 1 - Math.pow(1 - g, 3);
    let px = p.sx + (p.x - p.sx) * e, py = p.sy + (p.y - p.sy) * e;
    px += Math.sin(nu * .6 + p.f * 3) * .7 * dpr; py += Math.cos(nu * .5 + p.f * 2) * .7 * dpr;
    if (muis) {          // wijken voor je hand, en langzaam terugkomen
      const ax = px + p.dx - muis[0], ay = py + p.dy - muis[1], d2 = ax * ax + ay * ay;
      if (d2 < R * R) { const d = Math.sqrt(d2) || 1, k = (1 - d / R) * 3.2 * dpr; p.dx += ax / d * k; p.dy += ay / d * k; }
    }
    p.dx *= .94; p.dy *= .94;
    const a = (.15 + .6 * Math.pow(.5 + .5 * Math.sin(nu * 1.3 + p.f * 9), 3)) * (.3 + .7 * e);
    const s = (.55 + (1 - e) * 2.5) * p.m * dpr;
    x.globalAlpha = a; x.drawImage(gloed, px + p.dx - s * 1.5, py + p.dy - s * 1.5, s * 3, s * 3);
  }
  x.globalAlpha = 1; x.globalCompositeOperation = "source-over";
}
bouw(); teken();
let rt = 0; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(bouw, 250); });
new MutationObserver(() => { if (!lobby.hidden) bouw(); }).observe(lobby, { attributes: true, attributeFilter: ["hidden"] });

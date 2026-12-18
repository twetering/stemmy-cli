"""Trailer van De Tweede Echokamer: neemt de echte ruimtes op (headless Chrome, beeld + geluid uit de mengbus).

Elke scène wordt los geladen en van buitenaf geregisseerd via window.ek.film (app.js, #film).
Per scène komen er JPEG-frames met tijdstempels en een webm met precies wat je in de ruimte hoort.
Daarna knipt `monteer()` alles met ffmpeg tot één film van maximaal een minuut.

  venv/bin/python -m echo.kamer.trailer opnemen [scène ...]
  venv/bin/python -m echo.kamer.trailer monteer
"""
from __future__ import annotations

import asyncio
import base64
import json
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import websockets

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
URL = "https://echokamer.stemmy.nl/kamer/vr/#film"
UIT = Path(__file__).resolve().parent / "data" / "trailer"      # valt onder echo/kamer/.gitignore (data/)
B, H = 1920, 1080
POORT = 9334

# gedeeld begin van elke scène: wachten op het archief, geluid aan, lobby weg, opname klaarzetten
BEGIN = """
for (let i = 0; i < 120 && !(window.ek && ek.pakket()?.stemmen); i++) await new Promise(r => setTimeout(r, 250));
window.W = ms => new Promise(r => setTimeout(r, ms));
window.F = ek.film; window.K = ek.kern; K.audio(); await K.ac.resume();
document.getElementById('lobby').hidden = true; K.actiefSpel.aan = true;
window.KAAL = () => { F.verbergMenu(); F.hintTekst.left = []; F.hintTekst.right = []; F.toonHints(0); for (const e of document.querySelectorAll('#hud,#toast,.toast')) e.hidden = true; };
window.KOOR = w => { const v = ek.pakket().voorbeelden.find(x => x.woord === w); return ek.K.koor(v.woord, v.stemmen); };
window.REGEL = (t, y, o = {}) => { const p = F.voorJe(o.ver ?? 4.6, y); p.y = K.camera.getWorldPosition(new K.THREE.Vector3()).y + (y - 1.6); return F.stof(t, p, { hoogte: o.h ?? .3, duur: o.duur ?? 4.2, spatie: .3, deeltjes: 9000, ...o }); };
window.DRAAI = (snel, tot) => { const t0 = performance.now(); const f = () => { K.rig.rotation.y += snel; if (performance.now() - t0 < tot) requestAnimationFrame(f); }; f(); };
const d = K.ac.createMediaStreamDestination(); K.meng.connect(d);
window.REC = new MediaRecorder(d.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 192000 }); window.STUK = [];
REC.ondataavailable = e => STUK.push(e.data);
"""

# per scène: (voorbereiding, actie die tijdens de opname loopt, seconden)
SCENES = {
    "open": ("""ek.start('katheder'); await W(1500); KAAL(); F.lessenaarWeg(); F.U.uBasis.value = .07; F.kijkOmlaag(.02); K.stilte();""",
             """DRAAI(-.0004, 99999);
             await W(500); F.vz('open'); await W(2600);
             REGEL('Ervaar hoe het is', 1.32, { duur: 4.6 }); REGEL('om Kamerlid te zijn', .9, { duur: 4.6 });
             await W(4800); KOOR('dank u wel voorzitter'); await W(900);
             REGEL('Geef je eigen maiden speech', 1.1, { duur: 4.4 });""", 15),
    "ontwijk": ("""ek.start('ontwijk'); const O = ek.SP.ontwijk; for (let i = 0; i < 160 && O.fase !== 'vragen'; i++) await W(250);
                KAAL(); O.t0 = K.klok() - 30; O.volgende = K.klok() + .3;""",
                """const c = K.camera, t0 = performance.now();
                (function zwaai() { const t = (performance.now() - t0) / 1000; c.position.x = .55 * Math.sin(t * 1.25); c.position.y = 1.6 - .28 * Math.max(0, Math.sin(t * .9 + 1)); if (t < 30) requestAnimationFrame(zwaai); })();
                await W(1200); REGEL('Ontwijk lastige Kamervragen', 1.25, { duur: 4.2, ver: 4 });""", 13),
    "gehoor": ("""ek.start('gehoor'); await W(1800); KAAL(); ek.G.nieuweRonde(); await W(2500);""",
               """DRAAI(.0005, 99999); await W(1000);
               REGEL('Hoor je links of rechts?', .55, { duur: 4.4 }); await W(6200); ek.G.vind();""", 12),
    "archief": ("""ek.start('archief'); await W(1500); ek.A.ordening('partijen'); await W(4500); ek.A.zetWoorden(true); await W(2500); KAAL();
                K.rig.position.add(new ek.kern.THREE.Vector3(0, 0, -2.5)); F.kijkOmlaag(0);""",
                """REGEL('Dwaal door een kakofonie', 1.34, { duur: 4.4, ver: 6, h: .26 }); REGEL('van Kamerclichés', 1.04, { duur: 4.4, ver: 6, h: .26 });

                const t0 = performance.now(); (function vlieg() { K.rig.position.z -= .009; K.rig.rotation.y += .0007; if (performance.now() - t0 < 30000) requestAnimationFrame(vlieg); })();""", 12),


    "slot": ("""ek.start('katheder'); await W(1500); KAAL(); F.lessenaarWeg(); F.U.uBasis.value = .04; F.kijkOmlaag(.02); K.stilte();""",

             """DRAAI(.0003, 99999); KOOR('echokamer'); await W(2600);
             const t = REGEL('De Tweede Echokamer', 1.56, { blijf: true, h: .34, gewicht: 200 }); let b = 0; const op = setInterval(() => { b = Math.min(1, b + .02); t.userData.bij(b); if (b >= 1) clearInterval(op); }, 30);
             await W(4800); F.vz('schors');""", 11),

}


async def neem(naam: str, voor: str, actie: str, sec: float):
    map_ = UIT / naam
    shutil.rmtree(map_, ignore_errors=True); (map_ / "f").mkdir(parents=True)
    p = subprocess.Popen([CHROME, "--headless=new", f"--remote-debugging-port={POORT}", f"--user-data-dir={UIT}/profiel",
                          "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio",
                          "--autoplay-policy=no-user-gesture-required", "--hide-scrollbars", f"--window-size={B},{H}", "about:blank"],
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(60):
            try:
                tabs = json.load(urllib.request.urlopen(f"http://127.0.0.1:{POORT}/json")); break
            except Exception:
                time.sleep(.2)
        ws_url = [t for t in tabs if t["type"] == "page"][0]["webSocketDebuggerUrl"]
        async with websockets.connect(ws_url, max_size=200_000_000) as ws:
            n, wacht_op, frames = 0, {}, []

            async def lezer():
                async for raw in ws:
                    r = json.loads(raw)
                    if "id" in r and r["id"] in wacht_op:
                        wacht_op.pop(r["id"]).set_result(r.get("result", r.get("error")))
                    elif r.get("method") == "Page.screencastFrame":
                        q = r["params"]
                        frames.append((q["metadata"]["timestamp"], q["data"]))
                        asyncio.create_task(zend("Page.screencastFrameAck", sessionId=q["sessionId"]))
            taak = asyncio.create_task(lezer())

            async def zend(method, **params):
                nonlocal n; n += 1
                f = asyncio.get_running_loop().create_future(); wacht_op[n] = f
                await ws.send(json.dumps({"id": n, "method": method, "params": params}))
                return await f

            async def js(code, wacht=True):
                r = await zend("Runtime.evaluate", expression=f"(async () => {{ {code} }})()", awaitPromise=wacht, returnByValue=True)
                if r and r.get("exceptionDetails"):
                    print("  ! js:", r["exceptionDetails"].get("exception", {}).get("description", "")[:300])
                return (r or {}).get("result", {}).get("value")

            await zend("Page.enable"); await zend("Runtime.enable")
            # geen service worker: die zou het hele archief gaan bewaren terwijl we opnemen
            await zend("Page.addScriptToEvaluateOnNewDocument", source="delete Navigator.prototype.serviceWorker;")
            await zend("Emulation.setDeviceMetricsOverride", width=B, height=H, deviceScaleFactor=1, mobile=False)
            await zend("Page.navigate", url=URL)
            await asyncio.sleep(1.5)
            await js(BEGIN + voor)
            await asyncio.sleep(.4)
            await js("REC.start(250);")
            await zend("Page.startScreencast", format="jpeg", quality=92, maxWidth=B, maxHeight=H, everyNthFrame=1)
            t_start = time.time()
            await js(actie, wacht=False)
            await asyncio.sleep(sec)
            await zend("Page.stopScreencast")
            b64 = await js("""REC.stop(); await W(400);
                const b = new Blob(STUK, { type: 'audio/webm' }); const a = new Uint8Array(await b.arrayBuffer());
                let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); return btoa(s);""")
            (map_ / "geluid.webm").write_bytes(base64.b64decode(b64 or ""))
            for i, (ts, d) in enumerate(frames):
                (map_ / "f" / f"{i:05d}.jpg").write_bytes(base64.b64decode(d))
            (map_ / "tijden.json").write_text(json.dumps([ts for ts, _ in frames]))
            fps = len(frames) / max(.1, (frames[-1][0] - frames[0][0])) if len(frames) > 1 else 0
            print(f"  ✓ {naam:8} {len(frames)} frames · {fps:.1f} fps · geluid {len(b64 or '') * 3 // 4 // 1024} kB")
            taak.cancel()
    finally:
        p.terminate(); p.wait()


def video_van(naam: str, fps: int = 30) -> Path:
    """Frames met echte tijdstempels → constante 30 fps, met het opgenomen geluid eronder."""
    m = UIT / naam
    tijden = json.loads((m / "tijden.json").read_text())
    volg = sorted(range(len(tijden)), key=lambda i: tijden[i])     # frames komen niet altijd op volgorde binnen
    regels = []
    for k, i in enumerate(volg):
        dur = (tijden[volg[k + 1]] - tijden[i]) if k + 1 < len(volg) else 1 / fps
        if dur <= 0: continue
        regels += [f"file 'f/{i:05d}.jpg'", f"duration {dur:.4f}"]
    regels.append(f"file 'f/{volg[-1]:05d}.jpg'")
    (m / "lijst.txt").write_text("\n".join(regels))
    uit = m / "scene.mp4"
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(m / "lijst.txt"),
                    "-i", str(m / "geluid.webm"), "-vf", f"fps={fps},scale={B}:{H},format=yuv420p",
                    "-c:v", "libx264", "-crf", "17", "-preset", "medium", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-shortest", str(uit)],
                   check=True)
    return uit


def main():
    wat = sys.argv[1] if len(sys.argv) > 1 else "opnemen"
    UIT.mkdir(parents=True, exist_ok=True)
    if wat == "opnemen":
        for naam in sys.argv[2:] or list(SCENES):
            asyncio.run(neem(naam, *SCENES[naam]))
            video_van(naam)
    elif wat == "video":
        for naam in sys.argv[2:] or list(SCENES): video_van(naam)
    elif wat == "monteer":
        from .trailer_montage import monteer
        monteer(UIT)


if __name__ == "__main__":
    main()

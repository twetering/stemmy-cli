"""
Proef: speelt een scène van Echokamer VR na in een browser zonder scherm, met een nagebootste microfoon.

    PYTHONPATH=src:. python -m echo.kamer.proef hart uit/ --stem zin.wav     # met antwoord
    PYTHONPATH=src:. python -m echo.kamer.proef hart uit/                    # zonder microfoon
    … --carriere 3 --scenes 2     # de carrière vanaf scène 3, twee scènes lang (modus is dan alleen een naam)
    … --praat 6          # de nep-microfoon zegt zijn zin elke 6 seconden opnieuw, zolang er geluisterd wordt
    … --spiegel map/     # map/pakket.json en map/clips/*.mp3 van de site, zodat je hetzelfde hoort als een bezoeker

Start zelf een eigen server op een vrije poort (en stopt die weer). Schrijft geluid.wav (alles wat je hoort),
beeld_NN.jpg en verslag.json: fases met tijden, fouten uit de browser, hoeveel stemmen er tegelijk klonken.
De nep-microfoon zegt de zin zodra de scène luistert (kern.neemtOp).
"""
import argparse
import asyncio
import base64
import json
import os
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

import websockets

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
ROOT = Path(__file__).resolve().parent.parent.parent
DATA = Path(__file__).resolve().parent / "data"

NEPMIC = """
window.__fouten = []; addEventListener('error', e => __fouten.push(String(e.message))); addEventListener('unhandledrejection', e => __fouten.push('belofte: ' + (e.reason?.stack || e.reason)));
window.__mic = null;
navigator.serviceWorker.register = async () => { throw new Error('uit in de proef'); };       // anders gaan de clips buiten de spiegel om
navigator.mediaDevices.getUserMedia = async () => {
  if (!window.__stem) throw new Error('geen microfoon');
  const c = new AudioContext(), d = c.createMediaStreamDestination();
  const b = await c.decodeAudioData(Uint8Array.from(atob(window.__stem), x => x.charCodeAt(0)).buffer);
  window.__mic = () => { const s = c.createBufferSource(); s.buffer = b; s.connect(d); s.start(c.currentTime + .7); };
  return d.stream;
};
"""
VOLG = """
(async () => {
  const k = window.ek.kern; k.audio();
  const d = k.ac.createMediaStreamDestination(); k.meng.connect(d);
  const r = new MediaRecorder(d.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 192000 }), st = [];
  r.ondataavailable = e => st.push(e.data); r.start(1000);
  const P = window.__P = { t0: k.klok(), fases: [], stemmen: 0, beelden: 0, gebeurtenissen: [], klaar: false };
  k.meetLuister.add((s, x) => { P.gebeurtenissen.push([+(k.klok() - P.t0).toFixed(1), s, x]); if (s === 'einde' && !window.__CAR) P.klaar = true; });
  let was = false, fase = null, sprak = 0;
  const C = window.__CAR, wie = () => window.ek.CAR.scenes[window.ek.CAR.i]?.id;
  setInterval(() => {
    const nu = k.neemtOp(); if (nu && (!was || (window.__PRAAT && k.klok() - sprak > window.__PRAAT))) { window.__mic?.(); sprak = k.klok(); } was = nu;
    if (C && P.gestart && (!window.ek.CAR.aan || window.ek.CAR.i >= C[0] + C[1])) P.klaar = true;
    const f = C ? wie() + (window.ek.CAR.objNu?.()?.fase ? ":" + window.ek.CAR.objNu().fase : "") : window.ek[window.__OBJ]?.fase; if (f !== fase) { fase = f; P.fases.push([+(k.klok() - P.t0).toFixed(1), f]); }
    P.stemmen = Math.max(P.stemmen, k.actief.size);
  }, 50);
  const tel = () => { P.beelden++; requestAnimationFrame(tel); }; tel();
  window.__geluid = () => new Promise(ok => { r.onstop = async () => { const a = new Uint8Array(await new Blob(st).arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); ok(btoa(s)); }; r.stop(); });
})()
"""


def vrije_poort() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


async def speel(modus: str, uit: Path, stem: Path | None, elke: float, max_sec: float, obj: str, spiegel: Path | None = None,
                carriere: tuple | None = None, praat: float = 0, vooraf: str = "", pad: str = "/kamer/lab/"):
    uit.mkdir(parents=True, exist_ok=True)
    poort, prof = vrije_poort(), tempfile.mkdtemp()
    srv = subprocess.Popen([sys.executable, "-m", "echo.kamer.server", "--port", str(poort)], cwd=ROOT,
                           env={**os.environ, "PYTHONPATH": "src:."}, stdout=open(uit / "server.log", "w"), stderr=subprocess.STDOUT)
    br = subprocess.Popen([CHROME, "--headless=new", "--remote-debugging-port=0", f"--user-data-dir={prof}", "--use-angle=metal", "--enable-gpu",
                           "--ignore-gpu-blocklist", "--no-first-run", "--mute-audio", "--autoplay-policy=no-user-gesture-required",
                           "--window-size=1280,720", "about:blank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        basis = f"http://127.0.0.1:{poort}"
        for _ in range(150):
            try:
                urllib.request.urlopen(basis + "/kamer/lab/", timeout=1); break
            except OSError:
                await asyncio.sleep(.2)
        f = Path(prof) / "DevToolsActivePort"
        while not (f.exists() and f.read_text().strip()):
            await asyncio.sleep(.1)
        tab = [t for t in json.load(urllib.request.urlopen(f"http://127.0.0.1:{f.read_text().split()[0]}/json")) if t["type"] == "page"][0]
        async with websockets.connect(tab["webSocketDebuggerUrl"], max_size=None, ping_interval=None) as ws:
            n, wacht, fouten = 0, {}, []

            async def lees():
                async for r in ws:
                    r = json.loads(r)
                    if r.get("id") in wacht:
                        wacht.pop(r["id"]).set_result(r.get("result", r.get("error")))
                    elif r.get("method") == "Fetch.requestPaused":
                        asyncio.create_task(geef(r["params"]))
                    elif r.get("method") == "Runtime.exceptionThrown":
                        fouten.append(r["params"]["exceptionDetails"].get("exception", {}).get("description", "?")[:600])
                    elif r.get("method") == "Runtime.consoleAPICalled" and r["params"]["type"] in ("error", "warning"):
                        fouten.append(" ".join(str(a.get("value", a.get("description"))) for a in r["params"]["args"])[:600])
            asyncio.create_task(lees())

            async def zend(m, **k):
                nonlocal n
                n += 1; q = asyncio.get_running_loop().create_future(); wacht[n] = q
                await ws.send(json.dumps({"id": n, "method": m, "params": k}))
                return await q

            async def geef(p):                     # uit de spiegel, en anders gewoon van de server
                naam = p["request"]["url"].split("?")[0].rsplit("/", 1)[1]
                kaal = naam.removesuffix(".h")          # .h = de clip in vol geluid (helder.py)
                paden = [spiegel / "pakket.json"] if naam == "pakket.json" else [*([DATA / "helder" / f"{kaal}.mp3"] if kaal != naam else []),
                                                                                 DATA / "koor" / f"{kaal}.mp3", DATA / "krenten" / f"{kaal}.mp3", spiegel / "clips" / f"{kaal}.mp3"]
                f = next((x for x in paden if x.is_file()), paden[-1])
                if f.is_file():
                    soort = "application/json" if f.suffix == ".json" else "audio/mpeg"
                    await zend("Fetch.fulfillRequest", requestId=p["requestId"], responseCode=200, responseHeaders=[{"name": "Content-Type", "value": soort}],
                               body=base64.b64encode(f.read_bytes()).decode())
                else:
                    await zend("Fetch.continueRequest", requestId=p["requestId"])

            async def js(c):
                r = await zend("Runtime.evaluate", expression=c, awaitPromise=True, returnByValue=True, userGesture=True)
                if r.get("exceptionDetails"):
                    raise RuntimeError(json.dumps(r["exceptionDetails"])[:900])
                return r["result"].get("value")
            await zend("Runtime.enable"); await zend("Page.enable")
            inhoud = f"window.__CAR={json.dumps(carriere)};window.__PRAAT={praat};window.__OBJ={json.dumps(obj)};window.__stem={json.dumps(base64.b64encode(stem.read_bytes()).decode()) if stem else 'null'};"
            await zend("Page.addScriptToEvaluateOnNewDocument", source=inhoud + NEPMIC)
            if spiegel:
                await zend("Fetch.enable", patterns=[{"urlPattern": "*/kamer/vr/pakket.json*"}, {"urlPattern": "*/kamer/clip/*"}])
            await zend("Page.navigate", url=basis + pad); t_laad = time.time()
            for _ in range(200):
                await asyncio.sleep(.2)
                if await js(f"!!(window.ek && ek.pakket() && ({json.dumps(bool(carriere))} ? ek.CAR : ek[{json.dumps(obj)}]) && ek.VT)"):
                    break
            else:
                raise RuntimeError(f"pagina laadt niet: {fouten} {await js('JSON.stringify([window.__fouten, !!window.ek, !!window.ek?.pakket(), Object.keys(window.ek || {})])')}")
            print(f"pagina klaar na {time.time() - t_laad:.1f}s", file=sys.stderr, flush=True)
            await js(VOLG); await js(vooraf or "0")
            await js(f"(async () => {{ await ek.kern.micAan(); document.getElementById('lobby').hidden = true; ek.kern.actiefSpel.aan = true; ek.CAR.start({carriere[0]}); __P.gestart = true; }})()"
                     if carriere else f"void ek.betreden({json.dumps(modus)})")
            t0 = time.time(); i = 0
            while time.time() - t0 < max_sec and not await js("__P.klaar"):
                await asyncio.sleep(max(0, t0 + i * elke - time.time()))
                b = await zend("Page.captureScreenshot", format="jpeg", quality=70)
                (uit / f"beeld_{i:02d}.jpg").write_bytes(base64.b64decode(b["data"])); i += 1
            await asyncio.sleep(1)
            P = await js("({ ...__P, fouten: __fouten, sec: ek.kern.klok() - __P.t0 })")
            (uit / "geluid.webm").write_bytes(base64.b64decode(await js("__geluid()")))
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(uit / "geluid.webm"), "-ar", "48000", str(uit / "geluid.wav")], check=True)
            P["fouten"] += fouten; P["fps"] = round(P["beelden"] / P["sec"], 1)
            (uit / "verslag.json").write_text(json.dumps(P, ensure_ascii=False, indent=1))
            print(f"{modus} {'met stem' if stem else 'zonder microfoon'}: klaar={P['klaar']} · {P['sec']:.0f}s · {P['fps']} beelden/s · max {P['stemmen']} stemmen\n"
                  f"  fases: {P['fases']}\n  fouten: {P['fouten'] or 'geen'}")
            return P["klaar"] and not P["fouten"]
    finally:
        for p in (br, srv):
            p.terminate(); p.wait()
        shutil.rmtree(prof, ignore_errors=True)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Speel een scène na, met geluid en beeld")
    ap.add_argument("modus"); ap.add_argument("uit", type=Path); ap.add_argument("--stem", type=Path)
    ap.add_argument("--elke", type=float, default=4); ap.add_argument("--max", type=float, default=150); ap.add_argument("--obj"); ap.add_argument("--spiegel", type=Path)
    ap.add_argument("--carriere", type=int); ap.add_argument("--scenes", type=int, default=1); ap.add_argument("--praat", type=float, default=0); ap.add_argument("--vooraf", default=""); ap.add_argument("--pad", default="/kamer/lab/")
    a = ap.parse_args()
    for sein in (signal.SIGALRM, signal.SIGTERM):          # van buitenaf afgekapt: eerst Chrome en de server opruimen
        signal.signal(sein, lambda *_: sys.exit(142))
    sys.exit(0 if asyncio.run(speel(a.modus, a.uit, a.stem, a.elke, a.max, a.obj or a.modus.upper(), a.spiegel,
                               (a.carriere, a.scenes) if a.carriere is not None else None, a.praat, a.vooraf, a.pad)) else 1)

"""De film maken: headless Chrome (Metal) rekent de beelden uit, ffmpeg schrijft ze weg.

  venv/bin/python -m echo.kamer.film.maak stil <uit.jpg> t1 t2 …       proefbladen
  venv/bin/python -m echo.kamer.film.maak film <uit.mp4> [--b 1920 --h 804 --n 16 --van 0 --tot 0 --fps 24]
"""
import argparse, asyncio, json, shutil, subprocess, sys, tempfile, threading, time, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import numpy as np
import websockets

HIER = Path(__file__).resolve().parent; DATA = HIER.parent / "data" / "film"; LIB = HIER.parent / "vr" / "lib"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
BEELD = {}; NIEUW = threading.Condition()


class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(s, *a): pass
    def do_GET(s):
        p = s.path.split("?")[0]; f = LIB / p[5:] if p.startswith("/lib/") else DATA / p[1:] if p.startswith("/model/") or p == "/tijdlijn.json" else HIER / (p[1:] or "film.html")
        if ".." in p or not f.is_file(): s.send_response(404); s.send_header("Content-Length", "0"); s.end_headers(); return
        b = f.read_bytes(); s.send_response(200); s.send_header("Content-Type", {".js": "text/javascript", ".html": "text/html", ".json": "application/json", ".ttf": "font/ttf"}.get(f.suffix, "application/octet-stream")); s.send_header("Content-Length", str(len(b))); s.send_header("Cache-Control", "no-store"); s.end_headers(); s.wfile.write(b)
    def do_POST(s):
        b = s.rfile.read(int(s.headers["Content-Length"]))
        with NIEUW:
            while len(BEELD) > 24: NIEUW.wait(.05)
            BEELD[s.path.split("/")[-1]] = b; NIEUW.notify_all()
        s.send_response(200); s.send_header("Content-Length", "0"); s.end_headers()


async def chrome(werk):
    srv = ThreadingHTTPServer(("127.0.0.1", 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start(); prof = tempfile.mkdtemp()
    p = subprocess.Popen([CHROME, "--headless=new", "--remote-debugging-port=0", f"--user-data-dir={prof}", "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-gpu-watchdog", "--no-first-run", "about:blank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        f = Path(prof) / "DevToolsActivePort"
        for _ in range(100):
            if f.exists() and f.read_text().strip(): break
            time.sleep(.1)
        port = f.read_text().split()[0]; tab = [t for t in json.load(urllib.request.urlopen(f"http://127.0.0.1:{port}/json")) if t["type"] == "page"][0]
        async with websockets.connect(tab["webSocketDebuggerUrl"], max_size=None, ping_interval=None) as ws:
            n, wacht = 0, {}
            async def lees():
                async for r in ws:
                    r = json.loads(r)
                    if r.get("id") in wacht: wacht.pop(r["id"]).set_result(r.get("result", r.get("error")))
                    elif r.get("method") == "Runtime.exceptionThrown": print("!", json.dumps(r["params"]["exceptionDetails"].get("exception", {}).get("description", r["params"]))[:900])
                    elif r.get("method") == "Runtime.consoleAPICalled" and r["params"]["type"] in ("error", "warning"): print("!", " ".join(str(a.get("value", a.get("description"))) for a in r["params"]["args"])[:1500])
            asyncio.create_task(lees())
            async def zend(m, **k):
                nonlocal n; n += 1; q = asyncio.get_running_loop().create_future(); wacht[n] = q; await ws.send(json.dumps({"id": n, "method": m, "params": k})); return await q
            async def js(c):
                r = await zend("Runtime.evaluate", expression=c, awaitPromise=True, returnByValue=True)
                if r.get("exceptionDetails"): raise RuntimeError(json.dumps(r["exceptionDetails"])[:900])
                return r["result"].get("value")
            await zend("Runtime.enable"); await zend("Page.enable"); await zend("Page.navigate", url=f"http://127.0.0.1:{srv.server_port}/film.html")
            for _ in range(240):
                await asyncio.sleep(.25)
                if await js("!!window.klaar"): break
            else: raise RuntimeError("film laadt niet")
            await werk(js)
    finally: p.terminate(); p.wait(); srv.shutdown(); shutil.rmtree(prof, ignore_errors=True)


def main():
    a = argparse.ArgumentParser(); a.add_argument("wat"); a.add_argument("uit"); a.add_argument("t", nargs="*", type=float)
    for k, v in dict(b=1920, h=804, n=16, van=0., tot=0., fps=24, kol=3).items(): a.add_argument(f"--{k}", type=type(v), default=v)
    a = a.parse_args()
    if a.wat == "stil":
        from PIL import Image
        async def werk(js):
            ims = []
            for t in a.t:
                t0 = time.time(); await js(f"beeld({t},{a.n},{a.b},{a.h},'/beeld/s')"); ims.append(Image.fromarray(np.frombuffer(BEELD.pop("s"), "u1").reshape(a.h, a.b, 4)[::-1, :, :3])); print(f"{t:6.2f}  {time.time() - t0:.2f}s", end="  ")
            k = min(a.kol, len(ims)); W = Image.new("RGB", (a.b * k, a.h * -(-len(ims) // k)))
            for i, m in enumerate(ims): W.paste(m, (i % k * a.b, i // k * a.h))
            W.save(a.uit, quality=92); print()
        asyncio.run(chrome(werk)); return
    tot = a.tot or json.loads((DATA / "tijdlijn.json").read_text())["einde"]["t"]; i0, i1 = int(a.van * a.fps), int(tot * a.fps)
    ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{a.b}x{a.h}", "-r", str(a.fps), "-i", "-", "-vf", "vflip", "-c:v", "libx264", "-crf", "13", "-preset", "medium", "-tune", "grain", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", a.uit], stdin=subprocess.PIPE)
    def schrijf():
        t0 = time.time()
        for i in range(i0, i1):
            with NIEUW:
                while str(i) not in BEELD: NIEUW.wait(.5)
                b = BEELD.pop(str(i)); NIEUW.notify_all()
            ff.stdin.write(b)
            if (i - i0) % 120 == 119: print(f"{(i + 1) / a.fps:6.1f}s  {(time.time() - t0) / (i - i0 + 1):.2f} s/beeld", flush=True)
    async def werk(js):
        th = threading.Thread(target=schrijf); th.start()
        for i in range(i0, i1, 24): await js(f"reeks({i},{min(i + 24, i1)},{a.fps},{a.n},{a.b},{a.h})")
        while th.is_alive(): await asyncio.sleep(.1)
    asyncio.run(chrome(werk)); ff.stdin.close(); ff.wait(); print("✓", a.uit)


if __name__ == "__main__": main()

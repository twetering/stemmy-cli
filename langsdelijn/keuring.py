"""
Keuring — luister kandidaat-samples uit de oogst en keur ze goed of af, met tags.

    python -m langsdelijn.keuring --port 7846      → http://localhost:7846

Leest langsdelijn/oogst/kandidaten.json, schrijft oordelen naar langsdelijn/oogst/keuring.json.
"""

import argparse
import json
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HIER = Path(__file__).resolve().parent
OOGST = HIER / "oogst"
KEURING = OOGST / "keuring.json"
RENDERS = HIER.parent / "output" / "langsdelijn"
BEOORDELING = RENDERS / "beoordelingen.json"


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(OOGST), **kw)

    def log_message(self, *a):
        pass

    def _json(self, data, code=200):
        body = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path in ("/", "/index.html"):
            body = (HIER / "keuring.html").read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif self.path == "/renders":
            body = (HIER / "renders.html").read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif self.path == "/api/renders":
            beoordelingen = json.loads(BEOORDELING.read_text()) if BEOORDELING.exists() else {}
            uit = []
            for mp3 in sorted(RENDERS.glob("*.mp3"), key=lambda p: -p.stat().st_mtime):
                script = mp3.with_suffix(".json")
                jury = mp3.with_suffix(".jury.json")
                uit.append({
                    "naam": mp3.stem,
                    "titel": json.loads(script.read_text()).get("titel") if script.exists() else "",
                    "datum": time.strftime("%d-%m %H:%M", time.localtime(mp3.stat().st_mtime)),
                    "jury": json.loads(jury.read_text()) if jury.exists() else None,
                    "beoordeling": beoordelingen.get(mp3.stem),
                })
            self._json(uit)
        elif self.path.startswith("/render/"):
            pad = RENDERS / Path(self.path).name
            if pad.suffix != ".mp3" or not pad.exists():
                return self._json({"fout": "niet gevonden"}, 404)
            body = pad.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "audio/mpeg")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif self.path == "/api/data":
            kand = json.loads((OOGST / "kandidaten.json").read_text())
            oordeel = json.loads(KEURING.read_text()) if KEURING.exists() else {}
            sprekers = json.loads((OOGST / "sprekers.json").read_text())
            self._json({"kandidaten": kand, "oordeel": oordeel, "sprekers": sprekers})
        else:
            super().do_GET()

    def do_POST(self):
        if self.path == "/api/beoordeling":
            data = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            alles = json.loads(BEOORDELING.read_text()) if BEOORDELING.exists() else {}
            alles[data["naam"]] = {k: data.get(k) for k in ("cijfer", "opmerking")}
            BEOORDELING.write_text(json.dumps(alles, indent=1, ensure_ascii=False))
            return self._json({"ok": True})
        if self.path != "/api/oordeel":
            return self._json({"fout": "onbekend"}, 404)
        data = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        oordeel = json.loads(KEURING.read_text()) if KEURING.exists() else {}
        oordeel[data["id"]] = {k: data.get(k) for k in ("status", "naam", "tags", "notitie")}
        KEURING.write_text(json.dumps(oordeel, indent=1, ensure_ascii=False))
        self._json({"ok": True, "aantal": len(oordeel)})


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--port", type=int, default=7846)
    args = p.parse_args()
    print(f"Keuring op http://localhost:{args.port}")
    ThreadingHTTPServer(("127.0.0.1", args.port), Handler).serve_forever()


if __name__ == "__main__":
    main()

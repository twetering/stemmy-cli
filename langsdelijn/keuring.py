"""
Keuring — luister kandidaat-samples uit de oogst en keur ze goed of af, met tags.

    python -m langsdelijn.keuring --port 7846      → http://localhost:7846

Leest langsdelijn/oogst/kandidaten.json, schrijft oordelen naar langsdelijn/oogst/keuring.json.
"""

import argparse
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HIER = Path(__file__).resolve().parent
OOGST = HIER / "oogst"
KEURING = OOGST / "keuring.json"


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
        elif self.path == "/api/data":
            kand = json.loads((OOGST / "kandidaten.json").read_text())
            oordeel = json.loads(KEURING.read_text()) if KEURING.exists() else {}
            sprekers = json.loads((OOGST / "sprekers.json").read_text())
            self._json({"kandidaten": kand, "oordeel": oordeel, "sprekers": sprekers})
        else:
            super().do_GET()

    def do_POST(self):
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

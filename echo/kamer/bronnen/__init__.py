"""
Bronnen buiten de Tweede Kamer — een losse laag die je kunt weghalen.

De Echokamer zelf (server.py, knip.py, gehoord.py, debatdirect.py) importeert niets uit deze map.
Map weg = precies de huidige versie met alleen de Tweede Kamer.

Elke bron is een module met dezelfde drie functies:

    beurten(id)              → [{bron, id, nr, spreker, rol, tekst, van, tot}]
                               van/tot in seconden vanaf het begin van de opname (geschat: ±enkele s)
    audio_url(id)            → waar het geluid staat (mp3/mp4 die byte-ranges toestaat)
    venster(id, van, tot, uit) → wav (16 kHz mono) van dat stuk

Tot op het woord knippen gebeurt daarna met dezelfde STT als knip.py (zie talkshow.py).
Bronnen nu: media (talkshows en politieke podcasts via gehoord.de/media) en bundestag (Open Parliament TV,
een eigen, eenvoudiger contract: zoek(woord) en clip(id), voor de lab-proef 'Elders' op /kamer/lab/elders).
"""
from __future__ import annotations

import importlib
import json
import re
import subprocess
from functools import lru_cache
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
NAMEN = ("media", "bundestag")


def bron(naam: str):
    if naam not in NAMEN:
        raise KeyError(f"onbekende bron {naam!r} (wel: {', '.join(NAMEN)})")
    return importlib.import_module(f".{naam}", __name__)


def venster_uit_url(url: str, van: float, tot: float, uit: Path) -> Path:
    """Alleen het stuk dat we nodig hebben; ffmpeg springt via byte-ranges naar `van`."""
    uit.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{max(0.0, van):.2f}", "-i", url,
                    "-t", f"{tot - max(0.0, van):.2f}", "-vn", "-ac", "1", "-ar", "16000", str(uit)],
                   check=True, timeout=120)
    return uit


# ── wie is politicus? ────────────────────────────────────────────────────
# Uit wat de Echokamer al van gehoord.de weet: elke treffer noemt 'Naam (Partij of functie)'.

_NAAM_PARTIJ = re.compile(r"^\s+(.+?) \(([^()]+)\): \"", re.M)


@lru_cache(maxsize=1)
def politici() -> dict[str, str]:
    """{naam: partij of functie} van iedereen die in de Kamer sprak, zover de zoekcache reikt."""
    uit: dict[str, str] = {}
    for f in sorted((DATA / "zoek").glob("*.json")):
        try:
            d = json.loads(f.read_text())
        except (OSError, ValueError):
            continue
        t = "\n".join(c.get("text", "") for c in d.get("content", []))
        for naam, wat in _NAAM_PARTIJ.findall(t):
            if not re.fullmatch(r"[0-9a-f]{8}", wat):          # soms een id in plaats van een partij
                uit.setdefault(naam, wat)
    return uit


def is_politicus(naam: str, context: str = "") -> str | None:
    """Partij of functie als `naam` een Kamerlid of bewindspersoon is; anders None.
    `context` (bv. een afleveringstitel als 'Annet Bertram (staatssecretaris)') telt mee."""
    p = politici()
    if naam in p:
        return p[naam]
    achternaam = naam.split()[-1] if naam.split() else ""
    for n, wat in p.items():                                   # spellingverschil in de voornaam
        if achternaam and n.split()[-1] == achternaam and n[0] == naam[0]:
            return wat
    m = re.search(re.escape(naam) + r"\s*\(([^)]*(?:minister|staatssecretaris|kamerlid|fractievoorzitter|"
                  r"partijleider|premier)[^)]*)\)", context, re.I)
    return m[1] if m else None


# ── speeltuin: de proefpagina 'Elders' (/kamer/lab/elders) ─────────────────────
PROEVEN = {"amsterdam_raad_60s", "bundestag_gute_frage"}


def route(pad: str, q: dict):
    """Voor server.py. Geeft (status, bytes, mime) of None als het pad niet van ons is."""
    if pad == "/kamer/lab/elders":
        return 200, (Path(__file__).parent / "elders.html").read_bytes(), "text/html; charset=utf-8"
    if pad == "/kamer/elders/zoek":
        w = (q.get("w") or "").strip()[:80]
        if q.get("bron") != "bundestag" or not w:
            return 400, b'{"fout": "bron of woord"}', "application/json"
        try:
            st = bron("bundestag").zoek(w, n=6)
        except Exception as e:
            return 502, json.dumps({"fout": str(e)[:120]}).encode(), "application/json"
        return 200, json.dumps({"stemmen": st}, ensure_ascii=False).encode(), "application/json"
    if m := re.fullmatch(r"/kamer/elders/clip/bundestag/([0-9_]{5,20})", pad):
        try:
            f = bron("bundestag").clip(m[1])
        except Exception:
            f = None
        return (200, f.read_bytes(), "audio/mpeg") if f else (404, b"{}", "application/json")
    if (m := re.fullmatch(r"/kamer/elders/proef/([a-z0-9_]{3,40})", pad)) and m[1] in PROEVEN:
        f = DATA / "elders" / f"{m[1]}.mp3"
        return (200, f.read_bytes(), "audio/mpeg") if f.exists() else (404, b"{}", "application/json")
    return None

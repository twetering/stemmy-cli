"""Licht CMS voor de lobby van Echokamer VR.

Elementen in vr/index.html met data-tekst="sleutel" mogen vanuit het dashboard herschreven worden. De server
vult de aangepaste tekst in voordat hij de pagina uitlevert (dus ook in de offline-cache en de Quest-app).
Het origineel blijft in index.html (git); aanpassingen staan in data/teksten.json, elke wijziging ook in
data/teksten-geschiedenis.jsonl, zodat je altijd terug kunt.
"""
from __future__ import annotations

import json
import re
import threading
from datetime import datetime
from zoneinfo import ZoneInfo

from . import knip

NL = ZoneInfo("Europe/Amsterdam")
_slot = threading.Lock()
_ELEMENT = re.compile(r'(<(\w+)\b[^>]*\bdata-tekst="([a-z0-9_]+)"[^>]*>)(.*?)(</\2>)', re.S)
_MAG = {"b", "i", "em", "strong", "a", "br", "kbd"}          # opmaak die mag; de rest gaat eruit


def _bestand():
    return knip.DATA / "teksten.json"


def lees() -> dict:
    try:
        return json.loads(_bestand().read_text())
    except Exception:
        return {}


def schoon(html: str) -> str:
    html = re.sub(r"<(script|style|iframe|object)\b.*?</\1\s*>", "", html, flags=re.S | re.I)

    def tag(m):
        naam = m.group(2).lower()
        if naam not in _MAG:
            return ""
        if m.group(1):                                 # sluittag
            return f"</{naam}>"
        if naam == "a":
            h = re.search(r'href="(https?://[^"]+|/[^"]*)"', m.group(3) or "")
            return f'<a href="{h.group(1)}">' if h else "<a>"
        return f"<{naam}>"
    return re.sub(r"<(/?)\s*([a-zA-Z0-9]+)([^>]*)>", tag, html).strip()[:4000]


def vul_in(html: str) -> str:
    """Zet de aangepaste teksten in de pagina."""
    eigen = lees()
    if not eigen:
        return html
    return _ELEMENT.sub(lambda m: m.group(1) + eigen[m.group(3)] + m.group(5) if m.group(3) in eigen else m.group(0), html)


def origineel(html: str) -> list[dict]:
    return [{"sleutel": m.group(3), "html": m.group(4).strip(), "tag": m.group(2)} for m in _ELEMENT.finditer(html)]


def bewaar(wijzigingen: dict, bekend: set[str]) -> dict:
    """wijzigingen: {sleutel: html of None (= terug naar het origineel)}."""
    with _slot:
        eigen = lees()
        log = []
        for k, v in wijzigingen.items():
            if k not in bekend:
                continue
            if v is None:
                eigen.pop(k, None)
            else:
                eigen[k] = schoon(str(v))
            log.append({"t": datetime.now(NL).isoformat(timespec="seconds"), "sleutel": k, "html": eigen.get(k)})
        knip.DATA.mkdir(parents=True, exist_ok=True)
        tmp = _bestand().with_suffix(".tmp")
        tmp.write_text(json.dumps(eigen, ensure_ascii=False, indent=1))
        tmp.replace(_bestand())
        with (knip.DATA / "teksten-geschiedenis.jsonl").open("a") as f:
            for r in log:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
        return eigen


def geschiedenis(n: int = 40) -> list[dict]:
    f = knip.DATA / "teksten-geschiedenis.jsonl"
    if not f.exists():
        return []
    regels = f.read_text().splitlines()[-n:]
    return [json.loads(r) for r in reversed(regels) if r.strip()]

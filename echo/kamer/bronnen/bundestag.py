"""
Bundestag via Open Parliament TV (de.openparliament.tv): zoeken in alle toespraken sinds 2009, met zin-tijden
en een directe mp3 per toespraak. Geen login, geen kosten. Tekst: ParlaMint/Bundestag (CC BY), metadata ODbL.

    zoek("Klimawandel")  → [{id, spreker, partij, datum, tekst, duur}]   (één zin per treffer)
    clip(id)             → pad naar een mp3 van die zin (één keer geknipt, daarna uit de cache)

Voor de speeltuin (lab-proef 'Elders'); de Echokamer zelf weet hier niets van.
"""
from __future__ import annotations

import html
import json
import re
import subprocess
import threading
from pathlib import Path

import requests

from . import DATA

API = "https://de.openparliament.tv/api/v1/search/media"
MAP = DATA / "elders" / "bundestag"
_meta: dict[str, dict] = {}
_slot = threading.Lock()


def _schoon(t: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", t))).strip()


def zoek(woord: str, n: int = 8) -> list[dict]:
    q = f'"{woord.strip()}"' if " " in woord.strip() else woord.strip()          # een zin: als woordgroep
    r = requests.get(API, params={"q": q}, timeout=15, headers={"User-Agent": "echokamer-lab"})
    r.raise_for_status()
    uit = []
    for x in r.json().get("data", []):
        a, rel = x["attributes"], x.get("relationships", {})
        mp3 = a.get("videoFileURI")           # de mp3-server (streamfarm) bestaat niet meer; de mp4 wel
        if not mp3 or mp3 == "None":
            continue
        mensen = [p["attributes"]["label"] for p in rel.get("people", {}).get("data", [])]
        orgs = [o["attributes"] for o in rel.get("organisations", {}).get("data", []) if o["attributes"].get("type") == "faction"]
        partij = next((o["label"] for o in orgs if o.get("context") == "main-speaker-faction"), "")
        for f in x.get("_finds", []):
            if "<em>" not in f.get("context", "") or not f.get("data-start") or not f.get("data-end"):
                continue
            tekst = _schoon(f.get("context", ""))
            van, tot = float(f["data-start"]), float(f["data-end"])
            if tekst.startswith("(") or not 1.2 <= tot - van <= 13:        # tussenroepen en applaus: niet de spreker
                continue
            cid = f"{a['originMediaID']}_{int(van * 10)}"
            _meta[cid] = dict(id=cid, spreker=mensen[0] if mensen else "", partij=partij, datum=a["dateStart"][:10],
                              tekst=tekst, mp3=mp3, van=van, tot=tot, duur=round(tot - van, 1))
            uit.append({k: v for k, v in _meta[cid].items() if k != "mp3"})
            break                                                            # één zin per toespraak: meer stemmen
        if len(uit) >= n:
            break
    return uit


def clip(cid: str) -> Path | None:
    if not re.fullmatch(r"\d{3,12}_\d{1,6}", cid):
        return None
    f = MAP / f"{cid}.mp3"
    if f.exists():
        return f
    m = _meta.get(cid)
    if not m:
        return None
    MAP.mkdir(parents=True, exist_ok=True)
    with _slot:
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{max(0, m['van'] - .15):.2f}", "-i", m["mp3"],
                        "-t", f"{m['tot'] - m['van'] + .35:.2f}", "-af", "afade=t=in:d=0.04,loudnorm=I=-18:TP=-2",
                        "-vn", "-ac", "1", "-ar", "44100", "-b:a", "96k", str(f)], check=True, timeout=60)
    (MAP / f"{cid}.json").write_text(json.dumps({k: v for k, v in m.items() if k != "mp3"}, ensure_ascii=False))
    return f

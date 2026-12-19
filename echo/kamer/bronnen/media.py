"""
Bron: gehoord.de/media — talkshows en politieke podcasts (Pauw & De Wit, Eva, Buitenhof, WNL op Zondag,
Sven op 1, Nieuwsuur, …), automatisch uitgeschreven door gehoord.de.

Anders dan in de Kamer:
- sprekers zijn op het geluid onderscheiden en daarna van een naam voorzien: 'meestal goed', grenzen
  tussen beurten zijn rommelig (een zin loopt soms door in de volgende beurt);
- tijd staat alleen boven een blok van ~40 s; de tijd van elke beurt daarbinnen schatten we naar tekstlengte;
- gehoord.de geeft geen audio: we zoeken de aflevering in de openbare podcastfeed van het programma
  (feed via de iTunes-zoekdienst, aflevering op titel en datum).

Transcripten worden gecachet in data/media/transcript/<id>.json. Ophalen bij gehoord.de gebeurt alleen
met ophalen=True: lokaal staat geen eigen gehoord-login (die hoort op de server; twee kopieën van het
token maken elkaar ongeldig).
"""
from __future__ import annotations

import html
import json
import re
import time
import xml.etree.ElementTree as ET
from difflib import SequenceMatcher
from pathlib import Path

import requests

from . import DATA as _DATA, venster_uit_url

DATA = _DATA / "media"
TR = DATA / "transcript"
FEEDS = DATA / "feeds.json"          # {programma: feed-URL}
AUDIO = DATA / "audio.json"          # {aflevering-id: mp3-URL}
RSS_TTL = 6 * 3600

_http = requests.Session()
_http.headers["User-Agent"] = "echokamer/0.1"

_KOP = re.compile(r"^# (?P<programma>.+?) — (?P<titel>.+)$", re.M)
_META = re.compile(r"^(?P<afzender>.+?) · (?P<datum>\d{4}-\d\d-\d\d) · (?P<duur>[\d:]+) · "
                   r"https://gehoord\.de/media/afleveringen/\d+", re.M)
_SPREKERS = re.compile(r"^Sprekers: (.+)$", re.M)
_BLOK = re.compile(r"^\[(\d+):(\d\d)(?::(\d\d))?\] (.*)$")
_VERDER = re.compile(r"from_second=(\d+)")
SPREEKTEMPO = 15.0                   # tekens per seconde, ruwweg (~2,6 woorden/s)


class NietInCache(Exception):
    pass


# ── transcript ────────────────────────────────────────────────────────────

def _pad(eid) -> Path:
    return TR / f"{int(eid)}.json"


def paginas(eid, ophalen: bool = False) -> list[str]:
    """De ruwe tekst zoals get_media_transcript hem geeft, in delen."""
    p = _pad(eid)
    d = json.loads(p.read_text()) if p.exists() else {"paginas": [], "klaar": False}
    if d["klaar"] or not ophalen:
        if not d["paginas"]:
            raise NietInCache(f"aflevering {eid} staat niet in {TR} (ophalen=True op de server)")
        return d["paginas"]
    from .. import gehoord
    pag, vanaf = [], 0
    for _ in range(30):
        t = gehoord.tekst(gehoord.tool("get_media_transcript", episode_id=int(eid), from_second=vanaf,
                                       max_chars=80000))
        pag.append(t)
        m = _VERDER.search(t.rsplit("\n", 3)[-1] if "\n" in t else t)
        if not m:
            break
        vanaf = int(m[1])
    TR.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps({"paginas": pag, "klaar": True}, ensure_ascii=False))
    return pag


def meta(eid, ophalen: bool = False) -> dict:
    t = paginas(eid, ophalen)[0]
    k, m, s = _KOP.search(t), _META.search(t), _SPREKERS.search(t)
    sprekers = {}
    for deel in (s[1].split(", ") if s else []):
        n = re.match(r"(.+?)(?: \(([^)]+)\))?$", deel.strip())
        sprekers[n[1]] = n[2] or ""
    return dict(id=int(eid), programma=k["programma"] if k else "", titel=k["titel"] if k else "",
                afzender=m["afzender"] if m else "", datum=m["datum"] if m else "",
                duur=m["duur"] if m else "", sprekers=sprekers)


def _seconden(m: re.Match) -> int:
    a, b, c = int(m[1]), int(m[2]), m[3]
    return a * 3600 + b * 60 + int(c) if c is not None else a * 60 + b


def beurten(eid, ophalen: bool = False) -> list[dict]:
    """Elke beurt met geschatte begin- en eindtijd (s). Een regel 'Naam: tekst' is alleen een nieuwe
    beurt als Naam in de sprekerslijst staat; anders hoort hij bij de vorige (iemand citeert: 'Ik zei: …')."""
    md = meta(eid, ophalen)
    namen = sorted(md["sprekers"], key=len, reverse=True)
    blokken, cur = [], None                    # [(t, [(spreker, tekst), ...])]
    for pag in paginas(eid, ophalen):
        for regel in pag.splitlines():
            regel = regel.strip()
            if not regel or regel.startswith(("Dit is niet het einde", "#", "Sprekers:", "Podcasts zijn")):
                continue
            if m := _BLOK.match(regel):
                cur = (_seconden(m), [])
                blokken.append(cur)
                regel = m[4]
            if cur is None:
                continue
            spreker = next((n for n in namen if regel.startswith(n + ": ")), None)
            if spreker:
                cur[1].append([spreker, regel[len(spreker) + 2:]])
            elif cur[1]:
                cur[1][-1][1] += " " + regel
    uit = []
    for i, (t0, regels) in enumerate(blokken):
        lengte = sum(len(r[1]) for r in regels) or 1
        t1 = blokken[i + 1][0] if i + 1 < len(blokken) else t0 + lengte / SPREEKTEMPO
        pos = 0
        for spreker, tekst in regels:
            van = t0 + (t1 - t0) * pos / lengte
            pos += len(tekst)
            tot = t0 + (t1 - t0) * pos / lengte
            if uit and uit[-1]["spreker"] == spreker and abs(uit[-1]["tot"] - van) < 1:   # beurt loopt over het blok heen
                uit[-1]["tekst"] += " " + tekst
                uit[-1]["tot"] = round(tot, 1)
                continue
            uit.append(dict(bron="media", id=int(eid), nr=len(uit), spreker=spreker,
                            rol=md["sprekers"].get(spreker, ""), tekst=tekst, van=round(van, 1), tot=round(tot, 1)))
    return uit


# ── audio: de aflevering in de podcastfeed ────────────────────────────────

def _lees(p: Path) -> dict:
    return json.loads(p.read_text()) if p.exists() else {}


def _schrijf(p: Path, d: dict):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(d, ensure_ascii=False, indent=1))


def feed(programma: str) -> str:
    feeds = _lees(FEEDS)
    if programma not in feeds:
        r = _http.get("https://itunes.apple.com/search", timeout=20,
                      params={"term": programma, "media": "podcast", "country": "NL", "limit": 10}).json()
        beste = max(r.get("results", []), default=None,
                    key=lambda x: SequenceMatcher(None, x["collectionName"].lower(), programma.lower()).ratio())
        if not beste or not beste.get("feedUrl"):
            raise LookupError(f"geen podcastfeed voor {programma!r}")
        feeds[programma] = beste["feedUrl"]
        _schrijf(FEEDS, feeds)
    return feeds[programma]


def _rss(url: str) -> bytes:
    p = DATA / "rss" / (re.sub(r"[^a-z0-9]+", "_", url.lower())[-80:] + ".xml")
    if not p.exists() or time.time() - p.stat().st_mtime > RSS_TTL:
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(_http.get(url, timeout=30).content)
    return p.read_bytes()


def audio_url(eid) -> str:
    bekend = _lees(AUDIO)
    if str(eid) in bekend:
        return bekend[str(eid)]
    md = meta(eid)
    from email.utils import parsedate_to_datetime
    beste, score = None, 0.0
    for it in ET.fromstring(_rss(feed(md["programma"]))).iter("item"):
        enc = it.find("enclosure")
        if enc is None:
            continue
        s = SequenceMatcher(None, (it.findtext("title") or "").lower(), md["titel"].lower()).ratio()
        try:
            if parsedate_to_datetime(it.findtext("pubDate")).date().isoformat() == md["datum"]:
                s += 0.3
        except (TypeError, ValueError):
            pass
        if s > score:
            beste, score = html.unescape(enc.get("url")), s     # sommige feeds escapen dubbel
    if not beste or score < 0.6:
        raise LookupError(f"aflevering {eid} ({md['titel']!r}) niet gevonden in de feed van {md['programma']}")
    bekend[str(eid)] = beste
    _schrijf(AUDIO, bekend)
    return beste


def venster(eid, van: float, tot: float, uit: Path) -> Path:
    return venster_uit_url(audio_url(eid), van, tot, uit)

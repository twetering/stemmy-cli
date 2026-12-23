#!/usr/bin/env python3
"""
ECHOKAMER — roep iets, en de Tweede Kamer roept het terug.

Je typt of spreekt een woord of korte zin in. gehoord.de zoekt waar het in de Kamer is gezegd;
van elke treffer knippen we precies dat woord uit de Debat Direct-audio. Die stemmen
komen terug uit de put, de een na de ander, steeds verder weg.

    PYTHONPATH=src:. python -m echo.kamer.server        → http://localhost:7847/

Een woord of een zin die letterlijk gezegd is: een koor van Kamerleden. Anders een woordketting
(elk woord uit een andere mond).

Los van de podcast-echo (echo/server.py): andere bron (gehoord.de + Debat Direct),
geen woordindex vooraf maar zoeken op het moment zelf. Wel dezelfde put.

Twee weergaven in index.html: 'simpel' (de put) en 'kamer' (het halfrond van boven: elke stem
licht op en klinkt vanaf een vaste zetel, de voorzitter opent en schorst, de laatste echo slijt weg
in de zaal). Wat bezoekers roepen komt in data/roepen.jsonl (zonder IP-adres).

Snelheid: zoeken (gecachet) → meteen alle knipjobs parallel starten → de browser haalt
elke clip op zodra hij klaar is en speelt hem direct af. Clips en zoekresultaten blijven
op schijf, dus een woord dat al eens geroepen is komt meteen terug.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import secrets
import os
import re
import threading
import time
import unicodedata
from collections import defaultdict, deque
from concurrent.futures import Future, ThreadPoolExecutor
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from zoneinfo import ZoneInfo

import requests

from . import gehoord, knip, meten, oor, stemleen, teksten

from .vlag import LR

try:                     # speeltuin: Aanschuiven (talkshow.py) en Elders (bronnen/); weghalen mag, dan zijn die paden gewoon 404
    from . import bronnen as _bronnen, talkshow as _talkshow
except Exception:
    _bronnen = _talkshow = None
try:                     # de rode draad (verteller.py: de voorlichter die belt, je binnenstem)
    from . import verteller as _verteller
except Exception:
    _verteller = None

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
NL = ZoneInfo("Europe/Amsterdam")
PORT = 7847

N_STEMMEN = 8            # zoveel echo's per roep
RESERVE = 3              # zoveel treffers extra knippen voor als er een niet blijkt te kloppen
ZOEK_LIMIT = 30          # zoveel treffers vragen we gehoord.de (we kiezen er N_STEMMEN uit)
# tegen misbruik (de installatie staat publiek): per bezoeker en voor iedereen samen
LIMIETEN = {
    "roep":    dict(per_min=12, per_uur=150),     # zoekvragen per bezoeker
    "sleutel": dict(per_min=10, per_uur=120),     # sleutels voor live verstaan per bezoeker
    "upload":  dict(per_min=6, per_uur=60),       # opnames die de server zelf laat verstaan
}
NIEUW_PER_UUR = 300      # nieuwe (niet gecachete) zoekvragen voor iedereen samen: elk kost knipwerk
SLEUTELS_PER_UUR = 900   # live-verstaan-sessies voor iedereen samen
MAX_UPLOAD = 3_000_000   # bytes
MAX_TEKENS = 80

# wat bezoekers roepen, voor de testfase (zonder IP-adres: alleen een gezouten hash per bezoeker)
ROEPEN = knip.DATA / "roepen.jsonl"
_ZOUT = knip.DATA / "roepen_zout"
_roepen_lock = threading.Lock()

# de VR-versie: statische bestanden in vr/, en één pakket met alle stemmen (ook offline te gebruiken)
VR = HERE / "vr"
VR_SOORTEN = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json",
              ".css": "text/css; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".webmanifest": "application/manifest+json", ".ttf": "font/ttf", ".mp3": "audio/mpeg"}
_pakket: dict = {"t": 0.0, "data": b""}
_pakket_lock = threading.Lock()

# de voorzitter: vaste uitspraken voor de Kamer-weergave (opening en schorsing)
VOORZITTER = {"open": "ik open de vergadering", "tribune": "de publieke tribune", "schors": "ik schors de vergadering"}
_voorzitter: dict[str, dict] = {}

_werk = ThreadPoolExecutor(8)
_jobs: dict[str, Future] = {}
_jobs_lock = threading.Lock()
_zoek_lock: dict[str, threading.Lock] = defaultdict(threading.Lock)


class Teller:
    """Glijdend venster: hoe vaak iets per minuut en per uur mag, per sleutel (ip of 'alle')."""
    def __init__(self, per_min: int | None = None, per_uur: int | None = None):
        self.grenzen = [(60, per_min), (3600, per_uur)]
        self.log: dict[str, deque] = defaultdict(deque)
        self.lock = threading.Lock()

    def mag(self, wie: str) -> bool:
        nu = time.time()
        with self.lock:
            log = self.log[wie]
            while log and nu - log[0] > 3600:
                log.popleft()
            for venster, max_ in self.grenzen:
                if max_ is not None and sum(1 for t in log if nu - t <= venster) >= max_:
                    return False
            log.append(nu)
            return True


_tellers = {naam: Teller(**g) for naam, g in LIMIETEN.items()}
_nieuw = Teller(per_uur=NIEUW_PER_UUR)
_sleutels_alle = Teller(per_uur=SLEUTELS_PER_UUR)
_coach_dag = Teller(per_uur=60)                 # de stemcoach: hooguit 60 beurten per uur voor iedereen samen (± $0,20)
_heel_ip = Teller(per_min=20)                   # eigen oor in één keer (bij drukte): hooguit 20 uitingen per minuut per bezoeker
_meet_ip = Teller(per_min=30)                   # speltest-metingen: hooguit 30 pakketjes per minuut per bezoeker
_dash_fout = Teller(per_min=8)                  # dashboard: niet eindeloos wachtwoorden proberen
_leen_alle = Teller(per_uur=10)                 # leen je stem (ElevenLabs stem-naar-stem): hooguit 10 beurten per uur, samen
_vraag = ThreadPoolExecutor(8)   # zoekvragen; gehoord.Poort bepaalt hoeveel er echt tegelijk gaan


# ── treffers uit gehoord.de ──────────────────────────────────────────────

_KOP = re.compile(r"^- (?P<titel>.+?) \(#(?P<debat>\d+), (?P<kamer>[^)]+)\) · (?P<datum>\d\d-\d\d-\d{4}) (?P<tijd>\d\d:\d\d(?::\d\d)?)")
_SPREKER = re.compile(r'^\s+(?P<spreker>[^:"]+?): "(?P<tekst>.*)"\s*$')
_LINK = re.compile(r"(https://gehoord\.de/beraadslagingen/\d+(?:\?segment=(\d+))?)")


def treffers(result: dict) -> list[dict]:
    """Lees de treffers uit het MCP-antwoord (structured als dat er is, anders de tekst)."""
    uit, cur = [], None
    for regel in gehoord.tekst(result).splitlines():
        if m := _KOP.match(regel):
            d, t = m["datum"], m["tijd"]
            fmt = "%d-%m-%Y %H:%M:%S" if t.count(":") == 2 else "%d-%m-%Y %H:%M"
            cur = dict(titel=m["titel"], debat=m["debat"], kamer=m["kamer"],
                       moment=datetime.strptime(f"{d} {t}", fmt).replace(tzinfo=NL).isoformat(),
                       precisie=1 if t.count(":") == 2 else 60)
            uit.append(cur)
        elif cur and (m := _SPREKER.match(regel)):
            cur["spreker"], cur["tekst"] = m["spreker"].strip(), m["tekst"]
        elif cur and (m := _LINK.search(regel)):
            cur["link"] = m[1]
            cur["fragment"] = m[2] or f"d{cur['debat']}-{cur['moment']}-{knip.norm(cur.get('tekst', ''))[:40]}"
    return [t for t in uit if t.get("fragment") and t.get("tekst") and "Tweede" in t.get("kamer", "")]


_NAAM_ERVOOR = re.compile(r"\b(meneer|mevrouw|mijnheer|collega|heer|minister|staatssecretaris|lid)\s+$")


def kies(alle: list[dict], woord: str, n: int) -> list[dict]:
    """
    Liefst het woord los (niet als deel van een langer woord), veel verschillende sprekers,
    en niet direct na 'meneer'/'mevrouw': dan is het meestal een verkeerd verstane naam.
    """
    doel = knip.norm(woord)
    def naam(t):
        tekst = f" {knip.norm(t.get('tekst', ''))} "
        i = tekst.find(f" {doel}")
        return i >= 0 and bool(_NAAM_ERVOOR.search(tekst[:i + 1]))
    def los(t):
        return f" {doel} " in f" {knip.norm(t.get('tekst', ''))} " and not naam(t)
    gekozen, sprekers = [], set()
    for ronde in (0, 1, 2):
        for t in alle:
            if t in gekozen or len(gekozen) >= n:
                continue
            nieuw = t.get("spreker") not in sprekers
            if (ronde == 0 and los(t) and nieuw) or (ronde == 1 and los(t)) or (ronde == 2 and not naam(t)):
                gekozen.append(t)
                sprekers.add(t.get("spreker"))
    return gekozen


def _job(t: dict, woord: str) -> Future:
    k = knip.sleutel(t["fragment"], woord)
    with _jobs_lock:
        f = _jobs.get(k)
        if f is None or (f.done() and f.result() is None and not (knip.CLIPS / f"{k}.json").exists()):
            f = _jobs[k] = _werk.submit(_veilig, t, woord)
        return f


def _veilig(t, woord):
    try:
        return knip.clip(t, woord)
    except Exception as e:
        print(f"  ⚠ knip {t.get('fragment')}: {e}", flush=True)
        return None


def _stem(t: dict, woord: str, rang: int) -> dict:
    t = dict(t, rang=rang)
    _job(t, woord)
    return dict(id=knip.sleutel(t["fragment"], woord), spreker=t.get("spreker"), titel=t.get("titel"),
                moment=t["moment"], link=t.get("link"), tekst=(t.get("tekst") or "")[:400])


def _zoek(q: str) -> dict:
    with _zoek_lock[q.lower()]:            # zelfde vraag tegelijk → één zoekopdracht
        if gehoord.in_cache(q, ZOEK_LIMIT) is None and not _nieuw.mag("alle"):
            raise gehoord.TeDruk("te veel nieuwe vragen dit uur")
        return gehoord.zoek(q, limit=ZOEK_LIMIT)


def schoon(tekst: str) -> str:
    """Alleen woorden: letters, cijfers, apostrof en koppelteken; hooguit MAX_WOORDEN en MAX_TEKENS."""
    tekst = unicodedata.normalize("NFC", tekst or "")[:400]
    woorden = re.findall(r"[^\W_]+(?:['’-][^\W_]+)*", tekst)[:MAX_WOORDEN]
    uit = " ".join(woorden).replace("’", "'")
    return uit[:MAX_TEKENS].rsplit(" ", 1)[0] if len(uit) > MAX_TEKENS else uit


def sleutel_live() -> str:
    """Een sleutel voor één live-verstaan-sessie in de browser (15 min geldig, één keer bruikbaar)."""
    if not knip.eleven_bruikbaar():
        raise LookupError("live verstaan staat uit")
    r = requests.post("https://api.elevenlabs.io/v1/single-use-token/realtime_scribe",
                      headers={"xi-api-key": os.environ["ELEVENLABS_API_KEY"]}, timeout=8)
    if r.status_code in (401, 402, 403):
        knip.eleven_kapot(r)
    r.raise_for_status()
    return r.json()["token"]


def _totaal(result: dict, standaard: int) -> int:
    m = re.search(r"(\d+) treffer", gehoord.tekst(result))
    return int(m[1]) if m else standaard


def roep_woord(woord: str, n: int = N_STEMMEN, result: dict | None = None) -> dict:
    """Eén woord (of een woordgroep die echt gezegd is): een koor van Kamerleden."""
    t0 = time.time()
    result = result or _zoek(woord)
    alle = treffers(result)
    t_zoek = time.time() - t0
    stemmen = [_stem(t, woord, rang) for rang, t in enumerate(kies(alle, woord, n + RESERVE))]
    return dict(modus="woord", woord=woord, totaal=_totaal(result, len(alle)), stemmen=stemmen, max=n,
                laatst=alle[0]["moment"] if alle else None,      # gehoord.de geeft nieuwste eerst
                timing=dict(zoeken=round(t_zoek, 2)))


SLOT_STEMMEN = 4         # zoveel andere stemmen herhalen het laatste woord van een ketting
MAX_WOORDEN = 8


def roep_zin(zin: str) -> dict:
    """
    Een korte zin zoeken we eerst in zijn geheel. Is hij letterlijk gezegd, dan roept
    de Kamer hem als koor terug, net als een los woord. Zei niemand hem, dan wordt het
    een woordketting: elk woord uit een andere mond, en het laatste woord galmt na.
    """
    t0 = time.time()
    woorden = re.findall(r"[\w'-]+", zin)[:MAX_WOORDEN]
    zin = " ".join(woorden)
    r = _zoek(zin)
    if treffers(r):
        out = roep_woord(zin, result=r)
        out["modus"] = "zin"
        return out
    return ketting(woorden, t0)


def ketting(woorden: list[str], t0: float) -> dict:
    uniek = list(dict.fromkeys(w.lower() for w in woorden))
    f_w = {w: _vraag.submit(_zoek, w) for w in uniek}
    stukken, gebruikt = [], set()
    for i, w in enumerate(woorden):
        try:
            alle = treffers(f_w[w.lower()].result())
        except Exception:
            alle = []
        laatste = i == len(woorden) - 1
        vers = [t for t in alle if t.get("spreker") not in gebruikt] or alle   # liefst een nieuwe mond
        gekozen = kies(vers, w, 2 + (SLOT_STEMMEN if laatste else 0))
        if gekozen:
            gebruikt.add(gekozen[0].get("spreker"))
        stukken.append(dict(woord=w, stemmen=[_stem(t, w, i if j < 2 else len(woorden) + j)
                                              for j, t in enumerate(gekozen)]))
    return dict(modus="ketting", woord=" ".join(woorden), ketting=stukken, totaal=0,
                timing=dict(zoeken=round(time.time() - t0, 2)))


def roep(tekst: str) -> dict:
    tekst = schoon(tekst)
    if not tekst:
        return dict(stilte=True)
    if " " in tekst:
        return roep_zin(tekst)
    return roep_woord(tekst)


def voorzitter() -> dict:
    """Opening en schorsing door echte voorzitters: een paar stemmen per uitspraak, één keer gezocht en geknipt."""
    for soort, zin in VOORZITTER.items():
        if soort not in _voorzitter:
            try:
                r = roep_woord(zin, n=4)
                if r["stemmen"]:
                    _voorzitter[soort] = dict(woord=zin, stemmen=r["stemmen"])
            except Exception as e:
                print(f"  ⚠ voorzitter {soort}: {e}", flush=True)
    return _voorzitter


ZINNEN = knip.DATA / "zinnen.json"          # zie zinnen.py: hele zinnen per soort
VLAG = knip.DATA / "vlag.json"              # zie vlag.py: woordparen, zinnen van links en rechts
TUSSEN = knip.DATA / "tussen.json"          # zie tussen.py: wat de voorzitter zegt als je afdwaalt
GEVOEL = knip.DATA / "vr_gevoel.json"      # zie vr_gevoel.py: hoe iets gezegd is, per uitspraak
SPEL = knip.DATA / "spel.json"              # zie spel.py: de drie spelen (ontwijken, de aanzet, na de zomer) en partijwoorden
KOOR = knip.DATA / "koor" / "koor.json"     # zie koor.py: Kamerleden over de Kamer zelf, en zinnen uit dezelfde mal (geknipt op de Mac)
KRENTEN = knip.DATA / "krenten" / "krenten.json"      # zinnen die je onthoudt (krenten.py)
HELDER = knip.DATA / "helder"                         # de oude clips in vol geluid (helder.py)
POLEN = ["kwaad", "grof", "spot", "grappig", "geraakt", "plechtig", "ontwijkend", "stellig"]
TAFEL = HERE.parent / "tafel"                # De Tafel: de podcast-versie (pakket en clips gebouwd op de Mac)


def _keur() -> dict:
    return json.loads((HELDER / "keur.json").read_text()) if (HELDER / "keur.json").exists() else {}


def vr_pakket() -> bytes:
    """
    Alles voor de VR-versie in één JSON: de stemmen (clip-id, spreker, debat, context), de vaste
    voorbeelden, de voorzitter, en de ruimte van uitspraken (3D-plek en thema per stem).
    De lijst met clips wordt elk uur opnieuw uit de zoekcache gehaald.
    """
    from . import vr_pakket as vp
    with _pakket_lock:
        if not vp.BASIS.exists() or time.time() - vp.BASIS.stat().st_mtime > 3600:
            vp.basis()
        bronnen = [vp.BASIS, vp.RUIMTE, GEVOEL, HERE / "probeer.txt", ZINNEN, VLAG, TUSSEN, SPEL, KOOR, KRENTEN, HELDER / "keur.json"]
        t = max(p.stat().st_mtime for p in bronnen if p.exists())
        if _pakket["data"] and t <= _pakket["t"] and len(_voorzitter) == len(VOORZITTER):
            return _pakket["data"]
        basis = json.loads(vp.BASIS.read_text())
        ruimte = json.loads(vp.RUIMTE.read_text()) if vp.RUIMTE.exists() else {}
        gevoel = json.loads(GEVOEL.read_text()) if GEVOEL.exists() else {}
        stemmen = {i["id"]: {k: v for k, v in i.items() if k != "id"} for i in basis}
        # hele zinnen (zinnen.py) en de zinnen van Vlag: ook stemmen, maar met een soort en een partij
        zinnen = json.loads(ZINNEN.read_text()) if ZINNEN.exists() else {"soorten": [], "items": []}
        for z in zinnen["items"]:
            stemmen[z["id"]] = dict(woord=z["zin"], tekst=z["zin"], soort=z["soort"], spreker=z["spreker"], titel=z["titel"],
                                    moment=z["moment"], link=z["link"], duur=z["duur"])
        vlag = json.loads(VLAG.read_text()) if VLAG.exists() else {"paren": [], "clips": []}
        for c in vlag["clips"]:
            stemmen["v" + c["id"]] = dict(woord=c["woord"], tekst=c["tekst"], spreker=f"{c['naam']} ({c['partij']})",
                                          titel=c["titel"], moment=c["moment"], link=c["link"], duur=c["duur"],
                                          w0=c["w0"], w1=c["w1"], vlag=True, **({"zin": c["zin"]} if c.get("zin") else {}))
        tussen = json.loads(TUSSEN.read_text()) if TUSSEN.exists() else {}
        ingrijpen = {}
        for soort, lijst in (tussen.get("voorzitter") or {}).items():
            for z in lijst:
                stemmen[z["id"]] = dict(woord=z["zin"], tekst=z["zin"], spreker=z["spreker"], titel=z["titel"], moment=z["moment"],
                                        link=z["link"], duur=z["duur"], vz=soort)
            ingrijpen[soort] = [z["id"] for z in lijst]
        per_woord: dict[str, list[str]] = defaultdict(list)
        for i in basis:
            per_woord[i["woord"].lower()].append(i["id"])
        voorbeelden = []
        for w in (HERE / "probeer.txt").read_text().splitlines():
            w = w.strip()
            if not w or w.startswith("#") or not per_woord.get(w.lower()):
                continue
            pad = gehoord._cachepad(w, ZOEK_LIMIT)
            totaal = _totaal(json.loads(pad.read_text()), 0) if pad.exists() else 0
            voorbeelden.append(dict(woord=w, totaal=totaal, stemmen=per_woord[w.lower()][:N_STEMMEN + RESERVE]))
        vz = {k: dict(woord=v["woord"], stemmen=[s["id"] for s in v["stemmen"] if s["id"] in stemmen])
              for k, v in _voorzitter.items()}
        spel = json.loads(SPEL.read_text()) if SPEL.exists() else None
        if spel:          # alleen wat de spelen nodig hebben; deze clips zijn geen sterren in het archief
            houd = ("zin", "tekst", "spreker", "partij", "wie", "titel", "moment", "link", "duur", "groep", "aanzet", "vanaf",
                    "formule", "niveau", "woord", "maanden", "label", "w0", "w1", "soort")
            koor = json.loads(KOOR.read_text()) if KOOR.exists() else {"items": {}, "groepen": {}}
            spel["items"] = {**spel["items"], **koor["items"]}; spel["groepen"] = {**spel["groepen"], **koor["groepen"]}
            spel = dict(items={i: {k: v for k, v in it.items() if k in houd} for i, it in spel["items"].items()},
                        groepen=spel["groepen"], aanzetten=spel["aanzetten"], school=spel["school"])
        _pakket.update(t=t, data=json.dumps(dict(versie=int(t), voorbeelden=voorbeelden, voorzitter=vz,
                                                 stemmen=stemmen, ruimte=ruimte, zinsoorten=zinnen["soorten"], vz=ingrijpen,
                                                 vlag=dict(paren=vlag["paren"]), lr=LR,
                                                 krenten=json.loads(KRENTEN.read_text()) if KRENTEN.exists() else [],      # krenten.py
                                                 dof=[i for i, q in _keur().items() if i in stemmen and q["snr"] < 13],      # te veel ruis (helder.py)
                                                 polen=POLEN, gevoel={k: v for k, v in gevoel.items() if k in stemmen}, spel=spel),
                                            ensure_ascii=False).encode())
        return _pakket["data"]


def _zout() -> bytes:
    if not _ZOUT.exists():
        _ZOUT.parent.mkdir(parents=True, exist_ok=True)
        _ZOUT.write_text(secrets.token_hex(16))
    return _ZOUT.read_text().encode()


def bewaar(ip: str, bron: str, ruw: str, ui: str, r: dict | None = None, code: int = 200):
    """Eén regel per roep in data/roepen.jsonl. Geen IP-adres, wel een vaste anonieme bezoeker-code."""
    regel = dict(t=datetime.now(NL).isoformat(timespec="seconds"),
                 wie=hashlib.sha256(_zout() + ip.encode()).hexdigest()[:10],
                 bron=bron[:12], ui=ui[:12], ruw=(ruw or "")[:300], code=code)
    if r:
        regel.update(woord=r.get("woord"), modus=r.get("modus") or ("stilte" if r.get("stilte") else None),
                     totaal=r.get("totaal"),
                     stemmen=len(r.get("stemmen") or []) or sum(len(k["stemmen"]) for k in r.get("ketting") or []))
    try:
        with _roepen_lock, ROEPEN.open("a") as f:
            f.write(json.dumps(regel, ensure_ascii=False) + "\n")
    except Exception as e:
        print(f"  ⚠ bewaren: {e}", flush=True)


def voorverwarmen(pad: Path, pauze: float = 6.0):
    """
    Woorden alvast zoeken (geen clips), rustig na elkaar zodat gehoord.de er geen last van
    heeft. Alleen wat nog niet in de cache staat; zo blijft een zin met gewone woorden snel.
    """
    woorden = [w.strip().lower() for w in pad.read_text().splitlines() if w.strip() and not w.startswith("#")]
    nieuw = [w for w in woorden if gehoord.in_cache(w, ZOEK_LIMIT) is None]
    print(f"  voorverwarmen: {len(nieuw)} van {len(woorden)} woorden nog zoeken", flush=True)
    for w in nieuw:
        try:
            _zoek(w)
        except gehoord.NietIngelogd:
            return
        except Exception as e:
            print(f"  ⚠ voorverwarmen {w}: {e}", flush=True)
        time.sleep(pauze)
    print("  voorverwarmen klaar", flush=True)


def stt(audio: bytes, mime: str) -> str:
    ext = {"audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/wav": "wav"}.get(mime.split(";")[0], "webm")
    return knip.verstaan(audio, f"roep.{ext}", mime.split(";")[0])["text"].strip()


_VULWOORDEN = set("eh uh euh ehm uhm hm nou ja zo".split())


def wat_je_riep(zin: str, max_woorden: int = 6) -> str:
    """Wat er in de put valt: de laatste woorden van je roep, zonder 'eh' en 'nou' aan de randen."""
    w = alles = re.findall(r"[\w'-]+", zin.lower())
    w = list(w)
    while w and w[0] in _VULWOORDEN:
        w.pop(0)
    while w and w[-1] in _VULWOORDEN:
        w.pop()
    return " ".join((w or alles)[-max_woorden:])


# ── http ─────────────────────────────────────────────────────────────────

class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    publiek = False          # online: geen inlogroutes, de token komt van de eigen Mac

    def log_message(self, *a):
        pass

    def _send(self, code, body, ctype="application/json", extra: dict | None = None):
        if isinstance(body, (dict, list)):
            body = json.dumps(body, ensure_ascii=False).encode()
        elif isinstance(body, str):
            body = body.encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _via_tunnel(self) -> bool:
        """Rechtstreeks op localhost (SSH-tunnel), niet via Caddy: Caddy zet altijd X-Forwarded-For."""
        return self.client_address[0] == "127.0.0.1" and not self.headers.get("X-Forwarded-For")

    def _ip(self) -> str:
        # achter Caddy is client_address altijd 127.0.0.1; Caddy zet het echte adres achteraan
        if self.publiek and (xff := self.headers.get("X-Forwarded-For")):
            return xff.split(",")[-1].strip()
        return self.client_address[0]

    def _coach(self, u):
        q = parse_qs(u.query)
        ref, formule = (q.get("ref") or [""])[0], (q.get("formule") or [""])[0][:120]
        soort = (q.get("soort") or [""])[0]
        lengte = int(self.headers.get("Content-Length") or 0)
        eigen = self._lees(lengte, 2_000_000)          # altijd eerst lezen: anders blijft de opname in de verbinding hangen
        if not os.environ.get("OPENAI_API_KEY"):
            return self._send(503, {"fout": "geen coach"})
        if not re.fullmatch(r"[0-9a-f]{16}", ref) or not 0 < lengte <= 2_000_000 or not self._eigen_pagina():
            return self._send(400, {"fout": "onbekende formule"})
        mp3 = knip.CLIPS / f"{ref}.mp3"
        if not mp3.exists() or self._te_vaak("upload") or not _coach_dag.mag(time.strftime("%Y%m%d")):
            return self._send(429, {"fout": "de coach is even met pauze"})
        inhoud = [{"type": "input_audio", "audio_url": "data:audio/mpeg;base64," + base64.b64encode(mp3.read_bytes()).decode()},
                  {"type": "input_audio", "audio_url": "data:audio/wav;base64," + base64.b64encode(eigen).decode()},
                  {"type": "input_text", "text": (
                      f"Clip 1 begint met een Tweede Kamerlid dat een interruptie inzet met: '{formule}…' (en dan afmaakt). "
                      f"Clip 2 is een speler die dezelfde aanzet '{formule}…' uitspreekt, zodat de zaal hem kan afmaken. "
                      "Je bent een debatcoach, warm maar eerlijk. Beoordeel alleen de aanzet in clip 2: klinkt hij stellig, "
                      "met adem en nadruk, in een tempo waarop de zaal luistert, als iemand die het woord neemt? "
                      "Antwoord alleen met JSON: {\"score\": 0-100, \"tip\": \"één tip in hooguit 12 Nederlandse woorden, tegen de speler (je/jij)\"}.")
                   if soort == "aanzet" else (
                      f"Clip 1 is een Tweede Kamerlid dat zegt: '{formule}'. Clip 2 is iemand die dat zo precies mogelijk nadoet "
                      "(zelfde woorden, melodie, tempo, nadruk; niet de stem zelf). Je bent een dictiecoach, warm maar eerlijk. "
                      "Antwoord alleen met JSON: {\"score\": 0-100, \"tip\": \"één tip in hooguit 16 Nederlandse woorden\"}.")}]
        try:
            r = requests.post("https://api.openai.com/v1/responses", headers={"Authorization": f"Bearer {os.environ['OPENAI_API_KEY']}"},
                              json={"model": "gpt-6.3-astra", "input": [{"role": "user", "content": inhoud}],
                                    "reasoning": {"effort": "low"}, "max_output_tokens": 300}, timeout=40)
            j = r.json()
            uit = "".join(c.get("text", "") for o in j.get("output", []) if o.get("type") == "message" for c in o.get("content", []))
            m = re.search(r"\{.*\}", uit, re.S)
            d = json.loads(m[0]) if m else {}
            return self._send(200, {"score": int(d.get("score", 0)), "tip": str(d.get("tip", ""))[:160]})
        except Exception as e:
            return self._send(502, {"fout": f"coach: {e}"[:160]})

    def _lees(self, lengte: int, max_: int) -> bytes:
        if 0 < lengte <= max_:
            return self.rfile.read(lengte)
        if lengte:
            self.close_connection = True
        return b""

    def _leen(self):
        lengte = int(self.headers.get("Content-Length") or 0)
        opname = self._lees(lengte, 400_000)              # ± 12 s op 16 kHz: genoeg voor één zin
        if not os.environ.get("ELEVENLABS_API_KEY"):
            return self._send(503, {"fout": "geen stemmen"})
        if not 0 < lengte <= 400_000 or not self._eigen_pagina():
            return self._send(400, {"fout": "die opname past niet"})
        if self._te_vaak("upload") or not _leen_alle.mag("alle"):
            return self._send(429, {"fout": "de stemmen zijn even op"})
        try:
            return self._send(200, stemleen.leen(opname))
        except Exception as e:
            return self._send(502, {"fout": f"leen: {e}"[:160]})

    def _te_vaak(self, soort: str = "roep") -> bool:
        return not _tellers[soort].mag(self._ip())

    def _oor(self, pad: str):
        # eigen oor, voor iedereen: wat je zegt wordt hier verstaan en meteen weggegooid; het gaat nergens anders heen
        body = self._lees(int(self.headers.get("Content-Length") or 0), 700_000)
        if not self._eigen_pagina():
            return self._send(403, {"fout": "alleen vanaf de echokamer"})
        if not oor.beschikbaar():
            return self._send(503, {"fout": "geen eigen oor geïnstalleerd"})
        try:
            if pad == "/kamer/oor/begin":
                return self._send(200, {"id": oor.begin(self._ip())})
            if pad == "/kamer/oor/heel":           # terugval bij drukte: in één keer, na het loslaten
                if not _heel_ip.mag(self._ip()):
                    return self._send(429, {"fout": "even op adem komen"})
                return self._send(200, {"tekst": oor.heel(body)})
            if pad == "/kamer/oor/woorden":        # de ene zin uit de carrière, met woordtijden
                if not _heel_ip.mag(self._ip()):
                    return self._send(429, {"fout": "even op adem komen"})
                return self._send(200, {"woorden": oor.woorden(body)})
            m = re.fullmatch(r"/kamer/oor/([0-9a-f]{16})(/einde)?", pad)
            if not m:
                return self._send(404, {})
            if m.group(2):
                return self._send(200, {"tekst": oor.einde(m.group(1))})
            return self._send(200, oor.stuk(m.group(1), body))
        except KeyError:
            return self._send(410, {"fout": "die stroom is er niet meer"})
        except RuntimeError as e:
            return self._send(503, {"fout": str(e)[:40]})      # 'vol': de pagina valt terug op /kamer/oor/heel
        except Exception as e:
            return self._send(503, {"fout": f"oor: {e}"[:160]})

    def _dashboard_mag(self) -> bool:
        ww = os.environ.get("KAMER_DASHBOARD", "")
        kop = self.headers.get("Authorization", "")
        if sum(1 for t in _dash_fout.log[self._ip()] if time.time() - t < 60) >= 8:     # te vaak fout: even niet
            return False
        if not ww or not kop.startswith("Basic "):
            return False
        try:
            gegeven = base64.b64decode(kop[6:]).decode().split(":", 1)[-1]
        except Exception:
            return False
        if secrets.compare_digest(gegeven.encode(), ww.encode()):
            return True
        _dash_fout.mag(self._ip())
        return False

    def _uit_lab(self) -> bool:
        return urlparse(self.headers.get("Referer") or "").path.startswith("/kamer/lab/") or not self.publiek

    def _eigen_pagina(self) -> bool:
        """Alleen verzoeken vanaf de eigen pagina (geen andere sites die sleutels komen halen)."""
        if not self.publiek:
            return True
        host = self.headers.get("Host", "")
        bron = self.headers.get("Origin") or self.headers.get("Referer") or ""
        return urlparse(bron).netloc == host

    def _roep(self, woord: str, bron: str = "typ", ruw: str = "", ui: str = "", bewaar_woord: bool = True):
        ruw = ruw or (woord if bewaar_woord else "")
        woord = schoon(woord)
        if not woord:
            return self._send(400, {"fout": "geen woord"})
        if self._te_vaak():
            bewaar(self._ip(), bron, ruw, ui, code=429)
            return self._send(429, {"fout": "even op adem komen", "schors": True})
        try:
            r = roep(woord)
        except gehoord.NietIngelogd:
            return self._send(401, {"fout": "niet ingelogd bij gehoord.de", "login": "/kamer/login"})
        except gehoord.TeDruk:
            bewaar(self._ip(), bron, ruw, ui, code=429)
            return self._send(429, {"fout": "de put is even vol; roep zo nog eens", "vol": True})
        except Exception as e:
            return self._send(502, {"fout": str(e)[:200]})
        bewaar(self._ip(), bron, ruw, ui, r if bewaar_woord else {**r, "woord": None})
        return self._send(200, r)

    def do_GET(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        p = u.path.rstrip("/")
        if p == "":                                       # de site is de VR-ervaring (ook makkelijker typen in de bril)
            return self._send(302, b"", "text/plain", {"Location": "/kamer/vr/"})
        if p in ("/kamer", "/echokamer", "/web"):
            return self._send(200, (HERE / "index.html").read_bytes(), "text/html; charset=utf-8",
                              {"Cache-Control": "no-store"})
        if p == "/kamer/status":
            try:            # welke commit draait hier (geschreven door deploy/bijwerken.sh)
                versie = json.loads((knip.DATA / "versie.json").read_text())
            except Exception:
                versie = None
            return self._send(200, {"ingelogd": gehoord.ingelogd(), "versie": versie})
        if self.publiek and p in ("/kamer/login", "/kamer/callback") and not self._via_tunnel():
            return self._send(404, {})
        if p == "/kamer/login":
            url = gehoord.login_url(f"http://localhost:{self.server.server_port}/kamer/callback")
            return self._send(302, b"", "text/plain", {"Location": url})
        if p == "/kamer/callback":
            try:
                gehoord.login_terug(q["code"], q["state"])
            except Exception as e:
                return self._send(400, f"Inloggen mislukt: {e}", "text/plain; charset=utf-8")
            return self._send(302, b"", "text/plain", {"Location": "/kamer"})
        if p == "/kamer/zoek":
            w = ruw = q.get("w", "")[:400]
            bron = q.get("bron") or "typ"
            if q.get("gesproken"):
                w, bron = wat_je_riep(w), "stem"
                print(f"  gesproken: {schoon(ruw)!r} → {schoon(w)!r}", flush=True)
            if q.get("ui") == "vr" and q.get("ok") != "1":      # geen vinkje: wel tellen, niet wat je zei
                ruw = ""
            return self._roep(w, bron, ruw, q.get("ui", ""), bewaar_woord=not (q.get("ui") == "vr" and q.get("ok") != "1"))
        if p == "/kamer/voorzitter":
            return self._send(200, _voorzitter, extra={"Cache-Control": "max-age=300"})
        if p == "/kamer/vr/pakket.json":
            try:
                return self._send(200, vr_pakket(), extra={"Cache-Control": "no-cache"})
            except Exception as e:
                return self._send(502, {"fout": f"geen pakket: {e}"[:200]})
        if p in ("/kamer/dashboard", "/kamer/dashboard/data.json", "/kamer/dashboard/teksten.json"):     # speltest-dashboard, achter een wachtwoord
            if not self._dashboard_mag():
                return self._send(401, b"wachtwoord nodig", "text/plain; charset=utf-8",
                                  {"WWW-Authenticate": 'Basic realm="Echokamer speltest", charset="UTF-8"', "Cache-Control": "no-store"})
            if p.endswith("teksten.json"):                 # licht CMS: de lobbyteksten (teksten.py)
                return self._send(200, {"origineel": teksten.origineel((VR / "index.html").read_text()), "eigen": teksten.lees(),
                                        "geschiedenis": teksten.geschiedenis()}, extra={"Cache-Control": "no-store"})
            if p.endswith(".json"):
                dagen = int(q.get("dagen", "30")) if q.get("dagen", "30").isdigit() else 30
                versie = q.get("versie") if q.get("versie") in ("lab", "publiek") else "alle"
                return self._send(200, {**meten.samenvatting(dagen, versie), "oor": oor.drukte()}, extra={"Cache-Control": "no-store"})

            return self._send(200, (HERE / "dashboard.html").read_bytes(), "text/html; charset=utf-8",
                              {"Cache-Control": "no-store", "X-Robots-Tag": "noindex"})
        if u.path in ("/lab", "/lab/", "/kamer/lab", "/speeltuin"):     # de speeltuin: dezelfde code, met alle experimenten
            return self._send(302, b"", "text/plain", {"Location": "/kamer/lab/"})
        if u.path in ("/kamer/vr/manifest.webmanifest", "/kamer/lab/manifest.webmanifest"):   # installeren als app (Quest, telefoon)
            lab = u.path.startswith("/kamer/lab/")
            ic = [{"src": f"/kamer/vr/beeld/icoon/{n}-{px}.png", "sizes": f"{px}x{px}", "type": "image/png", "purpose": doel}
                  for n, doel in (("icoon", "any"), ("icoon-maskeer", "maskable")) for px in (192, 512)]
            m = {"name": "De Tweede Echokamer" + (" · speeltuin" if lab else ""), "short_name": "Echokamer" + (" lab" if lab else ""),
                 "id": "/kamer/lab/" if lab else "/kamer/vr/", "start_url": "/kamer/lab/" if lab else "/kamer/vr/",
                 "scope": "/kamer/lab/" if lab else "/kamer/vr/", "display": "fullscreen", "display_override": ["fullscreen", "standalone"],
                 "background_color": "#040509", "theme_color": "#040509", "lang": "nl", "icons": ic,
                 "description": "Een parlement dat zichzelf herhaalt, gebouwd uit duizenden echte fragmenten uit de Tweede Kamer."}
            return self._send(200, json.dumps(m, ensure_ascii=False).encode(), "application/manifest+json", {"Cache-Control": "no-cache"})
        if u.path in ("/kamer/lab/", "/kamer/lab/sw.js"):

            p = "/kamer/vr/" + ("index.html" if u.path.endswith("/") else "sw.js")
        if u.path in ("/kamer/lab/oor", "/kamer/lab/oor/"):      # oortest: wat verstaat het eigen oor, en wat matcht
            return self._send(200, (VR / "oortest.html").read_bytes(), "text/html; charset=utf-8",
                              {"Cache-Control": "no-cache", "X-Robots-Tag": "noindex"})
        if u.path in ("/vr", "/vr/", "/kamer/vr"):          # met slash: dan valt de pagina onder de service worker
            return self._send(302, b"", "text/plain", {"Location": "/kamer/vr/"})
        if u.path == "/kamer/vr/":
            p = "/kamer/vr/index.html"
        if p.startswith("/kamer/vr/"):
            rel = p[len("/kamer/vr/"):]
            bestand = (VR / rel).resolve()
            if re.fullmatch(r"[a-z0-9_./-]+", rel) and VR.resolve() in bestand.parents and bestand.is_file() \
                    and bestand.suffix in VR_SOORTEN:
                cache = "no-cache" if bestand.suffix in (".html", ".js") and "lib/" not in rel else "max-age=86400"
                inhoud = teksten.vul_in(bestand.read_text()).encode() if rel == "index.html" else bestand.read_bytes()
                return self._send(200, inhoud, VR_SOORTEN[bestand.suffix], {"Cache-Control": cache})
            return self._send(404, {})
        if _bronnen and (p.startswith("/kamer/elders/") or p == "/kamer/lab/elders"):      # speeltuin: Elders (bronnen/)
            if p == "/kamer/elders/zoek" and self._te_vaak():
                return self._send(429, {"fout": "even op adem komen"})
            r = _bronnen.route(p, q)
            if r:
                return self._send(r[0], r[1], r[2], {"Cache-Control": "max-age=86400" if r[2] == "audio/mpeg" else "no-cache", "X-Robots-Tag": "noindex"})
        if p.startswith("/kamer/verteller/") and _verteller:
            r = _verteller.route(p)
            if not r:
                return self._send(404, {"fout": "niet gevonden"})
            return self._send(200, r[0], r[1], {"Cache-Control": "no-cache" if r[1] == "application/json" else "max-age=86400"})
        if p.startswith("/kamer/talkshow/") and _talkshow:     # speeltuin: Aanschuiven (talkshow.py, los weg te halen)
            r = _talkshow.route(p)
            return self._send(200, r[0], r[1], {"Cache-Control": "no-cache" if r[1].endswith("json") else "max-age=86400"}) if r else self._send(404, {})
        if u.path in ("/tafel", "/tafel/"):
            if u.path == "/tafel":
                return self._send(302, b"", "text/plain", {"Location": "/tafel/"})
            return self._send(200, (TAFEL / "index.html").read_bytes(), "text/html; charset=utf-8", {"Cache-Control": "no-cache"})
        if p in ("/tafel/tafel.js", "/tafel/sw.js"):
            return self._send(200, (TAFEL / p.rsplit("/", 1)[1]).read_bytes(), "text/javascript; charset=utf-8",
                              {"Cache-Control": "no-cache"})
        if p == "/tafel/pakket.json":
            f = TAFEL / "data" / "pakket.json"
            return self._send(200, f.read_bytes(), "application/json", {"Cache-Control": "no-cache"}) if f.exists() else self._send(404, {})
        if re.fullmatch(r"/tafel/clip/t\d+", p):
            f = TAFEL / "data" / "clips" / f"{p.rsplit('/', 1)[1]}.mp3"
            return self._send(200, f.read_bytes(), "audio/mpeg", {"Cache-Control": "max-age=31536000"}) if f.exists() else self._send(404, {})
        if u.path in ("/studie", "/studie/", "/kamer/studie"):
            return self._send(302, b"", "text/plain", {"Location": "/kamer/studie/"})
        if u.path == "/kamer/studie/":
            return self._send(200, (HERE / "studie" / "index.html").read_bytes(), "text/html; charset=utf-8", {"Cache-Control": "no-cache"})
        if p == "/kamer/studie/trend.json":
            f = knip.DATA / "studie" / "trend.json"
            return self._send(200, f.read_bytes(), "application/json", {"Cache-Control": "no-cache"}) if f.exists() else self._send(404, {})
        if re.fullmatch(r"/kamer/studie/clip/[a-z0-9_]{2,40}", p):
            f = knip.DATA / "studie" / f"{p.rsplit('/', 1)[1]}.mp3"
            return self._send(200, f.read_bytes(), "audio/mpeg", {"Cache-Control": "max-age=86400"}) if f.exists() else self._send(404, {})
        if u.path in ("/vlag", "/vlag/", "/kamer/vlag"):
            return self._send(302, b"", "text/plain", {"Location": "/kamer/vlag/"})
        if u.path == "/kamer/vlag/":
            return self._send(200, (HERE / "vlag" / "index.html").read_bytes(), "text/html; charset=utf-8", {"Cache-Control": "no-cache"})
        if p == "/kamer/vlag/vlag.json":
            f = knip.DATA / "vlag.json"
            return self._send(200, f.read_bytes(), "application/json", {"Cache-Control": "no-cache"}) if f.exists() else self._send(404, {})
        if re.fullmatch(r"/kamer/vlag/clip/[0-9a-f]{16}", p):
            f = knip.DATA / "vlag" / f"{p.rsplit('/', 1)[1]}.mp3"
            return self._send(200, f.read_bytes(), "audio/mpeg", {"Cache-Control": "max-age=31536000"}) if f.exists() else self._send(404, {})
        if p == "/kamer/werker.js":
            return self._send(200, (HERE / "werker.js").read_bytes(), "text/javascript; charset=utf-8",
                              {"Cache-Control": "max-age=3600"})
        m = re.fullmatch(r"(/kamer/clip/([vz]?[0-9a-f]{16}))\.h", p)
        if m:                                                      # dezelfde clip in vol geluid (helder.py); is die er niet, dan de gewone
            mp3 = HELDER / f"{m[2]}.mp3"
            if mp3.exists():
                return self._send(200, mp3.read_bytes(), "audio/mpeg", {"Cache-Control": "max-age=31536000"})
            p = m[1]
        if re.fullmatch(r"/kamer/clip/z[0-9a-f]{16}", p):          # hele zinnen rond een vlag-woord (spel links of rechts)
            mp3 = knip.DATA / "vlag" / "zin" / f"{p[-16:]}.mp3"
            if mp3.exists():
                return self._send(200, mp3.read_bytes(), "audio/mpeg", {"Cache-Control": "max-age=31536000"})
            return self._send(404, {})
        if re.fullmatch(r"/kamer/clip/v[0-9a-f]{16}", p):          # zinnen van Vlag (eigen map)
            mp3 = knip.DATA / "vlag" / f"{p[-16:]}.mp3"
            if mp3.exists():
                return self._send(200, mp3.read_bytes(), "audio/mpeg", {"Cache-Control": "max-age=31536000"})
            return self._send(404, {})
        if p.startswith("/kamer/clip/"):
            k = re.sub(r"[^0-9a-f]", "", p.rsplit("/", 1)[1])
            for f in (KOOR.parent / f"{k}.mp3", KRENTEN.parent / f"{k}.mp3"):
                if f.exists():
                    return self._send(200, f.read_bytes(), "audio/mpeg", {"Cache-Control": "max-age=31536000"})
            mp3 = knip.CLIPS / f"{k}.mp3"
            if not mp3.exists():
                f = _jobs.get(k)
                if f is None:
                    return self._send(404, {})
                try:
                    f.result(timeout=20)
                except Exception:
                    pass
            if mp3.exists() and (knip.CLIPS / f"{k}.json").exists():
                return self._send(200, mp3.read_bytes(), "audio/mpeg", {"Cache-Control": "max-age=31536000"})
            return self._send(404, {})
        self._send(404, {})

    def do_POST(self):
        u = urlparse(self.path)
        pad, ui = u.path, (parse_qs(u.query).get("ui") or [""])[0]
        if pad == "/kamer/sleutel":
            if not self._eigen_pagina():
                return self._send(403, {"fout": "alleen vanaf de echokamer"})
            if self._te_vaak("sleutel") or not _sleutels_alle.mag("alle"):
                return self._send(429, {"fout": "even op adem komen"})
            try:
                return self._send(200, {"token": sleutel_live()})
            except Exception as e:      # de browser neemt dan zelf op en stuurt het naar /kamer/verstaan
                return self._send(503, {"fout": f"geen sleutel: {e}"[:160], "lokaal": True})
        if pad.startswith("/kamer/oor"):       # eigen oor: live verstaan op deze server (oor.py), alleen speeltuin
            return self._oor(pad)
        if pad == "/kamer/dashboard/teksten":     # licht CMS: lobbyteksten bewaren (achter het dashboardwachtwoord)
            body = self._lees(int(self.headers.get("Content-Length") or 0), 100_000)
            if not self._dashboard_mag():
                return self._send(401, {"fout": "wachtwoord nodig"})
            try:
                bekend = {o["sleutel"] for o in teksten.origineel((VR / "index.html").read_text())}
                return self._send(200, {"eigen": teksten.bewaar(json.loads(body), bekend)})
            except Exception as e:
                return self._send(400, {"fout": str(e)[:160]})
        if pad == "/kamer/meet":             # speltest: anonieme gebeurtenissen (meten.py)
            body = self._lees(int(self.headers.get("Content-Length") or 0), 64_000)
            if not body or not self._eigen_pagina() or not _meet_ip.mag(self._ip()):
                return self._send(204, b"", "text/plain")
            try:
                meten.opslaan(body, self._ip())
            except Exception:
                pass
            return self._send(204, b"", "text/plain")
        if pad in ("/kamer/coach", "/kamer/leen") and not self._uit_lab():     # experimenten: alleen vanuit de speeltuin
            self._lees(int(self.headers.get("Content-Length") or 0), 2_000_000)
            return self._send(403, {"fout": "alleen in de speeltuin"})
        if pad == "/kamer/coach":            # Kamerpraatschool: de stemcoach (GPT-6.3 Astra), alleen als er een sleutel is
            return self._coach(u)
        if pad == "/kamer/leen":             # leen je stem: vier stemmen zeggen jouw zin na (stemleen.py)
            return self._leen()
        if pad not in ("/kamer/roep", "/kamer/verstaan"):
            return self._send(404, {})
        lengte = int(self.headers.get("Content-Length") or 0)
        soort = self.headers.get("Content-Type", "")
        if not 0 < lengte <= MAX_UPLOAD or not soort.startswith("audio/"):
            return self._send(413, {"fout": "die opname past niet in de put"})
        if not self._eigen_pagina():
            return self._send(403, {"fout": "alleen vanaf de echokamer"})
        if self._te_vaak("upload"):
            return self._send(429, {"fout": "even op adem komen"})
        body = self.rfile.read(lengte)
        t0 = time.time()
        try:
            zin = stt(body, self.headers.get("Content-Type", "audio/webm"))
        except Exception as e:
            return self._send(502, {"fout": f"verstaan mislukt: {e}"[:200]})
        if pad == "/kamer/verstaan":         # alleen verstaan (terugval als live verstaan niet werkt)
            return self._send(200, {"tekst": zin, "timing": {"verstaan": round(time.time() - t0, 2)}})
        woord = schoon(wat_je_riep(zin))
        print(f"  verstaan (upload): {schoon(zin)!r} → {woord!r}", flush=True)
        if not woord:
            bewaar(self._ip(), "upload", zin, ui, {"stilte": True})
            return self._send(200, {"stilte": True, "zin": zin})
        t_stt = time.time() - t0
        if self._te_vaak():
            bewaar(self._ip(), "upload", zin, ui, code=429)
            return self._send(429, {"fout": "even op adem komen", "schors": True})
        try:
            r = roep(woord)
        except gehoord.NietIngelogd:
            return self._send(401, {"fout": "niet ingelogd bij gehoord.de", "login": "/kamer/login"})
        except gehoord.TeDruk:
            bewaar(self._ip(), "upload", zin, ui, code=429)
            return self._send(429, {"fout": "de put is even vol; roep zo nog eens", "vol": True})
        except Exception as e:
            return self._send(502, {"fout": str(e)[:200]})
        bewaar(self._ip(), "upload", zin, ui, r)
        r["zin"] = zin
        r.setdefault("timing", {})["verstaan"] = round(t_stt, 2)
        self._send(200, r)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=PORT)
    ap.add_argument("--publiek", action="store_true",
                    help="voor online: alleen localhost luisteren (achter Caddy); inloggen bij gehoord.de kan dan alleen via een SSH-tunnel")
    ap.add_argument("--warm", type=Path, default=HERE / "veelwoorden.txt",
                    help="woorden (één per regel) die rustig vooraf gezocht worden; --warm '' om over te slaan")
    a = ap.parse_args()
    from dotenv import load_dotenv
    load_dotenv(ROOT / ".env", override=True)
    print(f"ECHOKAMER · {'ingelogd' if gehoord.ingelogd() else 'nog niet ingelogd'} bij gehoord.de · http://localhost:{a.port}/")
    if gehoord.ingelogd():
        threading.Thread(target=voorzitter, daemon=True).start()
    if a.warm and a.warm.is_file() and gehoord.ingelogd():
        threading.Thread(target=voorverwarmen, args=(a.warm,), daemon=True).start()
    oor.warm()
    H.publiek = a.publiek

    # publiek: achter Caddy/nginx of een tunnel, dus alleen localhost
    ThreadingHTTPServer(("127.0.0.1" if a.publiek else "0.0.0.0", a.port), H).serve_forever()


if __name__ == "__main__":
    main()

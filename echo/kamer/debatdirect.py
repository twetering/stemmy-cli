"""
Debat Direct (Tweede Kamer): van een gehoord.de-treffer naar een stuk audio.

Een treffer heeft datum, tijd en debattitel. De open agenda-API van Debat Direct
geeft per dag de debatten met zaal en begin/eind; daarmee vinden we de zaal.
De audio halen we als HLS-venster: alleen de segmenten van ±2 s die we nodig hebben.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import threading
import time
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import quote
from zoneinfo import ZoneInfo

import requests
from concurrent.futures import ThreadPoolExecutor

API = "https://cdn.debatdirect.tweedekamer.nl/api"
STREAM = "https://livestreaming.b67v2.tweedekamer.nl"
NL = ZoneInfo("Europe/Amsterdam")
DATA = Path(__file__).resolve().parent / "data"

_http = requests.Session()
_http.headers["User-Agent"] = "echokamer/0.1"
_http.mount("https://", requests.adapters.HTTPAdapter(pool_connections=8, pool_maxsize=96))
_agenda: dict[str, list] = {}
_lock = threading.Lock()


def agenda(datum: str) -> list[dict]:
    """Debatten van één dag (gecachet; afgelopen dagen voor altijd, vandaag 10 min)."""
    with _lock:
        if datum in _agenda:
            return _agenda[datum]
    pad = DATA / "agenda" / f"{datum}.json"
    vandaag = datetime.now(NL).strftime("%Y-%m-%d")
    if pad.exists() and (datum < vandaag or time.time() - pad.stat().st_mtime < 600):
        d = json.loads(pad.read_text())
    else:
        r = _http.get(f"{API}/agenda/{datum}", timeout=10)
        r.raise_for_status()
        d = r.json().get("debates", [])
        pad.parent.mkdir(parents=True, exist_ok=True)
        pad.write_text(json.dumps(d))
    with _lock:
        _agenda[datum] = d
    return d


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()


def zaal(moment: datetime, titel: str) -> tuple[str, str] | None:
    """
    (streamdatum, streamzaal), bv. ('2026-12-10', 'plenairezaal'), van het debat dat op dit
    moment liep. Na middernacht kan dat een debat van de vorige dag zijn (nachtvergadering);
    de stream staat dan in de map van die vorige dag.
    """
    kandidaten = []
    dagen = [moment.strftime("%Y-%m-%d")]
    if moment.hour < 7:
        dagen.append((moment - timedelta(days=1)).strftime("%Y-%m-%d"))
    for d in (d for dag in dagen for d in agenda(dag)):
        b = d.get("startedAt") or d.get("startsAt")
        e = d.get("endedAt") or d.get("endsAt")
        if not b or not e:
            continue
        b, e = datetime.fromisoformat(b), datetime.fromisoformat(e)
        if not (b - timedelta(minutes=2) <= moment <= e + timedelta(minutes=2)):
            continue
        t1, t2 = _norm(titel), _norm(d.get("name", ""))
        score = 3 if t1 == t2 else 2 if (t1 in t2 or t2 in t1) else 0
        if "tolk" in t2 and "tolk" not in t1:
            score -= 1      # 'Vragenuur met tolk Nederlandse Gebarentaal' is dezelfde vergadering, andere stream
        kandidaten.append((score, d["locationId"], d.get("debateDate") or b.strftime("%Y-%m-%d")))
    if not kandidaten:
        return None
    kandidaten.sort(reverse=True)
    if kandidaten[0][0] == 0 and len({k[1] for k in kandidaten}) > 1:
        return None   # meerdere zalen tegelijk en titel past niet: liever niets dan de verkeerde
    return kandidaten[0][2], kandidaten[0][1].replace("-", "")


def _iso(t: datetime) -> str:
    return quote(t.strftime("%Y-%m-%dT%H:%M:%S.0000000") + t.strftime("%z")[:3] + ":" + t.strftime("%z")[3:])


def venster(stream: tuple[str, str], van: datetime, tot: datetime, uit: Path) -> float | None:
    """
    Haal [van, tot] als 16 kHz mono wav. Geeft het werkelijke begin terug als offset
    in seconden t.o.v. `van` (HLS begint op een segmentgrens, vaak iets eerder).
    """
    datum, stream_zaal = stream
    for pad in ("stream_06", "Stream(06)"):   # live-event vs. gearchiveerd
        url = (f"{STREAM}/{datum}/{stream_zaal}/{pad}/prog_index.m3u8"
               f"?start={_iso(van)}&end={_iso(tot)}&sourcetimestamps=1&returnType=hls")
        try:
            r = _http.get(url, timeout=8)
        except requests.RequestException:
            continue
        if r.status_code != 200 or "#EXTINF" not in r.text or "nomeeting" in r.text:
            continue
        begin = _segment_begin(r.text)
        if _haal_parallel(r.text, uit):
            return (begin - van.timestamp()) if begin else 0.0
    return None


def _segment_begin(m3u8: str) -> float | None:
    """Live-event-segmenten heten Segment-<100ns-ticks sinds 1970>; daar zit de echte begintijd in."""
    m = re.search(r"Segment-(\d{15,})\.m4a", m3u8)
    return int(m.group(1)) / 1e7 if m else None


# Live is 16 kHz genoeg (klein, dus snel naar de spraakherkenner). Oogsten we vooraf op de Mac, dan nemen we het geluid
# zoals het is: Debat Direct zendt 48 kHz uit, met hoge tonen tot 15 kHz. Bij 16 kHz klinkt een stem dof.
SR = int(os.environ.get("KAMER_SR", 16000))
_pool = ThreadPoolExecutor(96)   # ruim: elke clip haalt al zijn segmenten echt tegelijk


def _haal_parallel(m3u8: str, uit: Path) -> bool:
    """Init-sectie + alle segmenten tegelijk ophalen, aan elkaar plakken (fMP4) en decoderen."""
    init = re.search(r'#EXT-X-MAP:URI="([^"]+)"', m3u8)
    segs = [l.strip() for l in m3u8.splitlines() if l.startswith("http")]
    if not init or not segs:
        return False
    def haal(u):
        for poging in range(2):
            try:
                r = _http.get(u, timeout=6)
                if r.status_code == 200:
                    return r.content
            except requests.RequestException:
                pass
        raise IOError(u)
    try:
        delen = list(_pool.map(haal, [init.group(1)] + segs))
    except IOError:
        return False
    mp4 = uit.with_suffix(".mp4")
    mp4.write_bytes(b"".join(delen))
    p = subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(mp4), "-vn", "-ac", "1", "-ar", str(SR), str(uit)],
                       capture_output=True, timeout=20)
    mp4.unlink(missing_ok=True)
    return p.returncode == 0 and uit.exists() and uit.stat().st_size > 2000

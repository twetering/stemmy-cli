"""
Van treffer naar droog woordclipje.

Snelheid: we halen niet het hele fragment maar een venster van ~8 s rond de plek waar
het woord naar schatting valt (positie in de tekst ÷ spreektempo). Scribe vindt het
woord daarin tot op de honderdste; past het niet, dan één keer een breder venster.
Alles wordt gecachet per (fragment, woord).
"""
from __future__ import annotations

import hashlib
import heapq
import time
import unicodedata
import io
import wave
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
import os
import re
import subprocess
import tempfile
import threading
from datetime import datetime, timedelta
from pathlib import Path

import requests

from . import debatdirect

DATA = Path(__file__).resolve().parent / "data"
CLIPS = DATA / "clips"
WOORDEN_PER_S = 2.6          # spreektempo in de Kamer, ruwweg
VOOR, NA = 0.06, 0.14        # adem rond het woord
STUK = 15.0                  # lange vensters gaan in stukken van zoveel seconden tegelijk naar Scribe
_stt_pool = ThreadPoolExecutor(128)   # groot: wachten gebeurt bij de voorrangspoort, niet in deze rij


class Voorrang:
    """Hooguit `n` tegelijk; wie wacht, gaat op volgorde van rang (stem 0 eerst)."""
    def __init__(self, n: int):
        self.vrij, self._c, self._rij, self._volg = n, threading.Condition(), [], 0

    def __call__(self, rang: int):
        poort = self
        class _Ctx:
            def __enter__(s):
                with poort._c:
                    poort._volg += 1
                    plek = (rang, poort._volg)
                    heapq.heappush(poort._rij, plek)
                    # de eerste twee stemmen mogen alles; de rest laat er altijd 4 vrij,
                    # zodat de eerste klank niet achter de latere stemmen hoeft te wachten
                    reserve = 0 if rang < 2 else 4
                    while poort.vrij <= reserve or poort._rij[0] != plek:
                        poort._c.wait()
                    heapq.heappop(poort._rij)
                    poort.vrij -= 1
                    poort._c.notify_all()
            def __exit__(s, *a):
                with poort._c:
                    poort.vrij += 1
                    poort._c.notify_all()
        return _Ctx()


_stt_poort = Voorrang(11)    # ElevenLabs staat ~12 gelijktijdige verzoeken toe
_http = requests.Session()
_http.mount("https://", requests.adapters.HTTPAdapter(pool_maxsize=32))


def norm(s: str) -> str:
    """Kleine letters, zonder accenten ('artificiële' = 'artificiele'), alleen woorden."""
    s = "".join(c for c in unicodedata.normalize("NFKD", s.lower()) if not unicodedata.combining(c))
    return re.sub(r"[^\w]+", " ", s).strip()


def sleutel(fragment: str, woord: str) -> str:
    return hashlib.sha1(f"{fragment}|{norm(woord)}".encode()).hexdigest()[:16]


def schat_offset(tekst: str, woord: str) -> float | None:
    """Seconden na het begin van het fragment waarop het woord naar schatting valt."""
    toks = norm(tekst).split()
    doel = norm(woord).split()
    if not doel:
        return None
    for i in range(len(toks)):
        if toks[i].startswith(doel[0]) or doel[0] in toks[i]:
            return i / WOORDEN_PER_S
    return None


def stt_woorden(audio: bytes, rang: int = 0, klaar: threading.Event | None = None) -> list[dict]:
    for poging in range(3):
        with _stt_poort(rang):
            if klaar is not None and klaar.is_set():
                return []                  # woord al gevonden in een ander stuk
            r = _http.post("https://api.elevenlabs.io/v1/speech-to-text",
                           headers={"xi-api-key": os.environ["ELEVENLABS_API_KEY"]},
                           data={"model_id": "scribe_v2", "language_code": "nld",
                                 "tag_audio_events": "false", "timestamps_granularity": "word"},
                           files={"file": ("w.wav", audio, "audio/wav")}, timeout=30)
        if r.status_code != 429:
            break
        time.sleep(0.3 + poging * 0.5)
    r.raise_for_status()
    return [w for w in r.json().get("words", []) if w.get("type") == "word"]


def _stukken(wav: Path, lengte: float = STUK, overlap: float = 2.5) -> list[tuple[float, bytes]]:
    """Knip een wav in stukken (begin_s, wav-bytes) die elkaar iets overlappen."""
    with wave.open(str(wav)) as w:
        sr, n, frames = w.getframerate(), w.getnframes(), w.readframes(w.getnframes())
        params = w.getparams()
    bpf = params.sampwidth * params.nchannels
    uit, a = [], 0.0
    while a < n / sr:
        b = min(n / sr, a + lengte)
        buf = io.BytesIO()
        with wave.open(buf, "wb") as o:
            o.setparams(params)
            o.writeframes(frames[int(a * sr) * bpf:int(b * sr) * bpf])
        uit.append((a, buf.getvalue()))
        if b >= n / sr:
            break
        a = b - overlap
    return uit


def zoek_in_audio(wav: Path, woord: str, rond: float | None, rang: int = 0) -> tuple[float, float] | None:
    """
    Kort venster: één Scribe-aanroep. Lang venster: stukken tegelijk naar Scribe;
    het eerste stuk met het woord precies erin wint, de rest wachten we niet af.
    """
    delen = _stukken(wav)
    if len(delen) == 1:
        return vind(stt_woorden(delen[0][1], rang), woord, rond)
    klaar = threading.Event()
    futs = {_stt_pool.submit(stt_woorden, b, rang, klaar): a for a, b in delen}
    los = None
    for f in as_completed(futs):
        a = futs[f]
        try:
            g = vind(f.result(), woord, None, alleen_exact=False)
        except Exception:
            continue
        if not g:
            continue
        exact, s, e = g
        if exact:
            klaar.set()
            return a + s, a + e
        los = los or (a + s, a + e)
    return los


def vind(woorden: list[dict], woord: str, rond: float | None, alleen_exact: bool = True):
    """Zoek het woord (of de woordgroep) in de Scribe-uitvoer; liefst exact, dan dichtst bij de schatting."""
    doel = norm(woord).split()
    n = len(doel)
    toks = [norm(w["text"]) for w in woorden]
    treffers = []
    for i in range(len(toks) - n + 1):
        stuk = toks[i:i + n]
        exact = stuk == doel
        los = all(t.startswith(d) for t, d in zip(stuk, doel))
        if exact or los:
            a, b = woorden[i]["start"], woorden[i + n - 1]["end"]
            afstand = abs(a - rond) if rond is not None else 0
            treffers.append((0 if exact else 1, afstand, a, b))
    if not treffers:
        return None
    treffers.sort()
    t = treffers[0]
    return (t[2], t[3]) if alleen_exact else (t[0] == 0, t[2], t[3])


def clip(treffer: dict, woord: str) -> dict | None:
    """
    treffer: {fragment, moment (ISO), titel, tekst, ...}. Geeft {pad, duur, ...} of None.
    """
    k = sleutel(treffer["fragment"], woord)
    mp3, meta = CLIPS / f"{k}.mp3", CLIPS / f"{k}.json"
    if meta.exists():
        m = json.loads(meta.read_text())
        return m if m.get("ok") else None

    moment = datetime.fromisoformat(treffer["moment"])
    zaal = debatdirect.zaal(moment, treffer.get("titel", ""))
    resultaat, definitief = None, False
    if zaal:
        schatting = schat_offset(treffer.get("tekst", ""), woord) or 0.0
        precisie = treffer.get("precisie", 1)     # 1 = seconden, 60 = alleen de minuut
        vensters = [(schatting - 4, schatting + 4)] if precisie == 1 else []
        vensters.append((-3, schatting + 4 + precisie))
        with tempfile.TemporaryDirectory(prefix="kamer_") as tmp:
            for a, b in vensters:
                van, tot = moment + timedelta(seconds=a), moment + timedelta(seconds=b)
                wav = Path(tmp) / "v.wav"
                t0 = time.time()
                verschuiving = debatdirect.venster(zaal, van, tot, wav)
                t_audio = time.time() - t0
                if verschuiving is None:
                    continue
                definitief = True          # audio gezien: een misser is dan echt een misser
                rond = (schatting - a) - verschuiving
                gevonden = zoek_in_audio(wav, woord, rond, treffer.get("rang", 0))
                if os.environ.get("KAMER_DEBUG"):
                    print(f"  stem {treffer.get('rang')}: audio {t_audio:.2f}s, scribe {time.time() - t0 - t_audio:.2f}s,"
                          f" {'gevonden' if gevonden else 'niet gehoord'}", flush=True)
                if not gevonden:
                    continue
                s, e = gevonden
                CLIPS.mkdir(parents=True, exist_ok=True)
                p = subprocess.run(
                    ["ffmpeg", "-loglevel", "error", "-y", "-ss", f"{max(0, s - VOOR):.3f}", "-to", f"{e + NA:.3f}",
                     "-i", str(wav), "-af", "afade=t=in:d=0.02,areverse,afade=t=in:d=0.04,areverse",
                     "-ar", "44100", "-c:a", "libmp3lame", "-q:a", "3", str(mp3)], capture_output=True)
                if p.returncode == 0:
                    resultaat = dict(ok=True, id=k, duur=round(e - s + VOOR + NA, 2),
                                     wanneer=(van + timedelta(seconds=verschuiving + s)).isoformat(timespec="seconds"))
                break
    if not resultaat and not definitief:
        return None                        # netwerkfout o.i.d.: niet onthouden, later opnieuw
    m = {**{x: treffer.get(x) for x in ("spreker", "titel", "link", "moment")}, **(resultaat or {"ok": False})}
    CLIPS.mkdir(parents=True, exist_ok=True)
    meta.write_text(json.dumps(m, ensure_ascii=False))
    return m if m["ok"] else None

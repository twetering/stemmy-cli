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

from . import debatdirect, gehoord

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


# ── verstaan: ElevenLabs Scribe (precies, snel), met Nemotron via DeepInfra als terugval ──
# Valt ElevenLabs uit (tegoed op, sleutel weg, storing), dan gaat alles tien minuten via DeepInfra
# zonder het eerst weer bij ElevenLabs te proberen. KAMER_STT=deepinfra zet DeepInfra vast voorop.
NEMOTRON = "https://api.deepinfra.com/v1/inference/nvidia/NVIDIA-Nemotron-3.5-Transcribe-30B-A4B"
_eleven_uit_tot = 0.0


def eleven_bruikbaar() -> bool:
    return (os.environ.get("KAMER_STT") != "deepinfra" and bool(os.environ.get("ELEVENLABS_API_KEY"))
            and time.time() > _eleven_uit_tot)


def eleven_kapot(r: requests.Response | None = None, minuten: float = 10):
    """Na een quota- of sleutelfout ElevenLabs een poos overslaan."""
    global _eleven_uit_tot
    _eleven_uit_tot = time.time() + minuten * 60
    print(f"  ⚠ ElevenLabs {r.status_code if r is not None else ''}: {minuten:g} min via DeepInfra", flush=True)


def nemotron(audio: bytes, naam: str = "w.wav", mime: str = "audio/wav") -> dict:
    """{'text', 'words': [{text, start, end, type}]} in seconden, zoals Scribe het geeft."""
    for poging in range(3):
        r = _http.post(NEMOTRON, headers={"Authorization": f"bearer {os.environ['DEEPINFRA_API_KEY']}"},
                       data={"language": "nl", "chunk_level": "word"}, files={"audio": (naam, audio, mime)}, timeout=60)
        if r.status_code < 500 and r.status_code != 429:
            break
        time.sleep(1 + poging * 2)
    r.raise_for_status()
    j = r.json()
    woorden, vorige = [], None
    for w in j.get("words") or []:
        t = (w.get("word") or "").strip()
        if not t:
            continue
        # Nemotron herhaalt soms een woord met overlappende tijden: één keer is genoeg
        if vorige and norm(t) == norm(vorige["text"]) and w["start"] < vorige["end"]:
            continue
        vorige = dict(text=t, start=float(w["start"]), end=float(w["end"]), type="word")
        woorden.append(vorige)
    return dict(text=j.get("text") or " ".join(w["text"] for w in woorden), words=woorden)


def _scribe(audio: bytes, naam: str, mime: str, rang: int, woorden: bool, klaar=None):
    for poging in range(3):
        with _stt_poort(rang):
            if klaar is not None and klaar.is_set():
                return None
            r = _http.post("https://api.elevenlabs.io/v1/speech-to-text",
                           headers={"xi-api-key": os.environ["ELEVENLABS_API_KEY"]},
                           data={"model_id": "scribe_v2", "language_code": "nld", "tag_audio_events": "false",
                                 **({"timestamps_granularity": "word"} if woorden else {})},
                           files={"file": (naam, audio, mime)}, timeout=30)
        if r.status_code != 429:
            break
        time.sleep(0.3 + poging * 0.5)
    if r.status_code in (401, 402, 403) or "quota" in r.text[:300].lower():
        eleven_kapot(r)
        return False
    r.raise_for_status()
    return r.json()


def verstaan(audio: bytes, naam: str = "w.wav", mime: str = "audio/wav", rang: int = 0,
             klaar: threading.Event | None = None, voorkeur: str = "eleven") -> dict:
    """Tekst en woorden. voorkeur='deepinfra' voor oogstwerk: dat is goedkoper en precies genoeg voor zinnen."""
    if os.environ.get("KAMER_STT") == "lokaal":        # oogsten op de Mac: ons eigen oor (benchmark/stt_nl/oor_server.py), gratis en beter
        r = _http.post("http://127.0.0.1:8797/", data=audio, timeout=120)
        r.raise_for_status()
        return r.json()
    if voorkeur == "eleven" and eleven_bruikbaar():
        try:
            j = _scribe(audio, naam, mime, rang, True, klaar)
            if j is None:
                return dict(text="", words=[])
            if j is not False:
                return dict(text=j.get("text", ""), words=[w for w in j.get("words", []) if w.get("type") == "word"])
        except requests.RequestException as e:
            if not os.environ.get("DEEPINFRA_API_KEY"):
                raise
            print(f"  ⚠ ElevenLabs: {e}; dan DeepInfra", flush=True)
    if not os.environ.get("DEEPINFRA_API_KEY"):
        if voorkeur != "eleven" and eleven_bruikbaar():
            return verstaan(audio, naam, mime, rang, klaar, "eleven")
        raise RuntimeError("geen werkende STT (ElevenLabs uit, geen DEEPINFRA_API_KEY)")
    try:
        return nemotron(audio, naam, mime)
    except requests.RequestException:
        if voorkeur != "eleven" and eleven_bruikbaar():
            return verstaan(audio, naam, mime, rang, klaar, "eleven")
        raise


def stt_woorden(audio: bytes, rang: int = 0, klaar: threading.Event | None = None) -> list[dict]:
    return verstaan(audio, rang=rang, klaar=klaar)["words"]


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


# ── waar valt het woord: liefst uit het transcript (seconde-precies), anders de minuut uit de zoektreffer ──
_tr_rij: set[str] = set()
_tr_werk = ThreadPoolExecutor(1)


def _haal_transcript(debat: str):
    try:
        gehoord.transcript(debat)
    except Exception as e:
        print(f"  ⚠ transcript {debat}: {e}", flush=True)
    finally:
        _tr_rij.discard(debat)


def precies(treffer: dict, woord: str, wachten: bool = False):
    """
    (begin van het fragment, geschatte seconde van het woord daarin, onzekerheid in s) uit het transcript;
    None als het transcript er (nog) niet is. Zonder `wachten` wordt het op de achtergrond opgehaald,
    zodat de volgende clip uit hetzelfde debat wel goedkoop is.
    """
    debat = treffer.get("debat")
    if not debat:
        return None
    d = gehoord.transcript_in_cache(debat)
    if d is None:
        if wachten:
            try:
                d = gehoord.transcript(debat)
            except Exception as e:
                print(f"  ⚠ transcript {debat}: {e}", flush=True)
                return None
        else:
            if debat not in _tr_rij:
                _tr_rij.add(debat); _tr_werk.submit(_haal_transcript, debat)
            return None
    f = d["fragmenten"].get(str(treffer.get("fragment")))
    if not f:
        return None
    begin = datetime.fromisoformat(f["t"])
    duur = (datetime.fromisoformat(f["eind"]) - begin).total_seconds() if f.get("eind") else None
    vol, stuk = norm(f["tekst"]), norm(treffer.get("tekst") or "")
    basis = vol.find(stuk[:80]) if stuk else -1
    i = -1
    if basis >= 0:
        j = f" {stuk} ".find(f" {norm(woord)} ")
        i = basis + max(0, j) if j >= 0 else -1
    if i < 0:
        j = f" {vol} ".find(f" {norm(woord)} ")
        i = j if j >= 0 else None
    if i is None:
        return None
    if duur and 0 < duur < 900 and len(vol) > 20:
        sch = i / len(vol) * duur                       # spreektempo van dít fragment
        onzeker = 4 + .06 * sch
    else:
        sch = len(vol[:i].split()) / WOORDEN_PER_S
        onzeker = 5 + .12 * sch
    return begin, sch, onzeker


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
        pr = precies(treffer, woord)
        if pr:                                  # seconde-precies: twee smalle vensters, samen hooguit ~25 s audio
            moment, schatting, onz = pr
            vensters = [(schatting - min(onz, 6), schatting + min(onz, 6)), (schatting - 2.5 * onz, schatting + 2.5 * onz)]
        else:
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

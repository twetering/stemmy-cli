"""Eigen oor: Nederlandse spraakherkenning op onze eigen server, live (speeltuin).

Waarom: dan gaat wat je in de microfoon zegt nergens anders heen (niet naar ElevenLabs), en blijft er niets van
over: de audio leeft alleen in het geheugen, zolang je praat, en wordt weggegooid zodra hij verstaan is.

Model: NVIDIA Parakeet TDT 0.6B v3 (25 Europese talen, ook Nederlands) als int8-ONNX via sherpa-onnx, op de CPU.
Live is 'nagebootst': de browser stuurt elke ~0,4 s een stukje PCM (16 kHz mono, int16); hier knippen we op stiltes
(energie, geen extra model) en verstaan het lopende stuk telkens opnieuw. Een stuk eindigt na 0,6 s stilte of 12 s.

Installeren (eenmalig, op de server):
  venv/bin/pip install sherpa-onnx numpy
  model naar echo/kamer/data/oor/ (map met encoder/decoder/joiner .onnx en tokens.txt), zie MODEL hieronder.
"""
from __future__ import annotations

import secrets
import threading
import time
from pathlib import Path

from . import knip

MODEL = knip.DATA / "oor" / "sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8"
SR = 16000
STIL_NA = .6          # zoveel stilte en het stuk is af
MAX_STUK = 8.0        # langer dan dit: toch afronden (en elk tussenresultaat blijft betaalbaar)
MAX_STROMEN = 10      # tegelijk sprekende bezoekers; daarboven: in één keer verstaan na het loslaten (/kamer/oor/heel)
PER_IP = 2
ELKE = .5             # opnieuw verstaan als er zoveel nieuwe audio is

_herkenner = None
_laad_slot = threading.Lock()
_verstaan_slot = threading.Lock()        # één tegelijk: de CPU is klein
_stromen: dict[str, "Stroom"] = {}


def beschikbaar() -> bool:
    return (MODEL / "tokens.txt").exists()


def _model():
    global _herkenner
    with _laad_slot:
        if _herkenner is None:
            import sherpa_onnx
            p = lambda naam: str(next(MODEL.glob(f"{naam}*.onnx")))
            _herkenner = sherpa_onnx.OfflineRecognizer.from_transducer(
                encoder=p("encoder"), decoder=p("decoder"), joiner=p("joiner"), tokens=str(MODEL / "tokens.txt"),
                num_threads=4, model_type="nemo_transducer", decoding_method="greedy_search")
    return _herkenner


def warm():
    """Model alvast laden (±5 s, ±1 GB), zodat de eerste speler niet hoeft te wachten."""
    if beschikbaar():
        threading.Thread(target=_model, daemon=True).start()


_laatst_ms = 0
_teller = {"verstaan": 0, "overgeslagen": 0, "heel": 0, "vol": 0, "ms": []}


def _met_tijden(r, duur: float) -> list[list]:
    """[[woord, begin, eind], …] in seconden: de stukjes van het model aan elkaar, een woord loopt tot het volgende begint."""
    uit = []
    for tok, t in zip(r.tokens, r.timestamps):
        if tok.startswith((" ", "▁")) or not uit:
            uit.append([tok.strip(" ▁"), t, t])
        else:
            uit[-1][0] += tok
        uit[-1][2] = t + .08
    uit = [w for w in uit if any(c.isalnum() for c in w[0])]
    for a, b in zip(uit, uit[1:] + [["", duur, duur]]):
        a[2] = min(b[1], a[2] + .28)
    return [[w, round(float(s), 2), round(float(e), 2)] for w, s, e in uit]


def _verstaan(x, wacht: bool = True, tijden: bool = False):
    """Eén keer verstaan. wacht=False (tussenresultaten): is het model bezet, sla dan over (None).
    Zo zakt bij drukte alleen het live meelezen in; de eindtekst komt er altijd, hooguit iets later."""
    global _laatst_ms
    h = _model()
    if not _verstaan_slot.acquire(blocking=wacht):
        _teller["overgeslagen"] += 1
        return None
    try:
        t = time.perf_counter()
        s = h.create_stream()
        s.accept_waveform(SR, x)
        h.decode_stream(s)
        _laatst_ms = round((time.perf_counter() - t) * 1000)
        _teller["verstaan"] += 1; _teller["ms"] = (_teller["ms"] + [_laatst_ms])[-200:]
        return _met_tijden(s.result, len(x) / SR) if tijden else s.result.text.strip()
    finally:
        _verstaan_slot.release()


class Stroom:
    def __init__(self, ip: str = ""):
        self.ip = ip
        import numpy as np
        self.np = np
        self.stuk = np.zeros(0, np.float32)
        self.definitief, self.deel = "", ""
        self.gesproken = self.stil = 0.0
        self.rms, self.stukken, self.ms = 0.0, 0, 0
        self.sinds = 0.0          # nieuwe audio sinds de vorige keer verstaan
        self.t = time.time()

    def voeg(self, pcm: bytes):
        np = self.np
        x = np.frombuffer(pcm[: len(pcm) // 2 * 2], np.int16).astype(np.float32) / 32768
        self.t = time.time()
        self.rms = float(np.sqrt(np.mean(x * x))) if len(x) else 0.0
        for i in range(0, len(x), 480):                       # per 30 ms: praat je, of is het stil?
            v = x[i:i + 480]
            luid = float(np.sqrt(np.mean(v * v)) if len(v) else 0) > .012
            if luid:
                self.gesproken += len(v) / SR
                self.stil = 0.0
            elif self.gesproken:
                self.stil += len(v) / SR
        self.stuk = np.concatenate([self.stuk, x])
        self.sinds += len(x) / SR
        duur = len(self.stuk) / SR
        if self.gesproken > .25 and (self.stil >= STIL_NA or duur >= MAX_STUK):
            self._rond_af()
        elif self.gesproken > .25 and self.sinds >= ELKE:
            t = _verstaan(self.stuk, wacht=False)
            if t is not None:
                self.sinds = 0
                self.deel, self.ms = t, _laatst_ms
        elif not self.gesproken and duur > 3:                 # alleen stilte: niet bewaren
            self.stuk = self.stuk[-SR // 2:]

    def _rond_af(self):
        tekst = _verstaan(self.stuk) if self.gesproken > .25 else ""
        if tekst:
            self.stukken += 1; self.ms = _laatst_ms
        self.definitief = f"{self.definitief} {tekst}".strip()
        self.stuk = self.stuk[:0]
        self.deel, self.gesproken, self.stil, self.sinds = "", 0.0, 0.0, 0.0

    def stand(self) -> dict:
        # def/deel voor de ervaringen; de rest is voor de oortest (ms = hoe lang het laatste verstaan duurde)
        return {"def": self.definitief, "deel": self.deel, "ms": self.ms, "praat": self.gesproken > .25 and self.stil < STIL_NA,
                "rms": round(self.rms, 4), "stukken": self.stukken, "buf": round(len(self.stuk) / SR, 2)}



def _opruimen():
    for k, s in list(_stromen.items()):
        if time.time() - s.t > 60:
            _stromen.pop(k, None)


def begin(ip: str = "") -> str:
    _opruimen()
    if len(_stromen) >= MAX_STROMEN or sum(1 for s in _stromen.values() if s.ip == ip) >= PER_IP:
        _teller["vol"] += 1
        raise RuntimeError("vol")
    k = secrets.token_hex(8)
    _stromen[k] = Stroom(ip)
    return k


def heel(pcm: bytes) -> str:
    """Terugval bij drukte: de hele uiting (16 kHz int16, max 20 s) in één keer, na het loslaten. Ook dit blijft hier."""
    import numpy as np
    x = np.frombuffer(pcm[: len(pcm) // 2 * 2], np.int16).astype(np.float32)[: SR * 20] / 32768
    _teller["heel"] += 1
    return (_verstaan(x) or "") if len(x) > SR * .3 else ""


def woorden(pcm: bytes) -> list[list]:
    """Je ene zin (carrière) nog eens, nu met de tijd van elk woord: zo kan de zaal de kern ervan herhalen. Blijft hier, wordt niet bewaard."""
    import numpy as np
    x = np.frombuffer(pcm[: len(pcm) // 2 * 2], np.int16).astype(np.float32)[: SR * 22] / 32768
    return (_verstaan(x, tijden=True) or []) if len(x) > SR * .3 else []


def drukte() -> dict:
    ms = sorted(_teller["ms"])
    return {"stromen": len(_stromen), "max": MAX_STROMEN, "verstaan": _teller["verstaan"], "overgeslagen": _teller["overgeslagen"],
            "heel": _teller["heel"], "vol": _teller["vol"], "ms_mediaan": ms[len(ms) // 2] if ms else None,
            "ms_p90": ms[int(len(ms) * .9)] if ms else None, "geladen": _herkenner is not None}



def stuk(k: str, pcm: bytes) -> dict:
    s = _stromen.get(k)
    if not s:
        raise KeyError(k)
    s.voeg(pcm)
    return s.stand()


def einde(k: str) -> str:
    s = _stromen.pop(k, None)            # weg: er blijft niets bewaard
    if not s:
        return ""
    if len(s.stuk):
        s._rond_af()
    return s.definitief

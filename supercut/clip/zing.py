"""
Spraak laten zingen: één gesproken woord → vaste toonhoogte en gewenste duur
(WORLD-vocoder: f0 vervangen, spectrale envelop behouden). Plus akkoorden per maat
uit de muziek, zodat melodieën altijd passen.
"""
from __future__ import annotations

import warnings
from functools import lru_cache

import numpy as np

from ..audio import SR, level

warnings.filterwarnings("ignore")
NOOT = "C C# D D# E F F# G G# A A# B".split()


def hz(pc: int, octaaf: int = 3) -> float:
    return 440.0 * 2 ** ((pc - 9) / 12 + (octaaf - 4))


@lru_cache(maxsize=4096)
def _analyse(key: int, x_bytes: bytes):
    import pyworld as pw
    x = np.frombuffer(x_bytes, np.float32).astype(np.float64)
    f0, t = pw.harvest(x, SR, f0_floor=60, f0_ceil=500, frame_period=5.0)
    sp = pw.cheaptrick(x, f0, t, SR)
    ap = pw.d4c(x, f0, t, SR)
    return f0, sp, ap


def zing(x: np.ndarray, toon: float, duur: float, vibrato: float = 0.004, glij: float = 0.03) -> np.ndarray:
    """Woord → gezongen noot van `toon` Hz, `duur` seconden (uitgerekt op de klinkers)."""
    import pyworld as pw
    f0, sp, ap = _analyse(len(x), x.astype(np.float32).tobytes())
    n = max(4, int(duur / 0.005))
    stem = f0 > 0
    if stem.sum() < 3:
        stem[:] = True
    # tijd-mapping: stemhebbende frames rekken meer dan medeklinkers
    w = np.where(stem, 3.0, 1.0)
    cum = np.concatenate([[0], np.cumsum(w)])
    cum = cum / cum[-1] * (len(f0) - 1)
    src = np.interp(np.linspace(0, cum[-1], n), cum[:-1] if len(cum) > len(f0) else cum, np.arange(len(f0)))
    idx = np.clip(np.round(src).astype(int), 0, len(f0) - 1)
    sp2, ap2, v = sp[idx], ap[idx], stem[idx]
    tt = np.arange(n) * 0.005
    f = toon * (1 + vibrato * np.sin(2 * np.pi * 5.5 * tt) * np.clip(tt / 0.15, 0, 1))
    f *= 1 + (np.exp(-tt / max(glij, 1e-3)) * -0.06)        # klein aanglijden naar de noot
    f2 = np.where(v, f, 0.0)
    y = pw.synthesize(np.ascontiguousarray(f2), np.ascontiguousarray(sp2), np.ascontiguousarray(ap2), SR, 5.0)
    y = y.astype(np.float32)
    fo = min(len(y) // 3, int(0.03 * SR))
    y[-fo:] *= np.linspace(1, 0, fo)
    return level(y, -19)


def akkoord(y22: np.ndarray, sr: int = 22050) -> tuple[int, int]:
    """(grondtoon pc, terts 3|4) van een stuk muziek."""
    import librosa
    c = librosa.feature.chroma_cqt(y=y22, sr=sr).mean(1)
    _, r, t = max((c[r] + 0.8 * c[(r + t) % 12] + c[(r + 7) % 12], r, t) for r in range(12) for t in (3, 4))
    return r, t

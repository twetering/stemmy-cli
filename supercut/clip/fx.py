"""
Effecten voor de clip: filtersweep, tapestop, versnellen, omgekeerde galm,
stotterbuild en zachte knippen. Alles numpy op 48k; stereo = (n, 2).
"""
from __future__ import annotations

import numpy as np
from scipy.signal import fftconvolve, istft, stft

from ..audio import SR, _energy
from ..mix import impulse_response


def _mono(f):
    def w(x, *a, **k):
        if x.ndim == 2:
            return np.stack([f(x[:, c], *a, **k) for c in range(x.shape[1])], 1)
        return f(x, *a, **k)
    return w


@_mono
def sweep(x: np.ndarray, hz0: float, hz1: float, curve: float = 2.0) -> np.ndarray:
    """Laagdoorlaatfilter dat in de loop van de clip van hz0 naar hz1 schuift (log, STFT-masker)."""
    f, t, Z = stft(x, SR, nperseg=2048, noverlap=1536)
    p = np.linspace(0, 1, Z.shape[1]) ** curve
    fc = np.exp(np.log(hz0) + (np.log(hz1) - np.log(hz0)) * p)
    mask = 1 / (1 + (f[:, None] / fc[None, :]) ** 8)
    _, y = istft(Z * mask, SR, nperseg=2048, noverlap=1536)
    return y[:len(x)].astype(np.float32)


def varispeed(x: np.ndarray, r0: float, r1: float) -> np.ndarray:
    """Afspeelsnelheid glijdt van r0 naar r1 (toonhoogte gaat mee, zoals een draaitafel)."""
    n = len(x)
    # snelheid als functie van uitvoertijd: integreren tot we de bron op zijn
    pos, out_pos, k = 0.0, [], 0
    while pos < n - 1:
        r = r0 + (r1 - r0) * pos / n
        out_pos.append(pos)
        pos += r
        k += 1
    out_pos = np.array(out_pos)
    if x.ndim == 2:
        return np.stack([np.interp(out_pos, np.arange(n), x[:, c]) for c in range(x.shape[1])], 1).astype(np.float32)
    return np.interp(out_pos, np.arange(n), x).astype(np.float32)


def tapestop(x: np.ndarray, dur: float = 0.6) -> np.ndarray:
    """Laatste `dur` seconden vertragen tot stilstand."""
    k = int(dur * SR)
    head, tail = x[:-k], x[-k:]
    return np.concatenate([head, varispeed(tail, 1.0, 0.02)[: int(k * 1.6)] * np.linspace(1, 0.3, int(k * 1.6))[:, None]
                           if x.ndim == 2 else varispeed(tail, 1.0, 0.02)[: int(k * 1.6)]])


def galm_terug(x: np.ndarray, dur: float = 1.5) -> np.ndarray:
    """Omgekeerde galm: de staart van de clip, achterstevoren, als aanzwelling ervóór."""
    ir = impulse_response(3.5)[:, 0]
    wet = fftconvolve(x, ir)[: len(x) + int(dur * SR)]
    y = wet[::-1][-int(dur * SR) - len(x) // 3:]       # alleen de aanloop, niet de droge clip
    y = y[: int(dur * SR)]
    y *= np.linspace(0, 1, len(y)) ** 2
    return (y / (np.abs(y).max() + 1e-9) * 0.5).astype(np.float32)


def zacht(x: np.ndarray, lead: float = 0.07, tail: float = 0.16) -> tuple[np.ndarray, float]:
    """
    Knipranden naar het stilste punt vlak vóór het eerste en na het laatste woord,
    met korte fades: minder klikjes en restjes van buurwoorden. → (clip, nieuwe lead).
    """
    e = _energy(x, hop=240, win=480)                     # 5ms-frames, dB
    fr = lambda t: int(t * SR / 240)
    a0, a1 = 0, max(1, fr(lead + 0.01))
    s = a0 + int(np.argmin(e[a0:a1])) if a1 > a0 else 0
    b0, b1 = max(0, len(e) - fr(tail + 0.03)), len(e)
    b = b0 + int(np.argmin(e[b0:b1])) if b1 > b0 else len(e)
    y = x[s * 240: b * 240 + 240].copy()
    fi, fo = int(0.006 * SR), int(0.035 * SR)
    if len(y) > fi + fo:
        y[:fi] *= np.linspace(0, 1, fi)
        y[-fo:] *= np.linspace(1, 0, fo) ** 1.5
    return y, max(0.0, lead - s * 240 / SR)

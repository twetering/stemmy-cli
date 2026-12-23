"""
De bestaande clips opnieuw, in volle kwaliteit. Ze zijn ooit geknipt uit 16 kHz (dof: niets boven 8 kHz); Debat Direct zendt 48 kHz uit.

    PYTHONPATH=. venv/bin/python -m echo.kamer.helder <pakket.json> <map met de oude mp3's> [n]     # → data/helder/<id>.mp3

Geen spraakherkenning nodig: we halen hetzelfde stuk debat nog eens op, en schuiven de oude clip er langs tot hij past (kruiscorrelatie).
Past hij nergens precies, dan blijft de oude staan. Daarna krijgen alle stemmen dezelfde sterkte, en elke clip een keuring (keur.json).
"""
import json
import os
import re
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path

os.environ.setdefault("KAMER_SR", "48000")
import numpy as np  # noqa: E402

from . import debatdirect, knip  # noqa: E402
from .krenten import SR, even, keur, lees, schrijf  # noqa: E402

UIT = knip.DATA / "helder"


def past(groot: np.ndarray, klein: np.ndarray) -> tuple[float, int]:
    """Waar in `groot` zit `klein`? (gelijkenis 0..1, begin). Vergelijkt alleen wat de oude clip ook heeft: tot 7 kHz."""
    stap = 3                                       # zoeken op 16 kHz, daarna op de monster nauwkeurig
    def laag(x):
        F = np.fft.rfft(x); hz = np.fft.rfftfreq(len(x), 1 / SR); F[(hz > 7000) | (hz < 120)] = 0
        return np.fft.irfft(F, len(x)).astype(np.float32)
    G, k = laag(groot), laag(klein)
    def zoek(g, k):
        n = 1 << int(np.ceil(np.log2(len(g) + len(k))))
        c = np.fft.irfft(np.fft.rfft(g, n) * np.conj(np.fft.rfft(k, n)), n)[: len(g) - len(k) + 1]
        s = np.concatenate([[0], np.cumsum(g.astype(np.float64) ** 2)]); e = np.sqrt(np.maximum(s[len(k):] - s[:-len(k)], 1e-6) * (k.astype(np.float64) ** 2).sum())
        r = c / np.maximum(e, 1e-3); i = int(np.argmax(r)); return float(r[i]), i
    r, i = zoek(G[::stap], k[::stap])
    a = max(0, i * stap - 60); r2, j = zoek(G[a: a + len(k) + 120], k)
    return r2, a + j


def een(x):
    sid, info, oud = x
    uit = UIT / f"{sid}.mp3"
    try:
        k = lees(oud)
        if len(k) < SR * .15:
            return sid, None, "te kort"
        m = re.search(r"beraadslagingen/(\d+)\?segment=(\d+)", info["link"])
        t = dict(debat=m[1], fragment=m[2], tekst=info.get("tekst") or info["zin"], titel=info["titel"])
        pr = knip.precies(t, info["zin"]) if (knip.DATA / "transcript" / f"{m[1]}.json").exists() else None
        begin, sch, onz = pr or (datetime.fromisoformat(info["moment"]), 0, 60)
        zaal = debatdirect.zaal(begin, info["titel"])
        if not zaal:
            return sid, None, "geen zaal"
        best = (0, 0)
        for ruim in (onz + 2, onz + 25, onz + 90):
            with tempfile.TemporaryDirectory(prefix="helder_") as tmp:
                wav = Path(tmp) / "v.wav"
                if debatdirect.venster(zaal, begin + timedelta(seconds=sch - ruim), begin + timedelta(seconds=sch + len(k) / SR + ruim), wav) is None:
                    return sid, None, "geen geluid"
                g = lees(wav)
            if len(g) <= len(k):
                continue
            best = past(g, k)
            if best[0] > .9:
                break
        r, i = best
        if r <= .9:
            return sid, None, f"past niet ({r:.2f})"
        n = min(len(k), len(g) - i); y = g[i:i + n].copy()
        a, b = int(SR * .02), int(SR * .06)          # zelfde zachte randen als eerst
        y[:a] *= np.linspace(0, 1, a); y[-b:] *= np.linspace(1, 0, b)
        q = keur(y); y = even(y); schrijf(y, uit)
        return sid, dict(past=round(r, 3), **q), None
    except Exception as e:
        return sid, None, f"fout: {type(e).__name__} {str(e)[:100]}"


def maak(pakket: str, oud: str, n: int | None = None):
    UIT.mkdir(parents=True, exist_ok=True)
    p, oud, kj = json.loads(Path(pakket).read_text()), Path(oud), UIT / "keur.json"
    werk = []
    for i, v in p["stemmen"].items():
        werk.append((i, dict(link=v["link"], titel=v["titel"], moment=v["moment"], tekst=v["tekst"], zin=v["woord"]), (oud / "vlag" / f"{i[1:]}.mp3") if v.get("vlag") else oud / "clips" / f"{i}.mp3"))
        if v.get("zin"):
            werk.append(("z" + v["zin"]["id"], dict(link=v["link"], titel=v["titel"], moment=v["moment"], tekst=v["tekst"], zin=v["woord"]), oud / "vlag" / "zin" / f"{v['zin']['id']}.mp3"))
    for i, v in p["spel"]["items"].items():
        f = oud / "koor" / f"{i}.mp3"
        werk.append((i, dict(link=v["link"], titel=v["titel"], moment=v["moment"], tekst=v["tekst"], zin=v["zin"]), f if f.exists() else oud / "clips" / f"{i}.mp3"))
    keuring = json.loads(kj.read_text()) if kj.exists() else {}
    todo = [w for w in dict((w[0], w) for w in werk).values() if w[0] not in keuring and w[2].exists()][:n]
    t0, mis = time.time(), {}
    with ThreadPoolExecutor(6) as ex:
        for c, (sid, q, waarom) in enumerate(ex.map(een, todo), 1):
            if q:
                keuring[sid] = q
            else:
                mis[waarom.split(" (")[0]] = mis.get(waarom.split(" (")[0], 0) + 1
            if c % 100 == 0 or c == len(todo):
                kj.write_text(json.dumps(keuring)); print(f"{c}/{len(todo)} · {len(keuring)} helder · mis {mis} · {time.time() - t0:.0f}s", flush=True)


if __name__ == "__main__":
    maak(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else None)

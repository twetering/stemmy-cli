"""Alle zinnen van Alexander (links) en Ernst-Jan (rechts) lipsyncen op hun eigen paneel uit S12E05."""
from __future__ import annotations

import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

from ..audio import SR
from ..corpus import ROOT
from ..mix import stretch
from .lipsync import paneel, sync
from .pom2 import clips
from .pom5 import extra_clips
from .video_pom import BEELD, wie

D = ROOT / "output" / "clip" / "video" / "lipsync"
# frontale momenten waarop de spreker in S12E05 zélf zwijgt (diarisatie + handmatig gekeurd):
# (start, lengte) in seconden, en de x van het paneel
BRON = {"alexander": ([(1005, 15), (973, 14), (3571, 18), (403, 19), (1288, 62), (806, 79)], 0),
        "ernst": ([(369, 19), (1351, 27), (2614, 48), (180, 42), (1086, 35), (2597, 10)], 853)}


def main():
    ev = json.load(open(ROOT / "output" / "clip" / "pom5" / "events.json"))
    C = clips()
    C.update(extra_clips())
    taken = {}
    for e in ev:
        if e["kind"] != "zin" or not e.get("naam") or wie(e["naam"]) not in BRON:
            continue
        x = C[e["naam"]]["x"]
        sleutel = e["naam"] + ("_traag" if e["dur"] > len(x) / SR * 1.1 else "")
        if sleutel.endswith("_traag"):
            x = stretch(x, 1.2)
        taken[sleutel] = (wie(e["naam"]), x)
    print(len(taken), "regels")

    teller = {"alexander": 0, "ernst": 0}

    def plan(kv):
        k, (w, x) = kv
        ramen, x0 = BRON[w]
        a = np.concatenate([x, np.zeros(int(0.2 * SR), np.float32)])
        dur = len(a) / SR + 0.1
        n = teller[w]
        teller[w] += 1
        start, lengte = ramen[n % len(ramen)]
        off = 0.6 + ((n // len(ramen)) * 4.3) % max(0.1, lengte - dur - 1.2)    # binnen het stille venster
        return k, w, a, start + off, dur, x0

    plannen = [plan(kv) for kv in taken.items()]
    json.dump({k: dict(wie=w, bron=t0) for k, w, _, t0, _, _ in plannen}, open(D / "bronnen.json", "w"), indent=1)

    def één(pl):
        k, w, a, t0, dur, x0 = pl
        v = paneel(BEELD / "6ZjpLmui7ww.mp4", t0, dur, x0, D / f"{k}_l.mp4")
        try:
            return k, sync(v, a, k + "_l")
        except Exception as ex:
            return k, f"FOUT {ex}"

    with ThreadPoolExecutor(1) as ex:
        for k, r in ex.map(één, plannen):
            print(k, r, flush=True)


if __name__ == "__main__":
    main()

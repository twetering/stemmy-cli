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
# rustige, frontale momenten per host (seconden in S12E05) en de x van hun paneel
BRON = {"alexander": ([1240, 300, 2000, 90, 1500], 0), "ernst": ([3000, 1750, 1000, 2250, 520], 853)}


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

    def één(kv):
        k, (w, x) = kv
        tijden, x0 = BRON[w]
        t0 = tijden[hash(k) % len(tijden)] + (hash(k) % 17)
        a = np.concatenate([x, np.zeros(int(0.2 * SR), np.float32)])
        v = paneel(BEELD / "6ZjpLmui7ww.mp4", t0, len(a) / SR + 0.1, x0, D / f"{k}.mp4")
        try:
            return k, sync(v, a, k)
        except Exception as ex:
            return k, f"FOUT {ex}"

    with ThreadPoolExecutor(1) as ex:
        for k, r in ex.map(één, taken.items()):
            print(k, r, flush=True)


if __name__ == "__main__":
    main()

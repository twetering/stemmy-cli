"""Muziektakes analyseren: tempo/fase (onset-fasescan) en waar gezongen wordt (STT). Schrijft <take>.stt.json."""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np


def analyse(p: Path, bpm: float, plan: list[tuple[str, int]] | None = None) -> dict:
    import librosa
    from ..laughs import stt
    y, sr = librosa.load(p, sr=22050)
    oenv = librosa.onset.onset_strength(y=y, sr=sr)
    t = np.arange(len(oenv)) * 512 / sr
    sc, b, fase = max(((np.interp(np.arange(ph, t[-1], 60 / bb), t, oenv).mean(), bb, ph)
                       for bb in (bpm - 2, bpm, bpm + 2) for ph in np.arange(0, 60 / bb, 0.005)))
    js = p.with_suffix(".stt.json")
    r = json.load(open(js)) if js.exists() else stt(p, events=False)
    js.write_text(json.dumps(r, ensure_ascii=False))
    W = [w for w in r["words"] if w["type"] == "word"]
    maat = 4 * 60 / b
    maten = sorted({int((w["start"] - fase) // maat) for w in W})
    res = dict(take=p.name, duur=round(len(y) / sr, 1), bpm=b, fase=round(fase, 3), zangmaten=maten,
               tekst=" ".join(w["text"] for w in W)[:300])
    if plan:
        lab = [n for n, m in plan for _ in range(m)]
        res["zang_in_refrein"] = sum(1 for m in maten if 0 <= m < len(lab) and "refrein" in lab[m])
        res["zang_buiten_refrein"] = sum(1 for m in maten if not (0 <= m < len(lab) and "refrein" in lab[m]))
    return res


if __name__ == "__main__":
    plan = [("intro", 4), ("couplet", 8), ("refrein", 8), ("couplet", 8), ("break", 4), ("refrein", 8), ("outro", 2)]
    for f in sys.argv[2:]:
        print(json.dumps(analyse(Path(f), float(sys.argv[1]), plan), ensure_ascii=False))

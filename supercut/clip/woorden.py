"""
Losse woorden (entiteiten) uit een show knippen voor woordmelodieën:
entities-tabel → ruime vensters → aan elkaar plakken → één STT-call →
het woord terugvinden met STT-woordtijden → schoonste exemplaren houden.
"""
from __future__ import annotations

import json
import random
import sqlite3
import tempfile
from pathlib import Path

import numpy as np

from ..audio import SR, _energy, decode, write_wav
from ..corpus import DB_PATH, norm
from ..laughs import stt


def kandidaten(show: str, term: str, n: int = 14, seed: int = 1) -> list[dict]:
    con = sqlite3.connect(DB_PATH)
    rows = con.execute(
        "SELECT i.audio_url, e.start_time_seconds, e.end_time_seconds FROM entities e JOIN items i ON i.id=e.item_id "
        "JOIN formats f ON f.id=i.format_id WHERE f.title LIKE ? AND lower(e.text)=lower(?) AND i.audio_url IS NOT NULL",
        [show + "%", term]).fetchall()
    random.Random(seed).shuffle(rows)
    return [dict(url=u, start=float(a), end=float(b)) for u, a, b in rows[:n]]


def oogst(term: str, kands: list[dict], pad: float = 1.2) -> list[dict]:
    """→ geknipte exemplaren met stilte-score, beste eerst."""
    stukken, offs, t = [], [], 0.0
    sil = np.zeros(int(0.8 * SR), np.float32)
    for k in kands:
        try:
            x = np.asarray(decode(k["url"])[int((k["start"] - pad) * SR):int((k["end"] + pad) * SR)], np.float32)
        except Exception:
            continue
        if len(x) < SR * 0.5:
            continue
        offs.append((t, t + len(x) / SR, x))
        stukken += [x, sil]
        t += len(x) / SR + 0.8
    if not stukken:
        return []
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / "w.wav"
        write_wav(p, np.concatenate(stukken))
        words = [w for w in stt(p, events=False).get("words", []) if w.get("type") == "word"]
    want = [norm(x) for x in term.split()]
    out = []
    for a, b, x in offs:
        ws = [w for w in words if a <= w["start"] < b]
        for i in range(len(ws) - len(want) + 1):
            if [norm(w["text"]) for w in ws[i:i + len(want)]] == want:
                s, e = ws[i]["start"] - a, ws[i + len(want) - 1]["end"] - a
                # stilte vóór/na: hoe schoon is deze knip?
                en = _energy(x, hop=240, win=480)
                fr = lambda tt: int(tt * SR / 240)
                piek = en[fr(s):fr(e)].max() if fr(e) > fr(s) else 0
                rand = max(en[max(0, fr(s) - 8):fr(s) + 1].max(), en[fr(e):fr(e) + 10].max())
                y = x[max(0, int((s - 0.03) * SR)):int((e + 0.06) * SR)].copy()
                f = int(0.005 * SR)
                y[:f] *= np.linspace(0, 1, f)
                y[-f * 4:] *= np.linspace(1, 0, f * 4)
                out.append(dict(x=y, schoon=float(piek - rand), dur=e - s))
                break
    return sorted(out, key=lambda o: -o["schoon"])

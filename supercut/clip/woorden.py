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
from .fx import zacht


def verifieer(term: str, clips: list[np.ndarray]) -> list[bool]:
    """Luister de knippen blind terug (één STT-call): wordt precies `term` gehoord?"""
    sil = np.zeros(int(0.9 * SR), np.float32)
    offs, parts, t = [], [], 0.0
    for x in clips:
        offs.append((t, t + len(x) / SR))
        parts += [x / (np.abs(x).max() + 1e-9) * 0.5, sil]
        t += len(x) / SR + 0.9
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / "v.wav"
        write_wav(p, np.concatenate(parts))
        words = [w for w in stt(p, events=False).get("words", []) if w.get("type") == "word"]
    want = [norm(x) for x in term.split()]
    return [[norm(w["text"]) for w in words if a - 0.2 <= w["start"] < b] == want for a, b in offs]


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
                seg, voor, na = en[fr(s):fr(e)], en[max(0, fr(s) - 8):fr(s) + 1], en[fr(e):fr(e) + 10]
                if not (len(seg) and len(voor) and len(na)):
                    break
                piek, rand = seg.max(), max(voor.max(), na.max())
                # ruim knippen en dan naar de stilste punten: STT-grenzen zijn vaak te krap
                a0 = max(0, int((s - 0.09) * SR))
                y, _ = zacht(x[a0:int((e + 0.18) * SR)], lead=s - a0 / SR, tail=0.16)
                out.append(dict(x=y, schoon=float(piek - rand), dur=len(y) / SR))
                break
    return sorted(out, key=lambda o: -o["schoon"])


def kandidaten_tekst(show: str, term: str, n: int = 40, seed: int = 1, sprekers: dict | None = None) -> list[dict]:
    """Woord zoeken in de fragment-woorden (ook shows zonder entities, met geïnterpoleerde tijden)."""
    con = sqlite3.connect(DB_PATH)
    want = [norm(x) for x in term.split()]
    rows = con.execute(
        "SELECT i.id, i.audio_url, f.words FROM fragments f JOIN items i ON i.id=f.item_id JOIN formats fo ON fo.id=i.format_id "
        "WHERE fo.title LIKE ? AND f.text LIKE ? AND i.audio_url IS NOT NULL", [show + "%", f"%{term}%"]).fetchall()
    out, gezien = [], set()
    for iid, url, wj in rows:
        try:
            ws = json.loads(wj)
        except Exception:
            continue
        for k in range(len(ws) - len(want) + 1):
            if [norm(w.get("text", "")) for w in ws[k:k + len(want)]] == want:
                s, e = ws[k]["start"] / 1000, ws[k + len(want) - 1]["end"] / 1000
                if (url, round(s)) in gezien:
                    continue
                gezien.add((url, round(s)))
                spk = str(ws[k].get("speaker") or "")
                wie = (sprekers or {}).get(iid, {}).get(spk, spk.split()[0] if " " in spk or len(spk) > 2 else "?")
                out.append(dict(url=url, start=s, end=e, wie=wie.lower()))
    random.Random(seed).shuffle(out)
    return out[:n]

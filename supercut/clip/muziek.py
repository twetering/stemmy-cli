"""
Muziek eerst: een instrumentaal op een vast maatgrid via de ElevenLabs Music API
(compositieplan met secties van exact N maten), daarna beat-tracking (librosa)
om het échte grid te vinden waarop de zinnen vallen.
"""
from __future__ import annotations

import json
import os
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import requests

from ..corpus import ROOT


@dataclass
class Sectie:
    naam: str
    maten: int
    stijl: list[str]
    niet: list[str] | None = None
    tekst: list[str] | None = None      # gezongen regels (leeg = instrumentaal)


def plan(secties: list[Sectie], bpm: float, globaal: list[str], niet_globaal: list[str]) -> dict:
    maat_ms = 4 * 60000 / bpm
    return dict(positive_global_styles=globaal, negative_global_styles=niet_globaal,
                sections=[dict(section_name=s.naam, positive_local_styles=s.stijl, negative_local_styles=s.niet or [],
                               duration_ms=int(round(s.maten * maat_ms)), lines=s.tekst or []) for s in secties])


def genereer(p: dict, out: Path, seed: int | None = None) -> Path:
    if out.exists():
        return out
    from dotenv import load_dotenv
    load_dotenv(ROOT / ".env", override=True)
    body = dict(composition_plan=p, model_id="music_v1", respect_sections_durations=True)
    if seed is not None:
        body["seed"] = seed
    r = requests.post("https://api.elevenlabs.io/v1/music?output_format=mp3_48000_192",
                      headers={"xi-api-key": os.environ["ELEVENLABS_API_KEY"]}, json=body, timeout=600)
    if r.status_code >= 400:
        raise RuntimeError(r.text[:500])
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(r.content)
    out.with_suffix(".plan.json").write_text(json.dumps(p, ensure_ascii=False, indent=1))
    return out


def grid(path: Path, bpm: float) -> dict:
    """Beat-tracking: werkelijke tempo, eerste downbeat-kandidaten en beats (s)."""
    import librosa
    y, sr = librosa.load(str(path), sr=22050, mono=True)
    tempo, beats = librosa.beat.beat_track(y=y, sr=sr, start_bpm=bpm, tightness=400, units="time")
    beats = np.asarray(beats)
    # vast grid fitten: periode uit de mediane beat-afstand, fase via kleinste kwadraten
    per = float(np.median(np.diff(beats)))
    fase = float(np.median((beats - beats[0]) % per))
    t0 = beats[0] + (fase if fase < per / 2 else fase - per)
    t0 = t0 % per
    return dict(bpm_gemeten=60 / per, periode=per, t0=t0, beats=beats.tolist(), duur=len(y) / sr)


def replicate_lied(model: str, invoer: dict, out: Path) -> Path:
    """Alternatief voor ElevenLabs: een lied met zang via Replicate (minimax/music-1.5, lucataco/ace-step, ...)."""
    import time
    if out.exists():
        return out
    from dotenv import load_dotenv
    load_dotenv(ROOT / ".env", override=True)
    H = {"Authorization": f"Bearer {os.environ['REPLICATE_API_KEY']}"}
    info = requests.get(f"https://api.replicate.com/v1/models/{model}", headers=H, timeout=60).json()
    for k in range(10):
        r = requests.post("https://api.replicate.com/v1/predictions", headers=H, timeout=120,
                          json=dict(version=info["latest_version"]["id"], input=invoer))
        if r.status_code != 429:
            break
        time.sleep(15)
    r.raise_for_status()
    p = r.json()
    while p["status"] not in ("succeeded", "failed", "canceled"):
        time.sleep(4)
        p = requests.get(p["urls"]["get"], headers=H, timeout=60).json()
    if p["status"] != "succeeded":
        raise RuntimeError(p.get("error"))
    url = p["output"] if isinstance(p["output"], str) else p["output"][0]
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(requests.get(url, timeout=300).content)
    out.with_suffix(".invoer.json").write_text(json.dumps(dict(model=model, **invoer), ensure_ascii=False, indent=1))
    return out

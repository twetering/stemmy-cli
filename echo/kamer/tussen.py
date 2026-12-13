#!/usr/bin/env python3
"""
Tussendoor: wat de Kamer doet tussen de woorden door, en wat de voorzitter zegt als je afdwaalt.

    # op de server (zelfde .env en gehoord-login als de site):
    PYTHONPATH=. venv/bin/python -m echo.kamer.tussen oogst      → data/tussen.json + clips in data/clips

  voorzitter  hele zinnen per soort: 'gaat u verder', 'wilt u afronden', 'wat is uw vraag', 'orde',
              'ik geef het woord aan', en de felicitatie na een maidenspeech. Geknipt zoals zinnen.py.
  geluid      applaus, geroffel op de bankjes, gelach. Het transcript noemt ze niet (het is STT), maar de
              mensen eromheen wel ('ik hoor gelach', 'gefeliciteerd met uw maidenspeech'). Rond zo'n plek
              een venster naar Scribe met audio-events aan; wat Scribe als (applaus) of (gelach) hoort,
              wordt geknipt.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path

from . import debatdirect, gehoord, knip, zinnen

UIT = knip.DATA / "tussen.json"

VOORZITTER = [   # id, test op de zin (kleine letters), hoeveel clips
    ("verder", r"^(ja[.,]? )?(gaat u (verder|door|uw gang)|vervolgt u|u vervolgt|u kunt (verder|door)gaan|u mag verder)\b", 12),
    ("afronden", r"(wilt u|kunt u|u moet|gaat u|moet u|zou u)( nu| echt| wel| even| toch| gaan)* (af ?ronden|afronden)\b|^rondt u af|"
                 r"tot een afronding|door uw (spreek)?tijd heen|uw (spreek)?tijd is (om|op|voorbij)", 12),
    ("vraag", r"(wat is (nu |dan )?uw vraag|stelt u (nu |dan )?(uw|een) vraag|(een|uw) korte vraag|kort en bondig|ter zake|"
              r"bij het onderwerp)", 10),
    ("orde", r"^(orde|stilte|mag ik (even |wel )?(de )?(aandacht|stilte)|dit is niet de bedoeling|niet door elkaar|"
             r"laat (haar|hem|de spreker) (even )?uitpraten|ik wil (u|de leden) vragen)", 10),
    ("woord", r"^(dan |en dan )?(geef ik|ik geef) het woord (aan|graag aan)|^het woord is aan", 10),
    ("maiden", r"(felicit|gefeliciteerd|complimenten).*maidenspeech|maidenspeech.*(felicit|gefeliciteerd)", 10),
]
ZOEK = ["gaat u verder", "vervolgt u", "wilt u afronden", "afronden", "tot een afronding", "uw vraag", "ter zake",
        "ik geef het woord aan", "orde", "niet de bedoeling", "maidenspeech", "gefeliciteerd met uw maidenspeech",
        "gelachen", "gelach", "lacht", "hilariteit", "applaus", "geroffel", "ovatie", "afscheid"]

# plekken waar geluid te verwachten is: (soort, test op de zin, venster in s rond de zin)
GELUID = [
    ("applaus", r"maidenspeech|applaus|ovatie|geroffel|bankjes", (-24, 6)),
    ("lach", r"\b(gelach|gelachen|lacht|lachen|lachend|hilariteit|grinnik)", (-14, 5)),
]
EVENT = {"applaus": r"applau|applause|klap|geroffel|getrommel|bonk|tik|gejuich|cheer|ovatie",
         "lach": r"lach|laugh|hilar|giechel|grinnik"}


def _scribe_events(audio: bytes) -> list[dict] | None:
    if not knip.eleven_bruikbaar():
        return None
    r = knip._http.post("https://api.elevenlabs.io/v1/speech-to-text", headers={"xi-api-key": os.environ["ELEVENLABS_API_KEY"]},
                        data={"model_id": "scribe_v2", "language_code": "nld", "tag_audio_events": "true",
                              "timestamps_granularity": "word"},
                        files={"file": ("w.wav", audio, "audio/wav")}, timeout=60)
    if r.status_code in (401, 402, 403) or "quota" in r.text[:300].lower():
        knip.eleven_kapot(r)
        return None
    r.raise_for_status()
    return r.json().get("words", [])


def zinnen_van(frags: dict) -> list[tuple[dict, str]]:
    uit = []
    for t in frags.values():
        for z in re.split(r"(?<=[.?!])\s+", " ".join((t.get("tekst") or "").split())):
            if z.strip():
                uit.append((t, z.strip()))
    return uit


def voorzitter(frags: dict) -> dict[str, list[dict]]:
    per, gezien = {sid: [] for sid, *_ in VOORZITTER}, set()
    for t, z in zinnen_van(frags):
        l, n = z.lower(), len(z.split())
        if n > 16 or knip.norm(z) in gezien:
            continue
        for sid, test, _ in VOORZITTER:
            if re.search(test, l):
                per[sid].append(dict(t=t, zin=z, soort=sid, n=n)); gezien.add(knip.norm(z)); break
    uit = {}
    for sid, _, n in VOORZITTER:
        kand = sorted(per[sid], key=lambda k: k["n"])[:int(n * 1.8)]
        print(f"[voorzitter {sid}] {len(per[sid])} zinnen, {len(kand)} proberen…", flush=True)
        with ThreadPoolExecutor(4) as ex:
            res = list(ex.map(zinnen.knip_zin, kand))
        uit[sid] = [dict(id=m["id"], zin=k["zin"], spreker=k["t"].get("spreker"), moment=k["t"]["moment"],
                         titel=k["t"].get("titel"), link=k["t"].get("link"), duur=m["duur"])
                    for k, m in zip(kand, res) if m][:n]
        print(f"[voorzitter {sid}] {len(uit[sid])} geknipt", flush=True)
    return uit


def _geluid_bij(k: dict) -> list[dict]:
    t, zin, (a, b) = k["t"], k["zin"], k["venster"]
    pr = knip.precies(t, zin, wachten=True)
    if not pr:
        return []
    begin, sch, onz = pr
    zaal = debatdirect.zaal(begin, t.get("titel", ""))
    if not zaal:
        return []
    uit = []
    with tempfile.TemporaryDirectory(prefix="geluid_") as tmp:
        wav = Path(tmp) / "v.wav"
        if debatdirect.venster(zaal, begin + timedelta(seconds=sch + a - min(onz, 4)),
                               begin + timedelta(seconds=sch + b + min(onz, 4)), wav) is None:
            return []
        try:
            woorden = _scribe_events(wav.read_bytes())
        except Exception as e:
            print(f"  ⚠ scribe: {e}", flush=True)
            return []
        for w in woorden or []:
            if w.get("type") != "audio_event":
                continue
            soort = next((s for s, r in EVENT.items() if re.search(r, w["text"].lower())), None)
            if not soort:
                continue
            s0, e1 = max(0, w["start"] - .25), w["end"] + .6
            if not .8 <= e1 - s0 <= 14:
                continue
            gid = knip.sleutel(t["fragment"], f"geluid|{soort}|{w['start']:.1f}")
            mp3 = knip.CLIPS / f"{gid}.mp3"
            p = subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-ss", f"{s0:.3f}", "-to", f"{e1:.3f}", "-i", str(wav),
                                "-af", "afade=t=in:d=0.15,areverse,afade=t=in:d=0.4,areverse",
                                "-ar", "44100", "-ac", "1", "-c:a", "libmp3lame", "-q:a", "4", str(mp3)], capture_output=True)
            if p.returncode == 0:
                uit.append(dict(id=gid, soort=soort, label=w["text"], duur=round(e1 - s0, 2), moment=t["moment"],
                                titel=t.get("titel"), link=t.get("link")))
    return uit


def geluid(frags: dict, max_per: int = 45) -> dict[str, list[dict]]:
    plekken = {s: [] for s, *_ in GELUID}
    gezien = set()
    for t, z in zinnen_van(frags):
        for soort, test, venster in GELUID:
            if re.search(test, z.lower()) and (t["fragment"], soort) not in gezien:
                plekken[soort].append(dict(t=t, zin=z, venster=venster)); gezien.add((t["fragment"], soort)); break
    uit = {s: [] for s in plekken}
    for soort, kand in plekken.items():
        kand = sorted(kand, key=lambda k: k["t"]["moment"], reverse=True)[:max_per]
        print(f"[geluid {soort}] {len(kand)} plekken beluisteren…", flush=True)
        with ThreadPoolExecutor(3) as ex:
            for r in ex.map(_geluid_bij, kand):
                for g in r:
                    uit[g["soort"]].append(g)
        print(f"[geluid] " + ", ".join(f"{s} {len(v)}" for s, v in uit.items()), flush=True)
    return uit


def oogst(wat: list[str] | None = None):
    from dotenv import load_dotenv
    from . import server as s
    load_dotenv(s.ROOT / ".env", override=True)
    for q in ZOEK:
        if gehoord.in_cache(q, 50) is None:
            try:
                gehoord.zoek(q, limit=50); time.sleep(2)
            except Exception as e:
                print(f"  ⚠ zoek {q}: {e}", flush=True)
    frags = zinnen.fragmenten()
    oud = json.loads(UIT.read_text()) if UIT.exists() else {}
    d = dict(versie=int(time.time()), voorzitter=oud.get("voorzitter", {}), geluid=oud.get("geluid", {}))
    if not wat or "voorzitter" in wat:
        d["voorzitter"] = voorzitter(frags)
        UIT.write_text(json.dumps(d, ensure_ascii=False))
    if not wat or "geluid" in wat:
        d["geluid"] = geluid(frags)
        UIT.write_text(json.dumps(d, ensure_ascii=False))
    print(f"klaar → {UIT}", flush=True)


if __name__ == "__main__":
    if sys.argv[1:2] == ["oogst"]:
        oogst(sys.argv[2:] or None)

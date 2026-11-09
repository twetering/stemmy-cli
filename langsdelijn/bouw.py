"""
Bouw — goedgekeurde oogst omzetten in materiaal voor maak.py.

    python -m langsdelijn.bouw

  stem     → ElevenLabs Voice Isolator → per persoon samengevoegd tot ≤30 s referentie
             langsdelijn/stemmen/<slug>.mp3 + langsdelijn/stemmen/stemmen.json
  stadion  → Demucs (lokaal): commentator eruit, echt publiek blijft over
             langsdelijn/geluiden/stadion/<id>.wav (+ tags: goal/sfeer/spreekkoor/…)
  jingle   → langsdelijn/geluiden/jingles/<id>.wav (+ tags)

Alles idempotent; isolatie wordt gecached (kost ElevenLabs-credits: ±1000/min).
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

import requests
from dotenv import load_dotenv
from rich.console import Console

HIER = Path(__file__).resolve().parent
ROOT = HIER.parent
OOGST = HIER / "oogst"
STEMMEN = HIER / "stemmen"
GELUID = HIER / "geluiden"
ISO = OOGST / "geisoleerd"
console = Console()
load_dotenv(ROOT / ".env", override=True)


def slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", s.lower()).strip("_")


def isoleer(pad: Path) -> Path:
    doel = ISO / pad.name
    if doel.exists():
        return doel
    ISO.mkdir(parents=True, exist_ok=True)
    if duur(pad) < 4.7:
        # Isolator eist ≥4,6 s: aanvullen met stilte (valt later weg bij silenceremove)
        lang = ISO / f"_pad_{pad.name}"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(pad), "-af", "apad=whole_dur=4.8", str(lang)], check=True)
        pad = lang
    with open(pad, "rb") as f:
        r = requests.post("https://api.elevenlabs.io/v1/audio-isolation",
                          headers={"xi-api-key": os.environ["ELEVENLABS_API_KEY"]},
                          files={"audio": (pad.name, f, "audio/mpeg")}, timeout=300)
    if not r.ok:
        raise RuntimeError(f"isolator {r.status_code} voor {pad.name}: {r.text[:200]}")
    doel.write_bytes(r.content)
    return doel


def duur(p: Path) -> float:
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)],
                                capture_output=True, text=True).stdout)


def demucs_publiek(pad: Path, doel: Path):
    """Alles behalve 'vocals' = het stadion zonder commentator."""
    if doel.exists():
        return
    tmp = OOGST / "demucs"
    subprocess.run([sys.executable, "-m", "demucs", "--two-stems", "vocals", "-n", "htdemucs", "-o", str(tmp), str(pad)],
                   check=True, capture_output=True)
    uit = tmp / "htdemucs" / pad.stem / "no_vocals.wav"
    doel.parent.mkdir(parents=True, exist_ok=True)
    shutil.move(uit, doel)


TUNE_LENGTE = 4.9  # de uitzendversie van de Langs de Lijn-tune


def _woorden() -> list[dict]:
    pad = next((HIER / "bron").glob("*.transcript.json"))
    return [w for u in json.loads(pad.read_text())["utterances"] for w in u.get("words", [])]


def _laad11k(pad: Path):
    import numpy as np
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(pad), "-ac", "1", "-ar", "11025", "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def jingle_grenzen(k: dict) -> tuple[float, float, bool]:
    """Muziekdeel van een jingle-knipsel, relatief: (van, tot, bevat_tune).

    Eind = net vóór het eerste woord (AssemblyAI-woordtijden, op de ms nauwkeurig).
    Begin = waar het tune-sjabloon (zuivere tune uit de opening) het best past, als dat overtuigend is;
    zo valt een voorafgaande STER-tune of reclameovergang weg.
    """
    import numpy as np
    from scipy.signal import fftconvolve
    if not hasattr(jingle_grenzen, "woorden"):
        jingle_grenzen.woorden = _woorden()
        sj = _laad11k(OOGST / "knip" / "jingle_382.mp3")[: int(1.4 * 11025)]
        jingle_grenzen.sjabloon = (sj - sj.mean()) / sj.std()
    lengte = k["eind"] - k["start"]
    eerste = [w["start"] / 1000 - k["start"] for w in jingle_grenzen.woorden
              if k["start"] * 1000 + 300 <= w["start"] <= k["eind"] * 1000]
    tot = (min(eerste) - 0.08) if eerste else lengte
    x = _laad11k(OOGST / "knip" / k["bestand"])
    sj = jingle_grenzen.sjabloon
    if len(x) <= len(sj):
        return 0.0, tot, False
    c = fftconvolve(x, sj[::-1], mode="valid")
    e = np.sqrt(fftconvolve(x ** 2, np.ones(len(sj)), mode="valid")) + 1e-9
    score = c / e / np.sqrt(len(sj))
    i = int(np.argmax(score))
    if score[i] > 0.5:
        van = i / 11025
        return van, min(tot, van + TUNE_LENGTE), True
    return 0.0, tot, False


def main():
    kand = {k["id"]: k for k in json.loads((OOGST / "kandidaten.json").read_text())}
    oordeel = json.loads((OOGST / "keuring.json").read_text())
    goed = [(kand[i], o) for i, o in oordeel.items() if o.get("status") == "goed" and i in kand]
    console.print(f"[bold]{len(goed)}[/] goedgekeurde knipsels")

    # ── stemmen ──
    per_persoon: dict[str, list] = defaultdict(list)
    rollen = {}
    for k, o in goed:
        if k["soort"] != "stem":
            continue
        naam = (o.get("naam") or k.get("naam") or k["label"]).strip()
        if naam.lower().startswith(("reclame", "nieuws")) or k.get("categorie") in ("reclame", "nieuws"):
            # Reclame/nieuws apart bewaren voor later in de mix, niet als stem
            doel = GELUID / "reclame" / f"{slug(naam)}_{k['id']}.wav"
            doel.parent.mkdir(parents=True, exist_ok=True)
            if not doel.exists():
                subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(OOGST / "knip" / k["bestand"]), str(doel)], check=True)
            continue
        per_persoon[naam].append((k, o))
        rollen[naam] = k.get("rol")
    STEMMEN.mkdir(exist_ok=True)
    index = json.loads((STEMMEN / "stemmen.json").read_text()) if (STEMMEN / "stemmen.json").exists() else {}
    for naam, items in per_persoon.items():
        # Schone samples eerst, dan rustig vóór opgewonden; tot ±30 s
        items.sort(key=lambda ko: ("schoon" not in (ko[1].get("tags") or []), "opgewonden" in (ko[1].get("tags") or [])))
        delen, totaal = [], 0.0
        for k, o in items:
            p = isoleer(OOGST / "knip" / k["bestand"])
            delen.append(p)
            totaal += duur(p)
            if totaal >= 30:
                break
        doel = STEMMEN / f"{slug(naam)}.mp3"
        lijst = OOGST / "concat.txt"
        lijst.write_text("".join(f"file '{p}'\n" for p in delen))
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(lijst),
                        "-af", "silenceremove=stop_periods=-1:stop_duration=0.6:stop_threshold=-45dB",
                        "-t", "30", "-ac", "1", "-b:a", "192k", str(doel)], check=True)
        # Opgewonden variant apart, voor goals
        opgewonden = [k for k, o in items if "opgewonden" in (o.get("tags") or [])]
        if opgewonden:
            p = isoleer(OOGST / "knip" / opgewonden[0]["bestand"])
            shutil.copy(p, STEMMEN / f"{slug(naam)}_opgewonden.mp3")
        index[slug(naam)] = {
            "naam": naam, "rol": rollen[naam], "bron": f"langsdelijn/stemmen/{slug(naam)}.mp3",
            "opgewonden": f"langsdelijn/stemmen/{slug(naam)}_opgewonden.mp3" if opgewonden else None,
            "plaats": next((k.get("plaats") for k, _ in items if k.get("plaats")), None),
            "samples": [k["id"] for k, _ in items],
        }
        console.print(f"  [green]stem[/] {naam:<22} {len(delen)} knipsels, {min(totaal, 30):.0f} s")
    (STEMMEN / "stemmen.json").write_text(json.dumps(index, indent=1, ensure_ascii=False))

    # ── stadion & jingles ──
    meta = {}
    for k, o in goed:
        if k["soort"] == "stadion":
            doel = GELUID / "stadion" / f"{k['id']}.wav"
            console.print(f"  [cyan]stadion[/] {k['id']} (demucs)…")
            demucs_publiek(OOGST / "knip" / k["bestand"], doel)
        elif k["soort"] == "jingle":
            doel = GELUID / "jingles" / f"{k['id']}.wav"
            doel.parent.mkdir(parents=True, exist_ok=True)
            van, tot, is_tune = jingle_grenzen(k)
            if not doel.exists():
                subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", f"{van:.3f}", "-to", f"{tot:.3f}",
                                "-i", str(OOGST / "knip" / k["bestand"]), "-af", "afade=t=out:st=%.3f:d=0.08" % (tot - van - 0.08),
                                str(doel)], check=True)
            if is_tune:
                o = {**o, "tags": sorted(set(o.get("tags") or []) | {"ldl-tune"})}
        else:
            continue
        meta[doel.name] = {"soort": k["soort"], "tags": o.get("tags") or [], "goal": k.get("goal", False),
                           "notitie": o.get("notitie"), "duur": round(duur(doel), 2)}
    (GELUID / "materiaal.json").write_text(json.dumps(meta, indent=1, ensure_ascii=False))
    console.print(f"[green]✓[/] {len(index)} stemmen, {sum(m['soort'] == 'stadion' for m in meta.values())} stadions, "
                  f"{sum(m['soort'] == 'jingle' for m in meta.values())} jingles")


if __name__ == "__main__":
    main()

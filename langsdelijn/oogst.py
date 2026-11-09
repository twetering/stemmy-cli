"""
Oogst uit een echte Langs de Lijn-uitzending: kandidaat-stemsamples, jingles en stadionbedden.

    python -m langsdelijn.oogst langsdelijn/bron/uitzending_20261108.mp3

Vereist <bron>.transcript.json (langsdelijn/transcribeer.py). Schrijft naar langsdelijn/oogst/:
  sprekers.json   — sprekerlabel → naam/rol (door Claude afgeleid uit overdrachten)
  kandidaten.json — alle knipsels voor de keuring (langsdelijn/keuring.py)
  knip/*.mp3      — de knipsels zelf
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
import requests
from dotenv import load_dotenv
from rich.console import Console

ROOT = Path(__file__).resolve().parents[1]
OOGST = ROOT / "langsdelijn" / "oogst"
KNIP = OOGST / "knip"
SR = 22050
MODEL_LLM = "claude-sonnet-5-5"

console = Console()
load_dotenv(ROOT / ".env", override=True)


def laad_mono(pad: Path) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(pad), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def knip(bron: Path, start: float, eind: float, naam: str) -> str:
    doel = KNIP / f"{naam}.mp3"
    if not doel.exists():
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", f"{start:.2f}", "-to", f"{eind:.2f}", "-i", str(bron),
                        "-b:a", "192k", str(doel)], check=True)
    return doel.name


def sprekers_herkennen(utts: list[dict]) -> dict:
    """Laat Claude sprekerlabels koppelen aan namen via overdrachten ('Dank je, Henry', 'naar X in Y')."""
    regels = []
    for u in utts:
        t = u["text"]
        regels.append(f"[{u['start'] / 60000:6.1f}m] {u['speaker']}: {t[:160]}")
    tekst = "\n".join(regels)
    if len(tekst) > 350_000:
        tekst = tekst[:350_000]
    per = defaultdict(float)
    for u in utts:
        per[u["speaker"]] += (u["end"] - u["start"]) / 1000
    stats = ", ".join(f"{s}: {int(v)}s" for s, v in sorted(per.items(), key=lambda kv: -kv[1]))
    prompt = f"""Dit is een automatisch transcript (met sprekerlabels A, B, C…) van NOS Radio 1 'Langs de Lijn',
zondagmiddag 8 november 2026, gepresenteerd door Henry Schut en Hugo Borst. Er zitten ook nieuwsbulletins,
reclame, verslaggevers in stadions, analisten, gasten en bellers in. De diarisatie is niet perfect: één persoon kan
onder meerdere labels staan, en een label kan meerdere mensen bevatten.

Spreektijd per label: {stats}

Bepaal per label (alleen labels met >20 s) wie het is, op basis van aanspreekvormen en overdrachten
('Dank je wel, Henry', 'We gaan naar Arnhem, daar is Jeroen Grueter'). Geef per label: naam (of 'onbekend'),
rol (presentator | verslaggever | analist | gast | nieuwslezer | reclame | beller | overig), stadion/plaats als
verslaggever, zekerheid (0–1) en een korte onderbouwing met minuutaanduiding.

Antwoord met alleen JSON: {{"<label>": {{"naam": "...", "rol": "...", "plaats": "...", "zekerheid": 0.0, "waarom": "..."}}}}

TRANSCRIPT:
{tekst}"""
    r = requests.post(
        "https://api.anthropic.com/v1/messages",
        headers={"x-api-key": os.environ["ANTHROPIC_API_KEY"], "anthropic-version": "2023-06-01",
                 "content-type": "application/json"},
        json={"model": MODEL_LLM, "max_tokens": 8000, "messages": [{"role": "user", "content": prompt}]},
        timeout=600,
    )
    r.raise_for_status()
    tekst = next(b["text"] for b in r.json()["content"] if b["type"] == "text")
    begin, eind = tekst.find("{"), tekst.rfind("}")
    return json.loads(tekst[begin: eind + 1])


def main():
    bron = Path(sys.argv[1])
    data = json.loads(bron.with_suffix(".transcript.json").read_text())
    utts = data["utterances"]
    KNIP.mkdir(parents=True, exist_ok=True)

    pad_sprekers = OOGST / "sprekers.json"
    if pad_sprekers.exists():
        sprekers = json.loads(pad_sprekers.read_text())
    else:
        console.print("[bold]Sprekers herkennen[/] via Claude…")
        sprekers = sprekers_herkennen(utts)
        pad_sprekers.write_text(json.dumps(sprekers, indent=1, ensure_ascii=False))
    for lab, s in sorted(sprekers.items()):
        console.print(f"  {lab:>3} {s.get('naam', '?'):<24} {s.get('rol', ''):<13} {s.get('plaats') or '':<14} {s.get('zekerheid')}")

    console.print("[bold]Energie meten[/]…")
    x = laad_mono(bron)
    rms = np.array([np.sqrt(np.mean(x[i:i + SR // 4] ** 2)) for i in range(0, len(x), SR // 4)])  # per 0,25 s
    rms_db = 20 * np.log10(rms + 1e-9)

    def energie(a: float, b: float) -> tuple[float, float]:
        seg = rms_db[int(a * 4): max(int(b * 4), int(a * 4) + 1)]
        return float(np.median(seg)), float(np.percentile(seg, 90) - np.percentile(seg, 10))

    kandidaten = []

    # ── stemmen: per spreker de beste 6–18 s uitingen, rustig én opgewonden ──
    nuttig = {"presentator", "verslaggever", "analist", "gast"}
    for lab, info in sprekers.items():
        if info.get("rol") not in nuttig:
            continue
        mijn = [u for u in utts if u["speaker"] == lab and 6000 <= u["end"] - u["start"] <= 18000
                and u.get("confidence", 1) > 0.6]
        for u in mijn:
            u["_e"], u["_spr"] = energie(u["start"] / 1000, u["end"] / 1000)
        # Spreid over de uitzending én over energie: helft hoogste energie, helft gelijkmatig in de tijd
        hoog = sorted(mijn, key=lambda u: -u["_e"])[:4]
        rest = [u for u in mijn if u not in hoog]
        stap = max(len(rest) // 6, 1)
        gekozen = hoog + rest[::stap][:6]
        for u in gekozen:
            a, b = u["start"] / 1000, u["end"] / 1000
            kid = f"stem_{lab}_{int(a)}"
            kandidaten.append({
                "id": kid, "soort": "stem", "label": lab, "naam": info.get("naam"), "rol": info.get("rol"),
                "plaats": info.get("plaats"), "start": a, "eind": b, "tekst": u["text"],
                "energie": round(u["_e"], 1), "bestand": knip(bron, a, b, kid),
            })

    # ── jingles/tune: gaten zonder spraak ≥3 s met muziekenergie ──
    tijden = sorted((u["start"] / 1000, u["end"] / 1000) for u in utts)
    for (a0, b0), (a1, _) in zip(tijden, tijden[1:]):
        if a1 - b0 >= 3:
            e, _ = energie(b0, a1)
            if e > -30:
                a, b = max(b0 - 0.3, 0), min(a1 + 0.3, b0 + 40)
                kid = f"jingle_{int(a)}"
                kandidaten.append({"id": kid, "soort": "jingle", "start": a, "eind": b, "tekst": "",
                                   "energie": round(e, 1), "bestand": knip(bron, a, b, kid)})

    # ── stadionbedden: verslaggeversstukken met veel publieksgeluid, en goal-momenten ──
    for lab, info in sprekers.items():
        if info.get("rol") != "verslaggever":
            continue
        for u in utts:
            if u["speaker"] != lab or u["end"] - u["start"] < 8000:
                continue
            a, b = u["start"] / 1000, u["end"] / 1000
            e, spr = energie(a, b)
            goal = any(w in u["text"].lower() for w in ("goal", "doelpunt", "scoort", "ja!", "raak"))
            if goal or spr > 14:
                kid = f"stadion_{lab}_{int(a)}"
                kandidaten.append({"id": kid, "soort": "stadion", "label": lab, "naam": info.get("naam"),
                                   "plaats": info.get("plaats"), "start": a, "eind": min(b, a + 30),
                                   "tekst": u["text"], "energie": round(e, 1), "goal": goal,
                                   "bestand": knip(bron, a, min(b, a + 30), kid)})

    (OOGST / "kandidaten.json").write_text(json.dumps(kandidaten, indent=1, ensure_ascii=False))
    per = defaultdict(int)
    for k in kandidaten:
        per[k["soort"]] += 1
    console.print(f"[green]✓[/] {len(kandidaten)} kandidaten: {dict(per)}")


if __name__ == "__main__":
    main()

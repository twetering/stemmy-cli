"""
De rode draad (speeltuin): de voorlichter die belt, en je binnenstem. Script in verteller.json.

    python -m echo.kamer.verteller stem [--opnieuw]    # alles inspreken (Gemini TTS) → data/verteller/

Beller = dezelfde stem als de voorlichter in Aanschuiven (Charon), nuchter, door de telefoon (de hoorn-klank
maakt vr/verteller.js). Binnen = je binnenstem, in twee kleuren: 'zacht' (Achernar) en 'laag' (Enceladus);
je kiest in het menu welke het dichtst bij je eigen hoofd zit.

Los te halen: server.py laadt dit met try/except, app.js laadt vr/verteller.js alleen in de speeltuin.
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import re
import subprocess
import time
from pathlib import Path

HIER = Path(__file__).resolve().parent
SCRIPT = HIER / "verteller.json"
UIT = HIER / "data" / "verteller"
ROOT = HIER.parent.parent
MODEL = os.environ.get("VERTELLER_TTS", "gemini-2.5-pro-preview-tts")      # flash als het dagquotum van pro op is
STEMMEN = {"beller": ["Charon"], "binnen": ["Achernar", "Enceladus"]}
KLEUR = {"Achernar": "zacht", "Enceladus": "laag"}
TOON = {"beller": "Zeg nuchter en een beetje droog, als een Haagse voorlichter die je even belt, in het Nederlands",
        "binnen": "Zeg heel zacht, langzaam en dichtbij, als een gedachte in je eigen hoofd, bijna fluisterend, in het Nederlands"}


def _tts(tekst: str, toon: str, stem: str, uit: Path):
    import requests
    for poging in range(8):            # de preview-TTS heeft een krappe limiet per minuut
        r = requests.post(f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent",
                          params={"key": os.environ["GOOGLE_API_KEY"]}, timeout=120,
                          json={"contents": [{"parts": [{"text": f'{toon}: "{tekst}"'}]}],
                                "generationConfig": {"responseModalities": ["AUDIO"], "speechConfig": {
                                    "voiceConfig": {"prebuiltVoiceConfig": {"voiceName": stem}}}}})
        stuk = r.ok and (r.json().get("candidates") or [{}])[0].get("content")      # soms komt er niets terug: nog eens
        if stuk:
            break
        if r.status_code not in (200, 429, 500, 503):
            raise RuntimeError(f"TTS {r.status_code}: {r.text[:200]}")
        time.sleep(3 if r.ok else 20 + poging * 10)
    else:
        raise RuntimeError(f"TTS {r.status_code}: {r.text[:200]}")
    pcm = base64.b64decode(stuk["parts"][0]["inlineData"]["data"])
    uit.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "s16le", "-ar", "24000", "-ac", "1", "-i", "-",
                    "-af", "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,"
                    "loudnorm=I=-18:TP=-2", "-ar", "44100", "-b:a", "96k", str(uit)], input=pcm, check=True)


def _regels():
    return {k: v for k, v in json.loads(SCRIPT.read_text()).items() if not k.startswith("_")}


def bestand(sleutel: str, stem: str) -> Path:
    return UIT / (f"{sleutel}.mp3" if len(STEMMEN[_regels()[sleutel]["stem"]]) == 1 else f"{sleutel}__{KLEUR[stem]}.mp3")


def stem(opnieuw: bool = False):
    from dotenv import load_dotenv
    load_dotenv(ROOT / ".env", override=True)
    for k, r in _regels().items():
        for s in STEMMEN[r["stem"]]:
            f = bestand(k, s)
            if f.exists() and not opnieuw:
                continue
            _tts(r["tekst"], TOON[r["stem"]], s, f)
            print(f"✓ {f.name:34s} {r['tekst']}")


def script() -> dict:
    """Wat de ervaring laadt: per zin wie hem zegt en welke kleuren er zijn (geen teksten: die horen niet in beeld)."""
    uit = {}
    for k, r in _regels().items():
        kleuren = [KLEUR[s] for s in STEMMEN[r["stem"]] if len(STEMMEN[r["stem"]]) > 1 and bestand(k, s).exists()]
        if (UIT / f"{k}.mp3").exists() or kleuren:
            uit[k] = {"stem": r["stem"], **({"kleuren": kleuren} if kleuren else {})}
    return uit


def route(pad: str):
    """Voor server.py: /kamer/verteller/script.json en /kamer/verteller/<naam>. Geeft (bytes, mime) of None."""
    if pad == "/kamer/verteller/script.json":
        return json.dumps(script()).encode(), "application/json"
    if m := re.fullmatch(r"/kamer/verteller/([a-z0-9_]{2,48})", pad):
        f = UIT / f"{m[1]}.mp3"
        if f.is_file():
            return f.read_bytes(), "audio/mpeg"
    return None


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="De rode draad: voorlichter en binnenstem")
    ap.add_argument("wat", choices=["stem"])
    ap.add_argument("--opnieuw", action="store_true")
    a = ap.parse_args()
    stem(a.opnieuw)
    print(json.dumps(script(), ensure_ascii=False))

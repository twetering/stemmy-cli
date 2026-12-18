"""Sfeer en geluidseffecten voor de Echokamer VR, één keer gemaakt met ElevenLabs Sound Effects.

Ze worden niet live gegenereerd: dit script maakt ze één keer (zuinig met tegoed) en zet ze in vr/geluid/.
Bestaat een bestand al, dan wordt het overgeslagen. Draaien vanuit de repo-root:
  python -m echo.kamer.geluid            (alles wat nog ontbreekt)
  python -m echo.kamer.geluid zaal       (alleen deze, opnieuw)
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

import requests
from dotenv import load_dotenv

MAP = Path(__file__).resolve().parent / "vr" / "geluid"

# naam: (prompt, seconden, loop)
GELUIDEN = {
    "zaal": ("Room tone of a large empty parliament plenary hall with high ceilings: very soft distant murmur, "
             "air conditioning hum, an occasional faint creak of a wooden bench far away. No speech, no music, calm, seamless.", 22, True),
    "dwalen": ("Slow, dark, warm ambient drone, like breathing air in a vast empty hall at night, faint shimmering high "
               "overtones, very sparse, cinematic and intimate, no melody, no drums, seamless.", 22, True),
    "spanning": ("Low tense ambient drone with a slow heartbeat-like sub pulse, cinematic suspense, sparse and dark, "
                 "no melody, no drums, seamless.", 20, True),
    "suis": ("A single fast whoosh of a small object flying past close to the left ear, airy, clean, short.", 1.2, False),
    "vonk": ("A soft, warm, glassy chime, one gentle note with a short shimmer, positive and quiet.", 1.5, False),
    "hamer": ("One firm knock of a wooden gavel on a wooden block in a large hall, natural short reverb.", 1.4, False),
}


def maak(naam: str, prompt: str, sec: float, loop: bool) -> Path:
    r = requests.post("https://api.elevenlabs.io/v1/sound-generation", params={"output_format": "mp3_44100_128"},
                      headers={"xi-api-key": os.environ["ELEVENLABS_API_KEY"]},
                      json={"text": prompt, "duration_seconds": sec, "prompt_influence": .45, "loop": loop,
                            "model_id": "eleven_text_to_sound_v2"}, timeout=180)
    r.raise_for_status()
    f = MAP / f"{naam}.mp3"
    f.write_bytes(r.content)
    return f


def main():
    load_dotenv(Path(__file__).resolve().parents[2] / ".env", override=True)
    MAP.mkdir(parents=True, exist_ok=True)
    welke = sys.argv[1:] or [n for n in GELUIDEN if not (MAP / f"{n}.mp3").exists()]
    for n in welke:
        p, sec, loop = GELUIDEN[n]
        f = maak(n, p, sec, loop)
        print(f"  ✓ {n:9} {f.stat().st_size // 1024} kB")


if __name__ == "__main__":
    main()

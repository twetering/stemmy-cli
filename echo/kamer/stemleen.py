"""Leen je stem: stem-naar-stem met ElevenLabs (demo, zuinig).

Jij zegt één zin; vier stemmen in de zaal zeggen diezelfde zin na, met jouw woorden, jouw tempo en jouw
intonatie, maar in hún klank. Het zijn bestaande ElevenLabs-stemmen, geen klonen van echte Kamerleden:
anders zou de Echokamer echte politici dingen laten zeggen die ze nooit zeiden.

Zuinig: één opname van hooguit ~10 s, vier omzettingen, en een plafond per uur voor iedereen samen (server.py).
"""
from __future__ import annotations

import base64
import os
from concurrent.futures import ThreadPoolExecutor

import requests

API = "https://api.elevenlabs.io/v1"
MODEL = "eleven_multilingual_sts_v2"
# vier premade ElevenLabs-stemmen (geen echte personen), twee mannen en twee vrouwen; overschrijfbaar met KAMER_LEENSTEMMEN
STEMMEN = (os.environ.get("KAMER_LEENSTEMMEN") or
           "onwK4e9ZLuTAKqWW03F9,XB0LDUnWO3RVPedw3rtm,JBFqnCBsd6RMkjVDRZzb,pFZP5JQG7iQjIQuC4Bku").split(",")
MAX_CLIPS = 4


def _sts(stem: str, audio: bytes) -> str:
    r = requests.post(f"{API}/speech-to-speech/{stem}", headers={"xi-api-key": os.environ["ELEVENLABS_API_KEY"]},
                      params={"output_format": "mp3_44100_64"},
                      data={"model_id": MODEL, "remove_background_noise": "true"},
                      files={"audio": ("jij.wav", audio, "audio/wav")}, timeout=60)
    r.raise_for_status()
    return base64.b64encode(r.content).decode()


def leen(wav: bytes) -> dict:
    """wav: de opname van de speler (16 kHz mono). Geeft vier mp3's (base64) van dezelfde zin in andere stemmen."""
    with ThreadPoolExecutor(MAX_CLIPS) as pool:
        return {"stemmen": list(pool.map(lambda s: _sts(s, wav), STEMMEN[:MAX_CLIPS]))}

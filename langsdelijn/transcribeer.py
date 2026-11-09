"""Uitzending transcriberen met sprekerlabels via AssemblyAI → langsdelijn/bron/<naam>.transcript.json"""

import os
import subprocess
import sys
import time
from pathlib import Path

import requests
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env", override=True)
H = {"authorization": os.environ["ASSEMBLY_API_KEY"]}

bron = Path(sys.argv[1])
klein = bron.with_suffix(".mono.mp3")
if not klein.exists():
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(bron), "-ac", "1", "-b:a", "64k", str(klein)], check=True)
with open(klein, "rb") as f:
    url = requests.post("https://api.assemblyai.com/v2/upload", headers=H, data=f, timeout=1800).json()["upload_url"]
tid = requests.post("https://api.assemblyai.com/v2/transcript", headers=H, json={
    "audio_url": url, "language_code": "nl", "speaker_labels": True, "speech_models": ["universal"],
}).json()["id"]
print("transcript", tid, flush=True)
while True:
    r = requests.get(f"https://api.assemblyai.com/v2/transcript/{tid}", headers=H).json()
    if r["status"] in ("completed", "error"):
        break
    time.sleep(20)
if r["status"] == "error":
    sys.exit(r["error"])
import json
bron.with_suffix(".transcript.json").write_text(json.dumps(
    {"id": tid, "utterances": r["utterances"], "duration": r.get("audio_duration")}, ensure_ascii=False))
print("klaar", len(r["utterances"]), "uitingen")

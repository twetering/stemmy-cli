"""
Lipsync van een echt videofragment op een andere zin (Replicate, bytedance/latentsync).
Video en audio gaan via S3 (publiek leesbaar) naar Replicate; resultaat wordt gecachet.
"""
from __future__ import annotations

import os
import subprocess
import time
from pathlib import Path

import boto3
import requests

from ..audio import write_wav
from ..corpus import ROOT

BUCKET = "voxpop"
MODELLEN = {"latentsync": "637ce1919f807ca20da3a448ddc2743535d2853649574cd52a933120e9b9e293",
            "lipsync2": "4f8dc3cfda4ff844a6158ac347d21fcd025210f6dad4b16265fc53074ee4f77f"}


def _env():
    from dotenv import load_dotenv
    load_dotenv(ROOT / ".env", override=True)


def _upload(p: Path, key: str) -> str:
    _env()
    s3 = boto3.client("s3", region_name="eu-north-1")
    s3.upload_file(str(p), BUCKET, key, ExtraArgs={"ContentType": "video/mp4" if p.suffix == ".mp4" else "audio/wav"})
    return f"https://{BUCKET}.s3.eu-north-1.amazonaws.com/{key}"


def paneel(bron: Path, t0: float, dur: float, x: int, out: Path, w: int = 427, h: int = 720) -> Path:
    if not out.exists():
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{t0:.3f}", "-i", str(bron), "-t", f"{dur:.3f}",
                        "-vf", f"crop={w}:{h}:{x}:0,fps=25", "-an", "-c:v", "libx264", "-crf", "16", str(out)], check=True)
    return out


def sync(video: Path, audio, naam: str, sr: int = 48000, model: str = "latentsync") -> Path:
    """→ pad naar gelipsyncte mp4 (gecachet)."""
    out = video.parent / f"{naam}_{model}.mp4"
    if out.exists():
        return out
    _env()
    a = video.parent / f"{naam}.wav"
    write_wav(a, audio, sr)
    vu, au = _upload(video, f"clip/lipsync/{video.name}"), _upload(a, f"clip/lipsync/{a.name}")
    H = {"Authorization": f"Bearer {os.environ['REPLICATE_API_KEY']}", "Prefer": "wait"}
    inp = dict(video=vu, audio=au) if model == "latentsync" else dict(video=vu, audio=au, sync_mode="cut_off")
    for k in range(12):                                 # nieuwe accounts: strikte rate limit
        r = requests.post("https://api.replicate.com/v1/predictions", headers=H,
                          json=dict(version=MODELLEN[model], input=inp), timeout=120)
        if r.status_code != 429:
            break
        time.sleep(12 + 6 * k)
    r.raise_for_status()
    p = r.json()
    while p["status"] not in ("succeeded", "failed", "canceled"):
        time.sleep(3)
        p = requests.get(p["urls"]["get"], headers=H, timeout=60).json()
    if p["status"] != "succeeded":
        raise RuntimeError(f"lipsync mislukt: {p.get('error')}")
    url = p["output"] if isinstance(p["output"], str) else p["output"][0]
    out.write_bytes(requests.get(url, timeout=300).content)
    print(f"  lipsync {naam}: {p.get('metrics', {}).get('predict_time', '?')}s rekentijd")
    return out

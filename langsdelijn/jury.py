"""
Jury — beoordeel een render: objectief gemeten én beluisterd door een audio-LLM.

    python -m langsdelijn.jury output/langsdelijn/<naam>.mp3    → <naam>.jury.json

Objectief: luidheid (EBU R128), true peak, verstaanbaarheid (Whisper per venster vs. script, woordrecall),
kloongelijkenis per stem (pyannote: TTS-uitvoer vs. echte referentie).
Beluisterd (gpt-audio): cijfers per aspect + tijdgecodeerde problemen + verbeterpunten.
"""

import base64
import json
import os
import re
import subprocess
import sys
import warnings
from pathlib import Path

import requests
from dotenv import load_dotenv
from rich.console import Console
from rich.table import Table

warnings.filterwarnings("ignore")
HIER = Path(__file__).resolve().parent
console = Console()
load_dotenv(HIER.parent / ".env", override=True)

VRAAG = """Je bent eindredacteur en geluidstechnicus bij NOS Radio 1. Dit is een parodie (±{duur:.0f} s) op
'Langs de Lijn', gemaakt met gekloonde stemmen van de echte presentatoren en verslaggevers. Het moet klinken
als een echte, professioneel gemixte uitzending. Beoordeel streng; 10 = niet te onderscheiden van echt.

Antwoord ALLEEN met JSON:
{{"cijfers": {{"stemmen_echtheid": 1-10, "verstaanbaarheid": 1-10, "mixbalans": 1-10,
  "stadionsfeer": 1-10, "overgangen": 1-10, "tune_en_jingles": 1-10, "radio_stijl": 1-10, "humor": 1-10}},
 "totaal": 1-10,
 "problemen": [{{"tijd": "m:ss", "wat": "...", "ernst": "klein|middel|groot"}}],
 "verbeteringen": ["<concreet, technisch>"]}}"""


def luidheid(pad: Path) -> dict:
    out = subprocess.run(["ffmpeg", "-nostats", "-i", str(pad), "-af", "ebur128=peak=true", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    i = re.findall(r"I:\s+(-?[\d.]+) LUFS", out)
    pk = re.findall(r"Peak:\s+(-?[\d.]+) dBFS", out)
    lra = re.findall(r"LRA:\s+([\d.]+) LU", out)
    return {"lufs": float(i[-1]), "true_peak": float(pk[-1]), "lra": float(lra[-1])}


def duur(pad: Path) -> float:
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(pad)],
                                capture_output=True, text=True).stdout)


def verstaanbaarheid(pad: Path, script: dict) -> dict:
    """Whisper in overlappende vensters van 20 s; woordrecall t.o.v. het script."""
    from concurrent.futures import ThreadPoolExecutor

    def venster(s: float) -> str:
        tmp = pad.with_suffix(f".venster{int(s)}.mp3")
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", str(s), "-t", "14", "-i", str(pad), str(tmp)], check=True)
        r = requests.post("https://api.openai.com/v1/audio/transcriptions",
                          headers={"Authorization": "Bearer " + os.environ["OPENAI_API_KEY"]},
                          files={"file": open(tmp, "rb")}, data={"model": "whisper-1", "language": "nl"}, timeout=120)
        tmp.unlink(missing_ok=True)
        return r.json().get("text", "")

    with ThreadPoolExecutor(6) as pool:
        # Vensters op spraakbegin: Whisper gooit een venster dat met muziek begint (tune, STER) weg als 'MUZIEK'
        tijden = script.get("_tijden")
        if tijden:
            begins, laatst = [], -99.0
            for x in tijden:
                if x - laatst >= 8:
                    begins.append(max(x - 0.1, 0))
                    laatst = x
        else:
            begins = [4.0 + s for s in range(0, int(duur(pad)), 20)]
        gehoord = list(pool.map(venster, begins))
    norm = lambda t: re.findall(r"[a-zà-ü]+", t.lower())  # noqa: E731
    gehoord_w = set(norm(" ".join(gehoord)))
    per_segment = []
    for seg in script["segmenten"]:
        w = [x for x in norm(seg["tekst"]) if len(x) > 3]
        if w:
            per_segment.append(sum(x in gehoord_w for x in w) / len(w))
    slecht = [i + 1 for i, v in enumerate(per_segment) if v < 0.5]
    return {"woordrecall": round(sum(per_segment) / len(per_segment), 2), "slecht_verstaan_segmenten": slecht}


def kloongelijkenis(script: dict) -> dict:
    import glob
    import librosa
    import numpy as np
    import torch
    from pyannote.audio import Inference, Model

    from langsdelijn.maak import STEMMEN
    emb = Inference(Model.from_pretrained("pyannote/wespeaker-voxceleb-resnet34-LM",
                                          token=os.environ.get("HF_API_KEY")), window="whole")

    def v(p):
        y, _ = librosa.load(p, sr=16000)
        e = emb({"waveform": torch.from_numpy(y)[None], "sample_rate": 16000})
        return e / np.linalg.norm(e)

    gebruikt = {s["stem"] for s in script["segmenten"] if not s.get("echt")}
    refs = {k: v(HIER.parent / STEMMEN[k]["bron"]) for k in STEMMEN}
    uit = {}
    for k in gebruikt:
        bestanden = sorted(glob.glob(str(HIER / "cache" / "tts" / f"{k}_*.mp3")), key=os.path.getmtime)[-6:]
        if not bestanden:
            continue
        eigen = [float(v(f) @ refs[k]) for f in bestanden]
        uit[STEMMEN[k]["naam"]] = round(sum(eigen) / len(eigen), 2)
    return uit


def luister(pad: Path) -> dict:
    mp3 = pad.with_suffix(".jury.mp3")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(pad), "-ac", "1", "-b:a", "96k", str(mp3)], check=True)
    b64 = base64.b64encode(mp3.read_bytes()).decode()
    mp3.unlink()
    r = requests.post(
        "https://api.openai.com/v1/chat/completions",
        headers={"Authorization": "Bearer " + os.environ["OPENAI_API_KEY"]},
        json={"model": "gpt-audio-1.5", "modalities": ["text"], "temperature": 0,
              "messages": [{"role": "user", "content": [
                  {"type": "text", "text": VRAAG.format(duur=duur(pad))},
                  {"type": "input_audio", "input_audio": {"data": b64, "format": "mp3"}}]}]},
        timeout=300,
    )
    r.raise_for_status()
    tekst = r.json()["choices"][0]["message"]["content"]
    return json.loads(re.search(r"\{.*\}", tekst, re.S).group(0))


def main():
    pad = Path(sys.argv[1])
    script = json.loads(pad.with_suffix(".json").read_text())
    oordeel = {"luidheid": luidheid(pad), "verstaanbaarheid": verstaanbaarheid(pad, script),
               "kloon": kloongelijkenis(script), "luisteraar": luister(pad)}
    pad.with_suffix(".jury.json").write_text(json.dumps(oordeel, indent=1, ensure_ascii=False))

    t = Table(title=f"Jury · {pad.stem}")
    t.add_column("aspect")
    t.add_column("score")
    l = oordeel["luidheid"]
    t.add_row("luidheid", f"{l['lufs']} LUFS · peak {l['true_peak']} dBTP · LRA {l['lra']}")
    vs = oordeel["verstaanbaarheid"]
    t.add_row("woordrecall (Whisper)", f"{vs['woordrecall']:.0%}  slecht: {vs['slecht_verstaan_segmenten']}")
    t.add_row("kloongelijkenis", ", ".join(f"{k} {v}" for k, v in oordeel["kloon"].items()))
    for k, v in oordeel["luisteraar"]["cijfers"].items():
        t.add_row(k, str(v))
    t.add_row("[bold]totaal (luisteraar)[/]", str(oordeel["luisteraar"]["totaal"]))
    console.print(t)
    for p in oordeel["luisteraar"].get("problemen", []):
        console.print(f"  [{'red' if p['ernst'] == 'groot' else 'yellow'}]{p['tijd']}[/] {p['wat']}")
    for v in oordeel["luisteraar"].get("verbeteringen", []):
        console.print(f"  → {v}")


if __name__ == "__main__":
    main()

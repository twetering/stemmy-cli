"""
Referenties per stem: kalm · opbouw · goal — automatisch geoogst en geïsoleerd.

    python -m langsdelijn.refs

Voor elke stem in langsdelijn/stemmen/stemmen.json: alle beurten van 2,5–10 s van dat sprekerlabel,
gefilterd op sprekerembedding (≥0,72 t.o.v. de goedgekeurde referentie), gesorteerd op 'opwinding'
(luidheid + spectrale helderheid: schreeuwen klinkt helderder). Daaruit drie referenties van ±20 s,
door de ElevenLabs Voice Isolator. Schrijft refs.{kalm,opbouw,goal} in stemmen.json.
"""

import json
import os
import subprocess
import warnings
from pathlib import Path

import numpy as np
from dotenv import load_dotenv
from rich.console import Console

from langsdelijn.bouw import isoleer, slug

warnings.filterwarnings("ignore")
HIER = Path(__file__).resolve().parent
OOGST = HIER / "oogst"
STEMMEN = HIER / "stemmen"
BRON = next((HIER / "bron").glob("*.transcript.json"))
AUDIO = BRON.with_name(BRON.name.replace(".transcript.json", ".mp3"))
console = Console()
load_dotenv(HIER.parent / ".env", override=True)


def main():
    import librosa
    import torch
    from pyannote.audio import Inference, Model

    emb = Inference(Model.from_pretrained("pyannote/wespeaker-voxceleb-resnet34-LM",
                                          token=os.environ.get("HF_API_KEY")), window="whole")

    def vec(y):
        v = emb({"waveform": torch.from_numpy(y)[None], "sample_rate": 16000})
        return v / np.linalg.norm(v)

    utts = json.loads(BRON.read_text())["utterances"]
    sprekers = json.loads((OOGST / "sprekers.json").read_text())
    oordeel = json.loads((OOGST / "keuring.json").read_text())
    stemmen = json.loads((STEMMEN / "stemmen.json").read_text())
    knip = OOGST / "refknip"
    knip.mkdir(exist_ok=True)

    for key, info in stemmen.items():
        labels = [lab for lab, s in sprekers.items() if s.get("naam") == info["naam"]]
        ref = vec(librosa.load(HIER.parent / info["bron"], sr=16000)[0])
        # Lange beurten (verslaggevers praten door) op woordgrenzen hakken in stukken van 4–9 s
        stukken = []
        for u in utts:
            if u["speaker"] not in labels:
                continue
            woorden = u.get("words") or []
            begin = 0
            for j, w in enumerate(woorden):
                lengte = (w["end"] - woorden[begin]["start"]) / 1000
                if lengte >= 9 or (lengte >= 4 and w["text"].endswith((".", "!", "?"))) or j == len(woorden) - 1:
                    if lengte >= 2.5:
                        stukken.append({"start": woorden[begin]["start"], "end": w["end"],
                                        "text": " ".join(x["text"] for x in woorden[begin: j + 1])})
                    begin = j + 1
        kandidaten = []
        for u in stukken[:150]:
            d = (u["end"] - u["start"]) / 1000
            p = knip / f"{key}_{u['start']}.mp3"
            if not p.exists():
                subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", f"{u['start'] / 1000:.2f}", "-to",
                                f"{u['end'] / 1000:.2f}", "-i", str(AUDIO), "-ac", "1", "-b:a", "160k", str(p)], check=True)
            y, _ = librosa.load(p, sr=16000)
            rms = float(np.sqrt(np.mean(y ** 2)))
            helder = float(np.median(librosa.feature.spectral_centroid(y=y, sr=16000)))
            kandidaten.append({"pad": p, "duur": d, "rms": rms, "helder": helder, "tekst": u["text"], "v": vec(y)})
        # Ruwe stadionbeurten lijken minder op een geïsoleerde referentie; daarom: dicht bij het
        # zwaartepunt van de eigen beurten (≥0,7) én niet te ver van de referentie (≥0,45)
        if kandidaten:
            m = np.median(np.stack([k["v"] for k in kandidaten]), axis=0)
            m /= np.linalg.norm(m)
            kandidaten = [k for k in kandidaten if k["v"] @ m >= 0.7 and k["v"] @ ref >= 0.6]
        # Door jou als opgewonden gemarkeerde knipsels tellen altijd mee als goal-materiaal
        eigen_op = [OOGST / "knip" / f"{i}.mp3" for i, o in oordeel.items()
                    if o.get("status") == "goed" and "opgewonden" in (o.get("tags") or []) and i in info.get("samples", [])]
        if len(kandidaten) < 4:
            console.print(f"  [yellow]{info['naam']}[/]: te weinig eigen beurten ({len(kandidaten)}), houd bestaande ref")
            continue
        # Opwinding = z-score luidheid + z-score helderheid
        r = np.array([k["rms"] for k in kandidaten]); h = np.array([k["helder"] for k in kandidaten])
        score = (r - r.mean()) / (r.std() + 1e-9) + (h - h.mean()) / (h.std() + 1e-9)
        volgorde = [kandidaten[i] for i in np.argsort(score)]
        n = len(volgorde)
        groepen = {"kalm": volgorde[: n // 3], "opbouw": volgorde[n // 3: 2 * n // 3], "goal": volgorde[2 * n // 3:][::-1]}
        # Kalm = jouw goedgekeurde referentie (zuiverst); opbouw/goal uit de automatische oogst
        refs = {"kalm": info["bron"]}
        for naam, groep in groepen.items():
            if naam == "kalm":
                continue
            delen, tot = [], 0.0
            for k in ([{"pad": p, "duur": 8} for p in eigen_op] if naam == "goal" else []) + groep:
                try:
                    delen.append(isoleer(k["pad"]))
                except RuntimeError as e:
                    console.print(f"    [yellow]overgeslagen[/] {e}")
                    continue
                tot += k["duur"]
                if tot >= 20:
                    break
            doel = STEMMEN / f"{key}_{naam}.mp3"
            lijst = OOGST / "concat.txt"
            lijst.write_text("".join(f"file '{p}'\n" for p in delen))
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(lijst),
                            "-af", "silenceremove=stop_periods=-1:stop_duration=0.5:stop_threshold=-45dB",
                            "-t", "25", "-ac", "1", "-b:a", "192k", str(doel)], check=True)
            refs[naam] = f"langsdelijn/stemmen/{doel.name}"
        info["refs"] = refs
        console.print(f"  [green]{info['naam']:<24}[/] {n} eigen beurten → kalm/opbouw/goal")
    (STEMMEN / "stemmen.json").write_text(json.dumps(stemmen, indent=1, ensure_ascii=False))


if __name__ == "__main__":
    main()

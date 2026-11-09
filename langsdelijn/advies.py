"""Automatisch advies per kandidaat: past de stem bij de rest van die spreker, en hoe schoon is hij?

    python -m langsdelijn.advies    → vult 'advies' in langsdelijn/oogst/kandidaten.json
"""

import json
import os
import warnings
from collections import defaultdict
from pathlib import Path

import numpy as np
import torch
from dotenv import load_dotenv
from rich.console import Console

warnings.filterwarnings("ignore")
HIER = Path(__file__).resolve().parent
OOGST = HIER / "oogst"
console = Console()
load_dotenv(HIER.parent / ".env", override=True)


def main():
    from pyannote.audio import Inference, Model
    model = Model.from_pretrained("pyannote/wespeaker-voxceleb-resnet34-LM", token=os.environ.get("HF_API_KEY"))
    emb = Inference(model, window="whole")
    import librosa

    kand = json.loads((OOGST / "kandidaten.json").read_text())
    stemmen = [k for k in kand if k["soort"] == "stem"]
    vec = {}
    for k in stemmen:
        y, sr = librosa.load(OOGST / "knip" / k["bestand"], sr=16000, mono=True)
        vec[k["id"]] = emb({"waveform": torch.from_numpy(y)[None], "sample_rate": sr})
        # Schoonheid: spectrale vlakheid in de pauzes ~ achtergrondgeluid; hier eenvoudig: 10e percentiel RMS t.o.v. mediaan
        rms = librosa.feature.rms(y=y, frame_length=1024, hop_length=512)[0]
        k["ruis_db"] = round(float(20 * np.log10((np.percentile(rms, 10) + 1e-9) / (np.median(rms) + 1e-9))), 1)

    per = defaultdict(list)
    for k in stemmen:
        per[k["label"]].append(k)
    for lab, ks in per.items():
        m = np.stack([vec[k["id"]] for k in ks])
        m = m / np.linalg.norm(m, axis=1, keepdims=True)
        centrum = np.median(m, axis=0)
        centrum /= np.linalg.norm(centrum)
        for k, v in zip(ks, m):
            k["gelijkenis"] = round(float(v @ centrum), 2)
        for k in ks:
            # Achtergrond is bij verslaggevers normaal (de isolator haalt het weg); spreker-twijfel niet
            if k["gelijkenis"] < 0.6:
                k["advies"] = "andere spreker?"
            elif k["gelijkenis"] < 0.8:
                k["advies"] = "twijfel"
            else:
                k["advies"] = "goed"
        goed = sum(k["advies"] == "goed" for k in ks)
        console.print(f"  {lab:>2} {ks[0]['naam']:<26} {len(ks):>2} kandidaten, {goed} advies goed, "
                      f"gelijkenis {min(k['gelijkenis'] for k in ks):.2f}–{max(k['gelijkenis'] for k in ks):.2f}")
    (OOGST / "kandidaten.json").write_text(json.dumps(kand, indent=1, ensure_ascii=False))


if __name__ == "__main__":
    main()

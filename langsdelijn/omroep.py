"""
Omroep — stemmen en jingles buiten het programma: nieuwslezer, reclamestem, nieuws-outro, STER-blok.

    python -m langsdelijn.omroep          (na langsdelijn.structuur)

Nieuwslezer: verankerd aan de eerste nieuwsuiting na elke aankondiging 'Nu het NOS Journaal, <naam>'
(dat is zeker de nieuwslezer). Daarna alleen nieuwsuitingen die daarop lijken (pyannote ≥0,7) én een
passende toonhoogte hebben (zelfde register als het anker) — onder het nieuwslezer-label zitten ook
reclamestemmen. Door de Voice Isolator; de referentie wordt achteraf op toonhoogte gecontroleerd.

Jingles uit de echte overgangen (langsdelijn/oogst/overgang/, zie structuur.py). Wat telkens identiek
terugkomt is zender-imaging:
  nieuws_uit.wav  nieuws→reclame 0–3,3 s     (nieuws-outro; daarna begint de STER)
  ster_in.wav     STER-outroblok 0–2,25 s    (de STER-tune, vóór de spot)
  ster_uit.wav    STER-outroblok 2,25 s–eind (overgangsping + Langs de Lijn-tune, ná de spot)
"""

import json
import os
import subprocess
import warnings
from pathlib import Path

import numpy as np
from dotenv import load_dotenv

from langsdelijn.bouw import isoleer

warnings.filterwarnings("ignore")
HIER = Path(__file__).resolve().parent
OOGST = HIER / "oogst"
STEMMEN = HIER / "stemmen"
GELUID = HIER / "geluiden"
BRON = next((HIER / "bron").glob("*.transcript.json"))
AUDIO = BRON.with_name(BRON.name.replace(".transcript.json", ".mp3"))
load_dotenv(HIER.parent / ".env", override=True)


def knip(bron: Path, a: float, b: float | None, doel: Path, mono: bool = True):
    tijd = ["-ss", f"{a:.3f}"] + (["-to", f"{b:.3f}"] if b else [])
    subprocess.run(["ffmpeg", "-y", "-v", "error", *tijd, "-i", str(bron), *(["-ac", "1"] if mono else []),
                    "-af", "afade=t=in:d=0.01,areverse,afade=t=in:d=0.08,areverse", str(doel)], check=True)
    return doel


def samenvoegen(delen: list[Path], doel: Path):
    lijst = OOGST / "concat.txt"
    lijst.write_text("".join(f"file '{p}'\n" for p in delen))
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(lijst),
                    "-af", "silenceremove=stop_periods=-1:stop_duration=0.5:stop_threshold=-45dB",
                    "-t", "25", "-ac", "1", "-b:a", "192k", str(doel)], check=True)


def toonhoogte(pad: Path) -> float:
    import librosa
    y, sr = librosa.load(pad, sr=16000)
    f0, stem, _ = librosa.pyin(y, fmin=70, fmax=400, sr=sr)
    return float(np.nanmedian(f0[stem])) if np.any(stem) else 0.0


def nieuwslezer(utts: list[dict], structuur: dict, sprekers: dict) -> tuple[str, int]:
    import librosa
    import torch
    from pyannote.audio import Inference, Model
    emb = Inference(Model.from_pretrained("pyannote/wespeaker-voxceleb-resnet34-LM",
                                          token=os.environ.get("HF_API_KEY")), window="whole")

    def vec(p):
        y, _ = librosa.load(p, sr=16000)
        v = emb({"waveform": torch.from_numpy(y)[None], "sample_rate": 16000})
        return v / np.linalg.norm(v)

    labels = {int(k): v for k, v in structuur["labels"].items()}
    tmp = OOGST / "omroep"
    tmp.mkdir(exist_ok=True)
    # Ankers: eerste nieuwsuiting direct na een programma→nieuws-overgang
    ankers = []
    for o in structuur["overgangen"]:
        if o["van"] == "programma" and o["naar"] == "nieuws":
            i = next(i for i, u in enumerate(utts) if u["start"] / 1000 >= o["eind"] - 0.5)
            u = utts[i]
            ankers.append(knip(AUDIO, u["start"] / 1000, min(u["end"] / 1000, u["start"] / 1000 + 12), tmp / f"anker_{i}.mp3"))
    # Een classificatiefout kan een andere stem als 'anker' opleveren: medoid + uitschieters eruit
    vs = np.stack([vec(p) for p in ankers])
    sim = vs @ vs.T
    medoid = int(np.argmax(sim.sum(axis=1)))
    schoon = [i for i in range(len(ankers)) if sim[medoid, i] >= 0.75]
    anker_v = vs[schoon].mean(axis=0)
    anker_v /= np.linalg.norm(anker_v)
    anker_f0 = np.median([toonhoogte(ankers[i]) for i in schoon])

    # De schone ankers zijn zelf het beste materiaal; aangevuld met passende nieuwsuitingen
    kandidaten = [(float(vs[i] @ anker_v), ankers[i]) for i in schoon]
    for i, u in enumerate(utts):
        d = (u["end"] - u["start"]) / 1000
        if labels.get(i) != "nieuws" or not 5 <= d <= 15:
            continue
        p = knip(AUDIO, u["start"] / 1000, u["end"] / 1000, tmp / f"nieuws_{i}.mp3")
        sim = float(vec(p) @ anker_v)
        f0 = toonhoogte(p)
        if sim >= 0.7 and abs(f0 - anker_f0) < 40:
            kandidaten.append((sim, p))
    kandidaten.sort(reverse=True)
    delen = [isoleer(p) for _, p in kandidaten[:4]]
    samenvoegen(delen, STEMMEN / "nieuwslezer.mp3")
    ref_f0 = toonhoogte(STEMMEN / "nieuwslezer.mp3")
    naam = next((s["naam"] for s in sprekers.values() if s.get("rol") == "nieuwslezer"), "de nieuwslezer")
    print(f"nieuwslezer ({naam}): {len(ankers)} ankers (F0 {anker_f0:.0f} Hz), {len(kandidaten)} passende uitingen, "
          f"referentie F0 {ref_f0:.0f} Hz")
    if abs(ref_f0 - anker_f0) > 40:
        raise RuntimeError("nieuwslezer-referentie wijkt in toonhoogte af van het anker — niet gebruiken")
    return naam, len(delen)


def main():
    utts = json.loads(BRON.read_text())["utterances"]
    structuur = json.loads((OOGST / "structuur.json").read_text())
    sprekers = json.loads((OOGST / "sprekers.json").read_text())
    stemmen = json.loads((STEMMEN / "stemmen.json").read_text())

    naam, _ = nieuwslezer(utts, structuur, sprekers)
    stemmen["nieuwslezer"] = {"naam": naam, "rol": "nieuwslezer", "bron": "langsdelijn/stemmen/nieuwslezer.mp3"}

    spot = next((GELUID / "reclame").glob("reclame_managementboek_*.wav"))
    samenvoegen([isoleer(spot)], STEMMEN / "reclamestem.mp3")
    stemmen["reclamestem"] = {"naam": "de reclamestem", "rol": "reclame", "bron": "langsdelijn/stemmen/reclamestem.mp3"}

    ov = OOGST / "overgang"
    jingles = GELUID / "jingles"
    knip(ov / "nieuws_reclame_222.mp3", 0.1, 3.3, jingles / "nieuws_uit.wav", mono=False)
    knip(ov / "reclame_programma_3853.mp3", 0.0, 2.25, jingles / "ster_in.wav", mono=False)
    knip(ov / "reclame_programma_3853.mp3", 2.25, None, jingles / "ster_uit.wav", mono=False)
    print("jingles: nieuws_uit, ster_in, ster_uit")
    (STEMMEN / "stemmen.json").write_text(json.dumps(stemmen, indent=1, ensure_ascii=False))


if __name__ == "__main__":
    main()

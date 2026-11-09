"""
Omroep — stemmen en jingles buiten het programma: nieuwslezer, reclamestem, STER-tune, NOS-nieuwsintro.

    python -m langsdelijn.omroep

Nieuwslezer: jouw goedgekeurde nieuwslezer-knipsels + uitingen van het nieuwslezer-label in de eerste
4 minuten na elk heel uur (dan is het NOS Journaal; daarbuiten zitten er reclamestemmen onder hetzelfde label).
Reclamestem: het goedgekeurde rustige spotje. Alles door de Voice Isolator. Schrijft naar stemmen.json
met rol 'nieuwslezer' / 'reclame'; maak.py houdt die buiten het programma (geen stadion, tune stil).
"""

import json
import subprocess
from pathlib import Path

from langsdelijn.bouw import isoleer

HIER = Path(__file__).resolve().parent
OOGST = HIER / "oogst"
STEMMEN = HIER / "stemmen"
GELUID = HIER / "geluiden"
BRON = next((HIER / "bron").glob("*.transcript.json"))
AUDIO = BRON.with_name(BRON.name.replace(".transcript.json", ".mp3"))


def knip(a: float, b: float, doel: Path):
    if not doel.exists():
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", f"{a:.2f}", "-to", f"{b:.2f}", "-i", str(AUDIO),
                        "-ac", "1", "-b:a", "160k", str(doel)], check=True)
    return doel


def samenvoegen(delen: list[Path], doel: Path):
    lijst = OOGST / "concat.txt"
    lijst.write_text("".join(f"file '{p}'\n" for p in delen))
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(lijst),
                    "-af", "silenceremove=stop_periods=-1:stop_duration=0.5:stop_threshold=-45dB",
                    "-t", "25", "-ac", "1", "-b:a", "192k", str(doel)], check=True)


def main():
    utts = json.loads(BRON.read_text())["utterances"]
    sprekers = json.loads((OOGST / "sprekers.json").read_text())
    stemmen = json.loads((STEMMEN / "stemmen.json").read_text())
    tmp = OOGST / "omroep"
    tmp.mkdir(exist_ok=True)

    # Nieuwslezer
    labels = [lab for lab, s in sprekers.items() if s.get("rol") == "nieuwslezer"]
    delen = [isoleer(p) for p in sorted((GELUID / "reclame").glob("nieuwslezer_*.wav"))]
    for u in utts:
        a, b = u["start"] / 1000, u["end"] / 1000
        if u["speaker"] in labels and 5 <= b - a <= 15 and (a % 3600) < 240 and a > 60:
            delen.append(isoleer(knip(a, b, tmp / f"nieuws_{int(a)}.mp3")))
        if len(delen) >= 5:
            break
    samenvoegen(delen, STEMMEN / "nieuwslezer.mp3")
    naam = next((sprekers[lab]["naam"] for lab in labels), "de nieuwslezer")
    stemmen["nieuwslezer"] = {"naam": naam, "rol": "nieuwslezer", "bron": "langsdelijn/stemmen/nieuwslezer.mp3"}
    print(f"nieuwslezer ({naam}): {len(delen)} knipsels")

    # Reclamestem: het rustige spotje
    spot = next((GELUID / "reclame").glob("reclame_managementboek_*.wav"))
    samenvoegen([isoleer(spot)], STEMMEN / "reclamestem.mp3")
    stemmen["reclamestem"] = {"naam": "de reclamestem", "rol": "reclame", "bron": "langsdelijn/stemmen/reclamestem.mp3"}
    print("reclamestem: managementboek-spot")

    # STER-tune: het stuk vóór de Langs de Lijn-tune in jingle_3853 (tune begint daar op 5,9 s)
    k = next(x for x in json.loads((OOGST / "kandidaten.json").read_text()) if x["id"] == "jingle_3853")
    doel = GELUID / "jingles" / "ster.wav"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", f"{k['start']:.2f}", "-t", "5.8", "-i", str(AUDIO),
                    "-af", "afade=t=out:st=5.5:d=0.3", str(doel)], check=True)
    print("STER-tune:", doel.name)
    (STEMMEN / "stemmen.json").write_text(json.dumps(stemmen, indent=1, ensure_ascii=False))


if __name__ == "__main__":
    main()

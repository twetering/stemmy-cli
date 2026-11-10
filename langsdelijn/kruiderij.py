"""
Kruiderij — een paar seconden échte uitzending tussen het gekloonde materiaal.

    python -m langsdelijn.kruiderij   → langsdelijn/geluiden/echt/*.wav + echt.json

Elk fragment is een complete uiting (AssemblyAI-woordtijden), met wie het zegt en waarvoor het past.
Het script-LLM kan ze inzetten als segment met "echt": <key>.
"""

import json
import subprocess
from pathlib import Path

HIER = Path(__file__).resolve().parent
BRON = next((HIER / "bron").glob("*.transcript.json"))
AUDIO = BRON.with_name(BRON.name.replace(".transcript.json", ".mp3"))
DOEL = HIER / "geluiden" / "echt"

# key → (ongeveer starttijd in s, wie, waarvoor het past)
FRAGMENTEN = {
    "mooie_goal": (15965.0, "Hedwiges Maduro (analist, studio)", "droge waardering direct na een goal"),
    "nee": (6465.8, "Richard van der Maden (verslaggever)", "kreet bij een gemiste kans of tegenvaller"),
    "geen_tijd": (16487.9, "Hugo Borst (presentator)", "alleen om een afdwaling of flauwe grap van de ANDERE presentator droog af te kappen; nooit na een verslag over kinderen (klinkt als wegwuiven)"),
    "ja_he": (11333.5, "Henry Schut (presentator)", "instemmend, na iets moois of grappigs"),
    "ja_zeker": (466.8, "Hugo Borst (presentator)", "instemmend antwoord"),
}


def main():
    utts = json.loads(BRON.read_text())["utterances"]
    DOEL.mkdir(parents=True, exist_ok=True)
    meta = {}
    for key, (t, wie, gebruik) in FRAGMENTEN.items():
        u = min(utts, key=lambda u: abs(u["start"] / 1000 - t))
        a, b = u["words"][0]["start"] / 1000 - 0.05, u["words"][-1]["end"] / 1000 + 0.15
        doel = DOEL / f"{key}.wav"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", f"{a:.3f}", "-to", f"{b:.3f}", "-i", str(AUDIO),
                        "-ac", "1", "-af", "afade=t=in:d=0.01,areverse,afade=t=in:d=0.06,areverse", str(doel)], check=True)
        meta[key] = {"tekst": u["text"], "wie": wie, "gebruik": gebruik, "duur": round(b - a, 2)}
        print(f"{key:<12} {b - a:4.1f}s  {u['text']}")
    (DOEL / "echt.json").write_text(json.dumps(meta, indent=1, ensure_ascii=False))


if __name__ == "__main__":
    main()

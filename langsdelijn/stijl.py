"""
Stijlgids uit een echte uitzending: overdrachtsformules, vaste zinnen, ritme — voor het script-LLM.

    python -m langsdelijn.stijl langsdelijn/bron/uitzending_20261108.mp3   → langsdelijn/stijlgids.md
"""

import json
import os
import statistics as st
import sys
from collections import defaultdict
from pathlib import Path

import requests
from dotenv import load_dotenv

HIER = Path(__file__).resolve().parent
load_dotenv(HIER.parent / ".env", override=True)
PROGRAMMA = {"presentator", "verslaggever", "analist"}


def main():
    bron = Path(sys.argv[1])
    utts = json.loads(bron.with_suffix(".transcript.json").read_text())["utterances"]
    sprekers = json.loads((HIER / "oogst" / "sprekers.json").read_text())
    rol = lambda u: sprekers.get(u["speaker"], {}).get("rol")  # noqa: E731

    duur = defaultdict(list)
    for u in utts:
        if rol(u) in PROGRAMMA:
            duur[rol(u)].append((u["end"] - u["start"]) / 1000)
    ritme = ", ".join(f"{r}: mediaan {st.median(d):.1f} s per beurt" for r, d in duur.items())

    # Fragmenten rond elke wissel tussen studio en verslaggever, met duur en rol
    stukken, i = [], 0
    while i < len(utts) - 1 and len(stukken) < 120:
        a, b = utts[i], utts[i + 1]
        if {rol(a), rol(b)} == {"presentator", "verslaggever"}:
            venster = utts[max(i - 1, 0): i + 4]
            stukken.append("\n".join(
                f"[{rol(u)} {sprekers[u['speaker']]['naam']}, {(u['end'] - u['start']) / 1000:.0f}s] {u['text'][:260]}"
                for u in venster if rol(u) in PROGRAMMA))
            i += 4
        else:
            i += 1

    prompt = f"""Hieronder fragmenten uit een echte NOS Radio 1 'Langs de Lijn'-uitzending (automatisch transcript),
steeds rond een wissel tussen studio en verslaggever. Ritme: {ritme}.

Schrijf een compacte stijlgids (max 450 woorden, Nederlands, opsommingen) voor iemand die een KORTE PARODIE
van 60–90 seconden schrijft die levensecht moet klinken. Leg vast:
- overdrachtsformules studio → verslaggever en terug (letterlijke voorbeelden)
- vaste zinnen en tics (tijd, stand, minuut, stadionnaam, 'hè', 'nou', 'hoor')
- hoe een verslaggever een beurt opent en afsluit
- hoe tussenstanden en de klok genoemd worden
- hoe presentatoren onderling kort reageren (droge humor, Borst-achtige stellingen)
- wat het ritme is: korte beurten, snelle wissels — vertaal dat naar een parodie met segmenten van 1–3 zinnen
Noem geen echte clubs of spelers als vast voorbeeld; formules met <plaats>, <naam>, <stand>.

FRAGMENTEN:
{chr(10).join(s + chr(10) + '---' for s in stukken)}"""
    r = requests.post(
        "https://api.anthropic.com/v1/messages",
        headers={"x-api-key": os.environ["ANTHROPIC_API_KEY"], "anthropic-version": "2023-06-01",
                 "content-type": "application/json"},
        json={"model": "claude-sonnet-5-5", "max_tokens": 3000, "messages": [{"role": "user", "content": prompt}]},
        timeout=300,
    )
    r.raise_for_status()
    gids = next(b["text"] for b in r.json()["content"] if b["type"] == "text")
    (HIER / "stijlgids.md").write_text(f"<!-- ritme echte uitzending: {ritme} -->\n{gids}\n")
    print(gids)


if __name__ == "__main__":
    main()

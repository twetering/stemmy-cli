"""
Structuur — classificeer elke uiting van de uitzending en vind de echte overgangen.

    python -m langsdelijn.structuur      → langsdelijn/oogst/structuur.json

1. Claude labelt alle uitingen (programma | reclame | nieuws | promo | weer_verkeer) in batches, op tekst,
   spreker en tijd (nieuws op het hele uur, reclame rond het nieuws).
2. Aaneengesloten stukken met hetzelfde label vormen blokken.
3. Overgangen = de audio tussen het laatste woord van het ene blok en het eerste woord van het volgende
   (nieuws→programma, programma→reclame, reclame→programma …). Dáár zitten de echte tunes en pings.
"""

import json
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests
from dotenv import load_dotenv
from rich.console import Console

HIER = Path(__file__).resolve().parent
OOGST = HIER / "oogst"
BRON = next((HIER / "bron").glob("*.transcript.json"))
console = Console()
load_dotenv(HIER.parent / ".env", override=True)
LABELS = ("programma", "reclame", "nieuws", "promo", "weer_verkeer")


def batch(utts: list[dict], sprekers: dict, begin: int) -> dict:
    regels = "\n".join(
        f"{begin + i} [{u['start'] / 60000:6.2f}m] {sprekers.get(u['speaker'], {}).get('naam', u['speaker'])}: {u['text'][:220]}"
        for i, u in enumerate(utts))
    prompt = f"""Uitingen uit NOS Radio 1 'Langs de Lijn' (zondag 14–19 uur), met nummer, minuut, spreker en tekst.
Label elke uiting: programma (presentatie, verslag, analyse, interview), reclame (STER-reclamespot),
nieuws (NOS Journaal: nieuwslezer, nieuwsitems op het hele uur), promo (zender-/programma-aankondiging buiten het
sportprogramma), weer_verkeer. Let op: reclame staat vaak vlak voor/na het nieuws en heeft andere sprekers.
Antwoord met ALLEEN JSON: {{"<nummer>": "<label>", ...}} voor alle nummers.

{regels}"""
    r = requests.post(
        "https://api.anthropic.com/v1/messages",
        headers={"x-api-key": os.environ["ANTHROPIC_API_KEY"], "anthropic-version": "2023-06-01",
                 "content-type": "application/json"},
        json={"model": "claude-sonnet-5-5", "max_tokens": 8000, "messages": [{"role": "user", "content": prompt}]},
        timeout=300,
    )
    r.raise_for_status()
    tekst = next(b["text"] for b in r.json()["content"] if b["type"] == "text")
    return json.loads(tekst[tekst.find("{"): tekst.rfind("}") + 1])


def main():
    utts = json.loads(BRON.read_text())["utterances"]
    sprekers = json.loads((OOGST / "sprekers.json").read_text())
    stuk = 120
    with ThreadPoolExecutor(5) as pool:
        delen = list(pool.map(lambda b: batch(utts[b: b + stuk], sprekers, b), range(0, len(utts), stuk)))
    label = {}
    for d in delen:
        label.update({int(k): v for k, v in d.items()})

    blokken = []
    for i, u in enumerate(utts):
        lab = label.get(i, "programma")
        if lab not in LABELS:
            lab = "programma"
        if blokken and blokken[-1]["label"] == lab:
            blokken[-1].update(eind=u["end"] / 1000, laatste=i)
        else:
            blokken.append({"label": lab, "start": u["start"] / 1000, "eind": u["end"] / 1000, "eerste": i, "laatste": i})

    overgangen = []
    for a, b in zip(blokken, blokken[1:]):
        van = (utts[a["laatste"]].get("words") or [{"end": a["eind"] * 1000}])[-1]["end"] / 1000
        tot = (utts[b["eerste"]].get("words") or [{"start": b["start"] * 1000}])[0]["start"] / 1000
        overgangen.append({"van": a["label"], "naar": b["label"], "start": round(van, 2), "eind": round(tot, 2),
                           "duur": round(tot - van, 2), "voor": utts[a["laatste"]]["text"][-80:],
                           "na": utts[b["eerste"]]["text"][:80]})
    (OOGST / "structuur.json").write_text(json.dumps(
        {"labels": label, "blokken": blokken, "overgangen": overgangen}, indent=1, ensure_ascii=False))

    from collections import Counter
    console.print(Counter(label.values()))
    for o in overgangen:
        if o["van"] != o["naar"] and "programma" in (o["van"], o["naar"]) or o["van"] == "nieuws":
            console.print(f"  {o['start'] / 60:6.1f}m {o['van']:>9} → {o['naar']:<9} {o['duur']:5.1f}s  …{o['voor'][-40:]} | {o['na'][:40]}")


if __name__ == "__main__":
    main()

"""
Luisteraar — laat een audio-LLM (OpenAI gpt-audio) elk knipsel beluisteren en labelen.

    python -m langsdelijn.luister            # labelt alle kandidaten (gecached per knipsel)
    python -m langsdelijn.luister --ijk      # vergelijk labels met jouw keuring

Per knipsel: categorie, rol van de spreker, opwinding (0–3), achtergrond, publiek, en tijdgecodeerde
segmenten (bijv. STER-tune 0–1,5 s, Langs de Lijn-tune 1,5–6,5 s, spraak vanaf 6,5 s). Die segmenten
gebruikt bouw.py om tunes precies uit te knippen.
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import re
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests
from dotenv import load_dotenv
from rich.console import Console
from rich.table import Table

HIER = Path(__file__).resolve().parent
OOGST = HIER / "oogst"
LABELS = OOGST / "labels"
MODEL = "gpt-audio-1.5"
console = Console()
load_dotenv(HIER.parent / ".env", override=True)

VRAAG = """Dit is een knipsel van {duur:.1f} s uit NOS Radio 1 'Langs de Lijn' (zondagmiddagsport).
Transcript (automatisch, kan fouten bevatten): "{tekst}"

Luister goed en antwoord met ALLEEN dit JSON-object:
{{
 "categorie": "programma|reclame|nieuws|zenderpromo|jingle|muziek",
 "rol": "presentator|verslaggever|analist|gast|nieuwslezer|reclamestem|omroeper|geen",
 "sprekers": <aantal verschillende stemmen>,
 "opwinding": <0 kalm, 1 levendig, 2 opgewonden, 3 extatisch/goal-uitroep>,
 "achtergrond": "stil|studio|stadion|telefoon|muziek",
 "publiek": "geen|sfeer|spreekkoor|juichen|fluiten",
 "segmenten": [{{"van": <s>, "tot": <s>, "wat": "ldl-tune|ldl-tune-vocaal|ster-tune|nos-nieuwstune|radio1-jingle|muziek|spraak|publiek"}}],
 "omschrijving": "<één zin>"
}}
Wees precies met de tijden (op 0,1 s) en met de grens tussen muziek en spraak."""


def label(k: dict) -> dict:
    doel = LABELS / f"{k['id']}.json"
    if doel.exists():
        return json.loads(doel.read_text())
    pad = OOGST / "knip" / k["bestand"]
    b64 = base64.b64encode(pad.read_bytes()).decode()
    vraag = VRAAG.format(duur=k["eind"] - k["start"], tekst=(k.get("tekst") or "")[:600])
    for _ in range(3):
        r = requests.post(
            "https://api.openai.com/v1/chat/completions",
            headers={"Authorization": "Bearer " + os.environ["OPENAI_API_KEY"]},
            json={"model": MODEL, "modalities": ["text"], "temperature": 0,
                  "messages": [{"role": "user", "content": [
                      {"type": "text", "text": vraag},
                      {"type": "input_audio", "input_audio": {"data": b64, "format": "mp3"}}]}]},
            timeout=180,
        )
        if r.ok:
            tekst = r.json()["choices"][0]["message"]["content"]
            m = re.search(r"\{.*\}", tekst, re.S)
            if m:
                try:
                    data = json.loads(m.group(0))
                    break
                except json.JSONDecodeError:
                    pass
    else:
        data = {"fout": r.text[:200] if not r.ok else "geen JSON"}
    LABELS.mkdir(parents=True, exist_ok=True)
    doel.write_text(json.dumps(data, indent=1, ensure_ascii=False))
    return data


def labelen():
    kand = json.loads((OOGST / "kandidaten.json").read_text())
    with ThreadPoolExecutor(6) as pool:
        for i, (k, l) in enumerate(zip(kand, pool.map(label, kand)), 1):
            k["luister"] = l
            # Reclame/nieuws/promo is geen programmastem: eigen categorie (later bruikbaar in de mix)
            if k["soort"] == "stem" and l.get("categorie") in ("reclame", "nieuws", "zenderpromo"):
                k["soort"] = "reclame"
            if i % 20 == 0:
                console.print(f"  {i}/{len(kand)}")
    (OOGST / "kandidaten.json").write_text(json.dumps(kand, indent=1, ensure_ascii=False))
    fouten = sum("fout" in k["luister"] for k in kand)
    console.print(f"[green]✓[/] {len(kand)} gelabeld, {fouten} fout")
    console.print(Counter(k["luister"].get("categorie") for k in kand))


def ijk():
    """Vergelijk de luisteraar met de menselijke keuring."""
    kand = {k["id"]: k for k in json.loads((OOGST / "kandidaten.json").read_text())}
    oordeel = json.loads((OOGST / "keuring.json").read_text())
    t = Table(title="Luisteraar vs. jouw keuring")
    for kol in ("vraag", "overeenkomst", "details"):
        t.add_column(kol)

    def rij(naam, paren):
        if not paren:
            return
        goed = sum(a == b for a, b in paren)
        t.add_row(naam, f"{goed}/{len(paren)}", ", ".join(f"{a}≠{b}" for a, b in paren if a != b)[:90])

    # Reclame/nieuws: jij gaf ze die naam, luisteraar categoriseert
    paren = []
    for i, o in oordeel.items():
        k = kand.get(i)
        if not k or k["soort"] != "stem" or "luister" not in k:
            continue
        mens = "reclame/nieuws" if (o.get("naam") or "").lower().startswith(("reclame", "nieuws")) else "programma"
        ai = "reclame/nieuws" if k["luister"].get("categorie") in ("reclame", "nieuws", "zenderpromo") else "programma"
        paren.append((ai, mens))
    rij("reclame/nieuws herkennen", paren)

    # Opwinding: jouw tag 'opgewonden' vs 'rustig'
    paren = []
    for i, o in oordeel.items():
        k = kand.get(i)
        tags = o.get("tags") or []
        if k and "luister" in k and ("opgewonden" in tags or "rustig" in tags):
            ai = "opgewonden" if (k["luister"].get("opwinding") or 0) >= 2 else "rustig"
            paren.append((ai, "opgewonden" if "opgewonden" in tags else "rustig"))
    rij("opgewonden vs rustig", paren)

    # Publiek bij stadion
    paren = []
    for i, o in oordeel.items():
        k = kand.get(i)
        tags = set(o.get("tags") or [])
        if k and k["soort"] == "stadion" and "luister" in k and tags:
            ai = k["luister"].get("publiek")
            mens = "spreekkoor" if "spreekkoor" in tags else "fluiten" if "fluitconcert" in tags else "sfeer"
            paren.append((ai, mens))
    rij("publiek (stadion)", paren)

    # Jingle met Langs de Lijn-tune
    paren = []
    for i, o in oordeel.items():
        k = kand.get(i)
        if k and k["soort"] == "jingle" and "luister" in k and o.get("status"):
            ai = any("ldl" in (s.get("wat") or "") for s in k["luister"].get("segmenten") or [])
            mens = any(t.startswith("tune") for t in o.get("tags") or [])
            paren.append(("ldl-tune" if ai else "geen", "ldl-tune" if mens else "geen"))
    rij("Langs de Lijn-tune herkennen", paren)
    console.print(t)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--ijk", action="store_true")
    a = p.parse_args()
    ijk() if a.ijk else labelen()

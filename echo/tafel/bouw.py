#!/usr/bin/env python3
"""
DE TAFEL — het pakket voor de podcast-VR: zinnen uit POM en AI Report, gescoord, geknipt en geordend.

    PYTHONPATH=src:. python -m echo.tafel.bouw            → echo/tafel/data/{pakket.json, clips/*.mp3}

Stappen (elk wordt bewaard, dus opnieuw draaien gaat snel):
1. zinnen   uit de woordindex (supercut.corpus): af, 2,5–10 s, met spreker en tijdstip
2. scoren   met de Decisions API (gpt-6-luna): los te begrijpen, citeerbaar, toon, voorspelling, dateerbaar
3. kiezen   tafelset (beste losse zinnen), wanneer-set (dateerbaar, verspreid over de jaren), puzzels
            (vijf opeenvolgende zinnen die samen een verhaal zijn)
4. knippen  alleen het stukje mp3 dat nodig is (range-requests), -20 dB, mono 64 kbit
5. ruimte   OpenAI-embeddings → buren (voor het onmogelijke gesprek)
"""
from __future__ import annotations

import json
import random
import subprocess
import sys
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

HIER = Path(__file__).resolve().parent
DATA = HIER / "data"
CLIPS = DATA / "clips"
FORMATS = {"POM": "POM - Een podcast over media", "AI Report": "AI Report"}

LV = lambda *xs: [dict(label=a, description=b) for a, b in xs]
P = lambda name, q: dict(type="predicate", name=name, instructions=q)
VRAGEN = [
    P("zelfstandig", "Is de DOELZIN af en begrijpelijk als je hem helemaal los hoort, zonder de context?"),
    dict(type="score", name="citeerbaar", instructions="Hoe goed werkt de DOELZIN als losse quote die je iemand laat horen?",
         levels=LV(("waardeloos", "vulsel of afgebroken"), ("zwak", "begrijpelijk maar oninteressant"),
                   ("aardig", "heeft iets"), ("goed", "sterk, je onthoudt hem"), ("top", "zou je meteen delen"))),
    P("grappig", "Is de DOELZIN grappig, speels of absurd?"),
    P("fel", "Is de DOELZIN fel, boos, verontwaardigd of uitdagend?"),
    P("kwetsbaar", "Laat de spreker in de DOELZIN iets kwetsbaars zien: twijfel, angst, schaamte, verdriet of een bekentenis?"),
    P("verwonderd", "Klinkt er in de DOELZIN verwondering of verbazing door, of een grote vraag over de wereld?"),
    P("ironisch", "Is de DOELZIN ironisch, sarcastisch of droog?"),
    P("voorspelling", "Doet de spreker in de DOELZIN een voorspelling of verwachting over de toekomst?"),
    P("dateerbaar", "Verraadt de DOELZIN wanneer hij gezegd is: een gebeurtenis, product, app, bedrijf, persoon, "
                    "trend of jaartal waaraan een luisteraar de tijd kan herkennen?"),
]
POLEN = ["grappig", "fel", "kwetsbaar", "verwonderd", "ironisch", "voorspelling"]
LEAD = ("Je beoordeelt één DOELZIN uit een Nederlandse podcast over media, technologie en AI (automatisch "
        "getranscribeerd, kleine fouten mogelijk). De context staat er alleen ter info.")
VERHAAL = [P("verhaal", "Vormen deze vijf zinnen samen één afgerond, begrijpelijk kort verhaal of betoog met een "
                        "duidelijk begin en eind, waarvan je de volgorde van de zinnen logisch kunt terugvinden?"),
           P("grappig", "Is het stuk grappig of verrassend?")]


def zinnen() -> list[dict]:
    """Alle afgeronde zinnen uit POM en AI Report, met hun buren (voor context en puzzels)."""
    sys.path.insert(0, str(HIER.parents[1] / "src"))
    sys.path.insert(0, str(HIER.parents[1]))
    from supercut.corpus import Corpus
    import sqlite3
    from supercut.corpus import DB_PATH
    titels = dict(sqlite3.connect(DB_PATH).execute("SELECT id, title FROM items").fetchall())
    c = Corpus.load() if "--snel" in sys.argv else Corpus.build()     # de index loopt achter op de DB
    r, uit, cur, prev = c.rec, [], [], None
    for k in range(len(r)):
        if r[k]["item"] != prev:
            cur, prev = [], r[k]["item"]
        cur.append(k)
        if not c.texts[k].rstrip().endswith((".", "?", "!")):
            continue
        i0, zin = cur[0], cur
        cur = []
        iid = c.item_list[r[i0]["item"]]
        url, fmt, pub = c.items[iid]
        bron = next((k2 for k2, v in FORMATS.items() if fmt.startswith(v)), None)
        if not bron or not url:
            continue
        tekst = " ".join(c.texts[j] for j in zin)
        uit.append(dict(item=iid, bron=bron, titel=titels.get(iid, ""), datum=pub[:10], url=url,
                        start=r[i0]["start"] / 1000, eind=r[zin[-1]]["end"] / 1000, tekst=tekst,
                        spk=str(r[i0]["spk"]), conf=float(np.mean([r[j]["conf"] for j in zin])),
                        gb=r[i0]["gb"] / 1000, ga=r[zin[-1]]["ga"] / 1000))
    for n, z in enumerate(uit):
        z["n"] = n
    return uit


def goed(z: dict) -> bool:
    d = z["eind"] - z["start"]
    return 2.5 <= d <= 10 and len(z["tekst"].split()) >= 6 and z["tekst"][:1].isupper() and z["conf"] > .8


def context(alle: list[dict], z: dict) -> str:
    voor = [x["tekst"] for x in alle[max(0, z["n"] - 2):z["n"]] if x["item"] == z["item"]]
    na = [x["tekst"] for x in alle[z["n"] + 1:z["n"] + 3] if x["item"] == z["item"]]
    return f"{LEAD}\n\nCONTEXT ERVOOR: {' '.join(voor) or '-'}\n\nDOELZIN: {z['tekst']}\n\nCONTEXT ERNA: {' '.join(na) or '-'}"


def scoren(alle: list[dict], n: int = 2600) -> list[dict]:
    from supercut.decide import decide_many
    pad = DATA / "scores.json"
    oud = json.loads(pad.read_text()) if pad.exists() else {}
    emmers = defaultdict(list)
    for z in alle:
        if goed(z):
            emmers[(z["bron"], z["datum"][:4])].append(z)
    rng, kies = random.Random(3), []
    per = n // max(1, len(emmers))
    for k in sorted(emmers):
        rng.shuffle(emmers[k])
        kies += emmers[k][:per]
    todo = [z for z in kies if str(z["n"]) not in oud]
    t0 = time.time()
    res = decide_many([context(alle, z) for z in todo], workers=16, questions=VRAGEN)
    for z, s in zip(todo, res):
        if "_error" not in s:
            oud[str(z["n"])] = {k: v for k, v in s.items() if not k.startswith("_")}
    pad.write_text(json.dumps(oud))
    print(f"scoren: {len(todo)} nieuw in {time.time() - t0:.0f}s, {len(oud)} totaal")
    for z in kies:
        z["s"] = oud.get(str(z["n"]))
    return [z for z in kies if z.get("s")]


def puzzels(alle: list[dict], gescoord: list[dict], n: int = 14) -> list[list[dict]]:
    """Vijf opeenvolgende zinnen (zelfde aflevering, hooguit 2 s stilte ertussen) die samen een verhaal zijn."""
    from supercut.decide import decide_many
    pad = DATA / "puzzels_scores.json"
    oud = json.loads(pad.read_text()) if pad.exists() else {}
    start = sorted({z["n"] for z in gescoord if z["s"]["citeerbaar"] >= .5 and z["s"]["zelfstandig"] > .5})
    kand = []
    for s in start:
        reeks = alle[s:s + 5]
        if len(reeks) < 5 or len({x["item"] for x in reeks}) > 1:
            continue
        if not all(2 <= x["eind"] - x["start"] <= 11 for x in reeks):
            continue
        if any(reeks[i + 1]["start"] - reeks[i]["eind"] > 2 for i in range(4)):
            continue
        kand.append(reeks)
    todo = [k for k in kand if str(k[0]["n"]) not in oud]
    res = decide_many([f"{LEAD}\n\nVIJF ZINNEN:\n" + "\n".join(f"{i + 1}. {x['tekst']}" for i, x in enumerate(k))
                       for k in todo], workers=16, questions=VERHAAL)
    for k, s in zip(todo, res):
        if "_error" not in s:
            oud[str(k[0]["n"])] = {a: b for a, b in s.items() if not a.startswith("_")}
    pad.write_text(json.dumps(oud))
    kand = [k for k in kand if str(k[0]["n"]) in oud]
    kand.sort(key=lambda k: -(oud[str(k[0]["n"])]["verhaal"] + .3 * oud[str(k[0]["n"])]["grappig"]))
    gekozen, items = [], set()
    for k in kand:
        if k[0]["item"] in items or any(k[0]["n"] - 6 < g[0]["n"] < k[0]["n"] + 6 for g in gekozen):
            continue
        gekozen.append(k); items.add(k[0]["item"])
        if len(gekozen) >= n:
            break
    print(f"puzzels: {len(kand)} kandidaten, {len(gekozen)} gekozen")
    return gekozen


def knip(z: dict) -> float | None:
    """Knip één zin uit de aflevering (alleen het nodige stukje mp3) → clips/<id>.mp3"""
    from supercut.audio import cut, level, SR
    from supercut.corpus import Hit
    uit = CLIPS / f"{z['id']}.mp3"
    if uit.exists():                    # al geknipt: de duur uit het bestand
        r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(uit)],
                           capture_output=True, text=True)
        return round(float(r.stdout.strip() or 0), 2) or None
    h = Hit(item_id=z["item"], audio_url=z["url"], start=z["start"], end=z["eind"], text=z["tekst"], speaker=z["spk"],
            conf=z["conf"], gap_before=z["gb"], gap_after=z["ga"], fmt=z["bron"], published=z["datum"], ctx="")
    try:
        x = level(cut(h, pad_before=.05, pad_after=.12), -20)
    except Exception as e:
        print(f"  ⚠ knip {z['id']}: {str(e)[:80]}")
        return None
    pcm = (np.clip(x, -1, 1) * 32767).astype("<i2").tobytes()
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "1", "-i", "pipe:0",
                    "-ar", "24000", "-b:a", "64k", str(uit)], input=pcm, check=True)
    return round(len(x) / SR, 2)


def embed(teksten: list[str]) -> np.ndarray:
    import os
    import requests
    from dotenv import load_dotenv
    load_dotenv(HIER.parents[1] / ".env", override=True)
    out = []
    for i in range(0, len(teksten), 256):
        r = requests.post("https://api.openai.com/v1/embeddings", timeout=60,
                          headers={"Authorization": "Bearer " + os.environ["OPENAI_API_KEY"]},
                          json=dict(model="text-embedding-3-small", input=teksten[i:i + 256]))
        r.raise_for_status()
        out += [d["embedding"] for d in r.json()["data"]]
    v = np.array(out, dtype=np.float32)
    return v / np.linalg.norm(v, axis=1, keepdims=True)


def main():
    DATA.mkdir(exist_ok=True); CLIPS.mkdir(exist_ok=True)
    t0 = time.time()
    alle = zinnen()
    print(f"zinnen: {len(alle)} ({time.time() - t0:.0f}s)")
    g = scoren(alle)
    los = [z for z in g if z["s"]["zelfstandig"] > .6]
    # tafel: de beste losse zinnen, maar elke aflevering hooguit drie keer
    tafel, per_item = [], defaultdict(int)
    for z in sorted(los, key=lambda z: -(z["s"]["citeerbaar"] + .25 * max(z["s"][p] for p in POLEN))):
        if per_item[z["item"]] < 3:
            tafel.append(z); per_item[z["item"]] += 1
        if len(tafel) >= 340:
            break
    # wanneer: dateerbaar, per jaar evenveel
    per_jaar = defaultdict(list)
    for z in sorted(los, key=lambda z: -(z["s"]["dateerbaar"] + .3 * z["s"]["citeerbaar"])):
        if z["s"]["dateerbaar"] > .5:
            per_jaar[z["datum"][:4]].append(z)
    wanneer = [z for j in sorted(per_jaar) for z in per_jaar[j][:36]]
    pz = puzzels(alle, g)
    gekozen = {z["n"]: z for z in tafel + wanneer + [x for k in pz for x in k]}
    for z in gekozen.values():
        z["id"] = f"t{z['n']}"
    print(f"knippen: {len(gekozen)} zinnen")
    with ThreadPoolExecutor(6) as ex:
        for z, d in zip(gekozen.values(), ex.map(knip, gekozen.values())):
            z["duur"] = d
    ok = {n: z for n, z in gekozen.items() if z.get("duur") and (CLIPS / f"{z['id']}.mp3").exists()}
    # buren in betekenis (voor het onmogelijke gesprek)
    ids = [z["id"] for z in ok.values()]
    E = embed([z["tekst"] for z in ok.values()])
    S = E @ E.T
    np.fill_diagonal(S, -1)
    buren = {ids[i]: [ids[j] for j in np.argsort(-S[i])[:12]] for i in range(len(ids))}
    zinnen_uit = {z["id"]: dict(tekst=z["tekst"], bron=z["bron"], titel=z["titel"], datum=z["datum"], spk=z["spk"],
                                item=z["item"][:8], duur=z["duur"],
                                s=[round(float(z.get("s", {}).get(p) or 0), 3) for p in POLEN],
                                c=round(float(z.get("s", {}).get("citeerbaar") or 0), 2),
                                d=round(float(z.get("s", {}).get("dateerbaar") or 0), 2))
                  for z in ok.values()}
    pakket = dict(versie=int(time.time()), polen=POLEN, zinnen=zinnen_uit, buren=buren,
                  tafel=[z["id"] for z in tafel if z["n"] in ok],
                  wanneer=[z["id"] for z in wanneer if z["n"] in ok],
                  puzzels=[[x["id"] for x in k] for k in pz if all(x["n"] in ok for x in k)])
    (DATA / "pakket.json").write_text(json.dumps(pakket, ensure_ascii=False))
    mb = sum(f.stat().st_size for f in CLIPS.glob("*.mp3")) / 1e6
    print(f"klaar: {len(ok)} clips ({mb:.0f} MB), tafel {len(pakket['tafel'])}, wanneer {len(pakket['wanneer'])}, "
          f"puzzels {len(pakket['puzzels'])} · {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""
De gevoelslaag van de Echokamer VR: hoe iets gezegd wordt, niet waarover.

    # 1. op de server: gericht oogsten (gehoord.de) met zoekwoorden die gevoel oproepen
    python -m echo.kamer.vr_gevoel oogst                 → zoekcache + clips, daarna vr_basis.json

    # 2. op de Mac (OPENAI_API_KEY in .env): elke uitspraak scoren op zeven polen
    python -m echo.kamer.vr_gevoel scoor basis.json gevoel.json

Volledig is het niet en dat hoeft niet: gehoord.de doorzoekt de transcripten, wij scoren alleen
wat we al geknipt hebben (de Decisions API, gpt-6-luna, een paar cent voor alles). In de VR
staan de polen als een kring om je heen en zakt elke uitspraak naar de polen die eraan trekken.
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

# Zoekwoorden per pool: wat Kamerleden zeggen als ze boos, grof, grappig of geraakt zijn.
OOGST = {
    "kwaad": ["schandalig", "belachelijk", "ongehoord", "onacceptabel", "het is een schande", "hoe durft u",
              "ik word hier boos van", "dit is echt ongelooflijk"],
    "grof": ["u liegt", "leugenaar", "kletskoek", "flauwekul", "hypocriet", "walgelijk", "nepparlement", "tuig"],
    "spot": ["wat een verrassing", "goed geprobeerd", "nou nou", "dat is lachwekkend", "u gelooft het zelf niet"],
    "grappig": ["grapje", "ik moet lachen", "geintje", "met een knipoog", "hilarisch", "u kent mij"],
    "geraakt": ["ik schaam me", "het spijt me", "mijn excuses", "verdriet", "ik ben geraakt", "slachtoffers",
                "mijn moeder", "ik was bang"],
    "plechtig": ["een minuut stilte", "in memoriam", "van harte gefeliciteerd", "wij gedenken", "afscheid"],
    "ontwijkend": ["daar ga ik niet over", "daar kan ik niet op vooruitlopen", "dat kan ik niet toezeggen",
                   "ik kom daar schriftelijk op terug", "geen actieve herinnering", "dat laat ik aan de kamer"],
}

LV = lambda *xs: [dict(label=a, description=b) for a, b in xs]
P = lambda name, q: dict(type="predicate", name=name, instructions=q)
POLEN = ["kwaad", "grof", "spot", "grappig", "geraakt", "plechtig", "ontwijkend"]
VRAGEN = [
    P("kwaad", "Is de spreker boos, fel of verontwaardigd in de UITSPRAAK?"),
    P("grof", "Is de UITSPRAAK grof, beledigend, onparlementair of een persoonlijke aanval op iemand?"),
    P("spot", "Is de UITSPRAAK spottend, sarcastisch, cynisch of ironisch bedoeld?"),
    P("grappig", "Is de UITSPRAAK grappig of geestig, iets waar de zaal om zou lachen?"),
    P("geraakt", "Is de spreker in de UITSPRAAK geraakt of persoonlijk: verdriet, schaamte, angst, ontroering, "
                 "excuses, slachtoffers, eigen familie?"),
    P("plechtig", "Is de UITSPRAAK plechtig of ceremonieel: herdenken, feliciteren, afscheid, eerbetoon, "
                  "een plechtige opening?"),
    P("ontwijkend", "Ontwijkt de spreker in de UITSPRAAK een vraag, houdt hij een slag om de arm of verwijst hij "
                    "door (brief, later, niet over gaan)?"),
    dict(type="score", name="stellig", instructions="Hoe stellig is de spreker in de UITSPRAAK?",
         levels=LV(("twijfelend", "aarzelend, voorzichtig"), ("neutraal", "gewone mededeling"),
                   ("stellig", "duidelijke overtuiging"), ("absoluut", "groot, onvoorwaardelijk"))),
]
LEAD = ("Een uitspraak uit een debat in de Tweede Kamer (automatisch getranscribeerd, dus met fouten). "
        "Beoordeel alleen de UITSPRAAK: het stukje rond de woorden die tussen » « staan.")


def uitspraak(item: dict, ervoor: int = 170, erna: int = 170) -> str:
    t = " ".join((item.get("tekst") or "").split())
    i = t.lower().find(item["woord"].lower())
    if i < 0:
        return t[:340]
    j = i + len(item["woord"])
    return f"…{t[max(0, i - ervoor):i]}»{t[i:j]}«{t[j:j + erna]}…"


def oogst(pauze: float = 6.0):
    """Op de server: zoeken en knippen via dezelfde weg als de site, rustig na elkaar."""
    from dotenv import load_dotenv
    from . import gehoord
    from . import server as s
    load_dotenv(s.ROOT / ".env", override=True)        # zoals server.main(): de sleutels voor het knippen
    from . import vr_pakket as vp
    woorden = [w for ws in OOGST.values() for w in ws]
    for n, w in enumerate(woorden, 1):
        nieuw = gehoord.in_cache(w, s.ZOEK_LIMIT) is None
        try:
            r = s.roep_woord(w, n=8)
        except Exception as e:
            print(f"  ⚠ {w}: {e}", flush=True)
            continue
        print(f"[{n}/{len(woorden)}] {w}: {r['totaal']} keer, {len(r['stemmen'])} stemmen", flush=True)
        if nieuw:
            time.sleep(pauze)
    print("wachten op het knippen…", flush=True)
    for f in list(s._jobs.values()):
        try:
            f.result(timeout=120)
        except Exception:
            pass
    vp.basis()


def scoor(basis_pad: str, uit_pad: str, workers: int = 16):
    """Op de Mac: elke uitspraak een kans per pool (0..1) en een stelligheid."""
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from supercut.decide import decide_many
    basis = json.loads(Path(basis_pad).read_text())
    uit = Path(uit_pad)
    oud = json.loads(uit.read_text()) if uit.exists() else {}
    todo = [b for b in basis if b["id"] not in oud]
    t0 = time.time()
    res = decide_many([f"{LEAD}\n\nSPREKER: {b.get('spreker') or 'onbekend'}\n\nUITSPRAAK: {uitspraak(b)}" for b in todo],
                      workers=workers, questions=VRAGEN)
    tok = 0
    for b, r in zip(todo, res):
        if "_error" in r:
            continue
        oud[b["id"]] = [round(float(r.get(p) or 0), 3) for p in POLEN] + [round(float(r.get("stellig") or 0), 3)]
        tok += r.get("_tokens", 0)
    uit.write_text(json.dumps(oud, ensure_ascii=False))
    print(f"{len(todo)} gescoord in {time.time() - t0:.0f}s · {len(oud)} in totaal · ${tok / 1e6 * .10:.2f}")


if __name__ == "__main__":
    {"oogst": lambda a: oogst(), "scoor": lambda a: scoor(*a)}[sys.argv[1]](sys.argv[2:])

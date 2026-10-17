"""Zinnen beoordelen als songmateriaal (Decisions API): regel, hook, zelfstandig, onderwerp."""
from __future__ import annotations

import json
from dataclasses import asdict

from ..corpus import ROOT
from ..decide import decide_many

LV = lambda *xs: [dict(label=a, description=b) for a, b in xs]
VRAGEN = [
    dict(type="score", name="songregel",
         instructions="Hoe goed werkt de zin als regel in een songtekst of rap: kort, ritmisch, beeldend of pakkend, en af?",
         levels=LV(("nee", "vulsel, afgebroken, saai"), ("matig", "begrijpelijk maar vlak"),
                   ("goed", "zou je in een nummer kunnen zetten"), ("top", "een regel die blijft hangen"))),
    dict(type="predicate", name="hook",
         instructions="Zou de zin een pakkende refreinzin kunnen zijn die je vijf keer herhaalt (kort, iconisch, meezingbaar)?"),
    dict(type="predicate", name="zelfstandig",
         instructions="Is de zin af en begrijpelijk zonder context (geen losse 'dat', 'die', 'hij' zonder betekenis)?"),
    dict(type="predicate", name="grappig", instructions="Is de zin grappig, absurd of verrassend?"),
    dict(type="predicate", name="kwetsbaar", instructions="Is de zin persoonlijk, eerlijk of kwetsbaar?"),
    dict(type="predicate", name="stellig", instructions="Is de zin een stellige uitspraak, mening of oneliner?"),
]
LEAD = "Een losse zin uit een Nederlandse podcast (automatisch getranscribeerd). Hij wordt als echte audio in een muzikale mix gebruikt.\n\nZIN: "


def score(zs, cache_naam: str) -> list[dict]:
    p = ROOT / "output" / "clip" / f"{cache_naam}_scores.json"
    if p.exists():
        return json.load(open(p))
    res = decide_many([LEAD + z.text for z in zs], workers=16, questions=VRAGEN)
    out = []
    for z, r in zip(zs, res):
        if "_error" not in r:
            out.append({**asdict(z), **{k: v for k, v in r.items() if not k.startswith("_")}})
    p.parent.mkdir(parents=True, exist_ok=True)
    json.dump(out, open(p, "w"), ensure_ascii=False)
    return out

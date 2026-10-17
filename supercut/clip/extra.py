"""
Extra stemmen uit een andere show (zonder betrouwbare woordtiming, bv. AI Report via
podcast-mcp): zinnen uit fragmenttekst, tijd geschat naar tekstpositie, op thema
voorgefilterd en gescoord. Exact knippen gebeurt later met STT (ruim venster).
"""
from __future__ import annotations

import json
import re
import sqlite3

from ..corpus import DB_PATH, ROOT
from ..decide import decide_many
from .score import LEAD, VRAGEN

THEMA = dict(type="predicate", name="thema",
             instructions="Gaat de zin over een toekomst die nu al aanbreekt: technologie of AI die alles verandert, "
                          "en de verbazing, euforie, ironie of angst daarover?")


def zinnen(show: str, sprekers: tuple[str, ...], woorden: re.Pattern) -> list[dict]:
    con = sqlite3.connect(DB_PATH)
    out = []
    for text, st, en, url, spk in con.execute(
            "SELECT f.text, f.start_time_seconds, f.end_time_seconds, i.audio_url, json_extract(f.words,'$[0].speaker') "
            "FROM fragments f JOIN items i ON i.id=f.item_id JOIN formats fo ON fo.id=i.format_id WHERE fo.title=?", [show]):
        if not spk or not spk.startswith(sprekers) or not text:
            continue
        st, en = float(st), float(en)
        for m in re.finditer(r"[A-Z][^.?!]{10,140}[.?!]", text):
            z = m.group(0)
            n = len(z.split())
            if not (4 <= n <= 15 and woorden.search(z)):
                continue
            a = st + (en - st) * m.start() / len(text)
            b = st + (en - st) * m.end() / len(text)
            out.append(dict(text=z, url=url, start=a, end=b, spk=spk.split()[0], fmt=show))
    return out


def score(zs: list[dict], naam: str) -> list[dict]:
    p = ROOT / "output" / "clip" / f"{naam}_scores.json"
    if p.exists():
        return json.load(open(p))
    res = decide_many([LEAD + z["text"] for z in zs], workers=16, questions=VRAGEN + [THEMA])
    out = [{**z, **{k: v for k, v in r.items() if not k.startswith("_")}} for z, r in zip(zs, res) if "_error" not in r]
    json.dump(out, open(p, "w"), ensure_ascii=False)
    return out

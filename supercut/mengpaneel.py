"""
Mengpaneel: de QA-embedding (supercut.qaemb) als speelbaar instrument.

Elke fader is één vraag aan de Decisions API (grappig, kwetsbaar, over geld, ...).
Wat je mengt is geen geluid maar een *betekenis*; het paneel speelt het fragment
uit het archief dat het dichtst bij die mix ligt.

    PYTHONPATH=src:. python -m supercut.mengpaneel      → output/qaemb/mengpaneel/
"""
from __future__ import annotations

import json
import sqlite3

import numpy as np

from .corpus import DB_PATH, ROOT

SRC = ROOT / "output" / "qaemb" / "qaemb.json"
OUT = ROOT / "output" / "qaemb" / "mengpaneel"
HTML = ROOT / "supercut" / "mengpaneel.html"


def main():
    d = json.load(open(SRC))
    frs = d["fragmenten"]
    con = sqlite3.connect(DB_PATH)
    ids = [f["id"] for f in frs]
    meta = {r[0]: r[1:] for r in con.execute(
        "SELECT f.id, f.start_time_seconds, f.end_time_seconds, i.audio_url, i.title FROM fragments f "
        f"JOIN items i ON i.id = f.item_id WHERE f.id IN ({','.join('?' * len(ids))})", ids)}

    Q = np.array([f["q"] for f in frs], np.float32)
    # kaart: PCA van de vraagruimte (2D), voor oriëntatie in het paneel
    Z = Q - Q.mean(0)
    _, _, vt = np.linalg.svd(Z, full_matrices=False)
    xy = Z @ vt[:2].T
    xy = (xy - xy.min(0)) / (xy.max(0) - xy.min(0))
    # PC-assen benoemen met hun sterkste ladingen
    pcs = [dict(neg=[d["namen"][i] for i in np.argsort(v)[:3]], pos=[d["namen"][i] for i in np.argsort(v)[::-1][:3]]) for v in vt[:2]]

    rows = []
    for f, p in zip(frs, xy):
        if f["id"] not in meta:
            continue
        st, en, url, titel = meta[f["id"]]
        st, en = float(st), float(en)
        rows.append(dict(t=f["text"], f=f["fmt"], j=f["jaar"], a=titel[:80], u=url, s=round(st, 2),
                         e=round(min(en, st + 16), 2), q=[round(x, 3) for x in f["q"]], p=[round(float(x), 4) for x in p]))
    OUT.mkdir(parents=True, exist_ok=True)
    data = dict(namen=d["namen"], groep=d["groep"], pcs=pcs, fr=rows)
    (OUT / "index.html").write_text(HTML.read_text().replace("/*DATA*/null", json.dumps(data, ensure_ascii=False)))
    print(f"{len(rows)} fragmenten → {OUT / 'index.html'}")


if __name__ == "__main__":
    main()

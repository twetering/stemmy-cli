#!/usr/bin/env python3
"""
Het VR-pakket van de Echokamer: alle geknipte stemmen met hun context, en een ruimte van uitspraken.

    # 1. op de server: welke clips zijn er, met tekst en spreker (uit de zoekcache)
    python -m echo.kamer.vr_pakket basis            → data/vr_basis.json

    # 2. op de Mac (Gemini-sleutel in .env): elke uitspraak een plek in 3D, gegroepeerd per thema
    python -m echo.kamer.vr_pakket ruimte basis.json ruimte.json

De ruimte: Gemini-embedding van de context (±400 tekens rond het woord), UMAP naar 3D,
KMeans-clusters, en Gemini geeft elk cluster een naam van een paar woorden. De server voegt
basis en ruimte samen in /kamer/vr/pakket.json.
"""
from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path

from . import gehoord, knip

DATA = knip.DATA
BASIS = DATA / "vr_basis.json"
RUIMTE = DATA / "vr_ruimte.json"
_VRAAG = re.compile(r'treffer\(s\) voor (?:de woordgroep )?"([^"]+)"')


def basis() -> list[dict]:
    from .server import treffers       # zelfde lezer als de server
    uit, gezien = [], set()
    for f in sorted(gehoord.ZOEKCACHE.glob("*.json")):
        r = json.loads(f.read_text())
        m = _VRAAG.search(gehoord.tekst(r))
        if not m:
            continue
        woord = m[1]
        for t in treffers(r):
            k = knip.sleutel(t["fragment"], woord)
            meta = knip.CLIPS / f"{k}.json"
            if k in gezien or not (knip.CLIPS / f"{k}.mp3").exists() or not meta.exists():
                continue
            mt = json.loads(meta.read_text())
            if not mt.get("ok"):
                continue
            gezien.add(k)
            uit.append(dict(id=k, woord=woord, spreker=t.get("spreker"), titel=t.get("titel"), moment=t["moment"],
                            link=t.get("link"), tekst=(t.get("tekst") or "")[:500], duur=mt.get("duur")))
    BASIS.write_text(json.dumps(uit, ensure_ascii=False))
    print(f"{len(uit)} stemmen → {BASIS}")
    return uit


# ── ruimte (draait op de Mac) ─────────────────────────────────────────────

GEMINI = "https://generativelanguage.googleapis.com/v1beta/models"


def _embed(teksten: list[str]) -> list[list[float]]:
    import requests
    key, uit = os.environ["GOOGLE_API_KEY"], []
    for i in range(0, len(teksten), 100):
        deel = teksten[i:i + 100]
        r = requests.post(f"{GEMINI}/gemini-embedding-001:batchEmbedContents", params={"key": key}, timeout=120, json={
            "requests": [{"model": "models/gemini-embedding-001", "content": {"parts": [{"text": t}]},
                          "taskType": "CLUSTERING", "outputDimensionality": 768} for t in deel]})
        r.raise_for_status()
        uit += [e["values"] for e in r.json()["embeddings"]]
        print(f"  embeddings {len(uit)}/{len(teksten)}", flush=True)
    return uit


def _namen(groepen: dict[int, list[str]]) -> dict[int, str]:
    import requests
    blokken = "\n\n".join(f"CLUSTER {c}:\n" + "\n".join(f"- {t[:220]}" for t in vb[:12]) for c, vb in groepen.items())
    prompt = ("Hieronder clusters van uitspraken uit de Tweede Kamer. Geef elk cluster een korte, treffende naam van "
              "1 tot 3 woorden in het Nederlands, het onderwerp of de toon (bijv. 'asiel', 'stikstof', 'procedure', "
              "'excuses', 'zorgkosten'). Alleen JSON: {\"0\": \"naam\", ...}.\n\n" + blokken)
    r = requests.post(f"{GEMINI}/gemini-2.5-flash:generateContent", params={"key": os.environ["GOOGLE_API_KEY"]},
                      timeout=120, json={"contents": [{"parts": [{"text": prompt}]}],
                                         "generationConfig": {"responseMimeType": "application/json", "temperature": .2}})
    r.raise_for_status()
    j = json.loads(r.json()["candidates"][0]["content"]["parts"][0]["text"])
    return {int(k): v for k, v in j.items()}


def ruimte(basis_pad: Path, uit_pad: Path, n_clusters: int = 14):
    import numpy as np
    import umap
    from sklearn.cluster import KMeans
    items = json.loads(basis_pad.read_text())
    X = np.array(_embed([f"{i['titel']}: {i['tekst']}" for i in items]), dtype=np.float32)
    X /= np.linalg.norm(X, axis=1, keepdims=True)
    km = KMeans(n_clusters=n_clusters, n_init=10, random_state=7).fit(X)
    P = umap.UMAP(n_components=3, n_neighbors=18, min_dist=.35, metric="cosine", random_state=7).fit_transform(X)
    P = (P - P.mean(0)) / P.std(0)                        # ±1 rond het midden; de browser schaalt naar meters
    groepen: dict[int, list[str]] = {}
    for i, c in zip(items, km.labels_):
        groepen.setdefault(int(c), []).append(f"[{i['titel']}] {i['tekst']}")
    namen = _namen(groepen)
    clusters = []
    for c in range(n_clusters):
        idx = np.where(km.labels_ == c)[0]
        clusters.append(dict(id=c, naam=namen.get(c, f"thema {c}"), n=len(idx), pos=P[idx].mean(0).round(3).tolist()))
    plekken = {i["id"]: dict(pos=P[j].round(3).tolist(), cluster=int(km.labels_[j])) for j, i in enumerate(items)}
    uit_pad.write_text(json.dumps(dict(clusters=clusters, plekken=plekken), ensure_ascii=False))
    print(f"{len(items)} uitspraken, {n_clusters} thema's: " + ", ".join(c["naam"] for c in clusters))


if __name__ == "__main__":
    if sys.argv[1:2] == ["basis"]:
        basis()
    elif sys.argv[1:2] == ["ruimte"]:
        from dotenv import load_dotenv
        load_dotenv(Path(__file__).resolve().parents[2] / ".env", override=True)
        ruimte(Path(sys.argv[2]), Path(sys.argv[3]))

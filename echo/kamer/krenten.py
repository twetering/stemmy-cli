"""
De krenten uit de pap: losse zinnen die je onthoudt, uit alle debatten waarvan we de tekst hebben (krenten.json).

    KAMER_STT=lokaal KAMER_SR=48000 PYTHONPATH=. venv/bin/python -m echo.kamer.krenten [n]     # knipt wat er nog niet is → data/krenten/
    PYTHONPATH=. venv/bin/python -m echo.kamer.krenten plaats <pakket.json>     # plek en gevoel in Herbeleven

Hoe de lijst ontstond: 220.000 zinnen uit 272 debatten, eerst grof gezeefd door een taalmodel, daarna streng beoordeeld
(boeit het los, zonder context?), zonder aanvallen op personen of groepen, asiel en gruwelijke details, en niet te veel van één partij.
Draait op de Mac, met ons eigen oor (benchmark/stt_nl/oor_server.py). Elke clip wordt na het knippen nog eens verstaan
(minstens .85 gelijk) en op geluid gekeurd: genoeg afstand tussen stem en ruis, niet overstuurd.
"""
import json
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

from . import knip, spel

LIJST = Path(__file__).parent / "krenten.json"
UIT = knip.DATA / "krenten"
SR = 48000
DOEL = -20.0            # dBFS van de stem zelf (zonder de stiltes): alle clips even luid


def lees(pad) -> np.ndarray:
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(pad), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.float32).copy()


def keur(x: np.ndarray) -> dict:
    """Hoe klinkt het? stem = sterkte van de luide helft (dBFS), snr = afstand tot de stilste momenten, hoog = aandeel boven 5 kHz."""
    n = SR // 50
    e = 10 * np.log10((x[: len(x) // n * n].reshape(-1, n) ** 2).mean(1) + 1e-10)
    stem = float(np.percentile(e, 80)); f = np.abs(np.fft.rfft(x)) ** 2; hz = np.fft.rfftfreq(len(x), 1 / SR)
    return dict(stem=round(stem, 1), snr=round(stem - float(np.percentile(e, 5)), 1), piek=round(float(np.abs(x).max()), 2),
                hoog=round(float(10 * np.log10(f[hz > 5000].sum() / (f.sum() + 1e-9) + 1e-9)), 1))


def even(x: np.ndarray, grens: float = 9) -> np.ndarray:
    g = np.clip(DOEL - keur(x)["stem"], -grens, grens)
    return x * min(10 ** (g / 20), .89 / (np.abs(x).max() + 1e-9))


def schrijf(x: np.ndarray, pad: Path):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-c:a", "libmp3lame", "-q:a", "3", str(pad)],
                   input=x.astype(np.float32).tobytes(), check=True)


def een(r, titels):
    try:
        f = json.loads((knip.DATA / "transcript" / f"{r['d']}.json").read_text())["fragmenten"][r["f"]]
        wie, partij = spel.rol(f.get("spreker") or "")
        t = dict(debat=r["d"], fragment=r["f"], moment=f["t"], titel=titels.get(r["d"], ""), tekst=" ".join((f.get("tekst") or "").split()),
                 spreker=f.get("spreker"), link=spel.LINK.format(d=r["d"], s=r["f"]), kamer="Tweede Kamer")
        k = dict(t=t, zin=r["z"], wie=wie, partij=partij)
        m = spel.knip_met_woorden(k, r["z"])
        if not m:                       # lange toespraak: de schatting kan ernaast zitten
            (knip.CLIPS / f"{spel.zinnen.sleutel(t['fragment'], r['z'])}.json").unlink(missing_ok=True)
            m = spel.knip_met_woorden(k, r["z"], ruim=40)
        if not m or (m.get("controle") or 0) < .85:
            return r, None, f"verstaan: {(m or {}).get('controle')}"
        x = lees(knip.CLIPS / f"{m['id']}.mp3"); q = keur(x)
        if q["snr"] < 14 or q["stem"] < -42:
            return r, None, f"geluid: {q}"
        schrijf(even(x), UIT / f"{m['id']}.mp3")
        return r, dict(id=m["id"], woord=r["z"], tekst=t["tekst"][max(0, t["tekst"].find(r["z"][:20]) - 160):][:500], spreker=t["spreker"], partij=partij, wie=wie, titel=t["titel"],
                       moment=t["moment"], link=t["link"], duur=m["duur"], krent=r["g"], s=r["s"], controle=m["controle"], **{"q_" + a: b for a, b in q.items()}), None
    except Exception as e:
        return r, None, f"fout: {type(e).__name__} {str(e)[:120]}"


def maak():
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parents[2] / ".env", override=True)
    UIT.mkdir(parents=True, exist_ok=True)
    d, uit = json.loads(LIJST.read_text()), UIT / "krenten.json"
    items = {i["id"]: i for i in json.loads(uit.read_text())} if uit.exists() else {}
    klaar = {(i["link"].rsplit("=", 1)[1], i["woord"]) for i in items.values()}
    todo = [r for r in d["items"] if (r["f"], r["z"]) not in klaar][: int(sys.argv[1]) if len(sys.argv) > 1 else None]
    t0, mis = time.time(), []
    with ThreadPoolExecutor(8) as ex:
        for n, (r, it, waarom) in enumerate(ex.map(lambda r: een(r, d["titels"]), todo), 1):
            if it:
                items[it["id"]] = it
            else:
                mis.append(waarom); print(f"  ✗ {r['z'][:70]} — {waarom}", flush=True)
            if n % 40 == 0:
                uit.write_text(json.dumps(list(items.values()), ensure_ascii=False, indent=0)); print(f"{n}/{len(todo)} · {len(items)} goed · {time.time() - t0:.0f}s", flush=True)
    uit.write_text(json.dumps(list(items.values()), ensure_ascii=False, indent=0))
    print(f"klaar: {len(items)} krenten, {len(mis)} afgevallen, {time.time() - t0:.0f}s")


def plaats(pakket: str):
    """Elke krent een plek tussen de sterren (het midden van de drie uitspraken die er het meest op lijken) en een gevoel (vr_gevoel)."""
    import os
    import tempfile
    import requests
    from dotenv import load_dotenv
    from . import vr_gevoel
    load_dotenv(Path(__file__).resolve().parents[2] / ".env", override=True)
    pk, uit = json.loads(Path(pakket).read_text()), UIT / "krenten.json"
    items = json.loads(uit.read_text())
    plek = pk["ruimte"]["plekken"]
    oud = [i for i in plek if i in pk["stemmen"]]

    def emb(teksten):
        v = []
        for i in range(0, len(teksten), 500):
            r = requests.post("https://api.openai.com/v1/embeddings", timeout=120, headers={"Authorization": f"Bearer {os.environ['OPENAI_API_KEY']}"},
                              json={"model": "text-embedding-3-small", "input": teksten[i:i + 500]})
            r.raise_for_status(); v += [d["embedding"] for d in r.json()["data"]]
        return np.array(v, np.float32)
    A, B = emb([(pk["stemmen"][i]["tekst"] or pk["stemmen"][i]["woord"])[:600] for i in oud]), emb([f"{x['woord']} — {x['tekst']}"[:600] for x in items])
    for x, rij in zip(items, B @ A.T):
        top = [oud[k] for k in np.argsort(-rij)[:3]]
        p = np.mean([plek[i]["pos"] for i in top], 0) + np.random.default_rng(int(x["id"][:8], 16)).normal(0, .05, 3)
        x["plek"] = dict(pos=[round(float(v), 3) for v in p], cluster=plek[top[0]]["cluster"])
    with tempfile.TemporaryDirectory() as t:
        (Path(t) / "b.json").write_text(json.dumps(items)); vr_gevoel.scoor(Path(t) / "b.json", Path(t) / "g.json")
        g = json.loads((Path(t) / "g.json").read_text())
    for x in items:
        if x["id"] in g:
            x["gevoel"] = g[x["id"]]
    uit.write_text(json.dumps(items, ensure_ascii=False, indent=0)); print(len(items), "geplaatst")


if __name__ == "__main__":
    plaats(sys.argv[2]) if sys.argv[1:2] == ["plaats"] else maak()

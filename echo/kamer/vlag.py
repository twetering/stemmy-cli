#!/usr/bin/env python3
"""
Vlag: woordkeuze als vlag. Twee woorden voor (ongeveer) hetzelfde, en wie welk woord gebruikt.
Elke stem klinkt vanaf de plek van zijn partij: links in je linkeroor, rechts in je rechteroor.

    # op de server (zelfde .env en gehoord-login als de site):
    PYTHONPATH=. venv/bin/python -m echo.kamer.vlag oogst        → data/vlag.json + data/vlag/<id>.mp3

Grof en onvolledig met opzet: per woord de nieuwste 50 treffers van gehoord.de, daaruit een
handvol stemmen verspreid over de partijen. De telling per partij gaat over die treffers.
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
import tempfile
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path

from . import debatdirect, gehoord, knip

DATA = knip.DATA
UIT = DATA / "vlag.json"
CLIPS = DATA / "vlag"
LIMIT = 50
PER_WOORD = 8

# Twee woorden per vraag: links het woord dat links vaker gebruikt (verwachting), rechts het andere.
# De verwachting is precies wat de installatie toetst; ze klopt lang niet altijd.
PAREN = [
    ("vluchtelingen", "gelukzoekers"),
    ("asielzoekers", "illegalen"),
    ("klimaatcrisis", "klimaatgekte"),
    ("investeren", "lastenverzwaring"),
    ("bestaanszekerheid", "hardwerkende Nederlanders"),
    ("superrijken", "ondernemers"),
    ("genocide", "terreur"),
    ("Europa", "Brussel"),
    ("polarisatie", "kartel"),
    ("racisme", "woke"),
    ("natuurherstel", "boeren"),
    ("solidariteit", "eigen verantwoordelijkheid"),
]

# Links–rechts, grof: een gemiddelde van sociaal-economisch en cultureel (−1 links … +1 rechts).
LR = {"SP": -.85, "PvdD": -.85, "PRO": -.75, "GL-PvdA": -.75, "DENK": -.6, "Volt": -.5, "D66": -.3, "CU": -.1,
      "CDA": .1, "50PLUS": .15, "Lid Keijzer": .45, "BBB": .45, "VVD": .5, "SGP": .6, "JA21": .7,
      "Groep Markuszower": .85, "PVV": .85, "FVD": .95}


def partij(spreker: str | None) -> str | None:
    m = re.search(r"\(([^)]*)\)\s*$", spreker or "")
    return m[1] if m and m[1] in LR else None


def naam(spreker: str | None) -> str:
    return re.sub(r"\s*\([^)]*\)\s*$", "", spreker or "").strip() or "onbekend"


def fragmentje(tekst: str, woord: str, rond: int = 110) -> str:
    t = " ".join((tekst or "").split())
    i = knip.norm(t).find(knip.norm(woord))
    i = t.lower().find(woord.lower()) if i < 0 else i
    if i < 0:
        return t[:2 * rond]
    a, b = max(0, i - rond), i + len(woord) + rond
    return ("…" if a else "") + t[a:b] + ("…" if b < len(t) else "")


def los(t: dict, woord: str) -> bool:
    """Het woord als los woord ('natuur', niet 'natuurlijk'); gehoord zoekt ook op voorvoegsels."""
    return f" {knip.norm(woord)} " in f" {knip.norm(t.get('tekst', ''))} "


def kies(alle: list[dict], woord: str, n: int) -> list[dict]:
    """Verspreid over partijen en sprekers."""
    goed = [t for t in alle if partij(t.get("spreker")) and los(t, woord)]
    per = defaultdict(list)
    for t in goed:
        per[partij(t["spreker"])].append(t)
    gekozen, sprekers = [], set()
    while len(gekozen) < n and any(per.values()):
        for p in sorted(per, key=lambda p: len(per[p])):     # zeldzame partijen eerst: anders wint de grootste
            while per[p]:
                t = per[p].pop(0)
                if t["spreker"] not in sprekers:
                    gekozen.append(t); sprekers.add(t["spreker"]); break
            if len(gekozen) >= n:
                break
        if all(not per[p] for p in per):
            break
        if len(sprekers) and all(all(t["spreker"] in sprekers for t in per[p]) for p in per):
            sprekers.clear()                                  # nog plek: dan mag een spreker twee keer
    return gekozen


def zin_clip(t: dict, woord: str) -> dict | None:
    """Knip de zin rond het woord (±3 s ervoor, ±2,5 s erna); onthoudt waar het woord in de clip zit."""
    k = knip.sleutel(t["fragment"], woord)
    mp3, meta = CLIPS / f"{k}.mp3", CLIPS / f"{k}.json"
    if meta.exists():
        m = json.loads(meta.read_text())
        return m if m.get("ok") else None
    moment = datetime.fromisoformat(t["moment"])
    zaal = debatdirect.zaal(moment, t.get("titel", ""))
    if not zaal:
        return None
    pr = knip.precies(t, woord, wachten=True)        # seconde-precies uit het transcript: kleine vensters, weinig STT
    if pr:
        moment, sch, onz = pr
        vensters = [(sch - 3.5 - min(onz, 6), sch + 3 + min(onz, 6)), (sch - 2.5 * onz, sch + 2.5 * onz)]
    else:
        sch = knip.schat_offset(t.get("tekst", ""), woord) or 0.0
        prec = t.get("precisie", 1)
        vensters = [(sch - 9, sch + 8)] if prec == 1 else []
        vensters.append((-6, sch + 9 + prec))
    res, gezien = None, False
    with tempfile.TemporaryDirectory(prefix="vlag_") as tmp:
        for a, b in vensters:
            van, tot = moment + timedelta(seconds=a), moment + timedelta(seconds=b)
            wav = Path(tmp) / "v.wav"
            versch = debatdirect.venster(zaal, van, tot, wav)
            if versch is None:
                continue
            gezien = True
            g = knip.zoek_in_audio(wav, woord, (sch - a) - versch, 0)
            if not g:
                continue
            s, e = g
            begin, eind = max(0.0, s - 3.2), e + 2.6
            CLIPS.mkdir(parents=True, exist_ok=True)
            p = subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-ss", f"{begin:.3f}", "-to", f"{eind:.3f}",
                                "-i", str(wav), "-af", "afade=t=in:d=0.25,areverse,afade=t=in:d=0.4,areverse",
                                "-ar", "44100", "-ac", "1", "-c:a", "libmp3lame", "-q:a", "4", str(mp3)],
                               capture_output=True)
            if p.returncode == 0:
                res = dict(ok=True, id=k, duur=round(eind - begin, 2), w0=round(s - begin, 2), w1=round(e - begin, 2))
            break
    if not res and not gezien:
        return None
    CLIPS.mkdir(parents=True, exist_ok=True)
    meta.write_text(json.dumps(res or {"ok": False}))
    return res


def oogst(pauze: float = 6.0):
    from dotenv import load_dotenv
    from . import server as s
    load_dotenv(s.ROOT / ".env", override=True)
    woorden = list(dict.fromkeys(w for paar in PAREN for w in paar))
    stats, taken = {}, []
    for i, w in enumerate(woorden, 1):
        nieuw = gehoord.in_cache(w, LIMIT) is None
        try:
            r = gehoord.zoek(w, limit=LIMIT)
        except Exception as e:
            print(f"  ⚠ {w}: {e}", flush=True)
            continue
        ruw = s.treffers(r)
        alle = [t for t in ruw if los(t, w)]
        telling = Counter(partij(t.get("spreker")) or "kabinet/overig" for t in alle)
        stats[w] = dict(totaal=s._totaal(r, len(ruw)), bekeken=len(ruw), los=len(alle), partijen=dict(telling.most_common()),
                        van=min((t["moment"] for t in alle), default=None), tot=max((t["moment"] for t in alle), default=None))
        gekozen = kies(alle, w, PER_WOORD)
        taken += [(t, w) for t in gekozen]
        print(f"[{i}/{len(woorden)}] {w}: {stats[w]['totaal']} keer · {len(gekozen)} stemmen · "
              + ", ".join(f"{p} {n}" for p, n in telling.most_common(6)), flush=True)
        if nieuw:
            time.sleep(pauze)
    print(f"knippen: {len(taken)} zinnen…", flush=True)
    with ThreadPoolExecutor(4) as ex:
        uitkomst = list(ex.map(lambda tw: zin_clip(*tw), taken))
    clips = []
    for (t, w), m in zip(taken, uitkomst):
        if not m:
            continue
        p = partij(t["spreker"])
        clips.append(dict(id=m["id"], woord=w, naam=naam(t["spreker"]), partij=p, lr=LR[p], moment=t["moment"],
                          titel=t.get("titel"), link=t.get("link"), tekst=fragmentje(t.get("tekst", ""), w),
                          duur=m["duur"], w0=m["w0"], w1=m["w1"]))
    UIT.write_text(json.dumps(dict(versie=int(time.time()), paren=PAREN, lr=LR, woorden=stats, clips=clips),
                              ensure_ascii=False))
    print(f"klaar: {len(clips)} van {len(taken)} geknipt → {UIT}", flush=True)


# ── hele zinnen: voor het spel 'links of rechts?' is één woord te weinig om over na te denken ──────────
ZINMAP = CLIPS / "zin"
EINDE = re.compile(r"[.?!…]$")


def _zin_rond(w: list[dict], i: int, j: int) -> tuple[int, int]:
    """Van woord i..j uitbreiden tot de zin eromheen: grens = leesteken of een pauze; 3,5 tot 13 s."""
    def grens_na(k, pauze=.55):
        return EINDE.search(w[k]["text"]) or (k + 1 < len(w) and w[k + 1]["start"] - w[k]["end"] > pauze)
    a = i
    while a > 0 and not grens_na(a - 1) and w[j]["end"] - w[a - 1]["start"] < 11:
        a -= 1
    b = j
    while b + 1 < len(w) and not grens_na(b) and w[b + 1]["end"] - w[a]["start"] < 13:
        b += 1
    # te kort (een losse bijzin): dan de volgende zin erbij, of de vorige
    while w[b]["end"] - w[a]["start"] < 3.5:
        if b + 1 < len(w) and w[b + 1]["end"] - w[a]["start"] < 13:
            b += 1
            while b + 1 < len(w) and not grens_na(b) and w[b + 1]["end"] - w[a]["start"] < 13:
                b += 1
        elif a > 0 and w[b]["end"] - w[a - 1]["start"] < 13:
            a -= 1
        else:
            break
    return a, b


def _schoon(woorden: list[dict]) -> str:
    t = " ".join(x["text"].strip() for x in woorden)
    t = re.sub(r"\s+([,.?!…;:])", r"\1", t).strip(" ,;:")
    t = t[:1].upper() + t[1:]
    return t if EINDE.search(t) else t + "…"


def zin_rond_woord(t: dict, woord: str, voorkeur: str = "deepinfra") -> dict | None:
    """Knip de hele zin waarin het woord valt; tekst = wat de STT hoorde (met leestekens als die er zijn)."""
    k = knip.sleutel(t["fragment"], woord)
    mp3, meta = ZINMAP / f"{k}.mp3", ZINMAP / f"{k}.json"
    if meta.exists():
        m = json.loads(meta.read_text())
        return m if m.get("ok") else None
    moment = datetime.fromisoformat(t["moment"])
    zaal = debatdirect.zaal(moment, t.get("titel", ""))
    if not zaal:
        return None
    pr = knip.precies(t, woord, wachten=True)
    if pr:
        moment, sch, onz = pr
        a, b = sch - 14 - min(onz, 6), sch + 14 + min(onz, 6)
    else:
        sch = knip.schat_offset(t.get("tekst", ""), woord) or 0.0
        if t.get("precisie", 1) != 1:
            return None
        a, b = sch - 16, sch + 16
    res = None
    with tempfile.TemporaryDirectory(prefix="vlagzin_") as tmp:
        wav = Path(tmp) / "v.wav"
        versch = debatdirect.venster(zaal, moment + timedelta(seconds=a), moment + timedelta(seconds=b), wav)
        if versch is None:
            return None
        try:
            w = knip.verstaan(wav.read_bytes(), voorkeur=voorkeur)["words"]
        except Exception as e:
            print(f"  ⚠ verstaan: {e}", flush=True)
            return None
        g = knip.vind(w, woord, (sch - a) - versch, alleen_exact=False)
        if g:
            exact, s, e = g
            i = next(n for n, x in enumerate(w) if x["start"] >= s - 1e-3)
            j = max(n for n, x in enumerate(w) if x["end"] <= e + 1e-3)
            za, zb = _zin_rond(w, i, max(i, j))
            voor = w[za - 1]["end"] if za > 0 else 0
            na = w[zb + 1]["start"] if zb + 1 < len(w) else w[zb]["end"] + 1
            s0 = max(0, max(w[za]["start"] - .2, min(w[za]["start"] - .04, voor + .03)))
            e1 = min(w[zb]["end"] + .45, max(w[zb]["end"] + .1, na - .03))
            ZINMAP.mkdir(parents=True, exist_ok=True)
            p = subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-ss", f"{s0:.3f}", "-to", f"{e1:.3f}", "-i", str(wav),
                                "-af", "afade=t=in:d=0.05,areverse,afade=t=in:d=0.15,areverse",
                                "-ar", "44100", "-ac", "1", "-c:a", "libmp3lame", "-q:a", "4", str(mp3)], capture_output=True)
            if p.returncode == 0:
                res = dict(ok=True, id=k, duur=round(e1 - s0, 2), w0=round(s - s0, 2), w1=round(e - s0, 2),
                           zin=_schoon(w[za:zb + 1]), exact=exact)
    ZINMAP.mkdir(parents=True, exist_ok=True)
    meta.write_text(json.dumps(res or {"ok": False}, ensure_ascii=False))
    return res


def zinnen():
    """Voor elke clip in vlag.json ook de hele zin; schrijft clip['zin'] = {id, duur, w0, w1, tekst}."""
    from dotenv import load_dotenv
    from . import server as s
    load_dotenv(s.ROOT / ".env", override=True)
    d = json.loads(UIT.read_text())
    taken = []
    for w in dict.fromkeys(c["woord"] for c in d["clips"]):
        pad = gehoord._cachepad(w, LIMIT)
        if not pad.exists():
            print(f"  ⚠ {w}: geen zoekcache", flush=True)
            continue
        per_id = {knip.sleutel(t["fragment"], w): t for t in s.treffers(json.loads(pad.read_text()))}
        taken += [(c, per_id[c["id"]]) for c in d["clips"] if c["woord"] == w and c["id"] in per_id]
    print(f"{len(taken)} zinnen knippen…", flush=True)
    with ThreadPoolExecutor(4) as ex:
        uit = list(ex.map(lambda ct: zin_rond_woord(ct[1], ct[0]["woord"]), taken))
    n = 0
    for (c, _), m in zip(taken, uit):
        if m:
            c["zin"] = dict(id=m["id"], duur=m["duur"], w0=m["w0"], w1=m["w1"], tekst=m["zin"]); n += 1
            print(f"  {c['partij']:>6} · {m['duur']:4.1f}s · {m['zin']}", flush=True)
    UIT.write_text(json.dumps({**d, "versie": int(time.time())}, ensure_ascii=False))
    print(f"klaar: {n} van {len(taken)} zinnen", flush=True)


if __name__ == "__main__":
    {"oogst": lambda a: oogst(), "zinnen": lambda a: zinnen()}[sys.argv[1]](sys.argv[2:])

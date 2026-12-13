#!/usr/bin/env python3
"""
Zinnen: hele zinnen uit de Kamer, per soort. Vragen, 'waarom', 'is de minister bereid',
'ik wil', uitroepen, 'dat is niet waar', 'dank u wel', excuses.

    # op de server (zelfde .env en gehoord-login als de site):
    PYTHONPATH=. venv/bin/python -m echo.kamer.zinnen oogst        → data/zinnen.json + clips in data/clips

Geen nieuwe zoekvragen: de zinnen komen uit wat de Echokamer al eens zocht (data/zoek). Per zin:
het transcript van het debat (seconde-precies), een venster van ~15 s rond de zin, Nemotron via
DeepInfra (goedkoop; ElevenLabs alleen als terugval), en de zin knippen van eerste tot laatste woord.
Een zin die de STT niet (bijna) letterlijk terughoort, gaat niet mee.
"""
from __future__ import annotations

import difflib
import json
import random
import re
import subprocess
import sys
import tempfile
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path

from . import debatdirect, gehoord, knip
from .vlag import LR, naam, partij

DATA = knip.DATA
UIT = DATA / "zinnen.json"
PER_S = 2.6

_VRAAGWOORD = r"(wie|wat|waar|wanneer|hoe|welke|hoeveel|is|zijn|kan|kunt|mag|moet|zou|zouden|wil|wilt|gaat|gaan|heeft|hebt|heb|vindt|vind|deelt|erkent|klopt|ziet|weet|bent|wordt|komt|doet|snapt|begrijpt)"
_UITROEP = (r"^(nee|neen|nee hoor|nee nee|ja ja|jazeker|onzin|kletskoek|schande|schandalig|kom op|kom nou|echt niet|"
            r"ongelofelijk|ongelooflijk|belachelijk|absurd|walgelijk|bizar|jeetje|precies|exact|absoluut|zeker|"
            r"natuurlijk|natuurlijk niet|zeker niet|bravo|hulde|prachtig|fantastisch|geweldig|helemaal goed|"
            r"hear hear|hoor hoor|wat een onzin|wat een schande|het is een schande|dit is een schande|"
            r"(dat|dit) is (echt |gewoon |toch |werkelijk )?(onzin|schandalig|absurd|belachelijk|bizar|ongelofelijk|"
            r"ongehoord|onacceptabel|een schande|te gek voor woorden|niet normaal))$")

# id, naam in de VR, test op de zin in kleine letters, hoeveel woorden hooguit, hoeveel clips
SOORTEN = [
    ("vraag", "vragen", lambda z: z.endswith("?") and re.match(_VRAAGWOORD + r"\b", z)
        and not re.match(r"(waarom|wie is (voor|tegen)|gaat u (uw|je) gang)", z) and "bereid" not in z, 13, 32),
    ("waarom", "waarom?", lambda z: z.startswith("waarom") and z.endswith("?"), 14, 24),
    ("bereid", "is de minister bereid?", lambda z: z.endswith("?") and re.match(
        r"(is|bent|zijn|wil|wilt|zou) (de |het |u )?(minister|staatssecretaris|premier|kabinet|regering|u)\b.*\bbereid", z), 18, 20),
    ("ikwil", "ik wil", lambda z: z.startswith("ik wil "), 12, 28),
    ("uitroep", "uitroepen", lambda z: z.endswith("!") or re.match(_UITROEP, z.rstrip(".!?")), 7, 24),
    ("nietwaar", "dat is niet waar", lambda z: re.match(
        r"(nee,? )?(dat|het|dit) (is|klopt) (gewoon |helemaal |echt |toch |ook |dus |simpelweg )?(niet waar|niet|onjuist)$", z.rstrip(".!?")), 8, 20),
    ("dank", "dank u wel", lambda z: re.match(r"(dank (u|je) (wel|zeer)|heel (erg )?veel dank|dank voor)", z), 7, 24),
    ("sorry", "excuses", lambda z: re.search(r"\b(excuses|excuus|sorry|neem me niet kwalijk)\b", z), 12, 16),
]


# een paar gerichte zoekvragen voor de soorten die in de zoekcache dun zijn (eenmalig, daarna gecachet)
EXTRA = ["is de minister bereid", "bent u bereid", "dat is niet waar", "dat klopt niet", "schandalig", "onzin", "absurd",
         "belachelijk"]


def sleutel(fragment: str, zin: str) -> str:
    return knip.sleutel(fragment, "zin|" + zin)


def fragmenten() -> dict[str, dict]:
    from .server import treffers
    uit = {}
    for f in sorted(gehoord.ZOEKCACHE.glob("*.json")):
        for t in treffers(json.loads(f.read_text())):
            uit.setdefault(t["fragment"], t)
    return uit


def kandidaten(frags: dict[str, dict]) -> dict[str, list[dict]]:
    per = defaultdict(list)
    gezien = set()
    for t in frags.values():
        for z in re.split(r"(?<=[.?!])\s+", " ".join((t.get("tekst") or "").split())):
            z = z.strip()
            if not z or ":" in z:
                continue
            l, n = z.lower(), len(z.split())
            if knip.norm(z) in gezien:
                continue
            for sid, _, test, maxw, _ in SOORTEN:
                if 1 <= n <= maxw and test(l):
                    per[sid].append(dict(t=t, zin=z, soort=sid, n=n))
                    gezien.add(knip.norm(z))
                    break
    return per


def kies(lijst: list[dict], n: int) -> list[dict]:
    """Verspreid over partijen en sprekers; korte zinnen iets vaker; elke zin maar één keer."""
    random.seed(7)
    per = defaultdict(list)
    for k in sorted(lijst, key=lambda k: (k["n"] + random.random() * 6)):
        per[partij(k["t"].get("spreker")) or "overig"].append(k)
    gekozen, sprekers = [], Counter()
    while len(gekozen) < n and any(per.values()):
        for p in sorted(per, key=lambda p: len(per[p])):
            vrij = [k for k in per[p] if sprekers[k["t"].get("spreker")] < 2]
            if vrij:
                k = vrij[0]; per[p].remove(k); gekozen.append(k); sprekers[k["t"].get("spreker")] += 1
            elif per[p]:
                per[p].pop(0)
            if len(gekozen) >= n:
                break
    return gekozen


def lijn_uit(woorden: list[dict], zin: str):
    """Waar staat de zin in de STT-woorden? (i, j, gelijkenis) met woorden[i..j] de zin."""
    doel = knip.norm(zin).split()
    toks = [knip.norm(w["text"]) for w in woorden]
    n, best = len(doel), (0.0, None, None)
    for i in range(len(toks)):
        for lengte in (n - 1, n, n + 1, n + 2):
            if lengte < 1 or i + lengte > len(toks):
                continue
            r = difflib.SequenceMatcher(None, toks[i:i + lengte], doel).ratio()
            if r > best[0]:
                best = (r, i, i + lengte - 1)
    r, i, j = best
    if i is None:
        return None
    # randen strak: eerste en laatste woord moeten kloppen (of het buurwoord)
    for d in (0, 1, -1):
        if 0 <= i + d < len(toks) and toks[i + d] == doel[0]:
            i += d; break
    for d in (0, -1, 1):
        if 0 <= j + d < len(toks) and toks[j + d] == doel[-1]:
            j += d; break
    return i, j, r


def controle(mp3: Path, zin: str) -> tuple[float, str]:
    """Hoort de STT in de geknipte clip de zin terug? (gelijkenis 0..1, wat hij hoorde). Liefst Scribe: die
    verstaat korte Nederlandse clips goed (Nemotron maakt er soms Engels van) en kost voor 1–4 s bijna niets."""
    t = knip.verstaan(mp3.read_bytes(), "c.mp3", "audio/mpeg")["text"]
    return difflib.SequenceMatcher(None, knip.norm(zin).split(), knip.norm(t).split()).ratio(), t


def knip_zin(k: dict, voorkeur: str = "deepinfra") -> dict | None:
    """Knip de zin (Nemotron vindt hem goedkoop), controleer de clip, en knip bij twijfel opnieuw met Scribe."""
    t, zin = k["t"], k["zin"]
    sid = sleutel(t["fragment"], zin)
    mp3, meta = knip.CLIPS / f"{sid}.mp3", knip.CLIPS / f"{sid}.json"
    if meta.exists():
        m = json.loads(meta.read_text())
        return m if m.get("ok") else None
    m = _knip_zin(k, sid, mp3, voorkeur)
    if m and m.get("ok"):
        try:
            r, gehoord_ = controle(mp3, zin)
        except Exception as e:
            print(f"  ⚠ controle: {e}", flush=True)
            r, gehoord_ = 1.0, None
        m.update(controle=round(r, 2), terug=gehoord_)
        if r < .7:
            mp3.unlink(missing_ok=True)
            if voorkeur == "deepinfra":
                return knip_zin(k, "eleven")
            m = {"ok": False, "controle": round(r, 2), "terug": gehoord_}
    if m is None:
        return None
    knip.CLIPS.mkdir(parents=True, exist_ok=True)
    meta.write_text(json.dumps({**m, "zin": zin, "spreker": t.get("spreker")}, ensure_ascii=False))
    return m if m.get("ok") else None


def _knip_zin(k: dict, sid: str, mp3: Path, voorkeur: str) -> dict | None:
    t, zin = k["t"], k["zin"]
    pr = knip.precies(t, zin, wachten=True)
    if not pr:
        return None
    begin, sch, onz = pr
    zaal = debatdirect.zaal(begin, t.get("titel", ""))
    if not zaal:
        return None
    lengte = k["n"] / PER_S
    marge = min(onz, 7)
    a, b = sch - marge - 1, sch + lengte + marge + 1
    res, gezien = None, False
    with tempfile.TemporaryDirectory(prefix="zin_") as tmp:
        wav = Path(tmp) / "v.wav"
        versch = debatdirect.venster(zaal, begin + timedelta(seconds=a), begin + timedelta(seconds=b), wav)
        if versch is not None:
            gezien = True
            try:
                w = knip.verstaan(wav.read_bytes(), voorkeur=voorkeur)["words"]
            except Exception as e:
                print(f"  ⚠ verstaan: {e}", flush=True)
                return None
            g = lijn_uit(w, zin)
            if g and g[2] >= .78:
                i, j, r = g
                s, e = w[i]["start"], w[j]["end"]
                voor = w[i - 1]["end"] if i > 0 else 0
                na = w[j + 1]["start"] if j + 1 < len(w) else e + 1
                s0 = max(s - .22, min(s - .04, voor + .03))           # niet in het vorige woord beginnen
                e1 = min(e + .38, max(e + .1, na - .03))
                if 0.35 < e1 - s0 < 12:
                    p = subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-ss", f"{max(0, s0):.3f}", "-to", f"{e1:.3f}",
                                        "-i", str(wav), "-af", "afade=t=in:d=0.04,areverse,afade=t=in:d=0.09,areverse",
                                        "-ar", "44100", "-ac", "1", "-c:a", "libmp3lame", "-q:a", "4", str(mp3)], capture_output=True)
                    if p.returncode == 0:
                        res = dict(ok=True, id=sid, duur=round(e1 - max(0, s0), 2), gelijk=round(r, 2),
                                   gehoord=" ".join(x["text"] for x in w[i:j + 1]))
    if not res and not gezien:
        return None
    return res or {"ok": False}


def herstel():
    """Zinnen die al geknipt waren opnieuw controleren; wat niet klopt, opnieuw knippen (Scribe) of weglaten."""
    from dotenv import load_dotenv
    from . import server as s
    load_dotenv(s.ROOT / ".env", override=True)
    d, frags = json.loads(UIT.read_text()), fragmenten()
    def een(i):
        mp3, meta = knip.CLIPS / f"{i['id']}.mp3", knip.CLIPS / f"{i['id']}.json"
        m = json.loads(meta.read_text())
        if "controle" in m:
            return i if m.get("ok") else None
        r, terug = controle(mp3, i["zin"])
        if r >= .7:
            meta.write_text(json.dumps({**m, "controle": round(r, 2), "terug": terug}, ensure_ascii=False))
            return i
        meta.unlink(); mp3.unlink(missing_ok=True)
        t = frags.get(i["link"].rsplit("=", 1)[-1]) if i.get("link") else None
        if not t:
            return None
        m = knip_zin(dict(t=t, zin=i["zin"], n=len(i["zin"].split())), "eleven")
        print(f"  {'✓' if m else '✗'} {i['zin']}", flush=True)
        return {**i, "duur": m["duur"]} if m else None
    with ThreadPoolExecutor(4) as ex:
        items = [i for i in ex.map(een, d["items"]) if i]
    print(f"{len(items)} van {len(d['items'])} zinnen gehouden", flush=True)
    UIT.write_text(json.dumps({**d, "versie": int(time.time()), "items": items}, ensure_ascii=False))


def oogst(alleen: list[str] | None = None):
    from dotenv import load_dotenv
    from . import server as s
    load_dotenv(s.ROOT / ".env", override=True)
    for q in EXTRA:
        if gehoord.in_cache(q, 50) is None:
            try:
                gehoord.zoek(q, limit=50); time.sleep(5)
            except Exception as e:
                print(f"  ⚠ zoek {q}: {e}", flush=True)
    frags = fragmenten()
    per = kandidaten(frags)
    print(f"{len(frags)} fragmenten · " + ", ".join(f"{sid} {len(per[sid])}" for sid, *_ in SOORTEN), flush=True)
    oud = json.loads(UIT.read_text()) if UIT.exists() else {"items": []}
    items = [i for i in oud["items"] if alleen and i["soort"] not in alleen]
    for sid, naam_, _, _, n in SOORTEN:
        if alleen and sid not in alleen:
            continue
        # ruim kiezen: niet elke zin komt door de controle
        gekozen = kies(per[sid], int(n * 1.5))
        print(f"[{sid}] {len(gekozen)} kandidaten uit {len({k['t'].get('debat') for k in gekozen})} debatten…", flush=True)
        with ThreadPoolExecutor(4) as ex:
            uitkomst = list(ex.map(knip_zin, gekozen))
        goed = 0
        for k, m in zip(gekozen, uitkomst):
            if not m or goed >= n:
                continue
            t, p = k["t"], partij(k["t"].get("spreker"))
            items.append(dict(id=m["id"], soort=sid, zin=k["zin"], spreker=t.get("spreker"), partij=p,
                              lr=LR.get(p) if p else None, moment=t["moment"], titel=t.get("titel"), link=t.get("link"),
                              duur=m["duur"]))
            goed += 1
        print(f"[{sid}] {goed} geknipt", flush=True)
        UIT.write_text(json.dumps(dict(versie=int(time.time()), soorten=[dict(id=a, naam=b) for a, b, *_ in SOORTEN],
                                       items=items), ensure_ascii=False))
    print(f"klaar: {len(items)} zinnen → {UIT}", flush=True)


if __name__ == "__main__":
    if sys.argv[1:2] == ["oogst"]:
        oogst(sys.argv[2:] or None)
    elif sys.argv[1:2] == ["herstel"]:
        herstel()
    elif sys.argv[1:2] == ["tel"]:
        per = kandidaten(fragmenten())
        for sid, *_ in SOORTEN:
            print(sid, len(per[sid]), " | ".join(k["zin"] for k in random.sample(per[sid], min(6, len(per[sid])))))

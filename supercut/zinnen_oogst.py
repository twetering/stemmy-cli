"""
Zinnen oogsten: hele zinnen (geen losse woorden, geen hele fragmenten) uit de woordtimings van het
stemmy-archief, per soort. Basis voor ZINNEN. (supercut/pieces/zinnen.py).

    PYTHONPATH=src:. venv/bin/python -m supercut.zinnen_oogst            # → supercut/cache/zinnen/pool.pkl

Een zin = woorden tot en met . ? !, één spreker, ervoor en erna ≥ 150 ms stilte (dan knip je niemand anders mee).
Soorten:
  toch     'Dat is toch gek, toch?'   vraag die om instemming bedelt (eindigt op toch?/hè?)
  ikwil    'Ik wil …'                 korte wensen
  waarom   'Waarom …?'
  weetniet 'Ik weet het niet.'        letterlijk
  goeie    'Goeie vraag.'
  eh       aarzeling: een pauze midden in een zin (de transcriber schrapt de 'eh', de stilte blijft)
           → knip van twee woorden ervoor tot en met het woord erna: '… dat is [   ] Hugging Face'
"""
from __future__ import annotations

import collections
import difflib
import pickle
import re

from .corpus import ROOT
from .wordpool import cut, episodes, norm, verify

CACHE = ROOT / "supercut" / "cache" / "zinnen"
NL = ("AI Report", "POM", "Ervaring", "Slimmer", "HKU", "Man man")
STOP = set("de het een en van in op te dat die is je ik we ze er dan maar ook om met voor aan als zo wat niet nog wel naar "
           "dus of bij uit over hij zij was zijn heb heeft hebben kan kun wordt worden gaat ga meer al nu ja nee nou want "
           "daar dit waar toen weet heel mijn kijk ben omdat eigenlijk zeg gewoon mensen door volgens misschien echt oh uh "
           "bijvoorbeeld jij toch vind moet tot wij terwijl denk oke iets zou waarom had waardoor even zoals waarbij hier "
           "soort deze um waarin laat hoe wie welke jullie hun haar hem me mij ons onze jouw zich zelf veel alle alles "
           "andere eerste twee drie wel geen ze hè he".split())


def zinnen(eps: dict):
    for iid, e in eps.items():
        W, k0 = e["w"], 0
        for k, w in enumerate(W):
            if re.search(r"[.?!]$", w[2]) or k == len(W) - 1:
                yield iid, k0, k
                k0 = k + 1


def kandidaat(iid, e, k0, k1, soort, **extra):
    W = e["w"]
    return dict(iid=iid, url=e["url"], pub=e["pub"], src=e["src"], titel=e["title"], fmt=e["fmt"], kind=soort,
                start=W[k0][0] / 1000, end=W[k1][1] / 1000,
                gb=W[k0][0] - W[k0 - 1][1] if k0 else 9999,
                ga=W[k1 + 1][0] - W[k1][1] if k1 + 1 < len(W) else 9999,
                text=" ".join(w[2] for w in W[k0:k1 + 1]), **extra)


def schoon(e, k0, k1, rand=150) -> bool:
    W = e["w"]
    een = len({w[3] for w in W[k0:k1 + 1]}) == 1
    gb = W[k0][0] - W[k0 - 1][1] if k0 else 9999
    ga = W[k1 + 1][0] - W[k1][1] if k1 + 1 < len(W) else 9999
    return een and gb >= rand and ga >= rand


def oogst() -> dict:
    eps = {k: e for k, e in episodes("%").items() if e["fmt"].startswith(NL)}
    pool = collections.defaultdict(list)
    voor, totaal = collections.Counter(), collections.Counter()
    eh = []
    for iid, k0, k1 in zinnen(eps):
        e = eps[iid]
        W, N = e["w"], e["n"]
        n, dur = k1 - k0 + 1, (W[k1][1] - W[k0][0]) / 1000
        t = " ".join(w[2] for w in W[k0:k1 + 1])
        head = N[k0:k0 + 4]
        for k in range(k0, k1 + 1):
            totaal[N[k]] += 1
        # aarzelingen: pauze binnen de zin, zelfde spreker
        for k in range(k0 + 2, k1 + 1):
            g = W[k][0] - W[k - 1][1]
            if 650 <= g <= 2200 and W[k][3] == W[k - 1][3] == W[k - 2][3] and N[k] not in STOP and len(N[k]) >= 4:
                voor[N[k]] += 1
                kk = k + 1 if k + 1 <= k1 and (N[k], N[k + 1]) in {("hugging", "face"), ("open", "ai")} else k
                gb = W[k - 2][0] - W[k - 3][1] if k >= 3 else 9999
                ga = W[kk + 1][0] - W[kk][1] if kk + 1 < len(W) else 9999
                if gb >= 40 and ga >= 0 and W[kk][3] == W[k][3]:    # na het woord loopt de zin door: geen stilte nodig
                    eh.append(kandidaat(iid, e, k - 2, kk, "eh", pauze=g, doel=N[k]))
        if not schoon(e, k0, k1, 80 if n <= 5 else 150):
            continue
        soort = None
        if t.endswith(("toch?", "hè?")) and 4 <= n <= 10 and dur <= 3.2:
            soort = "toch"
        elif head[:2] == ["ik", "wil"] and 3 <= n <= 9 and dur <= 3.0:
            soort = "ikwil"
        elif head[:1] == ["waarom"] and t.endswith("?") and n <= 7 and dur <= 2.4:
            soort = "waarom"
        elif N[k0:k0 + 4] == ["ik", "weet", "het", "niet"] and n <= 5:
            soort = "weetniet"
        elif N[k0:k0 + 2] in (["goeie", "vraag"], ["goede", "vraag"]) and n <= 4:
            soort = "goeie"
        if soort:
            pool[soort].append(kandidaat(iid, e, k0, k1, soort))
    # de woorden waar mensen het vaakst voor stokken, naar verhouding (≥ 12 keer gezegd)
    ratio = sorted(((voor[w] / totaal[w], voor[w], w) for w in voor if totaal[w] >= 12 and voor[w] >= 4), reverse=True)
    print("stokken voor:", ", ".join(f"{w} {v}/{totaal[w]}" for r, v, w in ratio[:30]))
    top = {w for _, _, w in ratio[:80]} | {w for w, _ in voor.most_common(40)}
    pool["eh"] = [c for c in eh if c["doel"] in top]
    pool["_ratio"] = ratio
    for k, v in pool.items():
        if not k.startswith("_"):
            print(f"{k:9} {len(v)}")
    return pool


def knip(pool: dict, per: dict) -> dict:
    """Knip + meet; neem de schoonste, en laat STT horen of het de zin echt is (difflib ≥ 0,8)."""
    uit = {"_ratio": pool["_ratio"]}
    for soort, n in per.items():
        cs = pool[soort]
        if len(cs) > n * 3:      # spreiden over afleveringen: om de beurt één uit elke aflevering
            per_ep = collections.defaultdict(list)
            for c in cs:
                per_ep[c["iid"]].append(c)
            rondes = [[v[i] for v in per_ep.values() if i < len(v)] for i in range(max(map(len, per_ep.values())))]
            cs = [c for r in rondes for c in r][:n * 3]
        drempel = -2 if soort == "eh" else 4          # midden in een zin praat de omgeving altijd door
        geknipt = [c for c in cut(cs, post=0.06) if c["snr"] > drempel]
        geknipt.sort(key=lambda c: -c["snr"])
        geknipt = geknipt[:int(n * 1.6)]
        vul = {"eh", "uh", "ehm", "uhm", "um", "hm"}          # de 'eh' in de pauze telt niet als fout
        verify(geknipt, lambda c: difflib.SequenceMatcher(None, " ".join(w for w in c["heard"] if w not in vul),
                                                          " ".join(norm(w) for w in c["text"].split())).ratio() >= .78)
        goed = [c for c in geknipt if c["ok"]]
        for c in goed:
            c.pop("raw", None)
        print(f"{soort:9} {len(cs)} → {len(geknipt)} geknipt → {len(goed)} gehoord")
        uit[soort] = goed
    return uit


if __name__ == "__main__":
    CACHE.mkdir(parents=True, exist_ok=True)
    import sys
    p = oogst()
    pickle.dump(p, open(CACHE / "kandidaten.pkl", "wb"))
    per = dict(toch=40, ikwil=60, waarom=30, weetniet=48, goeie=8, eh=80)
    alleen = sys.argv[1:] or list(per)                       # bv. 'eh weetniet': de rest uit de vorige pool
    oud = pickle.load(open(CACHE / "pool.pkl", "rb")) if (CACHE / "pool.pkl").exists() and sys.argv[1:] else {}
    pool = {**oud, **knip(p, {k: per[k] for k in alleen})}
    pickle.dump(pool, open(CACHE / "pool.pkl", "wb"))

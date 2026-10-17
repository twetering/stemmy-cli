"""
Materiaal uit één show: alle hele zinnen met woordtiming, plus rijmsleutels en
show-eigen stopzinnen (kandidaten voor de hook).
"""
from __future__ import annotations

import re
from collections import Counter
from dataclasses import dataclass

import numpy as np

from ..corpus import Corpus, norm

KLINKER = re.compile(r"(ij|ei|ui|au|ou|oe|eu|ie|aa|ee|oo|uu|[aeiouyéèëïöü])")
SCHWA_EIND = ("en", "e", "er", "el", "em", "je", "jes", "tje", "tjes", "ig", "lijk")


def rijm(woord: str) -> str:
    """Rijmsleutel: vanaf de laatste beklemtoonde klinker (schwa-uitgangen overslaan)."""
    w = norm(woord)
    m = list(KLINKER.finditer(w))
    if not m:
        return ""
    k = len(m) - 1
    if k > 0 and any(w.endswith(s) for s in SCHWA_EIND) and m[k].start() >= len(w) - 4:
        k -= 1
    return w[m[k].start():]


@dataclass
class Zin:
    i: int                 # eerste record-index
    j: int                 # laatste
    text: str
    url: str
    start: float
    end: float
    fmt: str
    pub: str
    spk: str
    gap_voor: float
    gap_na: float
    rijm: str

    @property
    def dur(self):
        return self.end - self.start

    @property
    def woorden(self):
        return len(self.text.split())


def zinnen(c: Corpus, show: str, min_s=1.0, max_s=5.5) -> list[Zin]:
    """Hele zinnen: hoofdletter na zinseinde → eerste woord op . ? !, één spreker."""
    items = {n for n, iid in enumerate(c.item_list) if show.lower() in c.items[iid][1].lower()}
    r = c.rec
    sel = np.where(np.isin(r["item"], list(items)))[0]
    out = []
    eind = lambda t: t.endswith((".", "?", "!"))
    k = 0
    while k < len(sel):
        i = sel[k]
        if not (c.texts[i][:1].isupper() and (i == 0 or eind(c.texts[i - 1]) or r[i]["gb"] > 400)):
            k += 1
            continue
        j = i
        while j - i < 22 and j + 1 < len(r) and r[j + 1]["item"] == r[i]["item"] and not eind(c.texts[j]) \
                and r[j + 1]["spk"] == r[i]["spk"]:
            j += 1
        dur = (r[j]["end"] - r[i]["start"]) / 1000
        if eind(c.texts[j]) and min_s <= dur <= max_s:
            iid = c.item_list[r[i]["item"]]
            url, fmt, pub = c.items[iid]
            text = " ".join(c.texts[i:j + 1])
            out.append(Zin(int(i), int(j), text, url, r[i]["start"] / 1000, r[j]["end"] / 1000, fmt, pub,
                           str(r[i]["spk"]), r[i]["gb"] / 1000, r[j]["ga"] / 1000, rijm(c.texts[j])))
        k = int(np.searchsorted(sel, j + 1))
    return out


def stopzinnen(zs: list[Zin], n=40) -> list[tuple[str, int]]:
    """Korte zinnen die de show steeds herhaalt (kandidaat-hooks)."""
    cnt = Counter(norm(z.text.replace(" ", "_")).replace("_", " ") for z in zs if z.woorden <= 5)
    return cnt.most_common(n)

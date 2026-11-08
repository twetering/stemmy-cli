"""
NEE. — weigering in vier delen. Alleen POM, 2016–2026.

4.806 keer zei iemand in POM 'nee'. 188 daarvan staan zo vrij dat ElevenLabs STT ze los
terughoort als precies 'nee'; daarnaast 'nee nee (nee (nee))', 'ja nee' en 'nee, nooit'.
Waar JA. warm en tonaal was, is NEE. minimal music: fase, telling, polyritme, kreet.

  I    fase        — 'Nee? Nee.' links en rechts in een lus; rechts 1,2% sneller (Reich)
  II   tien jaar   — de nee's chronologisch, 2016 links → 2026 rechts; dichtheid per jaar
                     volgt het archief; 2022–2024 zijn (nog) niet getranscribeerd: alleen een klok
  III  nee nee nee — 3 tegen 2: drietallen links, tweetallen rechts, 'ja nee' ertussen
  IV   akkoord     — nee's op toonhoogte, Am–G–F–E; het JA-koor komt even terug en wordt
                     weggevaagd door alle nee's tegelijk
  coda             — 'Nee, nooit.'

    PYTHONPATH=src python -m supercut.pieces.nee
"""

from __future__ import annotations

import pickle
from collections import defaultdict
from functools import lru_cache

import numpy as np

from ..audio import SR, level
from ..corpus import ROOT
from ..mix import Event, drone, highpass, impulse_response, kick, lowpass, master, pitch, render, stretch, tick

CACHE = ROOT / "supercut" / "cache" / "nee"
OUT = ROOT / "output" / "supercut" / "nee"
BPM = 120
BEAT = 60 / BPM
BAR = 4 * BEAT
T0 = 0.3


def hz(m: float) -> float:
    return 440 * 2 ** ((m - 69) / 12)


def at(bar: float, beat: float = 0) -> float:
    return T0 + bar * BAR + beat * BEAT


# ── materiaal ────────────────────────────────────────────────────────────

_cs, _cp = pickle.load(open(CACHE / "pool.pkl", "rb"))
NEES = sorted([s for s in _cs if s.get("ok")], key=lambda s: s["pub"])          # chronologisch
BEST = sorted(NEES, key=lambda s: -s["snr"])
PHR = defaultdict(list)
for p in _cp:
    if p.get("ok"):
        PHR[p["kind"]].append(p)
for k in PHR:
    PHR[k].sort(key=lambda p: -p["snr"])
HERO = next(p for p in PHR["nee×2"] if p["text"].startswith("Nee?"))              # 'Nee? Nee.'
NOOIT = PHR["nee nooit"][0]                                                      # 'Nee, nooit.'
rng = np.random.default_rng(4806)


def clip(x: np.ndarray, db: float = -20, hp: float = 100) -> np.ndarray:
    x = highpass(np.asarray(x, np.float32), hp)
    n = min(len(x) // 3, int(0.008 * SR))
    if n:
        x[:n] *= np.linspace(0, 1, n)
        x[-n:] *= np.linspace(1, 0, n)
    return level(x, db)


@lru_cache(maxsize=None)
def nee_at(i: int, midi: int, db: float = -21) -> np.ndarray:
    """Nee nr. i (BEST-volgorde) op noot `midi`, octaaf gekozen voor de kleinste verschuiving."""
    p = BEST[i % len(BEST)]
    semis = 12 * np.log2(hz(midi) / p["f0"])
    semis -= 12 * round(semis / 12)
    return clip(pitch(p["x"], float(semis)), db)


def near(midi: int, k: int) -> int:
    """Index van een nee met eigen toonhoogte dicht bij de doelnoot (minste vervorming), roterend."""
    order = sorted(range(len(BEST)), key=lambda i: abs(((12 * np.log2(hz(midi) / BEST[i]["f0"]) + 6) % 12) - 6))
    return order[k % 10]


@lru_cache(maxsize=None)
def bass(midi: int) -> np.ndarray:
    """De beste nee, twee octaven omlaag en dichtgedraaid: een 'nnnn'-basdreun."""
    p = BEST[0]
    semis = 12 * np.log2(hz(midi) / p["f0"])
    return level(lowpass(pitch(p["x"], float(semis), formant=False), 420), -17)


def fit(x: np.ndarray, dur: float) -> np.ndarray:
    return stretch(x, dur / (len(x) / SR)) if abs(len(x) / SR - dur) > 0.02 else x


# ── compositie ───────────────────────────────────────────────────────────

def compose() -> list[Event]:
    ev: list[Event] = []
    add = lambda t, x, **kw: ev.append(Event(t, x, **kw))

    # I  fase — 16 maten
    hero = clip(HERO["x"], -19)
    P = 2 * BEAT
    for i in range(int((at(16) - at(0)) / P)):
        add(at(0) + i * P, hero, pan=-0.85, verb=0.1)
    for i in range(int((at(16) - at(2)) / (P * 0.988))):  # rechts 1,2% sneller: schuift langzaam weg
        add(at(2) + i * P * 0.988, hero, pan=0.85, verb=0.1)
    single = clip(BEST[1]["x"], -24)
    for i in range(int((at(16) - at(8)) / (BEAT * 1.01))):  # tweede laag, tegenovergestelde drift
        add(at(8) + i * BEAT, single, pan=-0.4, verb=0.2)
        add(at(8) + i * BEAT * 1.01, single, pan=0.4, verb=0.2)
    for b in range(12, 16):                                # de tel kondigt zich aan
        for e in range(8):
            add(at(b, e / 2), level(tick(), -38 + 3 * (b - 12)), pan=0.3)
    add(at(4), drone(at(16) - at(4), [hz(28), hz(35)], amp=0.05, fade=5))

    # II tien jaar — dichtheid volgt het archief
    years = [("2016", 1, 4), ("2017", 1, 8), ("2018", 1, 8), ("2019", 2, 8), ("2020", 2, 16),
             ("2021", 1, 4), ("2022", 1, 0), ("2023", 1, 0), ("2024", 1, 0), ("2025", 1, 4), ("2026", 2, 16)]
    bar = 16
    for y, nbars, per_bar in years:
        pool = [s for s in NEES if s["pub"][:4] == y]
        pan = -0.9 + 1.8 * (int(y) - 2016) / 10
        for b in range(nbars):
            if not per_bar:                                # niet getranscribeerd: alleen de klok
                add(at(bar), level(tick(0.06), -22), pan=pan)
                bar += 1
                continue
            add(at(bar), bass(40), gain_db=-2)
            for q in range(4):
                add(at(bar, q), level(kick(), -18 if q % 2 else -15))
            for k in range(per_bar):
                s = pool[(b * per_bar + k) % len(pool)]
                add(at(bar, 4 * k / per_bar), clip(s["x"], -20), pan=float(np.clip(pan + rng.normal(0, 0.08), -1, 1)),
                    verb=0.08)
            bar += 1
    assert bar == 30

    # III nee nee nee — 12 maten, 3 tegen 2
    drie, twee, vier, janee = PHR["nee×3"], PHR["nee×2"], PHR["nee×4"], PHR["ja nee"]
    for b in range(12):
        bar = 30 + b
        root = (40, 41)[(b // 2) % 2]                      # E – F, de frygische halve toon
        add(at(bar), bass(root))
        add(at(bar, 2), bass(root), gain_db=-4)
        for q in range(4):
            add(at(bar, q), level(kick(), -14))
            add(at(bar, q + 0.5), level(tick(), -30), pan=-0.3)
        for k in range(0, 8, 3):                           # drietallen om de anderhalve tel, links
            if k / 2 < 4:
                add(at(bar, k / 2), clip(fit(drie[(b + k) % len(drie)]["x"], 1.4 * BEAT), -22), pan=-0.75, verb=0.1)
        for k in range(4):                                 # tweetallen op elke tel, rechts
            if b >= 2:
                add(at(bar, k), clip(fit(twee[(b * 4 + k) % len(twee)]["x"], 0.9 * BEAT), -24), pan=0.75, verb=0.1)
        if b % 2 == 0 and b >= 4:
            add(at(bar), clip(vier[b % len(vier)]["x"], -21), pan=0, verb=0.15)
        add(at(bar, 2.5), clip(janee[b % len(janee)]["x"], -19), pan=float(rng.uniform(-0.3, 0.3)), verb=0.12)
        if b >= 8:
            add(at(bar, 3.5), clip(janee[(b + 30) % len(janee)]["x"], -21), pan=float(rng.uniform(-0.5, 0.5)), verb=0.12)

    # IV akkoord — Am G F E ×2, dan het JA-koor, dan de wolk
    chords = {"Am": [57, 60, 64, 69], "G": [55, 59, 62, 67], "F": [53, 57, 60, 65], "E": [52, 56, 59, 64]}
    prog = ["Am", "G", "F", "E"] * 2
    for b, name in enumerate(prog):
        bar = 42 + b
        ch = chords[name]
        add(at(bar), bass(ch[0] - 12), gain_db=1)
        for q in range(4):
            add(at(bar, q), level(kick(), -12))
            for k, m in enumerate(ch):                     # NEE NEE NEE NEE — vier stemmen per tel
                add(at(bar, q) + 0.01 * k, nee_at(near(m, q + k + b), m), pan=(-0.8, -0.3, 0.3, 0.8)[k],
                    verb=0.25 + 0.03 * b, gain_db=-6 + 0.8 * b)
    # het JA-koor (uit JA.) duikt op …
    from .jaja import jaaa
    for k, m in enumerate([50, 53, 57, 62]):
        add(at(50), jaaa(m, BAR + 0.3, k), pan=(-0.7, -0.2, 0.2, 0.7)[k], verb=0.6, gain_db=4)
    # … en wordt weggevaagd door alle nee's tegelijk
    scale = [52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 69, 71]     # E frygisch
    for k in range(140):
        m = scale[min(len(scale) - 1, int(k / 140 * len(scale) + rng.integers(-2, 3)))]
        t = at(51) + (k / 140) ** 0.7 * BAR
        add(t, nee_at(near(m, k), m, -22), pan=float(rng.uniform(-1, 1)), verb=0.45, gain_db=-8 + 10 * k / 140)
    add(at(51), bass(28), gain_db=2)

    # coda: harde stilte, dan droog
    add(at(53, 2), clip(NOOIT["x"], -17), pan=0, verb=0.0)
    return ev


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    ev = compose()
    mix = render(ev, tail=3.0, verb_ir=impulse_response(2.6, damp=4800), verb_level=0.35)
    i0, i1 = int((at(52) + 0.01) * SR), int((at(53, 2) - 0.02) * SR)
    mix[i0:i1] *= 0.0                                     # de wolk stopt abrupt
    m = master(mix, OUT / "nee")
    print(f"{OUT / 'nee.mp3'}  {len(mix) / SR:.1f}s  I={m['input_i']} LUFS → -14")


if __name__ == "__main__":
    main()

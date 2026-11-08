"""
LACH. — vier hoofdstukken van ±28 s uit POM-gelach (2016–2026), elk los te delen.

Transcribers schrijven lachen niet uit; het zit in de gaten tussen woorden. Uit 3.000 POM-gaten
labelde ElevenLabs STT 164 zuivere lachjes (geen woord erin) plus zuchten; daarnaast 'grappig',
'heel grappig' en een paar zinnen over lachen, allemaal los geverifieerd.

  I    besmetting  — 'Waarom lach je?' · 1 → 2 → 4 → … → 64 lachjes, van midden naar rand · 'Dat is geen grap.'
  II   lachmachine — een groove waarin alles lach is: dof = kick, schel = snare, kort = hihat, toon = bas
  III  eindeloos   — Shepard-glissando: gelach dat altijd blijft stijgen · op adem komen
  IV   grappig.    — uitgestreken 'grappig' zonder lach, tot koor · één echte lach · 'Je zit me uit te lachen.'

    PYTHONPATH=src python -m supercut.pieces.lach
"""

from __future__ import annotations

import pickle
import re
from functools import lru_cache

import numpy as np

from ..audio import SR, level
from ..corpus import ROOT
from ..mix import Event, highpass, impulse_response, lowpass, pitch, render
from ..wordpool import _stt, export_chapters, fade, fit, hz, nearest, shift_to, tune, write_wav

CACHE = ROOT / "supercut" / "cache" / "lach"
OUT = ROOT / "output" / "supercut" / "lach"
GAP = 1.5                                   # stilte tussen hoofdstukken in de doorlopende versie
rng = np.random.default_rng(164)

# ── materiaal ────────────────────────────────────────────────────────────

LACH = pickle.load(open(CACHE / "lachjes.pkl", "rb"))
for c in LACH:
    c["x"] = fade(c["x"], 10)
VOICED = [c for c in LACH if c["f0"] > 0]
_gaps = pickle.load(open(CACHE / "gaps.pkl", "rb"))
GRAPPIG, ZINNEN = pickle.load(open(CACHE / "woorden.pkl", "rb"))
# los (niet in batch) geverifieerd: STT hoort alleen '[lacht]' — in een batch glipte er een 'Nee' doorheen
SOLO = [c for c in pickle.load(open(CACHE / "patient.pkl", "rb")) if c["solo"] == "[lacht]"]
INADEM = sorted(LACH, key=lambda c: abs(c["dur"] - 1.0))[0]          # los gehoord als '[ademt in]'
HEEL = [z for z in ZINNEN if z["kind"] == "heel grappig"]
by_kind = lambda k: next(z for z in ZINNEN if z["kind"] == k)


def lvl(x, db):
    return level(fade(np.asarray(x, np.float32)), db)


@lru_cache(maxsize=None)
def waarom() -> np.ndarray:
    """'Waarom lach je?' — de clip begint met een los 'wat'; knip vanaf 'waarom' (STT-woordtijden)."""
    from ..wordpool import cut, episodes, _cand
    eps = episodes("POM%")
    for iid, e in eps.items():
        N = e["n"]
        for k in range(len(N) - 2):
            if N[k:k + 3] == ["waarom", "lach", "je"]:
                c = cut([_cand(iid, e, max(0, k - 1), k + 2, "w")], pre=0.05, post=0.08)[0]
                import tempfile
                from pathlib import Path
                with tempfile.TemporaryDirectory() as d:
                    p = Path(d) / "w.wav"
                    write_wav(p, c["x"])
                    ws = [w for w in _stt(p, False)["words"] if w["type"] == "word"]
                t0 = next(w["start"] for w in ws if re.sub(r"\W", "", w["text"].lower()) == "waarom") - 0.05
                return c["x"][int(max(0, t0) * SR):]
    raise LookupError("waarom lach je")


# ── I besmetting ─────────────────────────────────────────────────────────

def besmetting(t0: float) -> tuple[list[Event], float]:
    ev = [Event(t0, lvl(waarom(), -17), pan=0)]
    ev.append(Event(t0 + 2.0, lvl(SOLO[1]["x"], -19), pan=0, verb=0.1))   # patiënt nul
    pool = sorted(LACH, key=lambda c: rng.random())
    t, k = t0 + 4.2, 1
    for wave, n in enumerate([2, 4, 8, 16, 32, 64]):
        width = 0.15 + 0.17 * wave                                    # besmetting verspreidt zich naar buiten
        for i in range(n):
            c = pool[k % len(pool)]
            k += 1
            ev.append(Event(t + rng.uniform(0, 2.6), lvl(c["x"], -22 - 1.2 * wave), pan=float(rng.uniform(-width, width)),
                            verb=0.08 + 0.06 * wave))
        t += 3.0
    stop = t + 0.6                                                     # harde stop op het hoogtepunt
    geen = by_kind("dat is geen grap")
    ev.append(Event(stop + 1.0, lvl(geen["x"], -16), pan=0, meta={"dry": True}))
    end = stop + 1.0 + len(geen["x"]) / SR + 0.6
    return ev, end, [(stop, stop + 1.0)]


# ── II lachmachine ───────────────────────────────────────────────────────

BPM2 = 100
B2 = 60 / BPM2


@lru_cache(maxsize=None)
def drum(kind: str) -> np.ndarray:
    if kind == "kick":                       # de doffe lach, twee octaven omlaag, alleen de aanzet
        c = min(VOICED, key=lambda c: c["centroid"])
        x = lowpass(pitch(c["x"][: int(0.16 * SR)], -19, formant=False), 260)
        x *= np.exp(-np.arange(len(x)) / SR * 14)
        return level(x, -14)
    if kind == "snare":                      # de schelste lach, eerste 'HA'
        c = max(LACH, key=lambda c: c["centroid"] if c["dur"] < 1.2 else 0)
        x = highpass(c["x"][: int(0.17 * SR)], 900)
        x *= np.exp(-np.arange(len(x)) / SR * 16)
        return level(x, -17)
    if kind == "hat":                        # de kortste lach, 45 ms, alleen de lucht
        c = min(LACH, key=lambda c: c["dur"])
        x = highpass(c["x"][: int(0.045 * SR)], 6000)
        return level(fade(x, 3), -27)
    raise KeyError(kind)


def lachmachine(t0: float) -> tuple[list[Event], float]:
    ev = []
    at = lambda bar, beat=0: t0 + 1.2 + (bar * 4 + beat) * B2
    hahas = sorted([c for c in LACH if c["rate"] > 3.5 and c["dur"] > 0.9], key=lambda c: -c["snr"])
    ev.append(Event(t0, lvl(hahas[0]["x"], -18), pan=0, verb=0.15))      # aftellen: één 'hahaha'
    roots = [57, 53, 48, 55]                                           # A F C G
    for bar in range(10):
        full = 1 <= bar <= 7 or bar == 9
        for s in range(16):
            if bar >= 1:
                ev.append(Event(at(bar, s / 4), drum("hat"), gain_db=-3 * (s % 2), pan=0.45 if s % 2 else -0.45))
        if full:
            for b in (0, 2):
                ev.append(Event(at(bar, b), drum("kick")))
            ev.append(Event(at(bar, 2.5), drum("kick"), gain_db=-5))
            for b in (1, 3):
                ev.append(Event(at(bar, b), drum("snare"), pan=0.1))
        r = roots[bar % 4]
        for e in range(8):                                             # lachbas op achtsten
            if bar >= 2 and (e % 2 == 0 or bar >= 5):
                c = nearest(VOICED, r - 12, e + bar)
                x = lowpass(pitch(c["x"][: int(0.22 * SR)], shift_to(c, r - 12) - 12, formant=False), 700)
                ev.append(Event(at(bar, e / 2), level(fade(x), -20), gain_db=0 if e % 2 == 0 else -4))
        if bar in (3, 5, 7):                                           # 'hahaha'-solo, op de maat gerekt
            c = hahas[(bar // 2) % len(hahas)]
            ev.append(Event(at(bar), lvl(fit(c["x"], 4 * B2), -19), pan=(-0.6, 0.6, 0)[(bar // 2) % 3], verb=0.2))
        if bar == 8:                                                   # break: alleen een lach-akkoord
            for k, m in enumerate([57, 60, 64]):
                ev.append(Event(at(bar), tune(nearest(VOICED, m, k), m, -22), pan=(-0.6, 0, 0.6)[k], verb=0.4))
    groep = sorted([c for c in _gaps if not c["heard"] and any("gelach" in e[0] for e in c["events"])],
                   key=lambda c: -c["snr"])
    if groep:                                                          # slot: echt groepsgelach
        ev.append(Event(at(10), lvl(groep[0]["x"], -15), pan=0, verb=0.3))
    end = at(10) + 2.2
    return ev, end, []


# ── III eindeloos (Shepard) ──────────────────────────────────────────────

def eindeloos(t0: float) -> tuple[list[Event], float]:
    ev = []
    step, steps = 0.55, 46
    for k in range(steps):
        for octv in (-24, -12, 0, 12, 24):
            m = 48 + (k % 12) + octv + 12                              # stijgt per halve toon, octaaflagen
            w = np.exp(-0.5 * ((m - 62) / 9) ** 2)                     # klokvormig over toonhoogte: Shepard
            if w < 0.06:
                continue
            c = nearest(VOICED, m, k + octv)
            x = tune(c, m, -22)[: int(1.1 * SR)]
            ev.append(Event(t0 + k * step, fade(x, 40), gain_db=20 * np.log10(w) - 3,
                            pan=float(np.sin(k * 0.45 + octv)), verb=0.35))
    stop = t0 + steps * step + 0.3
    end = stop
    z = INADEM["x"]                                                    # en dan: op adem komen
    ev.append(Event(stop + 0.8, lvl(z, -18), pan=0))
    end = stop + 0.8 + len(z) / SR + 0.5
    return ev, end, [(stop, stop + 0.8)]


# ── IV grappig. ──────────────────────────────────────────────────────────

def grappig(t0: float) -> tuple[list[Event], float]:
    ev = []
    BB = 0.5                                                          # 120 BPM
    G = sorted(GRAPPIG, key=lambda c: -c["snr"])
    for k, t in enumerate([0, 2.2, 3.6, 4.6]):                        # uitgestreken, droog, met stilte ertussen
        ev.append(Event(t0 + t, lvl(G[k]["x"], -18), pan=(0, -0.4, 0.4, 0)[k]))
    t = t0 + 5.6
    for i in range(16):                                               # op kwarten, links-rechts, 'heel grappig' op de 1
        c = G[(i + 4) % len(G)]
        ev.append(Event(t + i * BB, lvl(c["x"], -21), pan=0.6 if i % 2 else -0.6, verb=0.08))
        if i % 4 == 0 and HEEL:
            ev.append(Event(t + i * BB + 0.02, lvl(HEEL[i // 4 % len(HEEL)]["x"], -22), pan=0, verb=0.1))
    t += 16 * BB
    chord = [57, 60, 64, 69]                                           # Am: het sardonische koor
    for i in range(16):
        m = chord[[0, 2, 1, 3][i % 4]] + 12 * (i >= 12)
        c = nearest([g for g in GRAPPIG if g["f0"] > 0], m, i)
        ev.append(Event(t + i * BB / 2, tune(c, m, -21), pan=float(np.sin(i)), verb=0.2))
    t += 8 * BB
    alle = GRAPPIG + HEEL                                             # iedereen tegelijk, stijgend
    for i, c in enumerate(alle):
        ev.append(Event(t + (i / len(alle)) ** 0.8 * 2.2, lvl(c["x"], -25 + 8 * i / len(alle)),
                        pan=float(rng.uniform(-1, 1)), verb=0.3))
    stop = t + 2.6
    luid = SOLO[-1]
    ev.append(Event(stop + 0.7, lvl(luid["x"], -16), pan=0, meta={"dry": True}))
    zit = by_kind("je zit me uit te lachen")
    t_zit = stop + 0.7 + len(luid["x"]) / SR + 0.5
    ev.append(Event(t_zit, lvl(zit["x"], -16), pan=0, meta={"dry": True}))
    return ev, t_zit + len(zit["x"]) / SR + 0.8, [(stop, stop + 0.7)]


# ── render ───────────────────────────────────────────────────────────────

def main():
    chapters = [("besmetting", besmetting), ("lachmachine", lachmachine), ("eindeloos", eindeloos), ("grappig", grappig)]
    ev, bounds, silences, t = [], [], [], 0.3
    for title, fn in chapters:
        e, end, sil = fn(t)
        ev += e
        bounds.append((title, max(0.0, t - 0.3), end))
        silences += sil
        print(f"  {title:12s} {t:6.1f} → {end:6.1f}s  ({end - t:4.1f}s)")
        t = end + GAP
    mix = render(ev, tail=2.0, verb_ir=impulse_response(2.4, damp=5200), verb_level=0.35)
    for a, b in silences:                                             # harde stiltes (ook de galm eruit)
        mix[int((a + 0.01) * SR):int((b - 0.02) * SR)] *= 0.0
    paths = export_chapters(mix, bounds, OUT, "lach")
    pickle.dump(bounds, open(OUT / "bounds.pkl", "wb"))
    for p in paths:
        print(p)


if __name__ == "__main__":
    main()

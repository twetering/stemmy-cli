"""
ZINNEN. — vier hoofdstukken uit hele zinnen (AI Report, POM, Ervaring voor Beginners e.a.).
Geen losse woorden en geen hele fragmenten: precies één zin, van de eerste letter tot de punt.

  I   TOCH?    vragen die om instemming bedelen ('…, toch?'); de zaal zegt ja (het JA-koor),
               steeds meer, tot de laatste vraag geen antwoord krijgt
  II  IK WIL   wensen, eerst één voor één, dan over elkaar heen; harde stop, één droge wens
  III WAAROM?  'Waarom?' → 'Ik weet het niet.', een canon van niet-weten; slot: 'Goeie vraag.'
  IV  EH.      de stiltes midden in een zin (de transcriber schrapt de 'eh', de pauze blijft) en
               het woord waar iemand voor stokte; het laatste woord komt niet

    PYTHONPATH=src:. venv/bin/python -m supercut.zinnen_oogst      # eenmalig: pool
    PYTHONPATH=src:. venv/bin/python -m supercut.pieces.zinnen
"""
from __future__ import annotations

import pickle
import re

import numpy as np

from ..audio import SR, level
from ..corpus import ROOT
from ..mix import Event, drone, highpass, impulse_response, kick, render, tick
from ..wordpool import export_chapters

CACHE = ROOT / "supercut" / "cache" / "zinnen"
OUT = ROOT / "output" / "supercut" / "zinnen"
P = pickle.load(open(CACHE / "pool.pkl", "rb"))
JA = sorted([c for c in pickle.load(open(ROOT / "supercut" / "cache" / "jaja" / "pool.pkl", "rb"))], key=lambda c: -c["snr"])
rng = np.random.default_rng(2026)


def clip(x, db=-20, hp=90):
    x = highpass(np.asarray(x, np.float32), hp)
    n = min(len(x) // 3, int(0.01 * SR))
    if n:
        x[:n] *= np.linspace(0, 1, n)
        x[-n:] *= np.linspace(1, 0, n)
    return level(x, db)


def dur(c) -> float:
    return len(c["x"]) / SR


def stilte(x) -> tuple[float, float]:
    """De langste stille strook in een clip (20 ms-frames, 30 dB onder de piek): de aarzeling."""
    h = int(.02 * SR)
    e = np.sqrt(np.mean(x[:len(x) // h * h].reshape(-1, h) ** 2, axis=1)) + 1e-9
    stil = 20 * np.log10(e / e.max()) < -30
    best, a = (0, 0), None
    for i, v in enumerate(list(stil) + [False]):
        if v and a is None:
            a = i
        elif not v and a is not None:
            best = max(best, (a, i), key=lambda r: r[1] - r[0]); a = None
    return best[0] * h / SR, best[1] * h / SR


def verschillend(cs, n):
    """n clips, liefst uit verschillende afleveringen."""
    gezien, uit = set(), []
    for c in cs:
        if c["iid"] not in gezien:
            uit.append(c); gezien.add(c["iid"])
    uit += [c for c in cs if c not in uit]
    return uit[:n]


# ── I · TOCH? ────────────────────────────────────────────────────────────
def toch(t0: float, ev: list) -> float:
    vragen = verschillend(sorted(P["toch"], key=lambda c: -c["snr"]), 9)
    vragen.sort(key=lambda c: -dur(c))                         # steeds korter, steeds sneller
    t = t0
    for i, q in enumerate(vragen[:-1]):
        pan = -.35 if i % 2 else .35
        ev.append(Event(t, clip(q["x"], -19), pan=pan, verb=.12, meta=dict(tekst=q["text"])))
        t += dur(q) + .12
        n = [1, 1, 2, 3, 5, 8, 13, 21][min(i, 7)]                # de zaal groeit
        for k in range(n):
            j = JA[(i * 7 + k * 3) % len(JA)]
            ev.append(Event(t + (k > 0) * rng.uniform(.02, .16), clip(j["x"], -21 - 2.5 * np.log2(k + 1)),
                            pan=float(-pan * .6 if k == 0 else rng.uniform(-.9, .9)), verb=.2 + .02 * min(k, 10)))
        t += .55 - .03 * i
    ev.append(Event(t + .3, clip(vragen[-1]["x"], -18), pan=0, verb=.25, meta=dict(tekst=vragen[-1]["text"])))
    return t + .3 + dur(vragen[-1]) + 2.2                     # en dan: niemand


# ── II · IK WIL ──────────────────────────────────────────────────────────
def ikwil(t0: float, ev: list) -> float:
    alle = sorted(P["ikwil"], key=lambda c: -c["snr"])
    slot = next((c for c in alle if re.search(r"ik wil (niet|naar huis|gewoon|slapen|weg|dood|meer)", c["text"].lower())), alle[-1])
    wensen = sorted(verschillend([c for c in alle if c is not slot], 34), key=dur)
    t, k = t0, 0
    for k, c in enumerate(wensen):
        ev.append(Event(t, clip(c["x"], -20 + min(4, k * .15)), pan=(-1) ** k * min(.9, .15 + k * .03), verb=.18,
                        meta=dict(tekst=c["text"])))
        t += max(.22, dur(c) + .25 - k * .085)                  # eerst ruimte, dan over elkaar heen
    eind = max(e.end for e in ev if e.t >= t0) + .05
    ev.append(Event(t0, drone(eind - t0, [73.4, 110, 146.8, 174.6], amp=.05, fade=4), gain_db=-4, verb=.4))
    ev.append(Event(eind + 1.1, clip(slot["x"], -18), pan=0, meta=dict(tekst=slot["text"], stilte_voor=(eind, eind + 1.1))))
    return eind + 1.1 + dur(slot) + 1.4


# ── III · WAAROM? ────────────────────────────────────────────────────────
def waarom(t0: float, ev: list) -> float:
    uniek = {}
    for c in sorted(P["waarom"], key=lambda c: -c["snr"]):
        uniek.setdefault(c["text"].lower(), c)
    kaal = uniek.get("waarom?")
    vragen = sorted([c for c in uniek.values() if c is not kaal], key=dur)[:6] + ([kaal] if kaal else [])
    weet = verschillend(sorted(P["weetniet"], key=lambda c: -c["snr"]), 24)
    t = t0
    for r, q in enumerate(vragen[:-1]):
        ev.append(Event(t, clip(q["x"], -19), pan=0, verb=.15, meta=dict(tekst=q["text"])))
        t += dur(q) + .2
        n = min(len(weet), [1, 2, 3, 5, 8, 12][r])
        for k in range(n):                                       # canon: elke stem een kwarttel later
            w = weet[(r * 5 + k) % len(weet)]
            ev.append(Event(t + k * .23, clip(w["x"], -20 - min(6, k * .6)), pan=float(np.sin(k * 1.7) * .85), verb=.25))
        t += .23 * (n - 1) + dur(weet[0]) + .35
    ev.append(Event(t + .2, kick(.6, 90, 38), gain_db=-12))
    ev.append(Event(t + .2, clip(vragen[-1]["x"], -18), pan=0, verb=.3, meta=dict(tekst=vragen[-1]["text"])))
    t += .2 + dur(vragen[-1]) + 2.0
    g = sorted(P.get("goeie", []), key=lambda c: -c["snr"])
    if g:
        ev.append(Event(t, clip(g[0]["x"], -18), pan=0, meta=dict(tekst=g[0]["text"])))
        t += dur(g[0])
    return t + 1.6


# ── IV · EH. ─────────────────────────────────────────────────────────────
def eh(t0: float, ev: list) -> float:
    # elke clip: twee woorden, de stilte waarin iemand naar het volgende woord zoekt, dat woord.
    # De stiltes worden steeds langer; de laatste wordt niet afgemaakt.
    cs = [dict(c, st=stilte(c["x"])) for c in P["eh"]]
    cs = [c for c in cs if c["st"][1] - c["st"][0] > .35]
    cs = verschillend(sorted(cs, key=lambda c: -c["snr"]), 10)
    cs.sort(key=lambda c: c["st"][1] - c["st"][0])
    t = t0
    for k, c in enumerate(cs[:-1]):
        a, b = c["st"]
        ev.append(Event(t, clip(c["x"], -19), pan=(-1) ** k * .3, verb=.15, meta=dict(tekst=c["text"], stilte=round(b - a, 2))))
        ev.append(Event(t + (a + b) / 2, tick(.03), gain_db=-30, pan=0))     # een zacht tikje: je hoort de stilte
        t += dur(c) + max(.25, .6 - k * .03)
    laatste = cs[-1]
    stop = int((laatste["st"][1] - .05) * SR)                                # knip af vóór het woord
    ev.append(Event(t + .5, clip(laatste["x"][:stop], -19), pan=0, verb=.1,
                    meta=dict(tekst=laatste["text"].rsplit(" ", 1)[0] + " …")))
    return t + .5 + stop / SR + 2.5


def compose():
    ev, grenzen, t = [], [], .3
    for titel, f in (("Toch?", toch), ("Ik wil", ikwil), ("Waarom?", waarom), ("Eh.", eh)):
        t1 = f(t, ev)
        grenzen.append((titel, max(0, t - .25), t1))
        t = t1 + .6
    return ev, grenzen


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    ev, grenzen = compose()
    mix = render(ev, tail=2.0, verb_ir=impulse_response(1.8, damp=5200), verb_level=.25)
    paden = export_chapters(mix, grenzen, OUT, "zinnen")
    for (titel, a, b) in grenzen:
        print(f"  {titel:9} {a:6.1f} – {b:6.1f}  ({b - a:4.1f} s)")
    print("\n".join(map(str, paden)))
    pickle.dump([(e.t, e.meta) for e in ev if e.meta], open(OUT / "tijdlijn.pkl", "wb"))


if __name__ == "__main__":
    main()

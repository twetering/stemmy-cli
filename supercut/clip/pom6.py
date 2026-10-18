"""
"The Future Is Here" 6.0 — een echt nummer van 72 s.

ElevenLabs maakte het lied (gezongen refrein, instrumentale coupletten, 140 BPM);
de echte POM-stemmen vertellen de coupletten en antwoorden de zangeres in de gaten
tussen haar zinnen. Nooit eroverheen: elke plaatsing wordt getoetst aan de woordtijden
van de zang (STT op de take).

    PYTHONPATH=src:. python -m supercut.clip.pom6
"""
from __future__ import annotations

import json
import subprocess

import numpy as np

from ..audio import SR, level
from ..corpus import ROOT
from ..laughs import load_mp3
from ..mix import Event, highpass, master, pitch, render, stretch
from . import fx
from .pom2 import clips
from .pom5 import extra_clips

P4, P5 = ROOT / "output" / "clip" / "pom4", ROOT / "output" / "clip" / "pom5"
OUT = ROOT / "output" / "clip" / "pom6"
TAKE = OUT / "take21.mp3"
BPM, FASE = 140, 0.065
MAAT = 4 * 60 / BPM
TEL = MAAT / 4


def at(maat, tel=0.0):
    return FASE + maat * MAAT + tel * TEL


def main():
    C = clips()
    C.update(extra_clips())

    def groep(d):
        g = {}
        for p in sorted(d.glob("*.wav")):
            g.setdefault(p.stem.rsplit("_", 1)[0], []).append(level(highpass(load_mp3(p), 90), -19))
        return g
    R, W = groep(P4 / "reacties"), groep(P5 / "woorden")
    S = {p.stem.split("_", 1)[1].removeprefix("POM_"): level(highpass(load_mp3(p), 80), -21)
         for p in (ROOT / "output/clip/pom3/sounds").glob("*.mp3")}
    rng = np.random.default_rng(6)
    zang = [(w["start"], w["end"]) for w in json.load(open(TAKE.with_suffix(".stt.json")))["words"] if w["type"] == "word"]

    def bezet(a, b):
        return any(s < b + 0.05 and e > a - 0.05 for s, e in zang)

    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(TAKE), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True).stdout
    muziek = np.frombuffer(raw, np.float32).reshape(-1, 2).copy()
    ev, spraak, botsing = [], [], []

    def zeg(naam, t, gain=0.0, pan=0.0, verb=0.08, dub=False, x=None, mag_over_zang=False):
        c = C[naam]
        y = c["x"] if x is None else x
        t0 = t - c["lead"]
        if not mag_over_zang and bezet(t0, t0 + len(y) / SR):
            botsing.append(naam)
        ev.append(Event(t=t0, x=y, gain_db=gain, pan=pan, verb=verb, meta=dict(kind="zin", naam=naam)))
        if dub:
            for p, d in ((-0.85, 0.013), (0.85, 0.021)):
                ev.append(Event(t=t0 + d, x=y, pan=p, gain_db=gain - 10, verb=verb + 0.1, meta=dict(kind="dub")))
        spraak.append((t0, t0 + len(y) / SR))
        return t0 + len(y) / SR

    def zaal(t, soorten, n=8, spreid=0.25, gain=-8):
        pool = [x for k in soorten for x in R.get(k, [])]
        for _ in range(n):
            ev.append(Event(t=t + float(rng.uniform(0, spreid)), x=pool[rng.integers(len(pool))],
                            pan=float(rng.uniform(-0.9, 0.9)), gain_db=gain + float(rng.uniform(-4, 1)), verb=0.25,
                            meta=dict(kind="zaal")))

    def geluid(naam, t, gain=0.0, pan=0.0, verb=0.15):
        ev.append(Event(t=t, x=S[naam], gain_db=gain, pan=pan, verb=verb, meta=dict(kind="inbetween", naam=naam)))

    hier = C["hier"]
    fu = hier["x"][: int((hier["w"][1][1] + 0.2) * SR)].copy()
    fu[-240:] *= np.linspace(1, 0, 240)

    def stotter(maat, tellen=4, deling=(1, 2, 4, 4)):
        for k in range(tellen):
            n = deling[min(k, len(deling) - 1)]
            for j in range(n):
                y = fu[: int(min(len(fu), TEL / n * SR * 0.92))]
                ev.append(Event(t=at(maat, k + j / n), x=y, gain_db=-1 + 2 * k / tellen, verb=0.06, meta=dict(kind="stotter")))

    # ── intro (maat 0-3): droog, de vraag en het antwoord
    zeg("unpack", at(0, 0.5), verb=0.04)
    zeg("toekomst_alex", at(2), verb=0.04)

    # ── couplet 1 (4-11): Ernst-Jan vraagt, de toekomst komt binnen, de zaal reageert
    zeg("nos_journaal", at(4))
    zaal(at(5, 3.2), ("ja", "precies"), n=3)
    zeg("binnengekomen", at(6))
    zeg("decadent", at(8))
    zaal(at(9, 3.3), ("echt_waar", "hoezo"), n=4)
    zeg("onzin", at(10)); zeg("wtf_hier", at(11), gain=2)

    # ── refrein 1 (12-19): eerst de échte stemmen, dan zingt zij (16-19) en antwoordt de zaal
    zeg("hier", at(12), gain=2, dub=True)
    zeg("alweer", at(13), gain=1, dub=True)
    stotter(14, tellen=4, deling=(2, 2, 4, 8))
    zeg("garbage", at(15), gain=4, x=stretch(C["garbage"]["x"], 1.2))
    geluid("hahaHAAA", at(15, 3.4), gain=-1)
    zaal(28.95, ("ja",), n=6, spreid=0.05, gain=-7)                  # na haar 'here.'
    zaal(34.25, ("ja", "jezus", "ongelooflijk"), n=10, spreid=0.3, gain=-6)

    # ── couplet 2 (20-27): de machines, p(doom), woordmelodie in de laatste twee maten
    zeg("feed", at(20)); zeg("dopamine", at(21)); zeg("slot", at(22, 1), gain=2)
    zeg("robots", at(23))
    zeg("pdoom", at(24), gain=1)
    zaal(at(25, 2.5), ("jezus", "nee"), n=5)
    namen = list(W)
    rng.shuffle(namen)
    for k, pos in enumerate([0, 3, 6, 8, 11, 14]):                   # 3-3-2 op achtsten
        w = namen[k]
        x = W[w][k % len(W[w])]
        slot = (([0, 3, 6, 8, 11, 14] + [16])[k + 1] - pos) * TEL / 2
        x = x[: int(slot * 1.1 * SR)].copy()
        x[-int(0.02 * SR):] *= np.linspace(1, 0, int(0.02 * SR))
        ev.append(Event(t=at(26, pos / 2), x=x, gain_db=1, verb=0.1, meta=dict(kind="woord", woord=w)))

    # ── break (28-31): versnelde timelapse, de vierde muur
    zeg("timelapse", at(28), gain=1)
    zeg("vierde_muur", at(30), gain=1, verb=0.15)

    # ── slotrefrein (32-39): zij zingt; de echte stemmen alleen in haar gaten
    zaal(58.5 - 0.05, ("ja",), n=7, spreid=0.05, gain=-6)            # na 'here.'
    zeg("gotit", 68.3, gain=2)
    for k, n in enumerate(["hahaHAAA", "hehehe", "hahaha", "fijn_haha"]):
        geluid(n, 61.45 + k * 0.12, gain=-4, pan=(-0.6, 0.6, -0.3, 0.3)[k], verb=0.3)

    # ── outro (40-41): de afsluiter, droog
    zeg("wedstrijd", 70.2, verb=0.08, mag_over_zang=True)

    # muziek dempen onder de spraak (niet onder de zaal)
    duck = np.zeros(len(muziek) + 6 * SR, np.float32)
    for a, b in spraak:
        duck[int(a * SR):int(b * SR)] = 1
    from scipy.ndimage import maximum_filter1d, uniform_filter1d
    duck = uniform_filter1d(maximum_filter1d(duck, int(0.2 * SR)), int(0.06 * SR))[: len(muziek)]
    m = muziek * (1 - 0.45 * duck)[:, None]
    for ch, p in ((0, -1.0), (1, 1.0)):
        ev.append(Event(t=0, x=m[:, ch], pan=p, gain_db=-6, meta=dict(kind="muziek")))
    x = render(ev, tail=1.5, verb_level=0.25)
    meet = master(x, OUT / "the_future_is_here_6")
    (OUT / "events.json").write_text(json.dumps([dict(t=e.t, dur=len(e.x) / SR, **e.meta) for e in ev], ensure_ascii=False))
    print(f"klaar: {OUT / 'the_future_is_here_6.mp3'}  ({len(muziek) / SR:.0f}s, in {meet['input_i']} LUFS)")
    print("over de zang heen:", botsing or "niets")


if __name__ == "__main__":
    main()

"""
"The Future Is Here" 2.0 — POM × AI Report, als medley.

Trance (120) → versnelde timelapse → gabber (170) → tapestop, stilte, lachje →
pianoballade (76) → omgekeerde galm → slotrefrein → afsluiter.
Muziek eerst; de stemmen volgen het grid van elke sectie.

    PYTHONPATH=src:. python -m supercut.clip.pom2
"""
from __future__ import annotations

import json
import subprocess
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

import numpy as np

from ..audio import SR, level, write_wav
from ..corpus import ROOT
from ..laughs import load_mp3, precise
from ..mix import Event, f0, highpass, master, pitch, render, stretch
from . import fx

V1 = ROOT / "output" / "clip" / "pom"
OUT = ROOT / "output" / "clip" / "pom2"
POM = json.load(open(ROOT / "output" / "clip" / "pom_scores.json"))
AIR = json.load(open(ROOT / "output" / "clip" / "aireport_scores.json"))

# naam → (bron, index, deel). POM-regels uit v1 worden hergebruikt (al exact geknipt).
NIEUW = {
    "toekomst_alex": (AIR, 225, None), "binnengekomen": (AIR, 2093, "hier is de toekomst net binnengekomen"),
    "scifi": (AIR, 2919, None), "feeling": (AIR, 1701, "I'm feeling the AGI"), "slaven": (AIR, 2389, None),
    "moord": (AIR, 987, "rijdende potentiële moordmachines"), "panda": (AIR, 2407, None),
    "circus": (AIR, 996, None), "doomers": (AIR, 284, None), "gotit": (AIR, 1541, "we zijn er, AGI, we got it"),
    "timelapse": (AIR, 2904, None), "bang": (AIR, 2325, None), "einde": (AIR, 855, "hoe erg zijn we al bij het einde van de mensheid"),
    "redden": (AIR, 279, None), "bizar_w": (AIR, 2918, None), "wedstrijd": (AIR, 2556, None),
    "superint": (AIR, 1391, "over drie jaar hebben we superintelligentie"),
}
V1_TRIM = {"daar": 4, "taxi": 1, "hou": 5, "tegenvallen": 6}
WOORDEN = {"circus": (0, 7), "panda": (0, 4), "doomers": (25, 29)}        # STT-uitlijning pakte te veel: alleen deze woorden


def precise_cache(lijnen: dict, d, pad=(8, 8)) -> dict:
    """{naam: (bron, index, deel)} → {naam: dict(x, w, lead)}; exact geknipt via STT, gecachet in map d."""
    d.mkdir(parents=True, exist_ok=True)

    def één(kv):
        naam, (bron, n, deel) = kv
        p = d / f"{naam}.wav"
        if not p.exists():
            s = bron[n]
            r = precise(s["url"], s["start"], s["end"], deel or s["text"], pad=pad)
            if r is None:
                print("  ! niet gevonden:", naam)
                return naam, None
            write_wav(p, r[0])
            p.with_suffix(".json").write_text(json.dumps(r[1], ensure_ascii=False))
        return naam, (load_mp3(p), json.load(open(p.with_suffix(".json"))))

    with ThreadPoolExecutor(2) as ex:
        out = {k: v for k, v in ex.map(één, lijnen.items()) if v}
    C = {}
    for k, (x, w) in out.items():
        y, lead = fx.zacht(x)
        sh = 0.07 - lead
        C[k] = dict(x=level(highpass(y, 90), -19), w=[(t, s - sh, e - sh) for t, s, e in w], lead=lead)
    return C


def clips() -> dict:
    d = OUT / "clips"
    d.mkdir(parents=True, exist_ok=True)

    def één(kv):
        naam, (bron, n, deel) = kv
        p = d / f"{naam}.wav"
        if not p.exists():
            s = bron[n]
            r = precise(s["url"], s["start"], s["end"], deel or s["text"], pad=(8, 8))
            if r is None:
                print("  ! niet gevonden:", naam)
                return naam, None
            write_wav(p, r[0])
            p.with_suffix(".json").write_text(json.dumps(r[1], ensure_ascii=False))
        return naam, (load_mp3(p), json.load(open(p.with_suffix(".json"))))

    with ThreadPoolExecutor(2) as ex:
        out = {k: v for k, v in ex.map(één, NIEUW.items()) if v}
    for p in (V1 / "clips").glob("*.wav"):
        out[p.stem] = (load_mp3(p), json.load(open(p.with_suffix(".json"))))
    C = {}
    for k, (x, w) in out.items():
        if k in V1_TRIM:
            a = w[V1_TRIM[k]][1] - 0.07
            x = x[int(a * SR):]
            w = [(t, s - a, e - a) for t, s, e in w[V1_TRIM[k]:]]
        if k in WOORDEN:
            i0, i1 = WOORDEN[k]
            i1 = i1 % len(w)
            a = max(0.0, w[i0][1] - 0.07)
            x = x[int(a * SR):int((w[i1][2] + 0.16) * SR)]
            w = [(t, s - a, e - a) for t, s, e in w[i0:i1 + 1]]
        y, lead = fx.zacht(x)
        sh = 0.07 - lead
        C[k] = dict(x=level(highpass(y, 90), -19), w=[(t, s - sh, e - sh) for t, s, e in w], lead=lead)
    return C


def stereo(path) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).copy()


def maten(m: np.ndarray, bpm: float, fase: float, van: int, tot: int) -> np.ndarray:
    bar = 4 * 60 / bpm
    return m[int((fase + van * bar) * SR): int((fase + tot * bar) * SR)].copy()


@dataclass
class Sectie:
    t: float          # globale start
    bpm: float

    def at(self, maat: float, tel: float = 0.0) -> float:
        return self.t + (maat * 4 + tel) * 60 / self.bpm


def main():
    C = clips()
    print(f"{len(C)} regels")
    trance = stereo(V1 / "instrumentaal.mp3")
    hard = stereo(OUT / "hardcore.mp3")
    bal = stereo(OUT / "ballade.mp3")
    lach = sorted((OUT / "lachjes").glob("l*.wav"))
    L = [level(highpass(load_mp3(p), 90), -24) for p in lach]
    L.sort(key=lambda x: -len(x))

    bed: list[tuple[float, np.ndarray]] = []
    ev: list[Event] = []
    spraak: list[tuple[float, float]] = []

    def muziek(t, x, gain=0.0):
        bed.append((t, x * 10 ** (gain / 20)))
        return t + len(x) / SR

    def zeg(naam, t, pan=0.0, gain=0.0, verb=0.08, dub=False, x=None, duck=True):
        c = C.get(naam)
        if c is None and x is None:
            print("  ontbreekt:", naam)
            return t
        y = c["x"] if x is None else x
        t0 = t - (c["lead"] if x is None else 0)
        ev.append(Event(t=t0, x=y, pan=pan, gain_db=gain, verb=verb, meta=dict(kind="zin", naam=naam)))
        if dub:                                          # brede verdubbeling i.p.v. links/rechts-pingpong
            for p, d in ((-0.85, 0.013), (0.85, 0.021)):
                ev.append(Event(t=t0 + d, x=y, pan=p, gain_db=gain - 9, verb=verb + 0.1, meta=dict(kind="dub")))
        if duck:
            spraak.append((t0, t0 + len(y) / SR))
        return t0 + len(y) / SR

    def stuk(naam, i0, i1, extra=0.04):
        c = C[naam]
        a = c["w"][i0][1] - 0.015 if i0 else 0.0
        b = c["w"][i1][2] + extra
        y = c["x"][int(max(0, a) * SR):int(b * SR)].copy()
        f = int(0.005 * SR)
        y[:f] *= np.linspace(0, 1, f)
        y[-f * 3:] *= np.linspace(1, 0, f * 3)
        return y

    fu = stuk("hier", 0, 1, extra=-0.25)                 # "The fu-"
    here = stuk("hier", 3, 3, extra=0.1)

    def stotter(s: Sectie, maat, tellen=4, start_tel=0.0, deling=(1, 2, 4, 4), hz=(500, 1500, 5000, 16000), x=fu, gain=-1):
        """Bouw: per tel dichter (kwart → achtste → zestiende) en het filter gaat open."""
        for k in range(tellen):
            n = deling[min(k, len(deling) - 1)]
            for j in range(n):
                y = x[: int(min(len(x), 60 / s.bpm / n * SR * 0.92))]
                y = fx.sweep(y, hz[min(k, len(hz) - 1)], hz[min(k, len(hz) - 1)] * 1.01)
                ev.append(Event(t=s.at(maat, start_tel + k + j / n), x=y, gain_db=gain + 3 * k / tellen, verb=0.06,
                                meta=dict(kind="stotter")))

    def akkoord(t, noten, duur, gain=-5):
        h = stretch(here, duur / (len(here) / SR))
        g = f0(h) or 150.0
        for k, hz in enumerate(noten):
            while hz / g > 1.5:
                hz /= 2
            while g / hz > 1.5:
                hz *= 2
            ev.append(Event(t=t - 0.02, x=level(pitch(h, 12 * np.log2(hz / g)), -21), pan=(-0.55, 0.0, 0.55)[k],
                            gain_db=gain, verb=0.4, meta=dict(kind="akkoord")))

    A, F, G = (220.0, 277.18, 329.63), (220.0, 293.66, 349.23), (196.0, 246.94, 293.66)   # A, Dm, G (uit v1-analyse)

    def lachje(t, k, gain=0.0, pan=0.0, verb=0.15):
        ev.append(Event(t=t, x=L[k % len(L)], gain_db=gain, pan=pan, verb=verb, meta=dict(kind="lach")))

    def refrein(s: Sectie, slot=False):
        zeg("hier", s.at(0), gain=1, dub=True)
        zeg("alweer", s.at(1), dub=True)
        akkoord(s.at(1, 2), A, 1.0)
        zeg("feeling" if not slot else "gotit", s.at(2), gain=1)
        stotter(s, 2, tellen=2, start_tel=2, deling=(2, 4), hz=(2000, 16000))
        zeg("hier", s.at(3), gain=1, dub=True)
        akkoord(s.at(3, 2), A, 1.0)
        zeg("hier", s.at(4), gain=1, dub=True)
        zeg("alweer", s.at(5), dub=True)
        akkoord(s.at(5, 2), F, 1.0)
        stotter(s, 6, tellen=4, deling=(1, 2, 4, 8), hz=(700, 2500, 7000, 16000))
        zeg("hier", s.at(7), gain=1, dub=True)
        akkoord(s.at(7, 2), G, 1.0, gain=-3 if slot else -5)
        zeg("garbage", s.at(7, 2), gain=5, x=stretch(C["garbage"]["x"], 1.2))
        if slot:
            for k in range(4):                           # een zaal die lacht
                lachje(s.at(7, 3.2) + k * 0.13, k, gain=-3, pan=(-0.5, 0.5, -0.2, 0.2)[k], verb=0.3)
        else:
            lachje(s.at(7, 3.6), 1, gain=-2)

    # ── 0. cold open: droog, zonder muziek
    t = 0.4
    t = zeg("toekomst_alex", t, verb=0.05, duck=False) + 0.35

    # ── 1. intro: trance maat 0-3, filter gaat open
    s = Sectie(t, 120)
    muziek(t, fx.sweep(maten(trance, 120, 0.05, 0, 4), 250, 18000, curve=2.5))
    stotter(s, 2, tellen=4, deling=(1, 1, 2, 4), hz=(400, 900, 2500, 8000), gain=-3)
    stotter(s, 3, tellen=2, start_tel=0, deling=(4, 8), hz=(9000, 16000), gain=0)
    zeg("muziek", s.at(3, 2.6), gain=2)
    t = s.at(4)

    # ── 2. couplet: trance 8-15, 'komen'-rijm over twee shows
    s = Sectie(t, 120)
    muziek(t, maten(trance, 120, 0.05, 8, 16))
    zeg("goedkomen", s.at(0)); zeg("vooruit", s.at(2), pan=0.1)
    lachje(s.at(3, 3.3), 3, gain=-6, pan=-0.4)
    zeg("binnengekomen", s.at(4)); zeg("scifi", s.at(6), pan=-0.1)
    t = s.at(8)

    # ── 3. pre: trance 24-27
    s = Sectie(t, 120)
    muziek(t, maten(trance, 120, 0.05, 24, 28))
    zeg("kwaad", s.at(0)); zeg("onzin", s.at(1)); zeg("wtf_hier", s.at(2))
    hstot = here[: int(0.24 * SR)]
    for k, st in enumerate((0, 2, 3, 5, 7, 8, 10, 12)):
        ev.append(Event(t=s.at(3, k / 2), x=pitch(hstot, st), gain_db=-2 + k * 0.4, verb=0.12, meta=dict(kind="stotter")))
    t = s.at(4)

    # ── 4. refrein 1: meteen de grote drop (trance 56-63)
    s = Sectie(t, 120)
    muziek(t, maten(trance, 120, 0.05, 56, 64))
    refrein(s)
    t = s.at(8)

    # ── 5. versnelde timelapse: trance 64-65 versnelt van 120 naar 170
    s = Sectie(t, 120)
    ramp = fx.varispeed(maten(trance, 120, 0.05, 64, 66), 1.0, 170 / 120 * 1.15)
    muziek(t, ramp)
    zeg("timelapse", t + 0.5, gain=2)
    t += len(ramp) / SR

    # ── 6. gabber 170: machines, zo dicht mogelijk op halve maten gepakt; de muziek duurt zo lang als de regels
    s = Sectie(t, 170)
    bar = 4 * 60 / 170
    vrij, half = s.at(0), bar / 2
    for naam, g in (("feed", 2), ("slot", 2), ("moord", 2), ("slaven", 2), ("doomers", 2),
                    ("panda", 2), ("circus", 2), ("superint", 2), ("gotit", 3)):
        k = np.ceil((vrij - s.t) / half - 1e-6)
        vrij = zeg(naam, s.t + k * half, gain=g, verb=0.05) + 0.05
    m_robot = int(np.ceil((vrij - s.t) / bar))
    robot = stuk("robots", -1, -1, extra=0.0)
    for j in range(8):
        ev.append(Event(t=s.at(m_robot, j / 2), x=pitch(robot, -3 if j % 2 else 0, formant=False), gain_db=-1,
                        meta=dict(kind="stotter")))
    hc = fx.tapestop(maten(hard, 170, 0.05, 0, m_robot + 1), dur=0.7)
    muziek(t, hc, gain=-1)
    t += len(hc) / SR

    # ── 7. stilte, één lachje
    t += 0.9
    lachje(t, 0, gain=-1, verb=0.08)
    t += len(L[0]) / SR + 0.5

    # ── 8. ballade 76: de kwetsbare kant
    s = Sectie(t, 76)
    b = maten(bal, 76, 0.07, 0, 6)
    b[-int(1.2 * SR):] *= np.linspace(1, 0.4, int(1.2 * SR))[:, None]
    muziek(t, b, gain=2)
    vrij = s.at(0, 1)
    for naam, rust in (("bang", 0.8), ("onrust", 0.4), ("rust", 1.2), ("einde", 0.6), ("redden", 0.9), ("hou", 0)):
        k = np.ceil((vrij - s.t) / (60 / 76) - 1e-6)      # op een tel
        vrij = zeg(naam, s.at(0, k), verb=0.3) + rust
    t = max(s.at(6), vrij)

    # ── 9. omgekeerde galm → slotrefrein
    swell = fx.galm_terug(here, dur=2.0)
    ev.append(Event(t=t, x=swell, gain_db=0, meta=dict(kind="swell")))
    sw = Sectie(t, 120)
    stotter(sw, 0, tellen=4, deling=(2, 4, 8, 8), hz=(800, 3000, 9000, 16000), gain=-2)
    t += 2.0
    s = Sectie(t, 120)
    muziek(t, maten(trance, 120, 0.05, 56, 64), gain=1)
    refrein(s, slot=True)
    t = s.at(8)

    # ── 10. outro
    s = Sectie(t, 120)
    o = maten(trance, 120, 0.05, 80, 82)
    o = fx.sweep(o, 16000, 300, curve=0.6) * np.linspace(1, 0, len(o))[:, None] ** 1.5
    muziek(t, o)
    zeg("hier", s.at(0), verb=0.3)
    zeg("verdeeld", s.at(1), verb=0.3)
    t = s.at(2) + 0.5
    t = zeg("wedstrijd", t, verb=0.08, duck=False) + 0.25
    lachje(t, 2, gain=-4)

    # ── muziekbed + ducking
    n = int((max(e.end for e in ev) + 2) * SR)
    m = np.zeros((n, 2), np.float32)
    for t0, x in bed:
        i = int(t0 * SR)
        m[i:i + len(x)] += x[: n - i]
    duck = np.zeros(n, np.float32)
    for a, b_ in spraak:
        duck[int(a * SR):int(b_ * SR)] = 1
    from scipy.ndimage import maximum_filter1d, uniform_filter1d
    duck = uniform_filter1d(maximum_filter1d(duck, int(0.25 * SR)), int(0.08 * SR))
    m *= (1 - 0.4 * duck)[:, None]
    for ch, p in ((0, -1.0), (1, 1.0)):
        ev.append(Event(t=0, x=m[:, ch], pan=p, gain_db=-9, meta=dict(kind="muziek")))
    x = render(ev, tail=1.0, verb_level=0.3)
    meet = master(x, OUT / "the_future_is_here_2")
    (OUT / "events.json").write_text(json.dumps([dict(t=e.t, dur=len(e.x) / SR, **e.meta) for e in ev], ensure_ascii=False))
    print(f"klaar: {OUT / 'the_future_is_here_2.mp3'}  ({n / SR:.0f}s, in {meet['input_i']} LUFS)")


if __name__ == "__main__":
    main()

"""
"The Future Is Here" 3.0 — POM ARENA EDITION (143 BPM, de tempo en toonsoort van de POM-tune).

cold open → tv-nieuws → de echte POM-tune → arena-opbouw → DROP met gezongen bigtech-woorden
→ break → duistere hardstyle → toonsoort omhoog, slotdrop → POM-tune-outro.

    PYTHONPATH=src:. python -m supercut.clip.pom3
"""
from __future__ import annotations

import json
import subprocess

import numpy as np

from ..audio import SR, level
from ..corpus import ROOT
from ..laughs import load_mp3
from ..mix import Event, f0, highpass, master, pitch, render, stretch
from . import fx
from .pom2 import clips
from .zing import akkoord, hz, zing

OUT = ROOT / "output" / "clip" / "pom3"
BPM = 143
MAAT = 4 * 60 / BPM
TEL = MAAT / 4


def stereo(path) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).copy()


def maten(m, fase, van, tot):
    return m[int((fase + van * MAAT) * SR): int((fase + tot * MAAT) * SR)].copy()


def akkoorden(m: np.ndarray) -> list[tuple[int, int]]:
    """Akkoord per maat van een (al geknipt) muziekstuk."""
    from scipy.signal import resample_poly
    mono = resample_poly(m.mean(1), 147, 320)          # 48k → 22.05k
    n = int(MAAT * 22050)
    return [akkoord(mono[k * n:(k + 1) * n]) for k in range(max(1, len(mono) // n))]


class Sectie:
    def __init__(self, t, akk=None):
        self.t, self.akk = t, akk or []

    def at(self, maat, tel=0.0):
        return self.t + maat * MAAT + tel * TEL


def main():
    C = clips()
    W = {}
    for p in sorted((OUT / "woorden").glob("*_0.wav")):
        W[p.stem[:-2]] = [load_mp3(q) for q in sorted((OUT / "woorden").glob(p.stem[:-2] + "_*.wav"))]
    S = {p.stem.split("_", 1)[1].removeprefix("POM_"): level(highpass(load_mp3(p), 80), -21) for p in (OUT / "sounds").glob("*.mp3")}
    FX = {p.stem: load_mp3(p) for p in (OUT / "sfx").glob("*.mp3")}
    tune = stereo(sorted((OUT / "sounds").glob("11_*"))[0])
    nieuws, arena, duister = (stereo(OUT / f"{n}.mp3") for n in ("nieuws", "arena", "duister"))

    bed, ev, spraak = [], [], []

    def muziek(t, x, gain=0.0):
        bed.append((t, x * 10 ** (gain / 20)))
        return t + len(x) / SR

    def zeg(naam, t, pan=0.0, gain=0.0, verb=0.08, dub=False, x=None, duck=True):
        c = C.get(naam)
        y = c["x"] if x is None else x
        t0 = t - (c["lead"] if x is None else 0)
        ev.append(Event(t=t0, x=y, pan=pan, gain_db=gain, verb=verb, meta=dict(kind="zin", naam=naam)))
        if dub:
            for p, d in ((-0.85, 0.013), (0.85, 0.021)):
                ev.append(Event(t=t0 + d, x=y, pan=p, gain_db=gain - 9, verb=verb + 0.1, meta=dict(kind="dub")))
        if duck:
            spraak.append((t0, t0 + len(y) / SR))
        return t0 + len(y) / SR

    def geluid(naam, t, gain=0.0, pan=0.0, verb=0.1, kind="inbetween"):
        ev.append(Event(t=t, x=S[naam] if naam in S else FX[naam], gain_db=gain, pan=pan, verb=verb,
                        meta=dict(kind=kind, naam=naam)))

    def stuk(naam, i0, i1, extra=0.04):
        c = C[naam]
        a = c["w"][i0][1] - 0.015 if i0 else 0.0
        y = c["x"][int(max(0, a) * SR):int((c["w"][i1][2] + extra) * SR)].copy()
        f = int(0.005 * SR)
        y[:f] *= np.linspace(0, 1, f)
        y[-f * 3:] *= np.linspace(1, 0, f * 3)
        return y

    fu, here = stuk("hier", 0, 1, extra=-0.25), stuk("hier", 3, 3, extra=0.1)

    # ── woordmelodie: hardstyle-ritme 3-3-2 (achtsten), tonen uit het akkoord van de maat
    RITME = [0, 3, 6, 8, 11, 14]                        # posities in achtsten over 2 maten
    TRAP = [(0, 4), (7, 3), (4, 3), (0, 4), (7, 3), (4, 4)]   # (interval vanaf grondtoon, octaaf)

    def riff(s: Sectie, maat, woorden, transpose=0, gain=0.0, octaaf=0):
        for k, pos in enumerate(RITME):
            nxt = RITME[k + 1] if k + 1 < len(RITME) else 16
            mt = maat + pos // 8
            r, terts = s.akk[min(mt, len(s.akk) - 1)] if s.akk else (10, 3)
            iv, octv = TRAP[k]
            iv = {4: terts}.get(iv, iv)
            woord = woorden[k % len(woorden)]
            x = W[woord][k % len(W[woord])]
            y = zing(x, hz((r + iv + transpose) % 12, octv + octaaf - (1 if (r + iv) % 12 > 7 else 0)),
                     (nxt - pos) * TEL / 2 * 0.86)
            t = s.at(maat, pos / 2)
            ev.append(Event(t=t, x=y, gain_db=gain, verb=0.12, meta=dict(kind="woord", woord=woord)))
            for p, d in ((-0.7, 0.011), (0.7, 0.017)):    # breed, zoals een gestapelde vocal chop
                ev.append(Event(t=t + d, x=y, pan=p, gain_db=gain - 7, verb=0.2, meta=dict(kind="dub")))

    def stotter(s, maat, tellen=4, start_tel=0.0, deling=(1, 2, 4, 4), hzs=(500, 1500, 5000, 16000), x=None, gain=-1):
        x = fu if x is None else x
        for k in range(tellen):
            n = deling[min(k, len(deling) - 1)]
            for j in range(n):
                y = fx.sweep(x[: int(min(len(x), TEL / n * SR * 0.92))], hzs[min(k, len(hzs) - 1)],
                             hzs[min(k, len(hzs) - 1)] * 1.01)
                ev.append(Event(t=s.at(maat, start_tel + k + j / n), x=y, gain_db=gain + 3 * k / tellen, verb=0.06,
                                meta=dict(kind="stotter")))

    def harmonie(t, r, terts, duur, gain=-5, transpose=0):
        h = stretch(here, duur / (len(here) / SR))
        g = f0(h) or 150.0
        for k, iv in enumerate((0, terts, 7)):
            f = hz((r + iv + transpose) % 12, 3)
            while f / g > 1.5:
                f /= 2
            while g / f > 1.5:
                f *= 2
            ev.append(Event(t=t - 0.02, x=level(pitch(h, 12 * np.log2(f / g)), -21), pan=(-0.55, 0.0, 0.55)[k],
                            gain_db=gain, verb=0.4, meta=dict(kind="akkoord")))

    def knal(t, gain=0.0):                              # drop-moment: impact + arena + airhorn
        ev.append(Event(t=t - 0.03, x=FX["impact"], gain_db=gain - 2, meta=dict(kind="sfx")))
        for ch, p in ((0, -0.8), (1, 0.8)):
            ev.append(Event(t=t + 0.05, x=FX["roar"], pan=p, gain_db=gain - 7, verb=0.1, meta=dict(kind="sfx")))
        ev.append(Event(t=t + MAAT * 2, x=FX["airhorn"], gain_db=gain - 10, verb=0.2, meta=dict(kind="sfx")))

    A = ["Google", "Apple", "Facebook", "Amazon", "Netflix", "Spotify"]
    B = ["TikTok", "Twitter", "Uber", "Blendle", "NOS", "Trump"]
    D = ["journalisten", "Silicon_Valley", "Amerika", "Nederland", "journalisten", "Trump"]

    # ── 0. cold open
    t = 0.4
    t = zeg("toekomst_alex", t, verb=0.05, duck=False) + 0.3

    # ── 1. tv-nieuws: koppen
    geluid("sting", t - 0.1, gain=-6, kind="sfx")
    nw = maten(nieuws, 0.065, 0, 7)
    s = Sectie(t, akkoorden(nw))
    muziek(t, nw, gain=1)
    zeg("scifi", s.at(1)); zeg("binnengekomen", s.at(3)); zeg("feeling", s.at(5))
    for k, w in enumerate(["NOS", "Google", "Apple", "Trump"]):     # stabs op de orkestslagen
        ev.append(Event(t=s.at(k * 2 if k < 3 else 6, 0), x=zing(W[w][0], hz(s.akk[min(k * 2, 6)][0], 3), TEL * 0.9),
                        gain_db=-5, verb=0.25, meta=dict(kind="woord")))
    t = s.at(7)

    # ── 2. de echte POM-tune (zelfde tempo), met een zaal die het herkent
    ev.append(Event(t=t - 0.02, x=FX["impact"], gain_db=-6, meta=dict(kind="sfx")))
    tn = maten(tune, 0.18, 0, 4)
    tn[-int(0.4 * SR):] *= np.linspace(1, 0, int(0.4 * SR))[:, None]
    muziek(t, tn, gain=2)
    geluid("verwachting", t + MAAT * 1.5, gain=-10, kind="sfx")
    geluid("hahaHAAA", t + MAAT * 3.3, gain=0)
    t += 4 * MAAT

    # ── 3. arena-opbouw (arena 0-7): woorden fluisterend in de riff, stotters, riser
    op = maten(arena, 0.055, 0, 8)
    s = Sectie(t, akkoorden(op))
    muziek(t, fx.sweep(op, 400, 18000, curve=1.6))
    zeg("goedkomen", s.at(0)); zeg("vooruit", s.at(2))
    riff(s, 4, A, gain=-6)
    stotter(s, 6, tellen=4, deling=(2, 4, 4, 8), hzs=(800, 2500, 7000, 16000))
    ev.append(Event(t=s.at(5), x=FX["riser"], gain_db=-8, meta=dict(kind="sfx")))
    geluid("verwachting", s.at(5), gain=-9, kind="sfx")
    t = s.at(7, 3)                                       # laatste tel: stilte + de vraag
    zeg("wtf_hier", t - 0.6, gain=3, duck=False)
    t = s.at(8) + 0.35

    # ── 4. DROP 1 (arena 16-31)
    dr = maten(arena, 0.055, 16, 32)
    s = Sectie(t, akkoorden(dr))
    muziek(t, dr)
    knal(t)
    riff(s, 0, A); riff(s, 2, B)
    zeg("hier", s.at(4), gain=2, dub=True); geluid("hey", s.at(4, 3), gain=-8, kind="sfx")
    zeg("alweer", s.at(5), gain=1, dub=True)
    harmonie(s.at(5, 2), *s.akk[5], TEL * 2)
    riff(s, 6, A, octaaf=1)
    geluid("hahaHAAA", s.at(7, 3), gain=1)
    zeg("feeling", s.at(8), gain=2)
    riff(s, 10, B)
    zeg("garbage", s.at(12), gain=5, x=stretch(C["garbage"]["x"], 1.2))
    geluid("hehehe", s.at(13), gain=0, pan=0.3)
    riff(s, 14, A)
    zeg("hier", s.at(15, 2), gain=2, dub=True)
    t = s.at(16)

    # ── 5. break (arena 8-15): de kwetsbare kant, adem
    br = maten(arena, 0.055, 8, 16)
    br[-int(MAAT * SR):] = fx.tapestop(br[-int(MAAT * SR):], dur=0.5)[: int(MAAT * SR)]
    s = Sectie(t, akkoorden(br))
    muziek(t, fx.sweep(br, 16000, 900, curve=0.5), gain=1)
    geluid("adem", s.at(0, 1), gain=-2, verb=0.3)
    zeg("bang", s.at(1), verb=0.3); zeg("onrust", s.at(3), verb=0.3); zeg("rust", s.at(5), verb=0.35)
    zeg("hou", s.at(7), verb=0.5, duck=False)
    t = s.at(8) + 0.25

    # ── 6. duistere hardstyle: machines, sinistere woordmelodie
    zeg("timelapse", t, gain=2, duck=False)
    geluid("glitch", t + 2.0, gain=-6, kind="sfx")
    t += 2.6
    du = maten(duister, 0.475, 0, 12)
    s = Sectie(t, akkoorden(du))
    muziek(t, fx.tapestop(du, dur=0.8), gain=-1)
    geluid("get_the_fuck", t - 0.1, gain=1)
    ev.append(Event(t=t, x=FX["impact"], gain_db=-4, meta=dict(kind="sfx")))
    riff(s, 2, D, transpose=0, gain=-1, octaaf=-1)
    zeg("moord", s.at(4), gain=2); zeg("slaven", s.at(5, 2), gain=2)
    zeg("doomers", s.at(7), gain=2); riff(s, 8, D, gain=-2, octaaf=-1)
    zeg("superint", s.at(10), gain=2)
    t = s.at(12) + 0.6

    # ── 7. callback in stilte, toonsoort omhoog, slotdrop
    t = zeg("toekomst_alex", t, verb=0.15, duck=False) + 0.15
    ev.append(Event(t=t - 1.2, x=fx.galm_terug(here, dur=1.2), meta=dict(kind="swell")))
    dr2 = fx._mono(lambda x: pitch(x, 2, formant=False))(maten(arena, 0.055, 16, 32))
    s = Sectie(t, akkoorden(dr2))
    muziek(t, dr2, gain=1)
    knal(t, gain=2)
    riff(s, 0, A, octaaf=1); riff(s, 2, B)
    zeg("hier", s.at(4), gain=2, dub=True); geluid("hey", s.at(4, 3), gain=-6, kind="sfx")
    zeg("alweer", s.at(5), gain=1, dub=True); harmonie(s.at(5, 2), *s.akk[5], TEL * 2, gain=-3)
    riff(s, 6, A, octaaf=1)
    zeg("gotit", s.at(8), gain=3); geluid("fijn_haha", s.at(9, 2), gain=-1)
    riff(s, 10, B, octaaf=1)
    zeg("garbage", s.at(12), gain=5, x=stretch(C["garbage"]["x"], 1.2))
    for k, n in enumerate(["hahaHAAA", "hehehe", "hahaha", "fijn_haha"]):
        geluid(n, s.at(13) + k * 0.15, gain=-2, pan=(-0.6, 0.6, -0.3, 0.3)[k], verb=0.3)
    riff(s, 14, A, octaaf=1)
    zeg("hier", s.at(15, 2), gain=3, dub=True)
    t = s.at(16)

    # ── 8. outro: het einde van de echte POM-tune, en de afsluiter
    tn = tune[-int(6 * MAAT * SR):].copy()
    muziek(t, tn, gain=1)
    zeg("verdeeld", t + MAAT, verb=0.3)
    zeg("wedstrijd", t + MAAT * 3, verb=0.12)
    geluid("Mooi", t + MAAT * 5.2, gain=0)

    # ── muziekbed + ducking (alleen onder gesproken zinnen)
    n = int((max(e.end for e in ev) + 1.5) * SR)
    m = np.zeros((n, 2), np.float32)
    for t0, x in bed:
        i = int(t0 * SR)
        m[i:i + len(x)] += x[: n - i]
    duck = np.zeros(n, np.float32)
    for a, b in spraak:
        duck[int(a * SR):int(b * SR)] = 1
    from scipy.ndimage import maximum_filter1d, uniform_filter1d
    duck = uniform_filter1d(maximum_filter1d(duck, int(0.25 * SR)), int(0.08 * SR))
    m *= (1 - 0.4 * duck)[:, None]
    for ch, p in ((0, -1.0), (1, 1.0)):
        ev.append(Event(t=0, x=m[:, ch], pan=p, gain_db=-8, meta=dict(kind="muziek")))
    x = render(ev, tail=1.0, verb_level=0.28)
    meet = master(x, OUT / "the_future_is_here_3")
    (OUT / "events.json").write_text(json.dumps([dict(t=e.t, dur=len(e.x) / SR, **e.meta) for e in ev], ensure_ascii=False))
    print(f"klaar: {OUT / 'the_future_is_here_3.mp3'}  ({n / SR:.0f}s, in {meet['input_i']} LUFS)")


if __name__ == "__main__":
    main()

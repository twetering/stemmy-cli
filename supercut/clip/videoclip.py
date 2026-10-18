"""
Aflevering → videoclip, stap 3 (beeld) — generiek. Leest de voorbereiding van de aflevering
(supercut.clip.aflevering) en de partituur van het lied (events.json + lied.json).

  · Elke zin en elk los woord: het échte, volledige frame van precies dat moment in S12E05
    (wie praat, praat echt; de anderen reageren zoals ze toen echt deden).
  · Daartussen: het drieluik samengesteld uit drie stille luistermomenten, met de exact gemeten
    naden van de bron (geen strookjes). In de refreinen knikken alle drie op de beat
    (hun échte knikken, getimewarpt).

    PYTHONPATH=src:. python -m supercut.clip.videoclip <afleveringsmap> <clipmap> [--stills]
"""
from __future__ import annotations

import argparse
import json
import random
import subprocess

import numpy as np
from pathlib import Path
from PIL import Image

from ..corpus import ROOT

FPS = 25
SRC: Path = None
W = H = 0
PANEEL: dict = {}
BPM = FASE = MAAT = TEL = 0.0
REFREIN: list = []


class Lezer:
    """Bronbeeld vanaf `t0` (sec), gecropt op een paneel of volledig, met optionele tijdmapping."""

    def __init__(self, t0: float, x0: int = 0, w: int | None = None, mapping: np.ndarray | None = None):
        self.t0, self.x0, self.w, self.mapping = t0, x0, w or W, mapping      # breedte pas bij gebruik (W is dan bekend)
        self.p, self.cur, self.cur_t, self.i = None, None, None, 0

    def frame(self, dt: float | None = None):
        """dt = tijd sinds het begin van de knip (klok van de clip), zodat verborgen frames niet verschuiven."""
        i = self.i if dt is None else int(round(dt * FPS))
        want = self.t0 + i / FPS if self.mapping is None else self.mapping[min(max(i, 0), len(self.mapping) - 1)]
        self.i = i + 1
        if self.p is None:
            start = want - 0.04
            self.p = subprocess.Popen(["ffmpeg", "-v", "error", "-ss", f"{start:.3f}", "-i", str(SRC), "-vf", "fps=50",
                                       "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
            self.cur_t = start - 0.02
        n = W * H * 3                                   # altijd het hele frame; paneel exact in numpy
        while self.cur is None or self.cur_t + 0.02 <= want:
            b = self.p.stdout.read(n)
            if len(b) < n:
                break
            self.cur = np.frombuffer(b, np.uint8).reshape(H, W, 3)[:, self.x0:self.x0 + self.w]
            self.cur_t += 0.02
        return self.cur

    def close(self):
        if self.p:
            self.p.kill()
            self.p = None


class Spoor:
    def __init__(self):
        self.cuts, self.k, self.lezer = [], None, None

    def knip(self, a, b, maak):
        self.cuts.append((a, b, maak))

    def frame(self, t):
        for k, (a, b, maak) in enumerate(self.cuts):
            if a - 1e-4 <= t < b - 1e-4:
                if self.k != k:
                    if self.lezer:
                        self.lezer.close()
                    self.k, self.lezer = k, maak()
                return self.lezer.frame(t - a)
        return None


def knik_mapping(t0, t1, bron, knikken):
    ks = [k for k in knikken if bron[0] + 0.5 <= k <= bron[1] - 0.5]
    au, ab = [t0], [bron[0]]
    t_u = t0 + max(1, round((ks[0] - bron[0]) / TEL)) * TEL if ks else t1
    for j, k in enumerate(ks):
        au.append(t_u)
        ab.append(k)
        if j + 1 < len(ks):
            t_u += max(1, round((ks[j + 1] - k) / TEL)) * TEL
    au.append(au[-1] + bron[1] - ab[-1])
    ab.append(bron[1])
    return np.interp(np.arange(t0, t1, 1 / FPS), au, ab)


def main():
    global SRC, W, H, PANEEL, BPM, FASE, MAAT, TEL, REFREIN
    ap = argparse.ArgumentParser()
    ap.add_argument("afl", type=Path)
    ap.add_argument("clip", type=Path)
    ap.add_argument("--stills", action="store_true")
    a = ap.parse_args()
    AFL, OUT = a.afl, a.clip
    SRC = AFL / "video.mp4"
    pan = json.load(open(AFL / "panelen.json"))
    W, H = pan["breedte"], pan["hoogte"]
    lied = json.load(open(OUT / "lied.json"))
    PANEEL = {k: tuple(v) for k, v in pan["wie"].items() if k in lied.get("personen", pan["wie"])}
    # alleen de gekozen personen in beeld: uitsnede over hun (aangrenzende) panelen
    X0 = min(x for x, _ in PANEEL.values())
    X1 = max(x + w for x, w in PANEEL.values())
    assert sum(w for _, w in PANEEL.values()) == X1 - X0, "gekozen panelen liggen niet naast elkaar"
    OW = (X1 - X0) - (X1 - X0) % 2                       # even breedte voor de encoder
    BPM, FASE, REFREIN = lied["bpm"], lied["fase"], [tuple(r) for r in lied["refrein"]]
    MAAT = 4 * 60 / BPM
    TEL = MAAT / 4
    ev = json.load(open(OUT / "events.json"))
    import soundfile as sf
    duur = sf.info(str(OUT / (lied["naam"] + ".wav"))).duration      # beeld duurt precies zo lang als de audio
    luister = json.load(open(AFL / "luister.json"))
    met_knikken = lied.get("knikken", True) and (AFL / "knikken.json").exists()
    knik = json.load(open(AFL / "knikken.json")) if met_knikken else {}

    def mondbeweging(x0, w, st, dur):
        """Beweging rond de mond in een luistershot (5 fps, lage resolutie): laag = echt stil."""
        raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{st:.2f}", "-i", str(SRC), "-t", f"{dur:.2f}", "-vf",
                              f"fps=5,crop={w - w % 2}:{H}:{x0}:0,scale=160:270,format=gray", "-f", "rawvideo", "-"],
                             capture_output=True).stdout
        v = np.frombuffer(raw, np.uint8).reshape(-1, 270, 160).astype(np.int16)
        if len(v) < 2:
            return 1e9
        reg = v[:, int(270 * 0.28):int(270 * 0.50), int(160 * 0.15):int(160 * 0.85)]
        return float(np.percentile(np.abs(np.diff(reg, axis=0)).mean((1, 2)), 90))
    rnd = random.Random(3)

    # 1. echte momenten: zinnen en woorden → volledig frame op de brontijd
    echt = sorted([e for e in ev if e["kind"] in ("zin", "woord")], key=lambda e: e["t"])
    VOL = Spoor()
    for e in echt:
        a0, b0 = e["t"], e["t"] + e["dur"] + (0.15 if e["kind"] == "zin" else 0.0)
        VOL.knip(a0, b0, lambda bron=e["bron"]: Lezer(bron))

    def echt_op(t):
        return any(a0 - 1e-4 <= t < b0 - 1e-4 for a0, b0, _ in VOL.cuts)

    # 2. drieluik voor de rest: per persoon luistershots, in de refreinen knikken
    def beste_knikblok(who, nodig, al=()):
        blokken = [b for b in knik[who] if b["tot"] - b["van"] >= nodig and b["van"] > 80 and b["van"] not in al]
        return max(blokken, key=lambda b: sum(1 for _, p in b["knikken"] if p >= 2.5) / (b["tot"] - b["van"]))

    sporen = {}
    for who, (x0, w) in PANEEL.items():
        sp = Spoor()
        gebruikt = []
        knikken = sorted(k for b in knik.get(who, []) for k, p in b["knikken"] if p >= 2.5)
        # refreinen (alleen met knikanalyse; anders gewoon stille luistershots)
        for m0, m1 in (REFREIN if met_knikken else []):
            t0, t1 = FASE + m0 * MAAT, FASE + m1 * MAAT
            blok = beste_knikblok(who, t1 - t0 + 1, gebruikt)
            gebruikt.append(blok["van"])
            mp = knik_mapping(t0, t1, (blok["van"], blok["tot"]), knikken)
            sp.knip(t0, t1, lambda mp=mp, x0=x0, w=w: Lezer(0, x0, w, mapping=mp))
        # de rest: lange luistershots, knippen op maatgrenzen (om de 4 maten)
        ramen = [r for r in luister[who] if r[1] - r[0] > 8 and r[0] > 80]
        t, j = 0.0, rnd.randrange(len(ramen))
        grenzen = sorted({0.0, duur} | {FASE + m * MAAT for m0, m1 in REFREIN for m in (m0, m1)})
        for g0, g1 in zip(grenzen, grenzen[1:]):
            if met_knikken and any(abs(g0 - (FASE + m0 * MAAT)) < 1e-6 for m0, _ in REFREIN):
                continue                                    # refrein: al gevuld
            x = g0
            while x < g1 - 1e-6:
                b = min(g1, FASE + (np.floor((x - FASE) / (4 * MAAT)) + 1) * 4 * MAAT)
                if b - x < 1.5 or g1 - b < 1.5:
                    b = g1 if g1 - x < 4 * MAAT + 1.5 else max(b, x + 1.5)
                kand = []
                for _ in range(6):                          # zes kandidaten, de stilste mond wint
                    r0, r1 = ramen[j % len(ramen)]
                    j += 5
                    if r1 - r0 < (b - x) + 1.0:
                        continue
                    st = r0 + 0.5 + rnd.uniform(0, max(0.0, r1 - r0 - (b - x) - 1.0))
                    kand.append((mondbeweging(x0, w, st, b - x), st))
                st = min(kand)[1] if kand else ramen[j % len(ramen)][0] + 0.5
                sp.knip(x, b, lambda st=st, x0=x0, w=w: Lezer(st, x0, w))
                x = b
        sporen[who] = sp

    def paint(t):
        if echt_op(t):
            f = VOL.frame(t)
            assert f.shape == (H, W, 3), f.shape
            return Image.fromarray(np.ascontiguousarray(f[:, X0:X0 + OW]))
        img = np.zeros((H, X1 - X0, 3), np.uint8)
        for who, (x0, w) in PANEEL.items():
            f = sporen[who].frame(t)
            if f is not None:
                img[:, x0 - X0:x0 - X0 + w] = f
        return Image.fromarray(np.ascontiguousarray(img[:, :OW]))   # altijd exact OW×H

    if a.stills:
        tijden = list(np.linspace(1.0, duur - 2, 10))
        sw = int(360 * OW / H)
        sheet = Image.new("RGB", (sw * 2, 360 * 5))
        for k, tt in enumerate(tijden):
            for sp in [VOL, *sporen.values()]:
                if sp.lezer:
                    sp.lezer.close()
                sp.k = sp.lezer = None
                for j, (aa, bb, maak) in enumerate(sp.cuts):
                    if aa <= tt < bb:
                        lz = maak()
                        lz.i = int((tt - aa) * FPS)
                        sp.k, sp.lezer = j, lz
                        break
            sheet.paste(paint(tt).resize((sw, 360)), ((k % 2) * sw, (k // 2) * 360))
        sheet.save(OUT / "stills.jpg", quality=85)
        print(OUT / "stills.jpg")
        return

    naam = OUT / (lied["naam"] + ".mp4")
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{OW}x{H}",
                            "-r", str(FPS), "-i", "-", "-i", str(OUT / (lied["naam"] + ".wav")), "-c:v", "libx264",
                            "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "256k",
                            "-shortest", str(naam)], stdin=subprocess.PIPE)
    n = int(duur * FPS)
    for i in range(n):
        enc.stdin.write(paint(i / FPS).tobytes())
        if i % 500 == 0:
            print(f"  {i}/{n}", flush=True)
    enc.stdin.close()
    enc.wait()
    print(naam)


if __name__ == "__main__":
    main()

"""
Videoclip v2: alleen het drieluik. Alexander, Milou en Ernst-Jan; verder niets.

Geen tekst, geen Clippy, geen logo. Alexander en Ernst-Jan 'zeggen' hun zinnen
(lipsync op echte beelden). Milou zit ertussen: houdt haar boek omhoog, luistert
verbaasd, veert mee op de beat en leest verveeld in haar boek als het rustig wordt.

    PYTHONPATH=src:. python -m supercut.clip.video_pom2 [--stills]
"""
from __future__ import annotations

import argparse
import json
import random
import subprocess

import numpy as np
from PIL import Image

from .video_pom import A5, FPS, H, OUT, POM, PW, W, Shot, Spoor, wie

LUISTER = [185, 245, 305, 365, 1145, 1205, 1265, 1445, 1505, 1865, 2345, 2525, 2645, 2765, 3005]
LEZEN = (32, 58)                       # Milou leest in haar boek
BOEK = 1.5                             # Milou houdt het boek omhoog
PRAAT = {"alexander": [1240, 300, 2000, 90], "ernst": [3000, 1750, 1000, 2250]}
VEER = {"opbouw": 0.45, "drop1": 1.0, "duister": 0.7, "slot": 1.0}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--stills", action="store_true")
    a = ap.parse_args()
    ev = json.load(open(A5 / "events.json"))
    sec = json.load(open(A5 / "secties.json"))
    TEL = 60 / sec["bpm"]
    S = sec["starts"]
    EIND = S[5] + 64 * TEL
    duur = max(e["t"] + e["dur"] for e in ev if e["kind"] != "muziek") + 0.8
    zinnen = [e for e in ev if e["kind"] == "zin" and e.get("naam")]
    rnd = random.Random(11)

    def sectie(t):
        k = sum(1 for s in S if t >= s)
        return ["cold", "nieuws", "opbouw", "drop1", "break", "duister", "slot"][k] if t < EIND else "outro"

    def tel(t):
        return (t - max([s for s in S if s <= t] or [0])) / TEL

    # ── zijpanelen: rustig knippen (drops: elke maat), sprekers gelipsynct
    L, M, R = Spoor(), Spoor(), Spoor()
    grenzen = [0.0] + S + [EIND, duur]
    for g0, g1 in zip(grenzen, grenzen[1:]):
        sc = sectie(g0 + 0.01)
        stap = (4 if sc in ("drop1", "slot") else 8) * TEL if sc not in ("cold", "outro") else g1 - g0
        for x in np.arange(g0, g1, stap):
            b = min(g1, x + stap)
            tl, tr = rnd.uniform(120, 3500), rnd.uniform(120, 3500)
            L.knip(x, b, lambda tl=tl: Shot(POM, tl, (PW, H, 0, 0)))
            R.knip(x, b, lambda tr=tr: Shot(POM, tr, (PW, H, 853, 0)))
        # Milou
        if sc == "cold":
            M.knip(g0, g1, lambda: Shot(POM, BOEK, (PW, H, 427, 0)))
        elif sc in ("break", "outro"):
            M.knip(g0, g1, lambda: Shot(POM, rnd.uniform(*LEZEN), (PW, H, 427, 0)))
        else:
            stap = 8 * TEL
            for x in np.arange(g0, g1, stap):
                lt = rnd.choice(LUISTER) + rnd.uniform(0, 25)
                M.knip(x, min(g1, x + stap), lambda lt=lt: Shot(POM, lt, (PW, H, 427, 0)))
    LS = OUT / "lipsync"
    for k, z in enumerate(zinnen):
        w_ = wie(z["naam"])
        if w_ not in PRAAT:
            continue
        sp = L if w_ == "alexander" else R
        traag = "_traag" if z["naam"] == "garbage" and z["dur"] > 1.2 else ""
        ls = LS / f"{z['naam']}{traag}_latentsync.mp4"
        if ls.exists():
            sp.cuts.insert(0, (z["t"], z["t"] + z["dur"] + 0.15, lambda ls=ls: Shot(ls, 0.0, (426, H, 0, 0))))
        else:
            tt = PRAAT[w_][k % 4] + rnd.uniform(0, 20)
            sp.cuts.insert(0, (z["t"], z["t"] + z["dur"],
                               lambda tt=tt, x=0 if w_ == "alexander" else 853: Shot(POM, tt, (PW, H, x, 0))))

    def paint(t):
        img = Image.new("RGB", (W, H), (8, 8, 8))
        for sp, x0 in ((L, 0), (R, 853)):
            f = sp.frame(t)
            if f is not None:
                img.paste(Image.fromarray(f).resize((PW, H)), (x0, 0))
        f = M.frame(t)
        if f is not None:
            m = Image.fromarray(f).resize((PW, H))
            sc = sectie(t)
            v = VEER.get(sc, 0.0)
            if v:                                       # meeveren: kort omhoog op de tel, zacht terug
                fase = tel(t) % 1
                knik = np.exp(-fase * 7) * v
                z = 1.07 + 0.025 * knik
                cw, ch = int(PW / z), int(H / z)
                dy = int(18 * knik)
                y0 = max(0, min(H - ch, (H - ch) // 2 + dy))
                m = m.crop(((PW - cw) // 2, y0, (PW - cw) // 2 + cw, y0 + ch)).resize((PW, H))
            img.paste(m, (427, 0))
        return img

    if a.stills:
        tijden = [2, S[0] + 3, S[2] + 0.05, S[2] + 0.2, S[3] + 5, S[4] + 4, S[5] + 1, EIND + 4]
        sheet = Image.new("RGB", (640 * 2, 360 * 4))
        for k, tt in enumerate(tijden):
            for sp in (L, M, R):
                if sp.actief:
                    sp.actief[1].close()
                sp.actief = None
                for j, (aa, bb, maak) in enumerate(sp.cuts):
                    if aa <= tt < bb:
                        sh = maak()
                        sh.t0 += tt - aa
                        sp.actief = (j, sh)
                        break
            sheet.paste(paint(tt).resize((640, 360)), ((k % 2) * 640, (k // 2) * 360))
        sheet.save(OUT / "stills2.jpg", quality=85)
        print(OUT / "stills2.jpg")
        return

    naam = OUT / "pom_video2.mp4"
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
                            "-r", str(FPS), "-i", "-", "-i", str(A5 / "the_future_is_here_5.wav"),
                            "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p",
                            "-c:a", "aac", "-b:a", "256k", "-shortest", str(naam)], stdin=subprocess.PIPE)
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

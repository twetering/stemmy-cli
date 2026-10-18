"""
Videoclip bij "The Future Is Here" (v5-audio): het POM-drieluik.

Links Alexander, rechts Ernst-Jan (echte beelden uit S12E05); het middelste vlak is
steeds iets anders waar ze naar 'kijken': Bright-VR, een dansende Clippy, Milou, De Staat.
Alle timing komt uit de audio-partituur (events.json): elke zin, elk woord en elke
reactie in de zaal heeft een beeldgebeurtenis op exact dezelfde frame.

    PYTHONPATH=src:. python -m supercut.clip.video_pom [--stills] [--van 0 --tot 30]
"""
from __future__ import annotations

import argparse
import json
import random
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from ..corpus import ROOT
from ..video import font

W, H, FPS = 1280, 720, 25
PW = 427                                   # paneelbreedte (drieluik)
A5 = ROOT / "output" / "clip" / "pom5"
BEELD = ROOT / "output" / "clip" / "beeld"
OUT = ROOT / "output" / "clip" / "video"
POM, BRIGHT, STAAT = BEELD / "6ZjpLmui7ww.mp4", BEELD / "3KBkbh38cUc.mp4", BEELD / "sKN2qlUIGpM.mp4"

ERNST = {"unpack", "nos_journaal", "decadent", "kruid", "tel", "nee_iedereen", "droom", "levensvreugde", "pdoom",
         "vierde_muur", "georkestreerd", "goedkomen", "vooruit", "wtf_hier", "alweer", "garbage", "leven"}
WIETSE = {"timelapse", "doomers", "superint", "gotit", "scifi", "moord", "circus"}
NAAM = {"ernst": "ERNST-JAN PFAUTH", "alexander": "ALEXANDER KLÖPPING", "wietse": "WIETSE HAGE · AI REPORT"}


def wie(naam: str) -> str:
    return "ernst" if naam in ERNST else "wietse" if naam in WIETSE else "alexander"


# ── bronnen: ffmpeg-lezers per shot ──────────────────────────────────────

class Shot:
    """Een stuk bronvideo, gecropt en geschaald, frame voor frame gelezen."""

    def __init__(self, src: Path, t0: float, crop: tuple[int, int, int, int], size=(PW, H), tint=None):
        self.src, self.t0, self.crop, self.size, self.tint = src, t0, crop, size, tint
        self.p = None
        self.last = None

    def frame(self) -> np.ndarray:
        if self.p is None:
            cw, ch, cx, cy = self.crop
            self.p = subprocess.Popen(
                ["ffmpeg", "-v", "error", "-ss", f"{self.t0:.3f}", "-i", str(self.src), "-vf",
                 f"crop={cw}:{ch}:{cx}:{cy},scale={self.size[0]}:{self.size[1]},fps={FPS}",
                 "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
        n = self.size[0] * self.size[1] * 3
        for _ in range(15):                             # zwarte aanloopframes na het zoeken overslaan
            b = self.p.stdout.read(n)
            if len(b) < n:
                break
            f = np.frombuffer(b, np.uint8).reshape(self.size[1], self.size[0], 3)
            if self.last is not None or f[::16, ::16].mean() > 10:
                self.last = f
                break
        return self.last if self.last is not None else np.zeros((self.size[1], self.size[0], 3), np.uint8)

    def close(self):
        if self.p:
            self.p.kill()
            self.p = None


class Spoor:
    """Een paneel: lijst (t_start, t_eind, shot-fabriek); opent shots pas als ze aan de beurt zijn."""

    def __init__(self):
        self.cuts: list[tuple[float, float, callable]] = []
        self.actief = None

    def knip(self, a, b, maak):
        self.cuts.append((a, b, maak))

    def frame(self, t):
        for k, (a, b, maak) in enumerate(self.cuts):
            if a - 1e-4 <= t < b - 1e-4:                # tolerantie: afronding op knipgrenzen
                if self.actief is None or self.actief[0] != k:
                    if self.actief:
                        self.actief[1].close()
                    self.actief = (k, maak())
                return self.actief[1].frame()
        return None


# ── Clippy ───────────────────────────────────────────────────────────────

def clippy() -> Image.Image:
    from scipy import ndimage
    im = Image.open(BEELD / "clippy.png").convert("RGB")
    a = np.asarray(im).astype(int)
    wit = (a.min(2) > 225)
    lab, _ = ndimage.label(wit)
    rand = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    alpha = np.where(np.isin(lab, list(rand)), 0, 255).astype(np.uint8)
    alpha = np.asarray(Image.fromarray(alpha).filter(ImageFilter.GaussianBlur(1.2)))
    return Image.fromarray(np.dstack([a.astype(np.uint8), alpha]), "RGBA")


# ── typografie ───────────────────────────────────────────────────────────

def knipsel(tekst: str, wie_: str, breed: int, seed: int) -> Image.Image:
    """Krantenknipsel: papier, serif, rafelige rand, licht scheef."""
    rnd = random.Random(seed)
    f = font("rockwell-bold", 30)
    woorden, regels, r = tekst.split(), [], ""
    d = ImageDraw.Draw(Image.new("RGB", (10, 10)))
    for w in woorden:
        if d.textlength((r + " " + w).strip(), font=f) > breed - 40:
            regels.append(r)
            r = w
        else:
            r = (r + " " + w).strip()
    regels.append(r)
    h = 48 + 38 * len(regels) + 26
    im = Image.new("RGBA", (breed, h), (0, 0, 0, 0))
    dr = ImageDraw.Draw(im)
    pts = [(rnd.uniform(0, 6), rnd.uniform(0, 6)), (breed - rnd.uniform(0, 6), rnd.uniform(0, 6)),
           (breed - rnd.uniform(0, 6), h - rnd.uniform(0, 6)), (rnd.uniform(0, 6), h - rnd.uniform(0, 6))]
    dr.polygon(pts, fill=(242, 236, 222, 255))
    dr.text((20, 14), NAAM[wie_], font=font("helv-bold", 15), fill=(160, 30, 30))
    for k, rr in enumerate(regels):
        dr.text((20, 42 + 38 * k), rr, font=f, fill=(20, 20, 20))
    return im.rotate(rnd.uniform(-2.5, 2.5), expand=True, resample=Image.BICUBIC)


LOSGELD = ["helv-black", "rockwell-bold", "didot-bold", "copper-bold", "comic-bold", "tahoma-bold"]


def losgeld(woord: str, seed: int, grootte=86) -> Image.Image:
    """Een woord als losgeldbrief: elke letter een ander knipsel."""
    rnd = random.Random(seed)
    letters = []
    for ch in woord.replace("_", " ").upper():
        if ch == " ":
            letters.append(Image.new("RGBA", (28, grootte), (0, 0, 0, 0)))
            continue
        f = font(rnd.choice(LOSGELD), int(grootte * rnd.uniform(0.75, 1.0)))
        bg, fg = rnd.choice([((250, 250, 245), (15, 15, 15)), ((15, 15, 15), (250, 250, 245)),
                             ((230, 40, 40), (255, 255, 255)), ((255, 220, 0), (15, 15, 15)),
                             ((60, 90, 220), (255, 255, 255))])
        d = ImageDraw.Draw(Image.new("RGB", (10, 10)))
        w = int(d.textlength(ch, font=f)) + 16
        im = Image.new("RGBA", (w, grootte + 14), bg + (255,))
        ImageDraw.Draw(im).text((w / 2, (grootte + 14) / 2), ch, font=f, fill=fg, anchor="mm")
        letters.append(im.rotate(rnd.uniform(-8, 8), expand=True, resample=Image.BICUBIC))
    tw = sum(l.width for l in letters) - 6 * (len(letters) - 1)
    out = Image.new("RGBA", (tw, max(l.height for l in letters) + 10), (0, 0, 0, 0))
    x = 0
    for l in letters:
        out.alpha_composite(l, (x, rnd.randint(0, 10)))
        x += l.width - 6
    return out


# ── de clip ──────────────────────────────────────────────────────────────

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--stills", action="store_true")
    ap.add_argument("--van", type=float, default=0)
    ap.add_argument("--tot", type=float, default=0)
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)

    ev = json.load(open(A5 / "events.json"))
    sec = json.load(open(A5 / "secties.json"))
    TEL = 60 / sec["bpm"]
    S = sec["starts"]                                   # nieuws, opbouw, drop1, break, duister, slot
    EIND = S[5] + 16 * 4 * TEL                          # outro begint na de slotdrop
    duur = max(e["t"] + e["dur"] for e in ev if e["kind"] != "muziek") + 0.8
    zinnen = [e for e in ev if e["kind"] == "zin" and e.get("naam")]
    woorden = [e for e in ev if e["kind"] == "woord"]
    zaal = [e for e in ev if e["kind"] in ("zaal", "lach", "inbetween")]
    rnd = random.Random(7)

    def sectie(t):
        k = sum(1 for s in S if t >= s) - 1
        return ["cold", "nieuws", "opbouw", "drop1", "break", "duister", "slot"][k + 1] if t < EIND else "outro"

    def tel(t):
        k = max([s for s in S if s <= t] or [0])
        return (t - k) / TEL

    # ── knippen: zijpanelen (echte aflevering) — in drops elke maat een nieuw shot
    L, R, M = Spoor(), Spoor(), Spoor()
    t = 0.0
    while t < duur:
        sc = sectie(t)
        lengte = {"drop1": 4, "slot": 2, "duister": 4, "opbouw": 8, "nieuws": 8}.get(sc, 12) * TEL
        if sc == "cold":
            lengte = S[0] - t
        b = min(duur, t + lengte)
        tl, tr = rnd.uniform(120, 3500), rnd.uniform(120, 3500)
        L.knip(t, b, lambda tl=tl: Shot(POM, tl, (PW, H, 0, 0)))
        R.knip(t, b, lambda tr=tr: Shot(POM, tr, (PW, H, 853, 0)))
        t = b
    # wie spreekt, krijgt zijn eigen shot vanaf het begin van de zin (vaste, rustige momenten)
    PRAAT = {"alexander": [1240, 300, 2000, 90], "ernst": [3000, 1750, 1000, 2250]}
    LS = OUT / "lipsync"
    for k, z in enumerate(zinnen):
        w_ = wie(z["naam"])
        if w_ in PRAAT:
            sp = L if w_ == "alexander" else R
            traag = "_traag" if z["naam"] == "garbage" and z["dur"] > 1.2 else ""
            ls = LS / f"{z['naam']}{traag}_latentsync.mp4"
            if ls.exists():                                  # gelipsyncte echte beelden
                sp.cuts.insert(0, (z["t"], z["t"] + z["dur"] + 0.15, lambda ls=ls: Shot(ls, 0.0, (426, H, 0, 0))))
            else:
                tt = PRAAT[w_][k % 4] + rnd.uniform(0, 20)
                sp.cuts.insert(0, (z["t"], z["t"] + z["dur"],
                                   lambda tt=tt, x=0 if w_ == "alexander" else 853: Shot(POM, tt, (PW, H, x, 0))))
    # middenpaneel per sectie
    def midden(sc, t0, t1):
        if sc in ("cold", "break", "outro"):
            bt = {"cold": 1240, "break": 1255, "outro": 60}[sc]
            M.knip(t0, t1, lambda bt=bt: Shot(POM, bt, (PW, H, 427, 0)))
        elif sc == "nieuws":
            step = 4 * TEL
            for k, x in enumerate(np.arange(t0, t1, step)):
                bt = rnd.uniform(20, 680)
                M.knip(x, min(t1, x + step), lambda bt=bt: Shot(BRIGHT, bt, (405, 684, 437, 18)))
        elif sc == "duister":
            step = 2 * TEL
            for x in np.arange(t0, t1, step):
                st = rnd.uniform(10, 220)
                M.knip(x, min(t1, x + step), lambda st=st: Shot(STAAT, st, (405, 684, 437, 18)))
    grenzen = [0] + S + [EIND, duur]
    for k in range(len(grenzen) - 1):
        midden(sectie(grenzen[k] + 0.01), grenzen[k], grenzen[k + 1])

    CL = clippy()
    knipsels = {k: knipsel(z["tekst"], wie(z["naam"]), 560, k) for k, z in enumerate(zinnen)}
    los = {k: losgeld(w["woord"], k) for k, w in enumerate(woorden)}
    JA = {}

    def paint(t: float) -> Image.Image:
        sc = sectie(t)
        b = tel(t)
        puls = max(0.0, 1 - (b % 1) * 2.2) if sc in ("drop1", "slot", "duister", "opbouw") else 0.0
        img = Image.new("RGB", (W, H), (12, 10, 14))
        # zijpanelen
        for sp, x0, who in ((L, 0, "alexander"), (R, 853, "ernst")):
            f = sp.frame(t)
            if f is None:
                continue
            pimg = Image.fromarray(f)
            spreekt = any(z["t"] <= t < z["t"] + z["dur"] and wie(z["naam"]) == who for z in zinnen)
            if sc == "duister":
                arr = np.asarray(pimg).astype(np.float32)
                arr = arr * np.array([1.25, 0.55, 0.6])
                if puls > 0.6:                              # glitch: RGB-verschuiving op de tel
                    arr[:, :, 0] = np.roll(arr[:, :, 0], 9, 1)
                    arr[:, :, 2] = np.roll(arr[:, :, 2], -9, 1)
                pimg = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
            z = 1.0 + (0.1 if spreekt else 0) + 0.04 * puls
            if z > 1.001:
                cw, ch = int(PW / z), int(H / z)
                pimg = pimg.crop(((PW - cw) // 2, (H - ch) // 3, (PW - cw) // 2 + cw, (H - ch) // 3 + ch)).resize((PW, H))
            if not spreekt and sc not in ("cold", "outro"):
                pimg = Image.blend(pimg, Image.new("RGB", pimg.size, (0, 0, 0)), 0.25)
            img.paste(pimg, (x0, 0))
        # midden
        f = M.frame(t)
        if f is not None:
            img.paste(Image.fromarray(f).resize((426, H)), (427, 0))
        else:                                               # Clippy-podium: Windows-blauw
            mid = Image.new("RGB", (426, H), (0, 120, 215) if sc != "slot" else (0, 128, 128))
            md = ImageDraw.Draw(mid)
            for k in range(0, H, 40):
                md.line([(0, (k + b * 20) % H), (426, (k + b * 20) % H)], fill=(255, 255, 255) if puls > 0.5 else (30, 140, 225), width=1)
            img.paste(mid, (427, 0))
            sq = 1 + 0.18 * puls                             # squash & stretch op de tel
            ang = 14 * np.sin(np.pi * b / 2) if sc in ("drop1", "slot") else 5 * np.sin(np.pi * b / 4)
            c = CL.resize((int(300 / sq ** 0.5), int(300 * sq)))
            c = c.rotate(ang, expand=True, resample=Image.BICUBIC)
            spr = 40 * abs(np.sin(np.pi * b)) if sc in ("drop1", "slot") else 0
            img.paste(c, (640 - c.width // 2, int(430 - c.height / 2 - spr)), c)
        # randen van het drieluik
        d = ImageDraw.Draw(img)
        for x in (426, 853):
            d.rectangle([x - 1, 0, x + 1, H], fill=(10, 10, 10))
        rgba = img.convert("RGBA")
        # zaal: 'JA!'-knipsels die op elke reactie verschijnen
        for k, e in enumerate(zaal):
            dt = t - e["t"]
            if 0 <= dt < 0.5:
                if k not in JA:
                    r = random.Random(k)
                    woord = r.choice(["JA!", "JEZUS", "WAUW", "NEE!", "PRECIES", "HAHA", "ECHT?!", "!!!"]) if e["kind"] == "zaal" else "HAHA"
                    JA[k] = (losgeld(woord, k, grootte=34), r.uniform(30, W - 160), r.uniform(40, H - 200))
                im, x, y = JA[k]
                al = 1 - dt / 0.5
                im2 = im.copy()
                im2.putalpha(Image.eval(im.getchannel("A"), lambda v: int(v * al)))
                rgba.alpha_composite(im2, (int(x), int(y - 40 * dt)))
        # woordmelodie: groot, midden, op de woordtijd
        laatste = max((k for k, w in enumerate(woorden) if w["t"] <= t), default=None, key=lambda k: woorden[k]["t"])
        for k, w in enumerate(woorden):
            dt = t - w["t"]
            if k == laatste and 0 <= dt < max(0.3, w["dur"]):
                im = los[k]
                s = 1.15 - 0.15 * min(1, dt / 0.08)
                im = im.resize((int(im.width * s), int(im.height * s)))
                rgba.alpha_composite(im, (W // 2 - im.width // 2, H // 2 - im.height // 2 - 40))
        # zinnen: knipsel onderin, schuift erin
        for k, z in enumerate(zinnen):
            dt = t - z["t"]
            if -0.1 <= dt < z["dur"] + 0.35:
                im = knipsels[k]
                inv = min(1, (dt + 0.1) / 0.18)
                y = int(H - im.height - 24 + (1 - inv) * 80)
                w_ = wie(z["naam"])
                x = {"alexander": 40, "ernst": W - im.width - 40}.get(w_, W // 2 - im.width // 2)
                rgba.alpha_composite(im, (x, y))
        # titel
        if sc == "outro":
            dt = t - EIND
            if dt > 2.0:
                tt = losgeld("THE FUTURE IS HERE", 99, grootte=64)
                rgba.alpha_composite(tt, (W // 2 - tt.width // 2, 70))
        return rgba.convert("RGB")

    t0 = a.van
    t1 = a.tot or duur
    if a.stills:
        tijden = [1.5, S[0] + 3, S[1] + 6, S[2] + 1.2, S[2] + 9, S[3] + 5, S[4] + 4, S[5] + 1, S[5] + 14, EIND + 5]
        frames = []
        for tt in tijden:
            for sp in (L, R, M):                            # shot vers openen op het juiste punt
                if sp.actief:
                    sp.actief[1].close()
                sp.actief = None
            for sp in (L, R, M):
                for k, (aa, bb, maak) in enumerate(sp.cuts):
                    if aa <= tt < bb:
                        sh = maak()
                        sh.t0 += tt - aa
                        sp.actief = (k, sh)
                        break
            frames.append(paint(tt).resize((640, 360)))
        sheet = Image.new("RGB", (640 * 2, 360 * 5))
        for k, fr in enumerate(frames):
            sheet.paste(fr, ((k % 2) * 640, (k // 2) * 360))
        sheet.save(OUT / "stills.jpg", quality=85)
        print(OUT / "stills.jpg")
        return

    naam = OUT / ("pom_video.mp4" if not a.tot else f"pom_video_{int(t0)}_{int(t1)}.mp4")
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
                            "-r", str(FPS), "-i", "-", "-ss", f"{t0:.3f}", "-t", f"{t1 - t0:.3f}", "-i",
                            str(A5 / "the_future_is_here_5.wav"), "-c:v", "libx264", "-preset", "medium", "-crf", "19",
                            "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "256k", "-shortest", str(naam)],
                           stdin=subprocess.PIPE)
    # bij een deelrender: sporen op t0 laten beginnen
    for sp in (L, R, M):
        sp.cuts = [(aa, bb, (lambda m=maak, o=max(0.0, t0 - aa): (lambda s: (setattr(s, "t0", s.t0 + o), s)[1])(m())))
                   if aa < t0 < bb else (aa, bb, maak) for aa, bb, maak in sp.cuts]
    n = int((t1 - t0) * FPS)
    for i in range(n):
        enc.stdin.write(paint(t0 + i / FPS).tobytes())
        if i % 250 == 0:
            print(f"  {i}/{n}", flush=True)
    enc.stdin.close()
    enc.wait()
    print(naam)


if __name__ == "__main__":
    main()

"""
Videoclip v3: het drieluik, uiterst precies.

Regels:
  · Wie spreekt, spreekt (lipsync op een moment waarop die persoon in S12E05 zelf zweeg).
  · Wie niet spreekt, luistert: elk shot komt uit een venster waarin die persoon echt stil was
    (diarisatie van de hele aflevering, sprekers gekoppeld via stemprofielen en beeldbeweging).
  · Reacties zijn gecureerd per zin (cuesheet): wie kijkt hoe, terwijl de ander wat zegt.
  · Milou: boek omhoog → luistert → knikt mee (haar échte knikken, getimewarpt op de tellen)
    → leest verveeld in haar boek.
  · Verder niets: geen tekst, geen effecten.

    PYTHONPATH=src:. python -m supercut.clip.video_pom3 [--stills]
"""
from __future__ import annotations

import argparse
import json
import subprocess

import numpy as np
from PIL import Image

from .video_pom import A5, FPS, H, OUT, POM, PW, W, Shot, Spoor, wie

BEELD = POM.parent
LUISTER = json.load(open(BEELD / "s12e05_luister.json"))
X = {"alexander": 0, "milou": 427, "ernst": 853}

# ── gekeurde luistershots (seconden in S12E05; altijd binnen een stil venster van die persoon)
STAAR = {"alexander": [123, 244, 692, 891, 1192, 1628, 1691, 1769, 2018, 2417, 2768, 2978, 3251, 3384],
         "ernst": [95, 180, 414, 448, 520, 693, 845, 905, 1215, 1406, 1436, 1524, 1582, 1877, 2176, 2876, 3021, 3313]}
# cuesheet: zin → (wie reageert, ankertijd in S12E05, karakter)
REACTIE = {
    "unpack": ("alexander", 1515, "lippen op elkaar"),
    "toekomst_alex": ("ernst", 1131, "hand over het gezicht"),
    "nos_journaal": ("alexander", 1124, "hand voor de mond"),
    "binnengekomen": ("ernst", 1610, "ogen dicht"),
    "decadent": ("alexander", 426, "glimlach"),
    "goedkomen": ("alexander", 2358, "lippen op elkaar"),
    "vooruit": ("alexander", 1630, "staart"),
    "kruid": ("alexander", 1387, "grijns"),
    "tel": ("alexander", 694, "staart"),
    "wtf_hier": ("alexander", 674, "hand voor de mond"),
    "nee_iedereen": ("alexander", 674, "hand voor de mond"),
    "hier": ("ernst", 371, "staart frontaal"),
    "alweer": ("alexander", 1007, "kijkt bijna in de camera"),
    "feed": ("ernst", 1163, "hand aan de kin"),
    "dopamine": ("ernst", 1339, "hand aan de neus"),
    "slot": ("ernst", 1696, "drinkt uit zijn fles"),
    "robots": ("ernst", 227, "kin in de hand"),
    "garbage": ("alexander", 1857, "grijns"),
    "onrust": ("ernst", 2461, "ogen dicht"),
    "droom": ("alexander", 2740, "kin in de hand"),
    "levensvreugde": ("alexander", 1515, "lippen op elkaar"),
    "leven": ("alexander", 246, "staart"),
    "hou": ("ernst", 3202, "beide handen voor het gezicht"),
    "pdoom": ("alexander", 1095, "hand op de wang"),
    "nadoen": ("ernst", 2728, "kin in de hand"),
    "winnen": ("ernst", 2599, "staart frontaal"),
    "vierde_muur": ("alexander", 3573, "kijkt in de camera"),
    "overal": ("ernst", 2616, "staart frontaal"),
    "verdeeld": ("ernst", 3225, "hand op de wang"),
    "georkestreerd": ("alexander", 2716, "vinger aan de wang"),
    "wedstrijd": ("ernst", 3592, "lacht"),
}
LACHT = {"alexander": [2129, 808], "ernst": [1759, 2131, 1244]}   # voor de lachjes in de zaal
BOEK, LEZEN = 4.5, (32.0, 56.0)
KNIK = [(1238.8, 1271.7)]                         # Milou knikt mee (stil, hoofd beweegt op het ritme van het gesprek)


def venster(who: str, anker: float, nodig: float) -> float:
    """Start in een stil venster van `who` rond `anker`, met minstens `nodig` seconden ruimte."""
    for a, b in LUISTER[who]:
        if a <= anker <= b:
            return max(a + 0.3, min(anker - 0.4, b - nodig - 0.3))
    a, b = min(LUISTER[who], key=lambda w: abs(w[0] - anker))
    return a + 0.3


class Warp:
    """Doorlopend bronbeeld, afgespeeld via een tijdmapping uit→bron (knikken op de tellen)."""

    def __init__(self, src_t: np.ndarray, x0: int):
        self.src_t, self.x0, self.i, self.p, self.cur, self.cur_t = src_t, x0, 0, None, None, -1.0

    def frame(self):
        want = self.src_t[min(self.i, len(self.src_t) - 1)]
        self.i += 1
        if self.p is None:
            self.t_open = want - 0.04
            self.p = subprocess.Popen(["ffmpeg", "-v", "error", "-ss", f"{self.t_open:.3f}", "-i", str(POM), "-vf",
                                       f"crop={PW}:{H}:{self.x0}:0,scale={PW}:{H},fps=50", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                                      stdout=subprocess.PIPE)
            self.cur_t = self.t_open - 0.02
        n = PW * H * 3
        while self.cur_t + 0.02 <= want or self.cur is None:
            b = self.p.stdout.read(n)
            if len(b) < n:
                break
            self.cur = np.frombuffer(b, np.uint8).reshape(H, PW, 3)
            self.cur_t += 0.02
        return self.cur

    def close(self):
        if self.p:
            self.p.kill()
            self.p = None


def knik_mapping(t_uit0: float, t_uit1: float, TEL: float, bron: tuple[float, float], knikken: list[float]) -> np.ndarray:
    """
    Bron-tijd per uitvoerframe: elke knik landt op een tel (afstand afgerond op hele tellen),
    tussen knikken lineair; snelheid blijft dicht bij 1.
    """
    ks = [k for k in knikken if bron[0] + 0.5 <= k <= bron[1] - 0.5]
    ankers_uit, ankers_bron = [t_uit0], [bron[0]]
    t_u = t_uit0 + max(1, round((ks[0] - bron[0]) / TEL)) * TEL if ks else t_uit1
    for j, k in enumerate(ks):
        ankers_uit.append(t_u)
        ankers_bron.append(k)
        if j + 1 < len(ks):
            t_u += max(1, round((ks[j + 1] - k) / TEL)) * TEL
    ankers_uit.append(ankers_uit[-1] + (bron[1] - ankers_bron[-1]))
    ankers_bron.append(bron[1])
    t = np.arange(t_uit0, t_uit1, 1 / FPS)
    return np.interp(t, ankers_uit, ankers_bron)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--stills", action="store_true")
    a = ap.parse_args()
    ev = json.load(open(A5 / "events.json"))
    sec = json.load(open(A5 / "secties.json"))
    TEL = 60 / sec["bpm"]
    MAAT = 4 * TEL
    S = sec["starts"]                                  # nieuws, opbouw, drop1, break, duister, slot
    EIND = S[5] + 16 * MAAT
    duur = max(e["t"] + e["dur"] for e in ev if e["kind"] != "muziek") + 1.0
    zinnen = sorted([e for e in ev if e["kind"] == "zin" and e.get("naam")], key=lambda e: e["t"])
    lachjes = [e for e in ev if e["kind"] in ("lach", "inbetween") and e["t"] > S[0]]
    bronnen = json.load(open(OUT / "lipsync" / "bronnen.json"))

    def sectie(t):
        k = sum(1 for s in S if t >= s)
        return ["cold", "nieuws", "opbouw", "drop1", "break", "duister", "slot"][k] if t < EIND else "outro"

    # ── 1. cues per paneel: (t0, t1, maak, prioriteit)
    cues = {"alexander": [], "ernst": [], "milou": []}
    for z in zinnen:
        w_ = wie(z["naam"])
        traag = "_traag" if z["naam"] == "garbage" and z["dur"] > 1.2 else ""
        ls = OUT / "lipsync" / f"{z['naam']}{traag}_l_latentsync.mp4"
        if w_ in ("alexander", "ernst"):
            if ls.exists():
                cues[w_].append((z["t"], z["t"] + z["dur"] + 0.12, lambda ls=ls: Shot(ls, 0.0, (426, H, 0, 0)), 3))
            else:                                       # nog geen lipsync: rustig frontaal shot uit dezelfde bron
                bt = bronnen.get(z["naam"] + traag, {}).get("bron", 1005 if w_ == "alexander" else 369)
                cues[w_].append((z["t"], z["t"] + z["dur"] + 0.12,
                                 lambda bt=bt, x=X[w_]: Shot(POM, bt, (PW, H, x, 0)), 3))
        r = REACTIE.get(z["naam"])
        if r:
            who, anker, _ = r
            hou = z["dur"] + 1.4
            st = venster(who, anker, hou)
            cues[who].append((z["t"] - 0.3, z["t"] + hou, lambda st=st, x=X[who]: Shot(POM, st, (PW, H, x, 0)), 2))
    # lachjes in de mix: een van beiden lacht mee (alleen als die niet net spreekt)
    for k, e in enumerate(lachjes):
        who = ("ernst", "alexander")[k % 2]
        st = venster(who, LACHT[who][k % len(LACHT[who])], 2.2)
        cues[who].append((e["t"] - 0.1, e["t"] + 2.0, lambda st=st, x=X[who]: Shot(POM, st, (PW, H, x, 0)), 1))

    # ── 2. sporen vullen: cues met hoogste prioriteit winnen; gaten = lange, stille staarshots
    def spoor(who: str) -> Spoor:
        sp = Spoor()
        tijd = np.arange(0, duur, 1 / FPS)
        keuze = np.full(len(tijd), -1)
        prio = np.zeros(len(tijd))
        for j, (t0, t1, _, p) in enumerate(cues[who]):
            m = (tijd >= t0) & (tijd < t1) & (p > prio)
            keuze[m], prio[m] = j, p
        # gaten opdelen op maatgrenzen: drops om de 2 maten, rustig om de 4 (of de hele sectie)
        pool = STAAR[who]
        n_pool = [0]
        tijd_vroeg = [None]
        i = 0
        while i < len(tijd):
            j = keuze[i]
            k = i
            while k < len(tijd) and keuze[k] == j:
                k += 1
            t0, t1 = tijd[i], tijd[k - 1] + 1 / FPS
            if t1 - t0 < 0.9 and not (j >= 0 and cues[who][j][3] == 3):   # geen flitsshots (spreken gaat altijd voor)
                if sp.cuts:                                 # vorige shot loopt door
                    a0, _, maak0 = sp.cuts[-1]
                    sp.cuts[-1] = (a0, t1, maak0)
                else:                                       # (begin) het volgende stuk begint eerder
                    tijd_vroeg[0] = t0
                i = k
                continue
            if tijd_vroeg[0] is not None:
                t0, tijd_vroeg[0] = tijd_vroeg[0], None
            if j >= 0:
                sp.knip(t0, t1, cues[who][j][2])
            else:
                sc = sectie(t0)
                stap = (2 if sc in ("drop1", "slot") else 4) * MAAT
                x = t0
                while x < t1 - 1e-6:
                    sec_start = max([s for s in S if s <= x] or [0])
                    volgende = sec_start + (np.floor((x - sec_start) / stap) + 1) * stap
                    b = min(t1, volgende if volgende - x > 1.2 else volgende + stap)
                    if t1 - b < 0.9:
                        b = t1
                    anker = pool[n_pool[0] % len(pool)]
                    n_pool[0] += 1
                    st = venster(who, anker + 1.0, b - x)
                    sp.knip(x, b, lambda st=st, x0=X[who]: Shot(POM, st, (PW, H, x0, 0)))
                    x = b
            i = k
        return sp

    L, R = spoor("alexander"), spoor("ernst")
    # ── 3. Milou
    M = Spoor()
    knikken = [k for blok in json.load(open(BEELD / "milou_knikken.json")) for k, prom in blok["knikken"] if prom >= 2.5]
    knikken = sorted(set(round(k, 2) for k in knikken))

    def knik_blok(t0, t1, bron, vroeger=0.0):
        mp = knik_mapping(t0, t1, TEL, bron, knikken)
        if vroeger:                                     # gemeten vaste vertraging van dit blok compenseren
            tt = np.arange(len(mp)) / FPS
            mp = np.interp(tt + vroeger, tt, mp)
        M.knip(t0, t1, lambda mp=mp: Warp(mp, X["milou"]))

    blokken = json.load(open(BEELD / "milou_knikken.json"))
    tweede = max((b for b in blokken if b["tot"] - b["van"] > 20 and not (1230 < b["van"] < 1280)),
                  key=lambda b: sum(1 for _, p in b["knikken"] if p >= 2.5) / (b["tot"] - b["van"]), default=None)
    rustig = [w for w in LUISTER["milou"] if w[1] - w[0] > 12 and w[0] > 80]
    grenzen = [0.0] + S + [EIND, duur]
    for g0, g1 in zip(grenzen, grenzen[1:]):
        sc = sectie(g0 + 0.01)
        if sc == "cold":
            M.knip(g0, g1, lambda: Shot(POM, BOEK, (PW, H, 427, 0)))
        elif sc in ("break", "outro"):
            st = LEZEN[0] if sc == "break" else LEZEN[0] + 12
            M.knip(g0, g1, lambda st=st: Shot(POM, st, (PW, H, 427, 0)))
        elif sc == "drop1":
            knik_blok(g0, g1, KNIK[0], vroeger=0.06)
        elif sc == "slot":
            bron = (tweede["van"], tweede["tot"]) if tweede else KNIK[0]
            knik_blok(g0, g1, bron)
        else:                                           # nieuws, opbouw, duister: luistert, verbaasd
            xs = list(np.arange(g0, g1, 4 * MAAT))
            if len(xs) > 1 and g1 - xs[-1] < 0.9:
                xs.pop()
            for j, x in enumerate(xs):
                w0, w1 = rustig[(j * 3 + int(g0)) % len(rustig)]
                eind = xs[j + 1] if j + 1 < len(xs) else g1
                M.knip(x, eind, lambda w0=w0: Shot(POM, w0 + 1.0, (PW, H, 427, 0)))

    def paint(t):
        img = Image.new("RGB", (W, H), (8, 8, 8))
        for sp, who in ((L, "alexander"), (M, "milou"), (R, "ernst")):
            f = sp.frame(t)
            if f is not None:
                img.paste(Image.fromarray(np.ascontiguousarray(f)).resize((PW, H)), (X[who], 0))
        return img

    # cuesheet vastleggen (controle achteraf)
    log = []
    for who, sp in (("alexander", L), ("milou", M), ("ernst", R)):
        for t0, t1, _ in sp.cuts:
            log.append(dict(wie=who, t0=round(t0, 2), t1=round(t1, 2)))
    (OUT / "cuesheet_v3.json").write_text(json.dumps(sorted(log, key=lambda c: c["t0"]), indent=0))

    if a.stills:
        tijden = [1.5, S[0] + 2, S[1] + 6, S[2] + 4.5, S[3] + 3, S[3] + 13.5, S[4] + 6, S[5] + 7, EIND + 3, EIND + 8]
        sheet = Image.new("RGB", (640 * 2, 360 * 5))
        for k, tt in enumerate(tijden):
            for sp in (L, M, R):
                if sp.actief:
                    sp.actief[1].close()
                sp.actief = None
            # opnieuw door het spoor lopen tot tt (warp heeft frame-volgorde nodig)
            for sp in (L, M, R):
                for j, (aa, bb, maak) in enumerate(sp.cuts):
                    if aa <= tt < bb:
                        sh = maak()
                        if isinstance(sh, Warp):
                            sh.i = int((tt - aa) * FPS)
                        else:
                            sh.t0 += tt - aa
                        sp.actief = (j, sh)
                        break
            sheet.paste(paint(tt).resize((640, 360)), ((k % 2) * 640, (k // 2) * 360))
        sheet.save(OUT / "stills3.jpg", quality=85)
        print(OUT / "stills3.jpg")
        return

    naam = OUT / "pom_video3.mp4"
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
                            "-r", str(FPS), "-i", "-", "-i", str(A5 / "the_future_is_here_5.wav"),
                            "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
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

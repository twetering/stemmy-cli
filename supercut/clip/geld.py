"""
Aflevering → videoclip, stap 1 (audio): POM S12E05 "Let op: geld sparen kost geld" als carnavalskraker.

Alle stemmen komen uit déze aflevering (diarisatie + woordtijden van ElevenLabs STT),
zodat de video later het échte beeld van precies dat moment kan tonen.

    PYTHONPATH=src:. python -m supercut.clip.geld
"""
from __future__ import annotations

import json
import subprocess

import numpy as np

from ..audio import SR, level, write_wav
from ..corpus import ROOT, norm
from ..laughs import load_mp3
from ..mix import Event, highpass, master, render, stretch
from . import fx

BEELD = ROOT / "output" / "clip" / "beeld"
OUT = ROOT / "output" / "clip" / "geld"
TAKE = OUT / "take32.mp3"
BPM, FASE = 140, 0.070
MAAT = 4 * 60 / BPM
TEL = MAAT / 4
WIE = {"speaker_0": "alexander", "speaker_1": "ernst", "speaker_2": "milou"}

# (naam, starttijd in de aflevering, eerste woorden ter controle)
ZINNEN = {
    "boek": (1586.2, "Ja, mijn boek"), "waarom": (86.1, "Waarom kost sparen"),
    "minder_waard": (145.8, "Je geld is minder"), "shady": (293.3, "Beleggen was ook"),
    "verlies": (942.2, "verlies maar eens"), "verloren": (889.5, "10 miljoen verloren"),
    "titel": (24.9, "Let op geld"), "mooi": (1852.4, "Mooi, mooi"), "tering": (2478.8, "Tering ingewikkelde"),
    "trump": (1501.9, "Ieder jongmens"), "lachen": (1504.4, "Ja, het is van Trump"),
    "heroine": (2607.9, "Dat is eigenlijk"), "spuitje": (2612.3, "Ga je heel"), "haai": (1624.8, "Zie je, daar"),
    "naakt": (2781.8, "Dus als het eb"), "different_a": (1022.3, "This time"), "different_m": (986.6, "This time"),
    "cta": (3583.8, "Dit is de meest"), "nooit": (1021.2, "Jij denkt gewoon"),
}
WOORDEN = ["geld", "sparen", "beleggen", "rente", "inflatie", "Trump", "miljoen", "aandelen", "pensioen", "haai"]


def bron():
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(OUT / "s12e05_48k.wav"), "-f", "f32le", "-"],
                         capture_output=True).stdout
    return np.frombuffer(raw, "<i2") .astype(np.float32) / 32768 if False else np.frombuffer(raw, np.float32)


def materiaal():
    """Zinnen en losse woorden uit de aflevering, op STT-woordgrenzen, met hun brontijden."""
    a = bron()
    words = [w for w in json.load(open(BEELD / "s12e05_stt.json"))["words"] if w["type"] == "word"]
    Z = json.load(open(BEELD / "s12e05_zinnen.json"))
    out = {}
    for naam, (t, begin) in ZINNEN.items():
        z = min(Z, key=lambda z: abs(z["start"] - t))
        assert norm(z["text"].split()[0]) == norm(begin.split()[0]), (naam, z["text"])
        s, e = z["start"], z["end"]
        x, lead = fx.zacht(a[int((s - 0.07) * SR):int((e + 0.16) * SR)].copy())
        out[naam] = dict(x=level(highpass(x, 90), -19), lead=lead, bron=s - lead + 0.0, wie=z["wie"], tekst=z["text"])
    for term in WOORDEN:
        kand = []
        for i, w in enumerate(words):
            if norm(w["text"]) == norm(term):
                gb = w["start"] - words[i - 1]["end"] if i else 1
                ga = words[i + 1]["start"] - w["end"] if i + 1 < len(words) else 1
                kand.append((min(gb, ga), w))
        kand.sort(key=lambda k: -k[0])
        for j, (_, w) in enumerate(kand[:3]):
            x, lead = fx.zacht(a[int((w["start"] - 0.06) * SR):int((w["end"] + 0.12) * SR)].copy(), lead=0.06, tail=0.12)
            out[f"w_{term}_{j}"] = dict(x=level(highpass(x, 90), -18), lead=lead, bron=w["start"] - lead,
                                        wie=WIE[w["speaker_id"]], tekst=term)
    return out


def at(maat, tel=0.0):
    return FASE + maat * MAAT + tel * TEL


def main():
    C = materiaal()
    zang = [(w["start"], w["end"]) for w in json.load(open(TAKE.with_suffix(".stt.json")))["words"] if w["type"] == "word"]
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(TAKE), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True).stdout
    muziek = np.frombuffer(raw, np.float32).reshape(-1, 2).copy()
    R = {}
    for p in sorted((ROOT / "output/clip/pom4/reacties").glob("*.wav")):
        R.setdefault(p.stem.rsplit("_", 1)[0], []).append(level(highpass(load_mp3(p), 90), -20))
    rng = np.random.default_rng(9)
    ev, spraak, botsing = [], [], []

    def zeg(naam, t, gain=0.0, pan=0.0, verb=0.07, x=None, rek=1.0, mag=False):
        c = C[naam]
        y = c["x"] if x is None else x
        if rek != 1.0:
            y = stretch(y, rek)
        t0 = t - c["lead"] * rek
        if not mag and any(s < t0 + len(y) / SR + 0.05 and e > t0 - 0.05 for s, e in zang):
            botsing.append(naam)
        ev.append(Event(t=t0, x=y, gain_db=gain, pan=pan, verb=verb,
                        meta=dict(kind="zin" if not naam.startswith("w_") else "woord", naam=naam, wie=c["wie"],
                                  bron=c["bron"], rek=rek, tekst=c["tekst"])))
        spraak.append((t0, t0 + len(y) / SR))
        return t0 + len(y) / SR

    def zaal(t, soorten, n=8, spreid=0.25, gain=-9):
        pool = [x for k in soorten for x in R.get(k, [])]
        for _ in range(n):
            ev.append(Event(t=t + float(rng.uniform(0, spreid)), x=pool[rng.integers(len(pool))],
                            pan=float(rng.uniform(-0.9, 0.9)), gain_db=gain + float(rng.uniform(-4, 1)), verb=0.25,
                            meta=dict(kind="zaal")))

    # intro (0-3)
    zeg("boek", at(0, 1)); zeg("waarom", at(2), gain=1)
    # couplet 1 (4-11)
    zeg("minder_waard", at(4))
    zeg("shady", at(7)); zeg("tering", at(7, 3))
    zeg("verlies", at(8, 2))
    zeg("verloren", at(10))                                           # Alexander echoot Milou
    zeg("titel", 18.72, gain=3)                                       # Ernst-Jan zet het refrein in, eindigt vóór 'Lero'
    # refrein 1 (12-19): het koor zingt zonder onderbreking; daarna juicht de studio
    zaal(34.32, ("ja", "precies", "absoluut"), n=10, spreid=0.2, gain=-7)
    # couplet 2 (20-27)
    zeg("trump", at(20, 2)); zeg("lachen", at(22))
    zeg("heroine", at(24)); zeg("spuitje", at(25, 3), gain=1); zeg("haai", at(26, 2.5))
    zeg("mooi", at(27, 2.5), gain=1)
    # break (28-31): tromgeroffel
    zeg("naakt", at(28, 2.5), verb=0.15)
    zeg("different_a", at(30)); zeg("different_m", at(31), pan=0.1)
    # slotrefrein (32-35 instrumentaal): woordmelodie uit de aflevering, dan Ernst-Jan; 36-39 het koor
    pos = [0, 3, 6, 8, 11, 14]
    for blok in (32, 34):
        for k, p in enumerate(pos if blok == 32 else pos[:3]):
            term = WOORDEN[(k + (blok - 32) * 3) % len(WOORDEN)]
            sleutel = next((f"w_{term}_{j}" for j in range(3) if f"w_{term}_{j}" in C), None)
            if sleutel:
                zeg(sleutel, at(blok, p / 2), gain=2)
    zeg("titel", at(35), gain=3)
    zaal(at(39, 2), ("ja", "jezus", "ongelooflijk"), n=12, spreid=0.3, gain=-7)
    # outro (40-41)
    zeg("cta", at(40), verb=0.06, mag=True)

    duck = np.zeros(len(muziek) + 6 * SR, np.float32)
    for a, b in spraak:
        duck[int(a * SR):int(b * SR)] = 1
    from scipy.ndimage import maximum_filter1d, uniform_filter1d
    duck = uniform_filter1d(maximum_filter1d(duck, int(0.2 * SR)), int(0.06 * SR))[: len(muziek)]
    m = muziek * (1 - 0.45 * duck)[:, None]
    for ch, p in ((0, -1.0), (1, 1.0)):
        ev.append(Event(t=0, x=m[:, ch], pan=p, gain_db=-6, meta=dict(kind="muziek")))
    x = render(ev, tail=2.5, verb_level=0.22)
    meet = master(x, OUT / "sparen_kost_geld")
    (OUT / "lied.json").write_text(json.dumps(dict(naam="sparen_kost_geld", bpm=BPM, fase=FASE, refrein=[[12, 20], [36, 40]])))
    (OUT / "events.json").write_text(json.dumps([dict(t=e.t, dur=len(e.x) / SR, **e.meta) for e in ev], ensure_ascii=False))
    print(f"klaar: {OUT / 'sparen_kost_geld.mp3'}  ({len(x) / SR:.0f}s, {meet['input_i']} LUFS)")
    print("over de zang heen:", botsing or "niets")


if __name__ == "__main__":
    main()

"""
Lachband + commentaar onder een bestaand videofragment, alleen met echte POM-stemmen.

Het fragment blijft intact (beeld én geluid); erbovenop komen droge POM-zinnen in de stiltes en
een lachband van echt POM-gelach dat aanzwelt met het ongemak. Nooit over de originele spraak heen.

    PYTHONPATH=src:. python -m supercut.clip.lachband
"""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

import numpy as np

from ..audio import SR, level, write_wav
from ..corpus import ROOT
from ..laughs import load_mp3, precise
from ..mix import Event, highpass, render
from . import fx
from .knuppel import exact

OUT = ROOT / "output" / "clip" / "lachband"
S12E05 = ROOT / "output" / "clip" / "geld" / "s12e05_48k.wav"
S12E06 = ROOT / "output" / "clip" / "afl" / "zVc8KrLzsGQ" / "audio48k.wav"

# (tijd in het fragment, bron, tekst, gain) — bron: corpus-index in kandidaten.json, of ("s12e05"/"s12e06", start), of wav
CUES = [
    (16.70, "Ja, nee, dat was duidelijk.", 0),
    (24.05, "Dat mag best iedereen zien.", 0),
    (26.60, "Ja, nee, dit gaat nu alleen maar tegenvallen.", 0),
    (31.00, "Gaan we nog allemaal niks over zeggen?", 0),
    (33.45, "Heel meditatief.", 0),
    (35.00, "Maakt niet uit, allemaal heel normaal.", 0),
    (37.40, "En die moest dus weg.", 0),
    (39.60, "Wij zijn hier volgende week weer.", 0),
    (46.60, "Behalve dat dat dus niet het geval was.", 0),
    (49.60, "En dat leidde tot hilariteit.", 0),
    (53.00, "Dit was niet georchestreerd.", 0),
    (55.60, "Dit was geweldig.", 0),
]
VAST = {"Dit was niet georchestreerd.": ROOT / "output/clip/pom5/clips/georkestreerd.wav",
        "Dit was geweldig.": ROOT / "output/clip/pom/clips/geweldig.wav"}


def wav(p) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(p), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True).stdout
    return np.frombuffer(raw, np.float32).copy()


def zinnen() -> dict:
    K = {k["text"]: k for k in json.load(open(OUT / "kandidaten.json"))}
    bronnen = {"s12e05": wav(S12E05), "s12e06": wav(S12E06)}
    d = OUT / "clips"
    d.mkdir(exist_ok=True)
    C = {}
    for _, tekst, _ in CUES:
        p = d / (str(abs(hash(tekst)) % 10**8) + ".wav")
        if tekst in VAST:
            x = load_mp3(VAST[tekst])
        elif p.exists():
            x = load_mp3(p)
        else:
            k = K[tekst]
            if k["bron"] == "corpus":
                r = precise(k["url"], k["start"], k["end"], tekst)
                x, _ = fx.zacht(r[0])
            else:
                x, *_ = exact(bronnen[k["bron"]], k["start"], tekst, cache=d / (p.stem + ".json"))
            write_wav(p, x)
        C[tekst] = level(highpass(x, 90), -18)
    return C


def lachjes() -> list[np.ndarray]:
    """Echt POM-gelach: [lacht]/[gelach] uit S12E06 (ElevenLabs-events) + eerder geoogste POM-lachjes."""
    a = bronnen = wav(S12E06)
    L = []
    for w in json.load(open(S12E06.parent / "stt.json"))["words"]:
        if w["type"] == "audio_event" and ("lach" in w["text"]) and w["end"] - w["start"] >= 0.4:
            x = a[int((w["start"] - 0.08) * SR):int((w["end"] + 0.15) * SR)].copy()
            f = int(0.03 * SR)
            x[:f] *= np.linspace(0, 1, f)
            x[-f * 2:] *= np.linspace(1, 0, f * 2)
            L.append(level(highpass(x, 120), -22))
    for p in sorted((ROOT / "output/clip/pom2/lachjes").glob("l*.wav")):
        L.append(level(highpass(load_mp3(p), 120), -22))
    for naam in ("hahaHAAA", "hehehe", "hahaha", "fijn_haha"):
        for p in (ROOT / "output/clip/pom3/sounds").glob(f"*_POM_{naam}.mp3"):
            L.append(level(highpass(load_mp3(p), 120), -21))
    return L


def main():
    C = zinnen()
    L = lachjes()
    print(f"{len(C)} zinnen, {len(L)} echte POM-lachjes")
    orig = wav(OUT / "bron.wav")
    stt = json.load(open(OUT / "stt.json"))
    spraak = [(w["start"], w["end"]) for w in stt["words"] if w["type"] == "word"]
    rng = np.random.default_rng(12)
    ev, botsing = [], []

    def zeg(t, tekst, gain=0.0):
        x = C[tekst]
        if any(s < t + len(x) / SR + 0.05 and e > t - 0.05 for s, e in spraak):
            botsing.append(tekst)
        ev.append(Event(t=t, x=x, gain_db=gain, pan=float(rng.uniform(-0.25, 0.25)), verb=0.04,
                        meta=dict(kind="commentaar", tekst=tekst)))

    def lach(t, n, gain=-6.0, spreid=0.6):
        """n echte lachjes tegelijk: 1 = iemand grinnikt, 12 = de hele studio ligt dubbel."""
        for _ in range(n):
            ev.append(Event(t=t + float(rng.uniform(0, spreid)), x=L[rng.integers(len(L))],
                            pan=float(rng.uniform(-0.9, 0.9)), gain_db=gain + float(rng.uniform(-4, 1)), verb=0.18,
                            meta=dict(kind="lach")))

    for t, tekst, g in CUES:
        zeg(t, tekst, g)
    # de lachband zwelt mee met het ongemak
    lach(25.4, 1, gain=-8)                  # zij frunnikt aan haar haar
    lach(29.9, 2, gain=-9)                  # microfoon zakt
    lach(32.9, 3, gain=-8)
    lach(34.4, 4, gain=-7)
    lach(36.8, 7, gain=-6, spreid=0.8)      # beeld weg
    lach(38.8, 5, gain=-7)
    lach(43.75, 14, gain=-4, spreid=0.5)    # "We gaan beginnen."
    lach(45.0, 8, gain=-7, spreid=1.2)
    lach(51.6, 4, gain=-8)
    lach(54.15, 3, gain=-9)
    lach(57.0, 6, gain=-7, spreid=0.8)

    duur = len(orig) / SR
    x = render(ev, tail=0.0, verb_level=0.2)[: len(orig)]
    if len(x) < len(orig):
        x = np.pad(x, ((0, len(orig) - len(x)), (0, 0)))
    # origineel blijft onaangetast; de laag erbovenop wordt naar het niveau van het origineel gebracht
    def lufs(y):
        return 20 * np.log10(np.sqrt(np.mean(y ** 2)) + 1e-9)
    laag = x * 10 ** ((lufs(orig) - 2 - lufs(x.mean(1))) / 20)
    mix = np.stack([orig, orig], 1) + laag
    mix /= max(1.0, np.abs(mix).max() / 0.97)
    write_wav(OUT / "lachband_mix.wav", mix)
    write_wav(OUT / "lachband_alleen.wav", laag)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(OUT / "bron.mp4"), "-i", str(OUT / "lachband_mix.wav"),
                    "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-shortest",
                    str(OUT / "fragment_met_lachband.mp4")], check=True)
    (OUT / "events.json").write_text(json.dumps([dict(t=e.t, dur=len(e.x) / SR, **e.meta) for e in ev], ensure_ascii=False))
    print(f"klaar: {OUT / 'fragment_met_lachband.mp4'} ({duur:.1f}s)")
    print("over de originele spraak heen:", botsing or "niets")


if __name__ == "__main__":
    main()

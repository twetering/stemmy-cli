"""
Lachband + commentaar v2: ook de eerste 20 s (de presentator die met zijn smartphone zit te filmen), en meer variatie:
gelach per soort (grinnik / giechel / bulderlach), ongemakkelijke geluiden (keelschrapen, zuchten, tongklik),
een eenzame nalacher, en echte POM-reacties ("Jezus", "Oké").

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
    (3.20, "Ja, TikTok in de tent.", 3),                 # over haar heen, zachter (commentaar-in-de-zaal)
    (9.72, "Wat is zijn algoritme?", 4),
    (13.40, "De toekomst is hier.", 3),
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
VAST = {"De toekomst is hier.": ROOT / "output/clip/pom/clips/hier.wav",
        "Dit was niet georchestreerd.": ROOT / "output/clip/pom5/clips/georkestreerd.wav",
        "Dit was geweldig.": ROOT / "output/clip/pom/clips/geweldig.wav"}


def wav(p) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(p), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True).stdout
    return np.frombuffer(raw, np.float32).copy()


def zinnen() -> dict:
    K = {k["text"]: k for k in json.load(open(OUT / "kandidaten.json"))}
    K["De toekomst is hier."] = dict(bron="vast")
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
                r = precise(k["url"], k["start"], k["end"], tekst) or precise(k["url"], k["start"], k["end"], tekst, pad=(4, 4))
                if r is None:
                    raise ValueError(f"niet gevonden in de bron: {tekst}")
                x, _ = fx.zacht(r[0])
            else:
                x, *_ = exact(bronnen[k["bron"]], k["start"], tekst, cache=d / (p.stem + ".json"))
            write_wav(p, x)
        C[tekst] = level(highpass(x, 90), -18)
    return C


def klanken() -> dict[str, list[np.ndarray]]:
    """Echte POM-klanken per soort: grinnik (<0,8 s), giechel (0,8–1,6 s), bulder (>1,6 s), keel, zucht, tong."""
    bron = {"s12e06": wav(S12E06), "s12e05": wav(S12E05)}
    K = {k: [] for k in ("grinnik", "giechel", "bulder", "keel", "zucht", "tong")}

    def neem(a, s, e, gain=-22):
        x = a[int((s - 0.08) * SR):int((e + 0.15) * SR)].copy()
        f = int(0.03 * SR)
        x[:f] *= np.linspace(0, 1, f)
        x[-f * 2:] *= np.linspace(1, 0, f * 2)
        return level(highpass(x, 120), gain)

    def soort_lach(x):
        d = len(x) / SR
        return "grinnik" if d < 0.8 else "giechel" if d < 1.6 else "bulder"

    evs = [("s12e06", w["text"], w["start"], w["end"]) for w in json.load(open(S12E06.parent / "stt.json"))["words"]
           if w["type"] == "audio_event"]
    evs += [("s12e05", g["tekst"], g["start"], g["end"]) for g in json.load(open(OUT / "s12e05_geluiden.json"))]
    for src, t, s0, e0 in evs:
        if e0 - s0 < 0.25:
            continue
        x = neem(bron[src], s0, e0)
        if "lach" in t:
            K[soort_lach(x)].append(x)
        elif "keel" in t:
            K["keel"].append(level(x, -24))
        elif "zucht" in t:
            K["zucht"].append(level(x, -24))
        elif "tong" in t:
            K["tong"].append(level(x, -24))
    for p in sorted((ROOT / "output/clip/pom2/lachjes").glob("l*.wav")):
        x = level(highpass(load_mp3(p), 120), -22)
        K[soort_lach(x)].append(x)
    for naam in ("hahaHAAA", "hehehe", "hahaha", "fijn_haha"):
        for p in (ROOT / "output/clip/pom3/sounds").glob(f"*_POM_{naam}.mp3"):
            x = level(highpass(load_mp3(p), 120), -21)
            K[soort_lach(x)].append(x)
    return K


def reacties() -> dict[str, list[np.ndarray]]:
    R = {}
    for p in sorted((ROOT / "output/clip/pom4/reacties").glob("*.wav")):
        R.setdefault(p.stem.rsplit("_", 1)[0], []).append(level(highpass(load_mp3(p), 90), -21))
    return R


def main():
    C = zinnen()
    K = klanken()
    R = reacties()
    print(f"{len(C)} zinnen; klanken: " + ", ".join(f"{k} {len(v)}" for k, v in K.items()))
    orig = wav(OUT / "bron.wav")
    stt = json.load(open(OUT / "stt.json"))
    spraak = [(w["start"], w["end"]) for w in stt["words"] if w["type"] == "word"]
    rng = np.random.default_rng(21)
    ev, botsing = [], []

    def zeg(t, tekst, gain=0.0):
        x = C[tekst]
        over = any(s < t + len(x) / SR + 0.05 and e > t - 0.05 for s, e in spraak)
        if over and t > 15.3:                           # na de eerste 15 s: nooit over de echte spraak heen
            botsing.append(tekst)
        ev.append(Event(t=t, x=x, gain_db=gain, pan=float(rng.uniform(-0.35, 0.35)), verb=0.04,
                        meta=dict(kind="commentaar", tekst=tekst)))

    def klank(t, soort, gain=0.0, pan=None):
        pool = K[soort] if soort in K else R[soort]
        ev.append(Event(t=t, x=pool[rng.integers(len(pool))], gain_db=gain,
                        pan=float(rng.uniform(-0.8, 0.8)) if pan is None else pan, verb=0.15, meta=dict(kind=soort)))

    def zaal(t, mix: dict, spreid=0.6, gain=-6.0):
        """Gelaagd gelach: bijv. {'grinnik': 3, 'giechel': 4, 'bulder': 2}."""
        for soort, n in mix.items():
            for _ in range(n):
                klank(t + float(rng.uniform(0, spreid)), soort, gain=gain + float(rng.uniform(-4, 1)))

    for t, tekst, g in CUES:
        zeg(t, tekst, g)

    # ── eerste 20 s: de telefoon
    klank(1.6, "grinnik", gain=-12, pan=-0.6)           # iemand in de zaal ziet de telefoon
    klank(4.6, "grinnik", gain=-11, pan=0.5)
    klank(6.4, "giechel", gain=-12, pan=-0.3)           # hij houdt hem nog hoger
    klank(11.0, "grinnik", gain=-11, pan=0.7)
    klank(14.6, "giechel", gain=-12)
    klank(16.55, "grinnik", gain=-9)                    # "Zoiets?"
    klank(20.0, "grinnik", gain=-11, pan=0.4)           # "Ja, dat is goed."
    # ── de stilte: ongemak, opbouw
    klank(23.45, "jezus", gain=-9, pan=-0.5)
    zaal(25.4, {"grinnik": 1}, gain=-9)
    klank(28.0, "keel", gain=-6, pan=0.4)               # iemand schraapt de keel
    zaal(29.9, {"grinnik": 2}, gain=-9)
    klank(30.5, "zucht", gain=-7, pan=-0.4)
    zaal(32.9, {"grinnik": 1, "giechel": 2}, gain=-8)
    zaal(34.3, {"giechel": 3, "grinnik": 2}, gain=-7)
    # ── beeld weg: het breekt
    zaal(36.8, {"giechel": 4, "bulder": 3}, spreid=0.8, gain=-6)
    zaal(38.8, {"giechel": 3, "grinnik": 2}, gain=-8)
    klank(41.0, "keel", gain=-7, pan=0.3)               # stilte… keelschrapen
    klank(41.9, "bulder", gain=-10, pan=-0.7)           # de eenzame nalacher
    # ── "We gaan beginnen."
    zaal(43.75, {"bulder": 6, "giechel": 6, "grinnik": 3}, spreid=0.5, gain=-4)
    zaal(45.0, {"giechel": 4, "grinnik": 4}, spreid=1.4, gain=-8)
    klank(46.4, "oké", gain=-10, pan=0.6)
    klank(48.9, "bulder", gain=-11, pan=0.7)            # nalacher
    zaal(51.6, {"grinnik": 2, "giechel": 2}, gain=-8)
    klank(52.5, "zucht", gain=-8)
    zaal(54.15, {"grinnik": 2, "giechel": 1}, gain=-9)
    zaal(57.0, {"giechel": 3, "bulder": 2, "grinnik": 2}, spreid=0.8, gain=-7)
    klank(59.6, "grinnik", gain=-12, pan=-0.8)          # de allerlaatste

    duur = len(orig) / SR
    x = render(ev, tail=0.0, verb_level=0.2)[: len(orig)]
    if len(x) < len(orig):
        x = np.pad(x, ((0, len(orig) - len(x)), (0, 0)))
    # origineel blijft onaangetast; de laag erbovenop wordt naar het niveau van het origineel gebracht
    def lufs(y):
        return 20 * np.log10(np.sqrt(np.mean(y ** 2)) + 1e-9)
    # vaste ijking: commentaar met gain 0 klinkt ongeveer even luid als de originele spraak (≈ -29 dB) (gemeten op de commentaarzinnen zonder gainverschil)
    nul = [e for e in ev if e.meta.get("kind") == "commentaar" and e.gain_db == 0]
    ref = np.concatenate([x[int(e.t * SR):int(e.end * SR)].mean(1) for e in nul])
    laag = x * 10 ** ((-32 - lufs(ref)) / 20)
    mix = np.stack([orig, orig], 1) + laag
    # het hele geheel (origineel + laag, zelfde verhouding) naar een normaal luistervolume: piek -1 dBFS
    mix *= 0.89 / (np.abs(mix).max() + 1e-9)
    write_wav(OUT / "lachband2_mix.wav", mix)
    write_wav(OUT / "lachband2_alleen.wav", laag)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(OUT / "bron.mp4"), "-i", str(OUT / "lachband2_mix.wav"),
                    "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-shortest",
                    str(OUT / "fragment_met_lachband2.mp4")], check=True)
    (OUT / "events2.json").write_text(json.dumps([dict(t=e.t, dur=len(e.x) / SR, **e.meta) for e in ev], ensure_ascii=False))
    print(f"klaar: {OUT / 'fragment_met_lachband2.mp4'} ({duur:.1f}s)")
    print("na 15 s over de originele spraak heen:", botsing or "niets")


if __name__ == "__main__":
    main()

"""
POM → videoclip, stap 1: het nummer "De toekomst is hier".

    PYTHONPATH=src:. python -m supercut.clip.pom muziek     # instrumentaal + grid
    PYTHONPATH=src:. python -m supercut.clip.pom mix        # zinnen op het grid → mp3
"""
from __future__ import annotations

import sys

from ..corpus import ROOT
from .muziek import Sectie, genereer, grid, plan

OUT = ROOT / "output" / "clip" / "pom"
BPM = 120
SPRAAKRUIMTE = ["sparse midrange to leave room for spoken word", "no lead melody"]
SECTIES = [
    Sectie("Intro", 8, ["filtered four-on-the-floor kick", "rising low-pass filter sweep", "retro rave stab teasers",
                        "anticipation"], ["full drop"]),
    Sectie("Verse 1", 16, ["steady house groove", "warm analog bassline", "muted piano chords on offbeats", *SPRAAKRUIMTE],
           ["busy synth leads", "vocals"]),
    Sectie("Pre-chorus 1", 4, ["snare roll build", "white noise riser", "tension"], ["drop"]),
    Sectie("Chorus 1", 8, ["full drop", "big 90s piano house stabs", "euphoric rave chords", "pumping sidechain bass",
                           "hands in the air"], ["quiet"]),
    Sectie("Verse 2", 16, ["groove with glitchy digital textures", "arpeggiated synth", "slightly darker",
                           *SPRAAKRUIMTE], ["vocals"]),
    Sectie("Pre-chorus 2", 4, ["snare roll build", "riser", "tension"], ["drop"]),
    Sectie("Chorus 2", 8, ["full drop", "big 90s piano house stabs", "euphoric rave chords", "pumping sidechain bass"]),
    Sectie("Bridge", 8, ["breakdown", "no drums", "warm pads", "soft piano", "intimate and emotional"],
           ["kick drum", "drums", "loud"]),
    Sectie("Final chorus", 8, ["biggest drop", "key lift feeling", "full energy", "big 90s piano house stabs"]),
    Sectie("Outro", 8, ["groove winding down", "filter closing", "elements dropping out one by one", "ends on a single stab"]),
]
GLOBAAL = ["90s eurodance meets modern french house", f"{BPM} bpm", "A minor", "punchy four-on-the-floor",
           "nostalgic Windows 98 era rave synths", "tight modern mix", "instrumental", "no vocals"]
NIET = ["vocals", "singing", "rap", "spoken word", "choir", "lyrics", "tempo changes"]


def muziek():
    p = plan(SECTIES, BPM, GLOBAAL, NIET)
    mp3 = genereer(p, OUT / "instrumentaal.mp3", seed=11)
    g = grid(mp3, BPM)
    print(f"{mp3}  duur {g['duur']:.1f}s  gemeten {g['bpm_gemeten']:.2f} bpm  t0 {g['t0']:.3f}s")
    import json
    (OUT / "grid.json").write_text(json.dumps(g))



# ── stap 2: zinnen op het grid ───────────────────────────────────────────

import json  # noqa: E402
from concurrent.futures import ThreadPoolExecutor  # noqa: E402

import numpy as np  # noqa: E402

from ..audio import SR, level, write_wav  # noqa: E402
from ..laughs import load_mp3, precise  # noqa: E402
from ..mix import Event, f0, highpass, master, pitch, render, stretch  # noqa: E402

MAAT = 4 * 60 / BPM
TEL = MAAT / 4

# naam → (index in pom_scores.json, optioneel alleen dit stuk van de zin)
LIJNEN = {
    "uitkijken": (0, None), "daar": (78, None), "goedkomen": (146, None), "vooruit": (1325, None),
    "39": (1265, None), "opgelost": (1355, None), "overal": (1551, "if it works here it works everywhere"), "overval": (539, None),
    "bizar": (1229, None), "feed": (431, "ik zou zeggen feed the machine"), "dopamine": (761, None),
    "slot": (762, None), "kans": (1445, None), "robots": (1159, None), "nadoen": (970, None),
    "taxi": (1155, None), "winnen": (1263, None), "kwaad": (568, None), "onzin": (543, None),
    "wtf_hier": (151, "what the fuck gebeurt hier"), "dichtbij": (643, None), "tegenvallen": (655, None),
    "wtf_man": (796, None), "hier": (1201, "the future is here"), "alweer": (1200, "the future is already here"),
    "verdeeld": (1201, "but it's not equally distributed"), "garbage": (669, None),
    "onrust": (657, None), "rust": (765, None), "leven": (612, None), "hou": (111, None),
    "geweldig": (999, None), "volgende": (456, None), "muziek": (1283, None),
}

TRIM = {"daar": 4, "taxi": 1, "hou": 5, "tegenvallen": 6}

# nieuwe tijdlijn: (bronmaten, label) — de muziek wordt per maat herschikt
EDIT = [(range(0, 8), "intro"), (range(8, 24), "couplet1"), (range(24, 28), "pre1"), (range(28, 36), "refrein1"),
        (range(36, 52), "couplet2"), (range(52, 56), "pre2"), (range(56, 64), "refrein2"), (range(64, 72), "post"),
        (range(72, 80), "brug"), (range(56, 64), "slotrefrein"), (range(80, 84), "outro")]


def clips() -> dict:
    """Elke regel exact knippen met ElevenLabs STT-woordtijden (gecachet)."""
    S = json.load(open(ROOT / "output" / "clip" / "pom_scores.json"))
    d = OUT / "clips"
    d.mkdir(parents=True, exist_ok=True)

    def één(kv):
        naam, (n, deel) = kv
        p = d / f"{naam}.wav"
        if p.exists():
            return naam, (load_mp3(p), json.load(open(p.with_suffix(".json"))))
        s = S[n]
        r = precise(s["url"], s["start"], s["end"], deel or s["text"])
        if r is None:
            print("  ! niet gevonden:", naam, s["text"])
            return naam, None
        x, w = r
        write_wav(p, x)
        p.with_suffix(".json").write_text(json.dumps(w, ensure_ascii=False))
        return naam, (x, w)

    with ThreadPoolExecutor(2) as ex:                       # ElevenLabs: max 2 tegelijk
        out = {k: v for k, v in ex.map(één, LIJNEN.items()) if v}
    for k, (x, w) in out.items():
        if k in TRIM:                                      # STT hoorde nog buurwoorden vooraan
            a = w[TRIM[k]][1] - 0.07
            x = x[int(a * SR):].copy()
            x[:240] *= np.linspace(0, 1, 240)
            w = [(t, s - a, e - a) for t, s, e in w[TRIM[k]:]]
        out[k] = (level(highpass(x, 90), -19), w)
    return out


def muziekbed() -> np.ndarray:
    """Instrumentaal → stereo, per maat herschikt volgens EDIT (korte crossfades op naden)."""
    import subprocess
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(OUT / "instrumentaal.mp3"), "-ac", "2", "-ar", str(SR),
                          "-f", "f32le", "-"], capture_output=True).stdout
    m = np.frombuffer(raw, np.float32).reshape(-1, 2)
    t0 = json.load(open(OUT / "grid.json")).get("fase", 0.05)
    n = int(MAAT * SR)
    xf = int(0.012 * SR)
    delen, vorige = [], None
    for maten, _ in EDIT:
        for b in maten:
            i = int((t0 + b * MAAT) * SR)
            seg = m[max(0, i - xf): i + n].copy()
            if len(seg) < n + xf:
                seg = np.pad(seg, ((n + xf - len(seg), 0), (0, 0)))
            delen.append((seg, vorige is not None and b != vorige + 1))
            vorige = b
    out = np.zeros(((len(delen)) * n + xf, 2), np.float32)
    for k, (seg, naad) in enumerate(delen):
        i = k * n
        if naad:                                            # niet-aansluitende maat: crossfade
            seg = seg.copy()
            seg[:xf] *= np.linspace(0, 1, xf)[:, None]
            out[i:i + xf] *= np.linspace(1, 0, xf)[:, None]
            out[i:i + n + xf] += seg
        else:
            out[i:i + n] = seg[xf:]
    # uitfaden over de laatste 3 maten
    f = int(3 * MAAT * SR)
    out[-f:] *= np.linspace(1, 0, f)[:, None] ** 2
    return out[:len(delen) * n]


BRON = [b for maten, _ in EDIT for b in maten]
NOOT = "C C# D D# E F F# G G# A A# B".split()


def drieklank(maat: int) -> tuple[float, float, float]:
    """Akkoord dat de muziek in deze maat speelt (chroma) → drieklank in Hz rond 220."""
    import librosa
    if not hasattr(drieklank, "y"):
        drieklank.y, _ = librosa.load(str(OUT / "instrumentaal.mp3"), sr=22050)
    b = BRON[min(maat, len(BRON) - 1)]
    y = drieklank.y[int((0.05 + b * MAAT) * 22050):int((0.05 + (b + 1) * MAAT) * 22050)]
    c = librosa.feature.chroma_cqt(y=y, sr=22050).mean(1)
    # beste drieklank (mineur/majeur) op basis van de drie tonen samen
    best = max(((c[r] + c[(r + t) % 12] + c[(r + 7) % 12], r, t) for r in range(12) for t in (3, 4)))
    _, r, t = best
    hz = lambda pc: 220.0 * 2 ** (((pc - 9) % 12) / 12)
    return hz(r), hz((r + t) % 12), hz((r + 7) % 12)


def sectie_start(label: str) -> int:
    k = 0
    for maten, lab in EDIT:
        if lab == label:
            return k
        k += len(maten)
    raise KeyError(label)


def mix():
    C = clips()
    bed = muziekbed()
    ev: list[Event] = []
    lead = 0.07                              # precise() knipt 70ms vóór het eerste woord

    def zeg(naam, maat, tel=0.0, pan=0.0, gain=0.0, verb=0.08, x=None):
        if naam not in C and x is None:
            return
        clip = C[naam][0] if x is None else x
        ev.append(Event(t=maat * MAAT + tel * TEL - lead, x=clip, pan=pan, gain_db=gain, verb=verb,
                        meta=dict(kind="zin", naam=naam, maat=maat, tel=tel)))

    def stuk(naam, i0, i1, extra=0.05):
        """Woorden i0..i1 uit een geknipte regel."""
        x, w = C[naam]
        a = max(0.0, w[i0][1] - 0.02 + lead) if i0 else 0.0
        b = w[i1][2] + extra + lead
        y = x[int(a * SR):int(b * SR)].copy()
        f = int(0.006 * SR)
        y[:f] *= np.linspace(0, 1, f)
        y[-f * 2:] *= np.linspace(1, 0, f * 2)
        return y

    def toe():                               # "De toe-"
        x, w = C["hier"]
        a, b = 0.0, w[1][1] + lead + 0.2
        y = x[: int(b * SR)].copy()
        y[-240:] *= np.linspace(1, 0, 240)
        return y

    def akkoord(maat, tel, noten=None, duur=TEL * 2, gain=-4):
        """'hier' uitgerekt en gestemd op een A-mineur drieklank: spraak wordt zang."""
        h = stuk("hier", 3, 3, extra=0.12)
        h = stretch(h, duur / (len(h) / SR))
        g = f0(h) or 150.0
        noten = noten or drieklank(maat)
        print(f"    akkoord maat {maat}: " + " ".join(NOOT[int(round(12 * np.log2(n / 261.63))) % 12] for n in noten))
        for k, hz in enumerate(noten):
            while hz / g > 1.5:
                hz /= 2
            while g / hz > 1.5:
                hz *= 2
            y = pitch(h, 12 * np.log2(hz / g))
            ev.append(Event(t=maat * MAAT + tel * TEL - 0.02, x=level(y, -21), pan=(-0.6, 0.0, 0.6)[k],
                            gain_db=gain, verb=0.35, meta=dict(kind="akkoord")))

    def stotter_hier(maat):                  # 8 achtsten 'hier', elke keer hoger
        h = stuk("hier", 3, 3, extra=0.0)[: int(TEL / 2 * SR * 0.9)]
        for k, st in enumerate((0, 2, 3, 5, 7, 8, 10, 12)):
            ev.append(Event(t=maat * MAAT + k * TEL / 2, x=pitch(h, st), pan=(-0.4, 0.4)[k % 2], gain_db=-2, verb=0.1,
                            meta=dict(kind="stotter")))

    def refrein(m0, groot=False):
        for r in (0, 4):
            zeg("hier", m0 + r, 0, gain=1)
            zeg("alweer", m0 + r + 1, 0, pan=-0.1)
            akkoord(m0 + r + 1, 2, gain=-4 if groot else -7)
            for k in range(4):               # "De toe-" op de tellen
                zeg(None, m0 + r + 2, k, pan=(-0.5, 0.5)[k % 2], gain=-1, x=toe())
            zeg("hier", m0 + r + 3, 0, gain=1)
            akkoord(m0 + r + 3, 2, gain=-3 if groot else -6)
            if groot or r:
                zeg("garbage", m0 + r + 3, 2.0, pan=0.35, gain=0)

    # intro
    m = sectie_start("intro")
    zeg("uitkijken", m + 2)
    zeg("hier", m + 4, verb=0.3)
    for k in range(4):
        zeg(None, m + 6, k * 1.0, pan=(-0.5, 0.5)[k % 2], x=toe())
    zeg("muziek", m + 7, 2)
    # couplet 1: één regel per twee maten, rijmparen
    m = sectie_start("couplet1")
    for k, n in enumerate(["goedkomen", "vooruit", "39", "opgelost", "overal", "overval", "bizar", "daar"]):
        zeg(n, m + 2 * k, pan=(-0.12, 0.12)[k % 2])
    m = sectie_start("pre1")
    zeg("kwaad", m); zeg("onzin", m + 1); zeg("wtf_hier", m + 2); stotter_hier(m + 3)
    refrein(sectie_start("refrein1"))
    m = sectie_start("couplet2")
    for k, n in enumerate(["feed", "dopamine", "slot", "kans", "robots", "nadoen", "taxi", "winnen"]):
        zeg(n, m + 2 * k, pan=(-0.12, 0.12)[k % 2])
    m = sectie_start("pre2")
    zeg("dichtbij", m); zeg("tegenvallen", m + 1); zeg("wtf_man", m + 2, gain=4); stotter_hier(m + 3)
    refrein(sectie_start("refrein2"), groot=True)
    m = sectie_start("post")
    for k in range(4):
        zeg("garbage", m + k, pan=(-0.5, 0.5)[k % 2], gain=-1 if k < 3 else 1)
    zeg("feed", m + 4, pan=-0.3); zeg("dopamine", m + 5, pan=0.3); zeg("slot", m + 6); zeg("dichtbij", m + 7, 2)
    m = sectie_start("brug")
    zeg("onrust", m, verb=0.35); zeg("rust", m + 2, verb=0.4); zeg("leven", m + 4, verb=0.4)
    zeg("hou", m + 6, verb=0.5)
    refrein(sectie_start("slotrefrein"), groot=True)
    m = sectie_start("outro")
    zeg("hier", m, verb=0.2); zeg("verdeeld", m + 1, verb=0.3); zeg("volgende", m + 2, 2, verb=0.35)

    # muziek dempen onder spraak (sidechain-achtig, 60ms attack / 300ms release)
    stem = np.zeros(len(bed), np.float32)
    for e in ev:
        if e.meta.get("kind") == "zin":
            i = int(e.t * SR)
            stem[max(0, i):i + len(e.x)] = 1
    from scipy.ndimage import maximum_filter1d, uniform_filter1d
    stem = uniform_filter1d(maximum_filter1d(stem, int(0.3 * SR)), int(0.06 * SR))
    bed = bed * (1 - 0.45 * stem)[:, None]
    for ch, p in ((0, -1.0), (1, 1.0)):
        ev.append(Event(t=0, x=bed[:, ch], pan=p, gain_db=-9, meta=dict(kind="muziek")))
    x = render(ev, tail=1.5, verb_level=0.3)
    meet = master(x, OUT / "de_toekomst_is_hier")
    (OUT / "events.json").write_text(json.dumps([dict(t=e.t, dur=len(e.x) / SR, **e.meta) for e in ev], ensure_ascii=False))
    print(f"klaar: {OUT / 'de_toekomst_is_hier.mp3'}  ({len(bed) / SR:.0f}s, in {meet['input_i']} LUFS)")


if __name__ == "__main__":
    {"muziek": muziek, "mix": mix, "clips": clips}[sys.argv[1]]()

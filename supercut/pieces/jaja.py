"""
JA. — een oratorium van instemming, uit POM S12E08–E10.

In drie afleveringen zeggen de hosts 987 keer 'ja'. Andere transcribers gooien die weg;
Nemotron (verbatim) bewaart ze, met woordtiming. Hier worden ze het instrument: elk 'ja'
wordt op toonhoogte gezet en zingt mee in een koor dat de vragen van de hosts beantwoordt.

  I    stemmen   — 'Oké, waar zullen we het nu eens over hebben?' 1, 2, 4, 8 ja's
  II   vragen    — op 92 BPM, Dm–Bb–F–C; elke vraag krijgt een akkoord van ja's als antwoord
  III  twijfel   — alles valt stil; '…de AI slimmer is dan jij.' Het enige 'nee'.
  IV   wolk      — alle ja's tegelijk, canon van zinnen eroverheen, abrupt einde
  coda           — 'Wat? Waar kijk ik naar? Ja.'

    PYTHONPATH=src python -m supercut.pieces.jaja [--alleen-ja]
"""

from __future__ import annotations

import pickle
import sys
from functools import lru_cache

import numpy as np

from ..audio import SR, level
from ..corpus import ROOT
from ..mix import Event, drone, highpass, impulse_response, kick, lowpass, master, pitch, render, stretch, tick

CACHE = ROOT / "supercut" / "cache" / "jaja"
OUT = ROOT / "output" / "supercut" / "jaja"
BPM = 92
BEAT = 60 / BPM
BAR = 4 * BEAT
T0 = 0.4

# akkoorden als MIDI-noten (koorligging rond de spreekstem: D3–D4)
CHORDS = {"Dm": [50, 53, 57, 62], "Bb": [46, 50, 53, 58], "F": [53, 57, 60, 65], "C": [48, 52, 55, 60]}
PROG = ["Dm", "Bb", "F", "C"]


def hz(m: float) -> float:
    return 440 * 2 ** ((m - 69) / 12)


def at(bar: float, beat: float = 0) -> float:
    return T0 + bar * BAR + beat * BEAT


# ── materiaal ────────────────────────────────────────────────────────────

POOL = [p for p in pickle.load(open(CACHE / "pool.pkl", "rb"))]
# alleen ja's die ElevenLabs STT los terughoort als precies 'ja' (geen buurwoorden, geen overspraak)
JAS = sorted([p for p in POOL if p["word"] == "ja" and p.get("ok")], key=lambda p: -p["snr"])
NEE = max([p for p in POOL if p["word"] == "nee" and p.get("ok")], key=lambda p: p["snr"])
ZIN = {round(s["start"]): s for s in pickle.load(open(CACHE / "zinnen.pkl", "rb"))}
rng = np.random.default_rng(987)


def clip(x: np.ndarray, db: float = -20) -> np.ndarray:
    x = highpass(np.asarray(x, np.float32), 110)
    n = min(len(x) // 3, int(0.012 * SR))
    if n:
        x[:n] *= np.linspace(0, 1, n)
        x[-n:] *= np.linspace(1, 0, n)
    return level(x, db)


VOICE = {"bus": "voice"}


def zin(start: float) -> np.ndarray:
    return clip(ZIN[min(ZIN, key=lambda k: abs(k - start))]["x"], -18)


@lru_cache(maxsize=None)
def ja(i: int, midi: int) -> np.ndarray:
    """Ja nr. i, getransponeerd naar noot `midi` (octaaf gekozen voor de kleinste verschuiving)."""
    p = JAS[i % len(JAS)]
    semis = 12 * np.log2(hz(midi) / p["f0"])
    semis -= 12 * round(semis / 12)          # naar dichtstbijzijnde octaaf van de doelnoot
    return clip(pitch(p["x"], float(semis)), -21)


LONG = sorted(range(len(JAS)), key=lambda i: -len(JAS[i]["x"]))[:6]   # langste klinkers, voor het koor


@lru_cache(maxsize=None)
def jaaa(midi: int, dur: float, voice: int = 0) -> np.ndarray:
    """Koorstem: één 'ja' uitgerekt tot `dur` seconden op noot `midi` ('jaaaaaaa')."""
    i = LONG[voice % len(LONG)]
    x = JAS[i]["x"]
    x = stretch(x, dur / (len(x) / SR))
    semis = 12 * np.log2(hz(midi) / JAS[i]["f0"])
    semis -= 12 * round(semis / 12)
    x = lowpass(highpass(pitch(x, float(semis)), 220), 2600)
    n = len(x)
    env = np.minimum(1, np.minimum(np.arange(n) / (0.35 * SR), (n - np.arange(n)) / (0.6 * SR)))
    return level(x * np.clip(env, 0, 1).astype(np.float32), -30)


def sub(midi: int, dur: float) -> np.ndarray:
    t = np.arange(int(dur * SR)) / SR
    env = np.minimum(1, np.minimum(t / 0.05, (dur - t) / 0.3))
    return (np.sin(2 * np.pi * hz(midi - 12) * t) * np.clip(env, 0, 1) * 0.12).astype(np.float32)


def ja_for(midi: int, k: int) -> int:
    """Kies een ja waarvan de eigen toonhoogte dicht bij de doelnoot ligt (minste vervorming)."""
    order = sorted(range(len(JAS)), key=lambda i: abs(((12 * np.log2(hz(midi) / JAS[i]["f0"]) + 6) % 12) - 6))
    return order[k % min(len(order), 6)]


# ── compositie ───────────────────────────────────────────────────────────

def compose() -> list[Event]:
    ev: list[Event] = []
    add = lambda t, x, **kw: ev.append(Event(t, x, **kw))
    say = lambda t, x, **kw: ev.append(Event(t, x, meta=VOICE, **kw))

    # I  stemmen
    say(at(0), zin(836), pan=0, verb=0.15)
    for n, bar in ((1, 2), (2, 3), (4, 4), (8, 5), (8, 6), (16, 7)):
        notes = CHORDS["Dm"] * 4
        for k in range(n):
            m = notes[k]
            add(at(bar, k * 4 / n), ja(ja_for(m, k), m), pan=(-1) ** k * 0.5 * k / max(n, 1), verb=0.25, gain_db=-2)

    # II vragen
    vragen = [1340, 3136, 3510, 2025, 1184, 2552, 469, 2858]
    for b in range(16):
        bar = 8 + b
        ch = CHORDS[PROG[(b // 2) % 4]]
        if b % 2 == 0:                                            # koor + sub per akkoord (2 maten)
            for k, m in enumerate(ch[:3]):
                add(at(bar), jaaa(m, 2 * BAR + 0.4, k), pan=(-0.6, 0, 0.6)[k], verb=0.5, gain_db=-3 + 2 * (b >= 8))
            add(at(bar), sub(ch[0], 2 * BAR), gain_db=-6)
        for q in range(4):                                        # kick + hats
            add(at(bar, q), level(kick(), -16 if q % 2 == 0 else -24))
            add(at(bar, q + 0.5), level(tick(), -30), pan=0.4)
        for e in range(8):                                        # ja-arpeggio op achtsten
            m = ch[[0, 2, 1, 3, 2, 1, 3, 2][e]] + 12 * (e == 7)
            add(at(bar, e / 2), ja(ja_for(m, e + b), m), gain_db=-9, pan=0.6 if e % 2 else -0.6, verb=0.12)
        if b % 2 == 0:                                            # vraag
            v = vragen[b // 2]
            say(at(bar, 0) + 0.05, zin(v), pan=0, verb=0.08, gain_db=1)
        else:                                                     # antwoord: akkoord van ja's
            n = 4 if b != 7 else 7                                # zwembroeken: tellen
            if b == 7:
                for k in range(8):
                    m = ch[k % 4] + 12 * (k >= 4)
                    add(at(bar, 0.5 * k), ja(ja_for(m, k), m), pan=-0.8 + 0.2 * k, verb=0.2)
            else:
                for k, m in enumerate(ch + ([ch[0] + 12] if b >= 11 else [])):
                    add(at(bar, 1) + 0.012 * k, ja(ja_for(m, k + b), m), pan=-0.7 + 0.45 * k, verb=0.35, gain_db=1)

    # III twijfel
    say(at(24), zin(2581), verb=0.45, gain_db=0)
    say(at(25), zin(1064), verb=0.3, gain_db=-1)
    say(at(27, 2.5), clip(NEE["x"], -16), pan=0, verb=0.0, gain_db=2)

    # IV wolk
    for b in range(8):
        bar = 28 + b
        ch = CHORDS[PROG[b % 4]]
        for k, m in enumerate(ch):                                # vol koor, elke maat een akkoord
            add(at(bar), jaaa(m + 12 * (k == 3 and b >= 4), BAR + 0.3, k + b), pan=(-0.8, -0.3, 0.3, 0.8)[k],
                verb=0.55, gain_db=-1 + 0.4 * b)
        add(at(bar), sub(ch[0], BAR), gain_db=-3)
        for q in range(4):
            add(at(bar, q), level(kick(), -14))
            add(at(bar, q + 0.5), level(tick(), -27), pan=-0.4)
        dens = [6, 8, 12, 16, 20, 24, 32, 40][b]
        for k in range(dens):
            m = int(rng.choice(ch)) + 12 * int(rng.random() < 0.3)
            beat = rng.integers(0, 16) / 4
            add(at(bar, beat), ja(ja_for(m, k), m), pan=float(rng.uniform(-1, 1)),
                verb=0.2 + 0.05 * b, gain_db=-10 + b * 0.6)
    say(at(29), zin(586), pan=-0.55, verb=0.2, gain_db=-3)
    say(at(30, 2), zin(3430), pan=0.55, verb=0.2, gain_db=-3)
    say(at(32), zin(469), pan=0, verb=0.3, gain_db=-1)

    # coda: abrupt stil, dan droog — en het laatste 'Ja.' opent één groot, wegstervend akkoord
    coda = zin(2603)
    say(at(36, 1.5), coda, pan=0, verb=0.0, gain_db=1)
    t_end = at(36, 1.5) + len(coda) / SR - 0.25
    for k, m in enumerate([38, 50, 57, 62, 64, 69]):              # Dm(add9), van sub tot hoog
        add(t_end + 0.03 * k, jaaa(m, 7.5, k), pan=(-0.9, -0.5, -0.15, 0.15, 0.5, 0.9)[k], verb=0.7, gain_db=-4)
    add(t_end, sub(50, 6.0), gain_db=-8)

    # bedding: drone onder I–III, laag D/A
    d = drone(at(28) - T0, [hz(38), hz(45), hz(50)], amp=0.06, fade=4)
    add(T0, d)
    return ev


def duck(voice: np.ndarray, depth_db: float = 10.0) -> np.ndarray:
    """Sidechain: muziekgain zakt tot -depth_db zolang er gesproken wordt (attack 30 ms, release 350 ms)."""
    hop = 240
    e = np.sqrt(np.mean(voice[: len(voice) // hop * hop].reshape(-1, hop, 2) ** 2, axis=(1, 2)))
    on = (20 * np.log10(e + 1e-9) > -45).astype(np.float32)
    g = np.empty_like(on)
    a, r, cur = 1 - np.exp(-hop / (0.03 * SR)), 1 - np.exp(-hop / (0.35 * SR)), 0.0
    for i, v in enumerate(on):
        cur += (v - cur) * (a if v > cur else r)
        g[i] = cur
    gain = 10 ** (-depth_db * g / 20)
    return np.interp(np.arange(len(voice)), np.arange(len(gain)) * hop, gain).astype(np.float32)


def main():
    """--alleen-ja: zelfde partituur zonder stembus (geen zinnen, geen 'nee'), dus ook zonder ducking."""
    alleen_ja = "--alleen-ja" in sys.argv
    OUT.mkdir(parents=True, exist_ok=True)
    ev = compose()
    ir = impulse_response(3.2, damp=5200)
    voice = render([e for e in ev if e.meta.get("bus") == "voice"] or ev[:1], tail=3.0, verb_ir=ir, verb_level=0.4)
    music = render([e for e in ev if e.meta.get("bus") != "voice"], tail=3.0, verb_ir=ir, verb_level=0.4)
    n = max(len(voice), len(music))
    voice, music = (np.pad(v, ((0, n - len(v)), (0, 0))) for v in (voice, music))
    mix = music if alleen_ja else voice * 1.4 + music * duck(voice)[:, None]
    # harde stilte tussen wolk en coda
    i0, i1 = int((at(36) + 0.02) * SR), int((at(36, 1.5) - 0.02) * SR)
    mix[i0:i1] *= 0.0
    name = "jaja_koor" if alleen_ja else "jaja"
    m = master(mix, OUT / name)
    print(f"{OUT / (name + '.mp3')}  {len(mix) / SR:.1f}s  I={m['input_i']} LUFS → -14")


if __name__ == "__main__":
    main()

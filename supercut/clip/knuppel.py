"""
Aflevering → videoclip: POM S12E06 "Ali Niknam en zijn honkbalknuppel van twee meter ft. Stijn Bronzwaer".

Genre-keuze: een spaghettiwestern-duel. Het slot van het gesprek is een beleefd-vijandige standoff tussen twee
(ex-)tech-CEO's en een onderzoeksjournalist; de knuppel van twee meter is het wapen, de stilte is de spanning.
Hook: Alexander, namens Ali — "Waarom pakken ze mij?" — het mannenkoor zingt het hem na.

    PYTHONPATH=src:. python -m supercut.clip.knuppel
"""
from __future__ import annotations

import difflib
import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np

from ..audio import SR, level, write_wav
from ..corpus import ROOT, norm
from ..laughs import load_mp3, stt
from ..mix import Event, highpass, master, render
from . import fx

AFL = ROOT / "output" / "clip" / "afl" / "zVc8KrLzsGQ"
OUT = ROOT / "output" / "clip" / "knuppel"
TAKE = OUT / "take42.mp3"
BPM, FASE = 140, 0.135
MAAT = 4 * 60 / BPM
TEL = MAAT / 4

# naam → (start in de aflevering, tekst zoals gezegd)
ZINNEN = {
    "zeker": (1121.8, "Weet je echt wel zeker dat het een honkbalknuppel van twee meter was?"),
    "fors": (1126.6, "Ja, een heel forse honkbalknuppel."),
    "kantoor": (1100.9, "Ik dacht zelf: waarom lopen wij niet allemaal met een honkbalknuppel door kantoor?"),
    "ton": (372.1, "Kun je 100.000 euro in 20 minuten kwijtraken?"),
    "dom1": (1841.4, "Je bent gewoon dom geweest dat je dat geld hebt laten jatten."),
    "dom2": (1869.1, "je bent gewoon dom dat je dat geld hebt laten jatten."),
    "pakken": (5006.2, "Waarom pakken ze mij?"),
    "heksenjacht": (5039.3, "Wat is dit voor heksenjacht?"),
    "selectief": (5001.7, "Het voelt als selectieve verontwaardiging."),
    "techbros": (4240.9, "en dan moet je ook nog een keer in een podcast gaan zitten luisteren naar techbros die zeggen waarom is iedereen zo boos op ons?"),
    "verantwoordelijk": (4508.8, "Maar jij legt de verantwoordelijkheid daarvoor heel erg bij de journalistiek."),
    "kritiek": (4876.0, "dit is gewoon een groep die niet tegen kritiek kan."),
    "georkestreerd": (4941.7, "Maar dat heb je zelf ook heel erg georchestreerd, toch?"),
    "leerzaam": (5219.8, "Wat is daar leerzaam aan dan?"),
    "aanstipt": (5238.5, "Leuk dat je dat nog even aanstipt."),
    "namelijk": (5266.6, "Namelijk?"),
    "eindelijk": (5281.2, "Eindelijk. Eindelijk."),
    "dank": (5314.1, "Dank voor je tijd en geduld met ons Stijn."),
}
WOORDEN = ["knuppel", "heksenjacht", "advocaten", "journalisten", "techbros", "bronnen", "rechter", "Ali"]


def bron() -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(AFL / "audio48k.wav"), "-f", "f32le", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.float32)


def exact(a: np.ndarray, t: float, tekst: str, pad=(1.5, 1.5), cache: Path | None = None):
    """Knip `tekst` exact rond `t`: ElevenLabs STT op een klein venster, uitlijnen, op woordgrenzen + zachte randen."""
    w0 = max(0.0, t - pad[0])
    want = [norm(x) for x in tekst.split() if norm(x)]
    x = a[int(w0 * SR):int((t + 0.45 * len(want) + pad[1]) * SR)].copy()
    if cache and cache.exists():
        words = json.load(open(cache))
    else:
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "w.wav"
            write_wav(p, x)
            words = [w for w in stt(p, events=False)["words"] if w["type"] == "word"]
        if cache and words:
            cache.write_text(json.dumps(words, ensure_ascii=False))
    got = [norm(w["text"]) for w in words]
    sm = difflib.SequenceMatcher(None, got, want, autojunk=False)
    blocks = [b for b in sm.get_matching_blocks() if b.size]
    if not blocks:
        raise ValueError(f"niet gevonden: {tekst} ({' '.join(got)})")
    gelijk = lambda a_, b_: difflib.SequenceMatcher(None, a_, b_).ratio() >= 0.5
    i = blocks[0].a
    while i > 0 and blocks[0].b - (blocks[0].a - i) > 0 and gelijk(got[i - 1], want[blocks[0].b - (blocks[0].a - i) - 1]):
        i -= 1                                      # alleen uitbreiden als het woord er echt op lijkt
    j = blocks[-1].a + blocks[-1].size - 1
    k = blocks[-1].b + blocks[-1].size
    while j + 1 < len(got) and k < len(want) and gelijk(got[j + 1], want[k]):
        j, k = j + 1, k + 1
    s, e = words[i]["start"], words[j]["end"]
    y, lead = fx.zacht(x[int(max(0, s - 0.07) * SR):int((e + 0.16) * SR)].copy())
    return y, lead, w0 + max(0, s - 0.07) + (0.07 - lead) - 0.0, " ".join(w["text"] for w in words[i:j + 1])


def materiaal():
    a = bron()
    d = OUT / "stt_vensters"
    d.mkdir(exist_ok=True)
    C = {}
    for naam, (t, tekst) in ZINNEN.items():
        y, lead, start, gehoord = exact(a, t, tekst, cache=d / f"{naam}.json")
        C[naam] = dict(x=level(highpass(y, 90), -19), lead=lead, bron=start, tekst=gehoord)
        print(f"  {naam:16s} {len(y) / SR:4.1f}s  {gehoord}")
    # losse woorden: AssemblyAI-tijden als anker, exact via STT-venster, best geïsoleerde eerst
    W = [w for w in json.load(open(AFL / "stt.json"))["words"]]
    for term in WOORDEN:
        kand = []
        for i, w in enumerate(W):
            if norm(w["text"]) == norm(term) and 0 < i < len(W) - 1:
                kand.append((min(w["start"] - W[i - 1]["end"], W[i + 1]["start"] - w["end"]), w["start"]))
        for k, (_, t) in enumerate(sorted(kand, reverse=True)[:2]):
            try:
                y, lead, start, gehoord = exact(a, t, term, pad=(0.6, 0.4), cache=d / f"w_{term}_{k}.json")
                C[f"w_{term}_{k}"] = dict(x=level(highpass(y, 90), -18), lead=lead, bron=start, tekst=gehoord)
                break
            except ValueError:
                continue
    return C


def at(maat, tel=0.0):
    return FASE + maat * MAAT + tel * TEL


def main():
    C = materiaal()
    zang = [(w["start"], w["end"]) for w in json.load(open(TAKE.with_suffix(".stt.json")))["words"] if w["type"] == "word"]
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(TAKE), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True).stdout
    muziek = np.frombuffer(raw, np.float32).reshape(-1, 2).copy()
    ev, spraak, botsing = [], [], []

    def zeg(naam, t, gain=0.0, pan=0.0, verb=0.06, mag=False):
        c = C[naam]
        t0 = t - c["lead"]
        if not mag and any(s < t0 + len(c["x"]) / SR + 0.05 and e > t0 - 0.05 for s, e in zang):
            botsing.append(naam)
        ev.append(Event(t=t0, x=c["x"], gain_db=gain, pan=pan, verb=verb,
                        meta=dict(kind="woord" if naam.startswith("w_") else "zin", naam=naam, bron=c["bron"], tekst=c["tekst"])))
        spraak.append((t0, t0 + len(c["x"]) / SR))
        return t0 + len(c["x"]) / SR

    # intro (0-3): de vraag die het hele duel samenvat
    zeg("zeker", at(0, 2)); zeg("fors", at(3))
    # couplet 1 (4-11): wat er gebeurde
    zeg("kantoor", at(4)); zeg("ton", at(6, 2))
    zeg("dom1", at(8)); zeg("dom2", at(10))                          # Alexander zegt het twee keer
    # refrein 1: Alexander zet in (12-15), het koor zingt het hem na (vanaf ~27 s)
    zeg("pakken", at(12), gain=2)
    eind = zeg("heksenjacht", at(13, 2))
    assert eind < zang[0][0] - 0.05, "inzet loopt in het koor"
    # couplet 2 (20-27): het duel
    zeg("techbros", at(20)); zeg("verantwoordelijk", at(23, 2))
    zeg("kritiek", at(25, 2)); zeg("georkestreerd", at(27, 1))
    # break (28-31): beleefde vijandigheid in de stilte
    zeg("leerzaam", at(28, 3), verb=0.12); zeg("aanstipt", at(30)); zeg("namelijk", at(31, 1.5), gain=1)
    # slotrefrein: koor (32-35), daarna woordmelodie uit de aflevering en de echo 'Eindelijk. Eindelijk.'
    pos = [0, 3, 6, 8, 11, 14]
    ws = [k for k in C if k.startswith("w_")]
    for k, p in enumerate(pos):
        if k < len(ws):
            zeg(ws[k], at(36, p / 2), gain=2)
    zeg("eindelijk", at(38, 1), gain=2)
    # outro (40-41)
    zeg("dank", at(39, 3), mag=True)

    duck = np.zeros(len(muziek) + 6 * SR, np.float32)
    for a, b in spraak:
        duck[int(a * SR):int(b * SR)] = 1
    from scipy.ndimage import maximum_filter1d, uniform_filter1d
    duck = uniform_filter1d(maximum_filter1d(duck, int(0.2 * SR)), int(0.06 * SR))[: len(muziek)]
    m = muziek * (1 - 0.45 * duck)[:, None]
    for ch, p in ((0, -1.0), (1, 1.0)):
        ev.append(Event(t=0, x=m[:, ch], pan=p, gain_db=-6, meta=dict(kind="muziek")))
    x = render(ev, tail=2.5, verb_level=0.22)
    meet = master(x, OUT / "waarom_pakken_ze_mij")
    (OUT / "lied.json").write_text(json.dumps(dict(naam="waarom_pakken_ze_mij", bpm=BPM, fase=FASE, refrein=[[15, 20], [32, 36]])))
    (OUT / "events.json").write_text(json.dumps([dict(t=e.t, dur=len(e.x) / SR, **e.meta) for e in ev], ensure_ascii=False))
    print(f"klaar: {OUT / 'waarom_pakken_ze_mij.mp3'}  ({len(x) / SR:.0f}s, {meet['input_i']} LUFS)")
    print("over de zang heen:", botsing or "niets")


if __name__ == "__main__":
    main()

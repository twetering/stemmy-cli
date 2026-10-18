"""
Aflevering → videoclip v2: POM S12E06 — "Waarom pakken ze mij?" als drill.

Lessen uit v1 (western): te weinig energie, Ernst-Jan zei bijna niets, dubbele zin, bewegende monden in het refrein.
Nu: alleen Alexander en Stijn (een echt duel, twee mensen in beeld), elke zin één keer, drill (paranoia van
iemand die zich achtervolgd voelt), echte ad-libs en woordstotters op de beat.

Oorspronkelijk genre-idee (v1): een spaghettiwestern-duel. Het slot van het gesprek is een beleefd-vijandige standoff tussen twee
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
OUT = ROOT / "output" / "clip" / "knuppel2"
TAKE = OUT / "take53.mp3"
BPM, FASE = 140, 0.06
MAAT = 4 * 60 / BPM
TEL = MAAT / 4

# naam → (start in de aflevering, tekst zoals gezegd)
ZINNEN = {
    "zeker": (1121.8, "Weet je echt wel zeker dat het een honkbalknuppel van twee meter was?"),          # Stijn
    "fors": (1126.6, "Ja, een heel forse"),                                                             # Alexander
    "kantoor": (1100.9, "Ik dacht zelf: waarom lopen wij niet allemaal met een honkbalknuppel door kantoor?"),
    "ton": (372.1, "Kun je 100.000 euro in 20 minuten kwijtraken?"),
    "dom": (1841.4, "Je bent gewoon dom geweest dat je dat geld hebt laten jatten."),
    "mijngeld": (842.5, "Het is wel mijn geld wat jij hier zit te verspillen."),
    "wussies": (1449.3, "There's no place for wussies here."),
    "pakken": (5006.2, "Waarom pakken ze mij?"),
    "waaromik": (5038.1, "waarom ik?"),
    "heksenjacht": (5039.3, "Wat is dit voor heksenjacht?"),
    "techbros": (4240.9, "en dan moet je ook nog een keer in een podcast gaan zitten luisteren naar techbros die zeggen waarom is iedereen zo boos op ons?"),
    "verantwoordelijk": (4508.8, "Maar jij legt de verantwoordelijkheid daarvoor heel erg bij de journalistiek."),
    "kritiek": (4876.0, "dit is gewoon een groep die niet tegen kritiek kan."),
    "georkestreerd": (4941.7, "Maar dat heb je zelf ook heel erg georchestreerd, toch?"),
    "leerzaam": (5219.8, "Wat is daar leerzaam aan dan?"),
    "ondernemer": (5247.2, "En ik ben natuurlijk nooit ondernemer geweest."),
    "namelijk": (5266.6, "Namelijk?"),
    "journalistiek": (4480.7, "Is dit gewoon wat journalistiek is?"),
    "belang": (4309.4, "Dus zijn belang is anders dan ons belang."),
    "stammenstrijd": (4505.4, "Is dit nou goed, deze stammenstrijd?"),
}
WOORDEN: list[str] = []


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
    clip0 = max(0, s - 0.07) + (0.07 - lead)
    rel = [(w["text"], w["start"] - clip0, w["end"] - clip0) for w in words[i:j + 1]]
    return y, lead, w0 + clip0, " ".join(w["text"] for w in words[i:j + 1]), rel


def materiaal():
    a = bron()
    d = ROOT / "output" / "clip" / "knuppel" / "stt_vensters"          # vensters van v1 hergebruiken
    d.mkdir(exist_ok=True)
    C = {}
    for naam, (t, tekst) in ZINNEN.items():
        y, lead, start, gehoord, rel = exact(a, t, tekst, cache=d / f"{naam}.json")
        C[naam] = dict(x=level(highpass(y, 90), -19), lead=lead, bron=start, tekst=gehoord, w=rel)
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
                y, lead, start, gehoord, _ = exact(a, t, term, pad=(0.6, 0.4), cache=d / f"w_{term}_{k}.json")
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

    gebruikt = set()

    def zeg(naam, t, gain=0.0, pan=0.0, verb=0.06, mag=False):
        assert naam not in gebruikt, f"zin twee keer gebruikt: {naam}"   # elke zin één keer
        gebruikt.add(naam)
        c = C[naam]
        t0 = t - c["lead"]
        if not mag and any(s < t0 + len(c["x"]) / SR + 0.05 and e > t0 - 0.05 for s, e in zang):
            botsing.append(naam)
        ev.append(Event(t=t0, x=c["x"], gain_db=gain, pan=pan, verb=verb,
                        meta=dict(kind="woord" if naam.startswith("w_") else "zin", naam=naam, bron=c["bron"], tekst=c["tekst"])))
        spraak.append((t0, t0 + len(c["x"]) / SR))
        return t0 + len(c["x"]) / SR

    def stotter(naam, woord_i, maat, tel0, n, stap=0.5, gain=0.0, tot_i=None):
        """Een echt stuk zin (woord i t/m tot_i), n keer op de beat — het beeld flitst mee op die brontijd.
        Liever een korte frase dan één woord: losse woorden uit vloeiende spraak worden mompels."""
        c = C[naam]
        tw, a_, _ = c["w"][woord_i]
        b_ = c["w"][tot_i if tot_i is not None else woord_i][2]
        tw = " ".join(w[0] for w in c["w"][woord_i:(tot_i if tot_i is not None else woord_i) + 1])
        y = c["x"][int(max(0, a_ - 0.02) * SR):int(min(len(c["x"]) / SR, b_ + 0.09) * SR)].copy()
        f = int(0.004 * SR)
        y[:f] *= np.linspace(0, 1, f)
        y[-f * 3:] *= np.linspace(1, 0, f * 3)
        for k in range(n):
            t0 = at(maat, tel0 + k * stap)
            ev.append(Event(t=t0, x=y, gain_db=gain, verb=0.05,
                            meta=dict(kind="woord", naam=f"{naam}:{tw}", bron=c["bron"] + a_ - 0.02, tekst=tw)))
            spraak.append((t0, t0 + len(y) / SR))

    # intro (0-3): de vraag die het hele duel samenvat
    zeg("zeker", at(0, 2)); zeg("fors", at(3))
    # couplet 1 (4-11): wat er gebeurde — om en om
    zeg("kantoor", at(4)); zeg("ton", at(6, 2))
    zeg("dom", at(8)); zeg("mijngeld", at(9, 3))
    zeg("wussies", at(11))
    # aanloop refrein (12-15): Alexander zet in, ad-lib, heksenjacht, dan 'pakken' gestotterd naar het koor toe
    zeg("pakken", at(12), gain=2); zeg("waaromik", at(12, 3), gain=1)
    zeg("heksenjacht", at(13, 1))
    pk = next(i for i, w in enumerate(C["pakken"]["w"]) if norm(w[0]) == "pakken")
    stotter("pakken", pk, 15, 0, 2, stap=2, gain=1, tot_i=len(C["pakken"]["w"]) - 1)   # "pakken ze mij" ×2
    # couplet 2 (20-27): het duel
    zeg("techbros", at(20)); zeg("verantwoordelijk", at(23))
    zeg("kritiek", at(24, 3)); zeg("georkestreerd", at(26, 3))
    # break (28-31): de beat valt weg
    zeg("leerzaam", at(28, 1), verb=0.1); zeg("ondernemer", at(29, 2)); zeg("namelijk", at(31, 1.5), gain=1)
    # slotrefrein: echte antwoorden in de gaten van de hook
    zeg("journalistiek", 57.35, gain=1)
    zeg("belang", 63.93 + C["belang"]["lead"])
    # outro
    zeg("stammenstrijd", at(39, 3), mag=True)

    duck = np.zeros(len(muziek) + 6 * SR, np.float32)
    for a, b in spraak:
        duck[int(a * SR):int(b * SR)] = 1
    from scipy.ndimage import maximum_filter1d, uniform_filter1d
    duck = uniform_filter1d(maximum_filter1d(duck, int(0.2 * SR)), int(0.06 * SR))[: len(muziek)]
    m = muziek * (1 - 0.45 * duck)[:, None]
    for ch, p in ((0, -1.0), (1, 1.0)):
        ev.append(Event(t=0, x=m[:, ch], pan=p, gain_db=-6, meta=dict(kind="muziek")))
    x = render(ev, tail=2.5, verb_level=0.22)
    meet = master(x, OUT / "waarom_pakken_ze_mij_drill")
    (OUT / "lied.json").write_text(json.dumps(dict(naam="waarom_pakken_ze_mij_drill", bpm=BPM, fase=FASE,
                                                   refrein=[[16, 20], [32, 40]], personen=["alexander", "gast"], knikken=False)))
    (OUT / "events.json").write_text(json.dumps([dict(t=e.t, dur=len(e.x) / SR, **e.meta) for e in ev], ensure_ascii=False))
    print(f"klaar: {OUT / 'waarom_pakken_ze_mij_drill.mp3'}  ({len(x) / SR:.0f}s, {meet['input_i']} LUFS)")
    print("over de zang heen:", botsing or "niets")


if __name__ == "__main__":
    main()

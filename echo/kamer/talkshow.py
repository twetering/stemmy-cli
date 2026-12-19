"""
De Talkshowstoel — proef. Jij zit aan tafel; de echte presentator stelt de vraag; na jouw stilte
komt de echo: hoe een politicus aan diezelfde tafel antwoordde.

Los van de Echokamer: gebruikt alleen bronnen/ (media) en de STT uit knip.py. Niets in server.py
weet hiervan.

    python -m echo.kamer.talkshow paren 25794          # vraag → antwoord, uit het transcript (geen kosten)
    python -m echo.kamer.talkshow proef 25794 --max 5  # knipt tot op het woord (Nemotron, centen)
                                                       # → data/talkshow/<id>/ en data/talkshow/proef_<id>.mp3
    python -m echo.kamer.talkshow bouw [id]            # Aanschuiven (lab): knipt volgens talkshow_regie.json
                                                       # → data/talkshow/<id>/tafel.json + clips; route() serveert ze
    python -m echo.kamer.talkshow stem [--opnieuw]     # de voorlichter (briefing, telefoontje): Gemini TTS, fluisterend
                                                       # → data/talkshow/0/vl_*.mp3 en data/talkshow/<id>/brief_*.mp3

Op de server: --ophalen haalt een nieuw transcript bij gehoord.de (lokaal niet: daar staat geen login).
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import tempfile
from difflib import SequenceMatcher
from pathlib import Path

from . import knip
from .bronnen import is_politicus, media

UIT = knip.DATA / "talkshow"
ROOT = Path(__file__).resolve().parent.parent.parent
STILTE_JIJ = 4.0          # zoveel tijd krijg jij om te antwoorden
STILTE_NA = 2.5
ANTWOORD_MIN, ANTWOORD_MAX = 5.0, 12.0


def _zinnen(t: str) -> list[str]:
    return [z.strip() for z in re.split(r"(?<=[.?!])\s+", t) if z.strip()]


def paren(eid, ophalen: bool = False) -> list[dict]:
    """Elke vraag van de presentator die direct door een politicus wordt beantwoord."""
    md = media.meta(eid, ophalen)
    bt = media.beurten(eid, ophalen)
    uit = []
    for i, b in enumerate(bt):
        if b["rol"] != "presentator" or "?" not in b["tekst"]:
            continue
        zinnen = _zinnen(b["tekst"])
        k = max(j for j, z in enumerate(zinnen) if "?" in z)
        vraag = zinnen[k]
        if len(vraag.split()) < 5 and k > 0:              # 'Vindt u dat ook?' heeft de zin ervoor nodig
            vraag = zinnen[k - 1] + " " + vraag
        eind_pos = b["tekst"].find(zinnen[k]) + len(zinnen[k])
        rest = b["tekst"][eind_pos:].strip()
        if len(rest.split()) > 25:                        # na de vraag praat de presentator nog lang door
            continue
        ant = next((a for a in bt[i + 1:i + 3] if a["spreker"] != b["spreker"]), None)
        if not ant or not (wie := is_politicus(ant["spreker"], md["titel"])):
            continue
        schat = b["van"] + (b["tot"] - b["van"]) * eind_pos / max(1, len(b["tekst"]))
        uit.append(dict(nr=len(uit), presentator=b["spreker"], vraag=vraag, politicus=ant["spreker"], wie=wie,
                        antwoord=ant["tekst"], vraag_eind_geschat=round(schat, 1)))
    return uit


# ── tot op het woord ──────────────────────────────────────────────────────

def _tokens(t: str) -> list[str]:
    return knip.norm(t).split()


def _zoek(woorden: list[dict], doel: list[str], laatste: bool) -> tuple[int, float]:
    """Index in `woorden` waar `doel` (een paar woorden) het best past; (eindindex of beginindex, score)."""
    gezocht = [knip.norm(w["text"]) for w in woorden]
    n, beste, score = len(doel), -1, 0.0
    for i in range(0, max(1, len(gezocht) - n + 1)):
        s = SequenceMatcher(None, gezocht[i:i + n], doel).ratio()
        if s > score or (laatste and s == score and s > 0):
            beste, score = i, s
    return (beste + n - 1 if laatste else beste), score


def knip_paar(eid, p: dict, map_: Path) -> dict | None:
    van = max(0.0, p["vraag_eind_geschat"] - 22)
    with tempfile.TemporaryDirectory() as tmp:
        wav = media.venster(eid, van, p["vraag_eind_geschat"] + 24, Path(tmp) / "v.wav")
        w = knip.nemotron(wav.read_bytes())["words"]
        vt = _tokens(p["vraag"])
        e, s_e = _zoek(w, vt[-6:], laatste=True)
        if s_e < 0.5:
            return None
        b, s_b = _zoek(w[max(0, e - 60):e + 1], vt[:5], laatste=False)
        b = max(0, e - 60) + b if s_b >= 0.5 else None
        q0 = w[b]["start"] if b is not None else w[e]["end"] - len(p["vraag"]) / media.SPREEKTEMPO
        q1 = w[e]["end"]
        na = [x for x in w if x["start"] > q1 + 0.05]
        if not na:
            return None
        a0, a1 = na[0]["start"], na[0]["end"]
        for x, y in zip(na, na[1:] + [None]):
            a1 = x["end"]
            duur = a1 - a0
            if duur >= ANTWOORD_MAX or y is None:
                break
            if duur >= ANTWOORD_MIN and (y["start"] - x["end"] > 0.45 or x["text"].rstrip().endswith((".", "?", "!"))):
                break
        uit = {}
        for naam, t0, t1 in (("vraag", q0 - 0.15, q1 + 0.25), ("antwoord", a0 - 0.1, a1 + 0.3)):
            mp3 = map_ / f"{p['nr']:02d}_{naam}.mp3"
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{max(0, t0):.2f}", "-to", f"{t1:.2f}",
                            "-i", str(wav), "-af", f"afade=t=in:d=0.03,afade=t=out:st={t1 - t0 - 0.06:.2f}:d=0.06",
                            "-ac", "1", "-b:a", "128k", str(mp3)], check=True)
            uit[naam] = dict(mp3=mp3.name, van=round(van + t0, 2), tot=round(van + t1, 2),
                             gehoord=" ".join(x["text"] for x in w if x["start"] >= t0 and x["end"] <= t1 + 0.05))
        return {**p, "knip": uit}


# ── Aanschuiven: de regie (talkshow_regie.json) → clips + pakket voor de lab-ervaring ──────────

REGIE = Path(__file__).resolve().parent / "talkshow_regie.json"


def _blokken(eid) -> list[tuple[float, str]]:
    """(begintijd, tekst) per tijdblok van het transcript, tekst zonder sprekernamen."""
    uit = []
    for pagina in media.paginas(eid):
        for regel in pagina.splitlines():
            if m := media._BLOK.match(regel):
                uit.append([media._seconden(m), m.group(4)])
            elif uit and regel.strip() and not regel.startswith(("#", "Dit is niet het einde")):
                uit[-1][1] += " " + regel
    return [(t, re.sub(r"(^|\s)[A-ZÀ-Ý][\w'-]*(?: [\w'-]+){0,3}: ", " ", s).strip()) for t, s in uit]


def schat(eid, tekst: str) -> float:
    """Ruwe tijd (s) waarop `tekst` eindigt, naar rato van de tekens in zijn tijdblok."""
    bl = _blokken(eid)
    doel = knip.norm(tekst)
    for i, (t0, s) in enumerate(bl):
        n = knip.norm(s)
        if (k := n.find(doel)) >= 0:
            t1 = bl[i + 1][0] if i + 1 < len(bl) else t0 + len(n) / media.SPREEKTEMPO
            return t0 + (t1 - t0) * (k + len(doel)) / max(1, len(n))
    # over een blokgrens: het begin van de tekst zoeken
    kop = " ".join(doel.split()[:5])
    for i, (t0, s) in enumerate(bl):
        n = knip.norm(s)
        if (k := n.find(kop)) >= 0:
            t1 = bl[i + 1][0] if i + 1 < len(bl) else t0 + len(n) / media.SPREEKTEMPO
            return t0 + (t1 - t0) * k / max(1, len(n)) + len(doel) / media.SPREEKTEMPO
    raise KeyError(f"niet in transcript: {tekst[:50]}")


def _plek(w: list[dict], doel: list[str], na: float = -1, rond: float | None = None) -> tuple[int, int, float]:
    """Beste (begin, eind, score) van `doel` in de woorden, na tijd `na`, het liefst rond tijd `rond`."""
    gezocht = [knip.norm(x["text"]) for x in w]
    n = len(doel)
    best = (-1, -1, 0.0, 1e9)
    for lengte in sorted({n, max(1, n - 1), n + 1, max(1, round(n * .85)), round(n * 1.15)}):
        for i in range(0, max(0, len(gezocht) - lengte + 1)):
            if w[i]["start"] < na:
                continue
            s = SequenceMatcher(None, gezocht[i:i + lengte], doel).ratio() - .03 * abs(lengte - n)
            afstand = abs(w[min(i + lengte, len(w)) - 1]["end"] - rond) if rond is not None else 0
            if s > best[2] + .02 or (abs(s - best[2]) <= .02 and afstand < best[3]):
                best = (i, i + lengte - 1, s, afstand)
    return best[:3]


def _snijd(bron: Path, t0: float, t1: float, uit: Path):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{max(0, t0):.2f}", "-to", f"{t1:.2f}", "-i", str(bron),
                    "-af", f"afade=t=in:d=0.03,afade=t=out:st={max(0, t1 - t0 - 0.08):.2f}:d=0.08,loudnorm=I=-18:TP=-2",
                    "-ar", "44100", "-ac", "1", "-b:a", "112k", str(uit)], check=True)


def knip_tekst(eid, tekst: str, uit: Path, na_tekst: str | None = None, cache: dict | None = None) -> dict | None:
    """Knip precies `tekst` uit de aflevering (met `na_tekst` direct erna: het antwoord op deze vraag)."""
    t_eind = schat(eid, tekst)
    duur = len(tekst) / media.SPREEKTEMPO
    van = max(0.0, t_eind - duur - 14)
    tot = t_eind + (len(na_tekst) / media.SPREEKTEMPO + 18 if na_tekst else 10)
    sleutel = f"{van:.0f}-{tot:.0f}"
    with tempfile.TemporaryDirectory() as tmp:
        wav = media.venster(eid, van, tot, Path(tmp) / "v.wav")
        if cache is not None and sleutel in cache:
            w = cache[sleutel]
        else:
            w = knip.nemotron(wav.read_bytes())["words"]
            if cache is not None:
                cache[sleutel] = w
        b, e, s = _plek(w, _tokens(tekst), rond=t_eind - van)
        if s < .55:
            print(f"   ✗ niet gevonden ({s:.2f}): {tekst[:60]}")
            return None
        # de randen: een beetje lucht, maar nooit tot in het woord ervoor of erna (dat is vaak de ander)
        voor = lambda i: min(.12, max(.02, (w[i]["start"] - w[i - 1]["end"]) * .5)) if i > 0 else .12
        na_ = lambda i: min(.25, max(.03, (w[i + 1]["start"] - w[i]["end"]) * .5)) if i + 1 < len(w) else .25
        delen = {"vraag": (w[b]["start"] - voor(b), w[e]["end"] + na_(e), s)}
        if na_tekst:
            b2, e2, s2 = _plek(w, _tokens(na_tekst), na=w[e]["end"] - .05, rond=w[e]["end"] + 1 + len(na_tekst) / media.SPREEKTEMPO)
            if s2 < .5 or w[b2]["start"] - w[e]["end"] > 6:
                print(f"   ✗ antwoord niet gevonden ({s2:.2f}): {na_tekst[:60]}")
                return None
            delen["antwoord"] = (w[b2]["start"] - voor(b2), w[e2]["end"] + na_(e2), s2)
        r = {}
        for naam, (t0, t1, sc) in delen.items():
            doel = uit if naam == "vraag" else uit.with_name(uit.stem.replace("vraag", "antwoord") + ".mp3")
            _snijd(wav, t0, t1, doel)
            r[naam] = dict(mp3=doel.name, duur=round(t1 - t0, 2), score=round(sc, 2), van=round(van + t0, 2),
                           gehoord=" ".join(x["text"] for x in w if x["start"] >= t0 - .01 and x["end"] <= t1 + .05))
        return r


def bouw(eid, opnieuw: bool = False) -> dict:
    """Alle clips van één aflevering volgens de regie → data/talkshow/<id>/ + tafel.json."""
    from dotenv import load_dotenv
    load_dotenv(ROOT / ".env", override=True)
    rg = json.loads(REGIE.read_text())[str(eid)]
    map_ = UIT / str(eid)
    map_.mkdir(parents=True, exist_ok=True)
    cachef = map_ / "woorden.json"
    cache = json.loads(cachef.read_text()) if cachef.exists() and not opnieuw else {}
    tafel = {"id": str(eid), "paren": [], "aandringen": [], "knik": [], "intro": None, "slot": None}
    try:
        for soort in ("intro", "slot"):
            if rg.get(soort):
                r = knip_tekst(eid, rg[soort], map_ / f"{soort}.mp3", cache=cache)
                if r:
                    tafel[soort] = r["vraag"]
                    print(f"✓ {soort}: {r['vraag']['gehoord'][:80]}")
        for i, p in enumerate(rg["paren"]):
            r = knip_tekst(eid, p["vraag"], map_ / f"{i:02d}_vraag.mp3", na_tekst=p["antwoord"], cache=cache)
            if r:
                tafel["paren"].append({"vraag": r["vraag"], "antwoord": r["antwoord"]})
                print(f"✓ {i} {r['vraag']['gehoord'][:70]}\n     → {r['antwoord']['gehoord'][:80]}")
        for soort in ("aandringen", "knik"):
            for i, t in enumerate(rg.get(soort, [])):
                r = knip_tekst(eid, t, map_ / f"{soort}_{i}.mp3", cache=cache)
                if r:
                    tafel[soort].append(r["vraag"])
                    print(f"✓ {soort}: {r['vraag']['gehoord'][:80]}")
    finally:
        cachef.write_text(json.dumps(cache))
    (map_ / "tafel.json").write_text(json.dumps(tafel, ensure_ascii=False, indent=1))
    return tafel


def pakket() -> dict:
    """Wat de lab-ervaring laadt: per tafel de clip-namen en duur (geen teksten: die horen niet in beeld)."""
    rg = json.loads(REGIE.read_text())
    tafels = []
    for eid in rg:
        f = UIT / eid / "tafel.json"
        if eid.startswith("_") or not f.exists():
            continue
        t = json.loads(f.read_text())
        if len(t["paren"]) < 3:
            continue
        c = lambda x: {"clip": f"{eid}/{x['mp3'][:-4]}", "duur": x["duur"]}
        tafels.append({"id": eid, "intro": t["intro"] and c(t["intro"]), "slot": t["slot"] and c(t["slot"]),
                       "paren": [{"vraag": c(p["vraag"]), "antwoord": c(p["antwoord"]),
                                  "woorden": p["antwoord"]["gehoord"]} for p in t["paren"]],
                       "aandringen": [c(x) for x in t["aandringen"]], "knik": [c(x) for x in t["knik"]]})
        b = rg[eid].get("briefing")
        if b and all((UIT / eid / f"brief_{n}.mp3").exists() for n in ("situatie", "verboden", "boodschap", "betrapt")):
            # alleen wat de ervaring nodig heeft om te luisteren: de regex en de boodschap (om te herkennen), geen teksten in beeld
            tafels[-1]["briefing"] = {**{n: {"clip": f"{eid}/brief_{n}"} for n in ("situatie", "verboden", "boodschap", "betrapt")},
                                      "test": b["test"], "woord": b["woord"], "boodschap_tekst": b["boodschap"],
                                      "sleutel": min(b.get("sleutel", 0), len(t["paren"]) - 1)}
    vl = {k: {"clip": f"0/vl_{k}"} for k in rg.get("_voorlichter", {}) if (UIT / "0" / f"vl_{k}.mp3").exists()}
    return {"tafels": tafels, "voorlichter": vl}


# ── de voorlichter: een verzonnen rol (geen echt mens), ingesproken door Gemini TTS ─────────────────
STEM = ("gemini-2.5-pro-preview-tts", "Charon")
_TOON = {"fluister": "Fluister snel en zakelijk, als een Haagse voorlichter vlak voor een live-uitzending, in het Nederlands",
         "vloer": "Zeg kort en gedempt, als een vloermanager in een tv-studio, in het Nederlands",
         "telefoon": "Zeg nuchter en een beetje droog, als een Haagse voorlichter die na de uitzending belt, in het Nederlands"}


def _tts(tekst: str, toon: str, uit: Path, stem: tuple[str, str] = STEM):
    import base64
    import os

    import requests
    import time
    for poging in range(6):          # de preview-TTS heeft een krappe limiet per minuut
        r = requests.post(f"https://generativelanguage.googleapis.com/v1beta/models/{stem[0]}:generateContent",
                          params={"key": os.environ["GOOGLE_API_KEY"]}, timeout=120,
                          json={"contents": [{"parts": [{"text": f'{_TOON[toon]}: "{tekst}"'}]}],
                                "generationConfig": {"responseModalities": ["AUDIO"], "speechConfig": {
                                    "voiceConfig": {"prebuiltVoiceConfig": {"voiceName": stem[1]}}}}})
        if r.status_code != 429:
            break
        time.sleep(20 + poging * 10)
    if not r.ok:
        raise RuntimeError(f"TTS {r.status_code}: {r.text[:200]}")
    pcm = base64.b64decode(r.json()["candidates"][0]["content"]["parts"][0]["inlineData"]["data"])
    uit.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "s16le", "-ar", "24000", "-ac", "1", "-i", "-",
                    "-af", "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,"
                    "loudnorm=I=-18:TP=-2", "-ar", "44100", "-b:a", "96k", str(uit)], input=pcm, check=True)


def stem(opnieuw: bool = False):
    """Alle zinnen van de voorlichter: algemeen (map 0) en per tafel de briefing."""
    from dotenv import load_dotenv
    load_dotenv(ROOT / ".env", override=True)
    rg = json.loads(REGIE.read_text())
    klus = [(UIT / "0" / f"vl_{k}.mp3", t, "vloer" if k == "vloer" else "fluister" if k in ("open", "hij") else "telefoon")
            for k, t in rg["_voorlichter"].items()]
    for eid, v in rg.items():
        if eid.startswith("_") or not (b := v.get("briefing")):
            continue
        klus += [(UIT / eid / "brief_situatie.mp3", b["situatie"], "fluister"), (UIT / eid / "brief_verboden.mp3", b["verboden"], "fluister"),
                 (UIT / eid / "brief_boodschap.mp3", f"En als hij doordrukt, zeg je: {b['boodschap']}", "fluister"),
                 (UIT / eid / "brief_betrapt.mp3", b["betrapt"], "telefoon")]
    for f, t, toon in klus:
        if f.exists() and not opnieuw:
            continue
        _tts(t, toon, f)
        print(f"✓ {f.relative_to(UIT)}  {t}")


def route(pad: str):
    """Voor server.py: /kamer/talkshow/pakket.json en /kamer/talkshow/clip/<id>/<naam>. Geeft (bytes, mime) of None."""
    if pad == "/kamer/talkshow/pakket.json":
        return json.dumps(pakket(), ensure_ascii=False).encode(), "application/json"
    if m := re.fullmatch(r"/kamer/talkshow/clip/(\d{1,8})/([a-z0-9_]{2,30})", pad):
        f = UIT / m.group(1) / f"{m.group(2)}.mp3"
        if f.is_file():
            return f.read_bytes(), "audio/mpeg"
    return None


def proef(eid, n: int = 5, ophalen: bool = False) -> Path:
    from dotenv import load_dotenv
    load_dotenv(ROOT / ".env", override=True)
    map_ = UIT / str(eid)
    map_.mkdir(parents=True, exist_ok=True)
    klaar = []
    for p in paren(eid, ophalen)[:n]:
        r = knip_paar(eid, p, map_)
        print(f"{'✓' if r else '✗'} {p['nr']:2d}  {p['presentator']}: {p['vraag'][:70]}")
        if r:
            print(f"      vraag  gehoord: {r['knip']['vraag']['gehoord'][:90]}")
            print(f"      {p['politicus']}: {r['knip']['antwoord']['gehoord'][:90]}")
            klaar.append(r)
    (map_ / "paren.json").write_text(json.dumps(klaar, ensure_ascii=False, indent=1))
    # montage: vraag · stilte (jij) · echo · stilte
    lijst = map_ / "lijst.txt"
    stil = {d: map_ / f"stil_{d}.mp3" for d in (STILTE_JIJ, STILTE_NA)}
    for d, f in stil.items():
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "anullsrc=r=16000:cl=mono",
                        "-t", str(d), "-b:a", "128k", str(f)], check=True)
    lijst.write_text("".join(f"file '{map_ / r['knip']['vraag']['mp3']}'\nfile '{stil[STILTE_JIJ]}'\n"
                             f"file '{map_ / r['knip']['antwoord']['mp3']}'\nfile '{stil[STILTE_NA]}'\n" for r in klaar))
    uit = UIT / f"proef_{eid}.mp3"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(lijst),
                    "-ar", "44100", "-ac", "1", "-b:a", "128k", str(uit)], check=True)
    print(f"→ {uit}  ({len(klaar)} paren)")
    return uit


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="De Talkshowstoel (proef)")
    ap.add_argument("wat", choices=["paren", "proef", "bouw", "stem"])
    ap.add_argument("aflevering", type=int, nargs="?", help="aflevering-id bij gehoord.de/media (bouw zonder: alles uit de regie)")
    ap.add_argument("--opnieuw", action="store_true", help="bouw: woordtijden opnieuw ophalen")
    ap.add_argument("--max", type=int, default=5)
    ap.add_argument("--ophalen", action="store_true", help="transcript bij gehoord.de halen (alleen op de server)")
    a = ap.parse_args()
    if a.wat == "stem":
        stem(a.opnieuw)
    elif a.wat == "bouw":
        for eid in ([a.aflevering] if a.aflevering else [k for k in json.loads(REGIE.read_text()) if not k.startswith("_")]):
            print(f"── {eid}")
            bouw(eid, a.opnieuw)
        print(json.dumps({t["id"]: len(t["paren"]) for t in pakket()["tafels"]}))
    elif a.wat == "paren":
        for p in paren(a.aflevering, a.ophalen):
            print(f"{p['nr']:2d} ~{p['vraag_eind_geschat']:6.1f}s  {p['presentator']}: {p['vraag']}\n"
                  f"     → {p['politicus']} ({p['wie']}): {p['antwoord'][:110]}")
    else:
        proef(a.aflevering, a.max, a.ophalen)

"""
LANGS DE LIJN. — NOS Radio-voetbalparodie over een onderwerp of een echt wedstrijdverslag.

    python -m langsdelijn.maak "Tom scoort zijn eerste goal ooit bij Maarn 4 tegen Doorn 6"
    python -m langsdelijn.maak --verslag verslag.txt --team "SVMM JO8-2"
    python -m langsdelijn.maak --script output/langsdelijn/<naam>.json      # opnieuw mixen

Tekst: Claude, met een stijlgids uit een echte uitzending (langsdelijn/stijlgids.md) — korte beurten,
snelle wissels. Stemmen: Mistral Voxtral, per segment de passende referentie (kalm/opbouw/goal) van
echte presentatoren en verslaggevers. Een paar échte uitzendfragmenten als kruiderij.

Montage zoals op de radio: tune → presentator op de laatste klank; lijn klikt open en het stadion
staat er meteen; verslaggever valt in bij een onderbreking; studio valt in na een verslag; geen
dode stiltes. Goal: echt publiek + piek, laat het even ademen, dan onder de stem.
Master: bus-compressie, loudnorm −16 LUFS / −1,5 dBTP.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import re
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import requests
from dotenv import load_dotenv
from rich.console import Console
from scipy.signal import butter, sosfilt

ROOT = Path(__file__).resolve().parents[1]
HIER = ROOT / "langsdelijn"
GELUID = HIER / "geluiden"
CACHE = HIER / "cache"
OUT = ROOT / "output" / "langsdelijn"
BANK = ROOT / "data" / "stemmenbank"
SR = 44100
MODEL_TTS = "voxtral-mini-tts-3-0"
MODEL_EL = "eleven_v4"          # gelijkenis met de echte stem 0,76 tegen 0,44 voor Voxtral (DVSU-test)
ENGINE = "voxtral"              # Tom: Voxtral klinkt echter; ElevenLabs v4 'kinderachtig' (ondanks hogere gelijkenis)
MODEL_LLM = "claude-sonnet-5-5"

console = Console()
load_dotenv(ROOT / ".env", override=True)
rng = np.random.default_rng(1971)

# Terugval als er nog geen geoogste stemmen zijn
TOUR_STEMMEN = {
    "gio": {"bron": "TourGio", "naam": "Gio", "rol": "presentator"},
    "koomen": {"bron": "TourKoomen", "naam": "Theo", "rol": "verslaggever"},
    "timmermans": {"bron": "TourTimmmermans", "naam": "Timmermans", "rol": "verslaggever"},
}


def laad_stemmen() -> dict:
    pad = HIER / "stemmen" / "stemmen.json"
    stemmen = json.loads(pad.read_text()) if pad.exists() else {}
    # Alleen voetbal: de F1-verslaggever en analisten laten we buiten de parodie
    stemmen = {k: v for k, v in stemmen.items() if v["rol"] in ("presentator", "verslaggever", "nieuwslezer", "reclame")
               and "formule" not in (v.get("plaats") or "").lower()}
    return stemmen or TOUR_STEMMEN


STEMMEN = laad_stemmen()
SEGMENTEN, DUUR = "14–18", "90–120"   # bij --wedstrijd: 20–26 segmenten, 150–200 s (elk kind echte aandacht)
ECHT = json.loads((GELUID / "echt" / "echt.json").read_text()) if (GELUID / "echt" / "echt.json").exists() else {}

# sfeer → (Voxtral-expressiveness, tempo, referentie, bed dB, publieksreactie)
SFEER = {
    "rustig": (1.8, 1.04, "kalm", -31, None),
    "spanning": (2.8, 1.06, "opbouw", -29, None),
    "kans": (3.2, 1.07, "opbouw", -27, "kans"),
    "goal": (4.6, 1.04, "goal", -26, "goal"),
    "fluitconcert": (3.0, 1.05, "opbouw", -28, "fluitconcert"),
    "eindsignaal": (2.4, 1.04, "opbouw", -28, "eindsignaal"),
}

PROMPT = """Je schrijft een KORTE PARODIE (±{woorden} woorden, 60–90 s) van NOS Radio 1 'Langs de Lijn'.
Het moet levensecht klinken: precies de formules, tics en het ritme van de echte uitzending, met volle
ernst toegepast op dit onderwerp:

{onderwerp}

Stemmen (gebruik precies deze keys; spreek mensen aan met hun voornaam):
{stemmen}

Echte uitzendfragmenten die je als segment mag inzetten (max 2, alleen waar het echt past; zet dan
"echt": <key>, "stem": de key van een presentator, "locatie": "studio" en "tekst": de tekst van het fragment):
{echt}

STIJLGIDS (uit de echte uitzending):
{stijlgids}

ECHTE FRAGMENTEN uit de uitzending (zo klinkt het; neem toon, lengte en droogheid over, kopieer geen inhoud):
{voorbeelden}

Regels:
- {segmenten} programmasegmenten. Presentatoren kort (3–12 woorden). Verslaggevers krijgen ruimte: een blok van
  2–3 zinnen (20–40 woorden), en mogen twee segmenten achter elkaar hebben. Laat elk voetbalfragment ademen
  (10–20 s per verslaggeversblok) in plaats van hapsnap te wisselen. Totaal {duur} seconden.
- Eén doorlopend verhaal, geen losse blokjes: chronologisch (aanloop → aftrap → wedstrijd → slotfluitje),
  en elke overdracht haakt in op wat net gebeurde of wat komt ('Dat hoorde je, Richard, en bij jou zie je…').
  Presentatoren bruggen en vatten kort samen; verslaggevers sluiten af met een haakje terug naar de studio.
- Een verslaggever blijft op zijn eigen locatie. Studio opent het programma warm en sfeervol ('Goedemorgen,
  welkom bij Langs de Lijn…') en sluit af met de stelling plus één korte droge reactie die óp die stelling ingaat.
  NIET 'Nieuwe stelling doen?'. Geen nieuws gevraagd? Dan geen nieuwslezer en niet over 'het nieuws' praten.
- Sfeer-verdeling (dit is wat het goed laat klinken): ±70% 'rustig'; hooguit 2× 'kans', 2× 'spanning' en
  2× 'goal'. De Champions League-sfeer komt uit de geluidsmix, NIET uit de tekst: gewone droge radiotaal,
  geen 'het publiek kolkt' of 'zinderend'. Rustige presentatoren tegenover enthousiaste verslaggevers.
- 'Goal in <plaats>!' / onderbreking: "onderbreking": true. Een 'goal'-segment BEGINT met de uitroep.
- Getallen en scores voluit (twee-één). Geen regieaanwijzingen. Geen afkortingen die je niet kunt uitspreken.
  Noem clubs zoals de echte verslaggevers: liefst de plaats/volledige naam ('Maarn-Maarsbergen'); een afkorting
  (SVMM, DVSU) hooguit af en toe en nooit twee afkortingen in één zin (de stem struikelt daarover).
- Het moet zo echt mogelijk op Langs de Lijn lijken — daar worden mensen blij van. Dus NOOIT kinderachtig of
  AI-achtig: geen uitroepjes-stapels, geen 'een debuut om in te lijsten', 'het publiek weet niet wat het ziet',
  'klinkt heel goed', 'wat een moment', 'iedereen glundert', geen uitleg van de grap, geen moraal. Wel:
  understatement, droge humor (Borst-achtig), halve zinnen, 'hè', 'hoor', 'nou', echte klok- en standtaal.
{extra}
Lever het script via de tool 'uitzending'. locatie is "studio" of de plek van de verslaggever."""

VERSLAG_EXTRA = """- Dit is een ECHT wedstrijdverslag van een jeugdteam; de parodie wordt met de kinderen gedeeld.
- Noem het team '{teamnaam}' (of de clubnaam/plaats); NOOIT een teamcode als 'JO8-2' — dat boeit niemand en is
  onuitspreekbaar.
- Noem ELK kind dat in het verslag staat minstens één keer bij naam, en alleen positief: hun eigen moment
  groots verslagen. Tel het na voordat je het script inlevert.
- Kinderen die er niet bij waren krijgen een korte, vriendelijke grappige vermelding.
- Tegenstander: alleen de club noemen, geen kindernamen verzinnen, niemand belachelijk maken.
  Ouders langs de lijn = 'het publiek'.
- Jeugdwedstrijden zijn 's ochtends: zeg 'goedemorgen' / 'deze ochtend', nooit 'middag' of 'avond'.
- De romantiek: we doen alsof dit een Eredivisie-topper in een profstadion is. Verslaggevers zitten 'in <plaats>'
  ('in Maarn', 'hier in het stadion in Maarn', 'op de perstribune'), de tegenstander is een club als elke andere.
  NOOIT amateurtaal als 'bij de kantine', 'de parkeerplaats', 'het sportpark', 'de dug-out', 'langs het hek'.
  Meerdere verslaggevers bij dezelfde wedstrijd mag (commentaar, 'langs het veld', perstribune), allemaal 'in <plaats>'.
- Houd de echte feiten uit het verslag aan (weer, wie scoorde, opvallende momenten). Verzin GEEN rollen,
  posities of handelingen van kinderen die niet in het verslag staan (bv. wie er keepte als dat er niet staat):
  zeg dan 'onze keeper' of 'de achterhoede'.
- Is de uitslag niet ingevuld: noem geen eindstand en verzin geen tussenstanden die niet uit het verslag volgen
  ('een paar mooie goals' mag; 'het staat één-twee' niet).
{wedstrijd}"""

NIEUWS_EXTRA = """- Begin met 1–2 segmenten van de nieuwslezer (stem '{stem}', locatie "nieuws", sfeer "rustig"): het nieuws
  van deze ochtend in NOS Journaal-stijl, met de datum en dit feitje: {feitjes}. Kort, zakelijk, droog grappig.
  Daarna begint Langs de Lijn in de studio."""

RECLAME_EXTRA = """- Zet precies één korte radiocommercial (1–2 segmenten, samen max 30 woorden) van de reclamestem (stem
  '{stem}', locatie "reclame", sfeer "rustig"): een verzonnen product dat bij deze wedstrijd past{idee}. Echte
  STER-toon: belofte, één grappige wending, slogan, webadres.
- Plek: alleen na een afgeronde studio-overdracht ('We gaan even naar de reclame' / 'Na de reclame…'), NOOIT
  binnen twee segmenten na een goal. Na de reclame opent de studio opnieuw ('We zijn terug…')."""

SCHEMA = {
    "type": "object",
    "required": ["titel", "segmenten"],
    "properties": {
        "titel": {"type": "string"},
        "segmenten": {"type": "array", "items": {
            "type": "object",
            "required": ["stem", "locatie", "sfeer", "onderbreking", "tekst"],
            "properties": {
                "stem": {"type": "string", "enum": list(STEMMEN)},
                "locatie": {"type": "string"},
                "sfeer": {"type": "string", "enum": list(SFEER)},
                "onderbreking": {"type": "boolean"},
                "tekst": {"type": "string"},
                "echt": {"type": "string", "enum": [""] + list(ECHT)},
            },
        }},
    },
}


# ── tekst ────────────────────────────────────────────────────────────────

def voorbeelden(n: int = 8) -> str:
    """Echte overdrachten presentator → verslaggever (→ presentator) uit de uitzending, alleen programma en alleen
    verslaggevers die we als stem hebben. Letterlijk als stijlvoorbeeld voor het script-LLM."""
    try:
        utts = json.loads(next((HIER / "bron").glob("*.transcript.json")).read_text())["utterances"]
        sprekers = json.loads((HIER / "oogst" / "sprekers.json").read_text())
        labels = {int(k): v for k, v in json.loads((HIER / "oogst" / "structuur.json").read_text())["labels"].items()}
    except (StopIteration, FileNotFoundError):
        return "(geen)"
    namen = {v["naam"] for v in STEMMEN.values() if v["rol"] in ("presentator", "verslaggever")}
    rol = lambda u: sprekers.get(u["speaker"], {}).get("rol")  # noqa: E731
    naam = lambda u: sprekers.get(u["speaker"], {}).get("naam", "")  # noqa: E731
    stukken = []
    for i in range(len(utts) - 2):
        a, b, c = utts[i], utts[i + 1], utts[i + 2]
        if (labels.get(i) == labels.get(i + 1) == "programma" and rol(a) == "presentator" and rol(b) == "verslaggever"
                and naam(b) in namen and len(a["text"]) < 160 and 60 < len(b["text"]) < 380):
            regels = [f"{naam(a).split()[0]}: {a['text']}", f"{naam(b).split()[0]}: {b['text']}"]
            if rol(c) == "presentator" and len(c["text"]) < 140:
                regels.append(f"{naam(c).split()[0]}: {c['text']}")
            stukken.append("\n".join(regels))
    stap = max(len(stukken) // n, 1)
    return "\n---\n".join(stukken[::stap][:n]) or "(geen)"


def schrijf_script(onderwerp: str, woorden: int, extra: str = "") -> dict:
    stemmen = "\n".join(
        f"- {k}: {v['naam']} ({v['rol']}{', normaal in ' + v['plaats'] if v.get('plaats') else ''})"
        for k, v in STEMMEN.items())
    echt = "\n".join(f"- {k}: \"{v['tekst']}\" — {v['wie']}; past bij: {v['gebruik']}" for k, v in ECHT.items()) or "(geen)"
    gids_pad = HIER / "stijlgids.md"
    stijlgids = gids_pad.read_text() if gids_pad.exists() else ""
    berichten = [{"role": "user", "content": PROMPT.format(
        onderwerp=onderwerp, stemmen=stemmen, echt=echt, stijlgids=stijlgids, woorden=woorden, extra=extra,
        voorbeelden=voorbeelden(),
        # Nieuws/reclame kosten ±15 s: dan het programma zelf korter, zodat het geheel ≤90 s blijft
        segmenten=SEGMENTEN, duur=DUUR)}]
    inkortrondes = 0
    for poging in range(5):
        r = requests.post(
            "https://api.anthropic.com/v1/messages",
            headers={"x-api-key": os.environ["ANTHROPIC_API_KEY"], "anthropic-version": "2023-06-01",
                     "content-type": "application/json"},
            json={"model": MODEL_LLM, "max_tokens": 16000,
                  "tools": [{"name": "uitzending", "description": "Het script van de uitzending", "input_schema": SCHEMA}],
                  "messages": berichten},
            timeout=300,
        )
        r.raise_for_status()
        antwoord = r.json()
        script = next((b["input"] for b in antwoord["content"] if b["type"] == "tool_use"), {})
        if isinstance(script.get("segmenten"), str):  # soms als JSON-string teruggegeven
            try:
                script["segmenten"] = json.loads(script["segmenten"])
            except json.JSONDecodeError:
                script["segmenten"] = None
        if isinstance(script.get("segmenten"), list) and len(script["segmenten"]) >= 8:
            # Het model negeert de woordlimiet vaak: te lang → terug met de opdracht in te korten
            aantal = sum(len(s.get("tekst", "").split()) for s in script["segmenten"] if not s.get("echt"))
            if aantal <= woorden * 1.2 or inkortrondes >= 2:
                break
            inkortrondes += 1
            console.print(f"  [yellow]te lang[/] ({aantal} woorden, doel {woorden}) — inkorten")
            tool = next(b for b in antwoord["content"] if b["type"] == "tool_use")
            berichten += [{"role": "assistant", "content": antwoord["content"]},
                          {"role": "user", "content": [{"type": "tool_result", "tool_use_id": tool["id"], "content":
                              f"Te lang: {aantal} woorden, het moeten er hooguit {woorden} zijn (het geheel moet onder de "
                              f"90 seconden blijven). Kort in: kortere zinnen, schrap herhaling, behoud elk kind, de grappen "
                              f"en de structuur. Lever opnieuw via de tool."}]}]
            continue
        console.print(f"  [yellow]onvolledig script[/] (stop: {antwoord.get('stop_reason')}) — opnieuw")
    else:
        raise RuntimeError("script-LLM gaf drie keer een onvolledig script")
    for s in script["segmenten"]:
        if s["stem"] not in STEMMEN:
            s["stem"] = next(k for k, v in STEMMEN.items() if v["rol"] == "verslaggever")
        if s.get("sfeer") not in SFEER:
            s["sfeer"] = "rustig"
        if s.get("echt") not in ECHT:
            s["echt"] = ""
    script["_met_nieuws"] = "nieuwslezer" in extra
    return orden(script)


REDACTIE = """Je bent eindredacteur van NOS Radio 1 'Langs de Lijn'. Hieronder een parodie-script (JSON) en echte
fragmenten uit de uitzending. Het doel: zo echt mogelijk op Langs de Lijn lijken.

Herschrijf ALLEEN zinnen die kinderachtig, AI-achtig, moraliserend of amateuristisch klinken, of die geen echte
radiotaal zijn. Signalen: uitroepjes-stapels, clichés ('weten niet wat ze zien', 'een debuut om in te lijsten',
'er werd gerend, gelachen en geleerd', 'in het bijzonder', 'wat een moment'), opsommingen die als een rapport
klinken, uitleg van de grap, amateurlocaties (kantine, sportpark, parkeerplaats). Vervang door droge
understatement, echte klok-/standtaal, 'hè', 'hoor', 'nou', halve zinnen — zoals in de echte fragmenten.

Laat goal- en kansuitroepen staan, mét uitroepteken ('Goal in Maarn!'): echte verslaggevers schreeuwen bij een goal.
Behoud: volgorde, aantal segmenten, stem, locatie, sfeer, onderbreking, echt-velden, elke kindernaam (alleen
positief), de feiten, de stelling en de droge slotreactie. Lever het volledige script opnieuw via de tool.

ECHTE FRAGMENTEN:
{voorbeelden}

SCRIPT:
{script}"""


def eindredactie(script: dict) -> dict:
    """Tweede pass als eindredacteur: haalt kinderachtige/AI-achtige zinnen eruit (promptregels alleen vangen
    dat niet af). Valt terug op het origineel als het resultaat niet klopt."""
    namen_voor = {w for s in script["segmenten"] for w in re.findall(r"[A-Z][a-z]+", s["tekst"])}
    r = requests.post(
        "https://api.anthropic.com/v1/messages",
        headers={"x-api-key": os.environ["ANTHROPIC_API_KEY"], "anthropic-version": "2023-06-01",
                 "content-type": "application/json"},
        json={"model": MODEL_LLM, "max_tokens": 16000,
              "tools": [{"name": "uitzending", "description": "Het geredigeerde script", "input_schema": SCHEMA}],
              "messages": [{"role": "user", "content": REDACTIE.format(
                  voorbeelden=voorbeelden(), script=json.dumps({"titel": script["titel"], "segmenten": script["segmenten"]},
                                                               ensure_ascii=False, indent=1))}]},
        timeout=300,
    )
    r.raise_for_status()
    nieuw = next((b["input"] for b in r.json()["content"] if b["type"] == "tool_use"), {})
    segs = nieuw.get("segmenten")
    if isinstance(segs, str):
        try:
            segs = json.loads(segs)
        except json.JSONDecodeError:
            segs = None
    if not isinstance(segs, list) or len(segs) != len(script["segmenten"]):
        console.print("  [yellow]eindredactie onbruikbaar[/] — origineel behouden")
        return script
    namen_na = {w for s in segs for w in re.findall(r"[A-Z][a-z]+", s.get("tekst", ""))}
    # Een naam = woord met hoofdletter dat in het verslag nergens met kleine letter staat ('Er', 'Maar' vallen af)
    bron = script.get("onderwerp") or ""
    kwijt = {n for n in namen_voor - namen_na
             if n in bron and not re.search(rf"\b{n.lower()}\b", bron)}
    if kwijt:
        console.print(f"  [yellow]eindredactie liet namen vallen[/] ({', '.join(sorted(kwijt))}) — origineel behouden")
        return script
    gewijzigd = 0
    for oud, s in zip(script["segmenten"], segs):
        for veld in ("stem", "locatie", "sfeer", "onderbreking", "echt"):
            s[veld] = oud.get(veld, s.get(veld))
        gewijzigd += s.get("tekst") != oud["tekst"]
    console.print(f"  eindredactie: {gewijzigd} zinnen herschreven")
    script["segmenten"] = segs
    return script


def orden(script: dict) -> dict:
    """Vaste regels na het LLM: geen 'Nieuwe stelling doen?', en reclame niet vlak na een goal (dan ervoor het slot)."""
    segs = [s for s in script["segmenten"] if "nieuwe stelling" not in s["tekst"].lower()]
    if not script.get("_met_nieuws"):
        # Geen nieuws gevraagd → geen nieuwslezer en geen 'Dat was het nieuws'
        segs = [s for s in segs if STEMMEN.get(s["stem"], {}).get("rol") != "nieuwslezer"
                and "was het nieuws" not in s["tekst"].lower()]
    rec = [i for i, s in enumerate(segs) if s["locatie"].lower() == "reclame"]
    if rec:
        a, b = rec[0], rec[-1] + 1
        goal_kort_ervoor = any(segs[k]["sfeer"] == "goal" for k in range(max(a - 2, 0), a))
        if goal_kort_ervoor:
            blok, rest = segs[a:b], segs[:a] + segs[b:]
            # Vóór het slotblok in de studio (de laatste aaneengesloten studio-segmenten)
            k = len(rest)
            while k > 0 and rest[k - 1]["locatie"].lower() == "studio":
                k -= 1
            segs = rest[:k] + blok + rest[k:]
            console.print("  [yellow]reclame stond vlak na een goal[/] — verplaatst naar vóór het slot")
    script["segmenten"] = segs
    return script


# ── audio-hulp ───────────────────────────────────────────────────────────

def laad(pad: Path) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(pad), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def tempo(x: np.ndarray, factor: float) -> np.ndarray:
    if abs(factor - 1) < 0.01:
        return x
    p = subprocess.run(["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
                        "-af", f"atempo={factor}", "-f", "f32le", "-"], input=x.tobytes(), capture_output=True, check=True)
    return np.frombuffer(p.stdout, dtype=np.float32).copy()


def db(x: float) -> float:
    return 10 ** (x / 20)


def norm(x: np.ndarray, peak_db: float = -1) -> np.ndarray:
    return x / (np.abs(x).max() + 1e-9) * db(peak_db)


def mono(x: np.ndarray) -> np.ndarray:
    return x if x.ndim == 1 else x.mean(axis=1)


def laad2(pad: Path) -> np.ndarray:
    """Stereo laden als (n, 2)."""
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(pad), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).copy()


def breed(x: np.ndarray, ms: float = 13) -> np.ndarray:
    """Maak (bijna-)mono publiek breed: mid/side met een vertraagd, gefilterd side-signaal."""
    if x.ndim == 2 and np.corrcoef(x[:, 0], x[:, 1])[0, 1] < 0.9:
        return x
    m = mono(x)
    d = int(ms / 1000 * SR)
    side = filt(np.concatenate([np.zeros(d, np.float32), m[:-d]]), laag=250) * 0.55
    return np.stack([m + side, m - side], axis=1).astype(np.float32)


def rms_norm(x: np.ndarray, doel_db: float) -> np.ndarray:
    """Normaliseer op RMS van het actieve deel (stiltes tellen niet mee)."""
    blok = SR // 20
    n = len(x) // blok
    if n == 0:
        return x
    r = np.sqrt(np.mean(mono(x)[: n * blok].reshape(n, blok) ** 2, axis=1))
    actief = r[r > r.max() * db(-30)]
    rms = np.sqrt(np.mean(actief ** 2)) + 1e-9
    return (x * db(doel_db) / rms).astype(np.float32)


def filt(x: np.ndarray, laag: float | None = None, hoog: float | None = None) -> np.ndarray:
    if laag:
        x = sosfilt(butter(2, laag, btype="high", fs=SR, output="sos"), x, axis=0)
    if hoog:
        x = sosfilt(butter(2, hoog, btype="low", fs=SR, output="sos"), x, axis=0)
    return x.astype(np.float32)


def comp(x: np.ndarray, drempel_db: float = -22, ratio: float = 3.0, attack: float = 0.005,
         release: float = 0.12) -> np.ndarray:
    """Feed-forward compressor; RMS-envelop per blok van 32 samples (snel, hoorbaar identiek)."""
    B = 32
    n = len(x) // B + 1
    sq = np.pad(mono(x).astype(np.float64) ** 2, (0, n * B - len(x)))
    blok = np.sqrt(sq.reshape(n, B).mean(axis=1))
    a_att, a_rel = np.exp(-B / (attack * SR)), np.exp(-B / (release * SR))
    env_b = np.empty(n)
    e = 0.0
    for i, v in enumerate(blok):
        e = a_att * e + (1 - a_att) * v if v > e else a_rel * e + (1 - a_rel) * v
        env_b[i] = e
    lvl = 20 * np.log10(np.repeat(env_b, B)[: len(x)] + 1e-9)
    gain = db(-np.maximum(lvl - drempel_db, 0) * (1 - 1 / ratio))
    return (x * (gain[:, None] if x.ndim == 2 else gain)).astype(np.float32)


def kort_pauzes(x: np.ndarray, max_s: float = 0.6, naar_s: float = 0.3, drempel_db: float = -38) -> np.ndarray:
    """Stiltes binnen een take langer dan max_s inkorten tot naar_s (Voxtral laat soms gaten vallen)."""
    f = SR // 100
    n = len(x) // f
    if n < 2:
        return x
    r = np.sqrt(np.mean(x[: n * f].reshape(n, f) ** 2, axis=1))
    stil = r < r.max() * db(drempel_db)
    delen, i = [], 0
    while i < n:
        j = i
        while j < n and stil[j] == stil[i]:
            j += 1
        stuk = x[i * f: j * f]
        if stil[i] and (j - i) * f > max_s * SR and 0 < i and j < n:
            h = int(naar_s * SR / 2)
            stuk = np.concatenate([stuk[:h], stuk[-h:]])
        delen.append(stuk)
        i = j
    return np.concatenate(delen + [x[n * f:]]).astype(np.float32)


def trim_stilte(x: np.ndarray, drempel_db: float = -40) -> np.ndarray:
    hard = np.where(np.abs(x) > db(drempel_db) * np.abs(x).max())[0]
    return x[max(hard[0] - 600, 0): hard[-1] + 1500] if len(hard) else x


def fade(x: np.ndarray, in_s: float = 0.02, uit_s: float = 0.05) -> np.ndarray:
    x = x.copy()
    a, b = min(int(in_s * SR), len(x)), min(int(uit_s * SR), len(x))
    vorm = (lambda v: v[:, None]) if x.ndim == 2 else (lambda v: v)
    if a:
        x[:a] *= vorm(np.linspace(0, 1, a))
    if b:
        x[-b:] *= vorm(np.linspace(1, 0, b))
    return x


def lus(bron: np.ndarray, lengte: int, start: int = 0, xfade: float = 1.5) -> np.ndarray:
    """Herhaal een bed zonder hoorbare naad (crossfade op de lus-punten)."""
    if lengte + start <= len(bron):
        return bron[start: start + lengte]
    x = int(xfade * SR)
    uit = bron[start:].copy()
    while len(uit) < lengte:
        vorm = (lambda v: v[:, None]) if bron.ndim == 2 else (lambda v: v)
        staart = uit[-x:] * vorm(np.linspace(1, 0, x))
        kop = bron[:x] * vorm(np.linspace(0, 1, x))
        uit = np.concatenate([uit[:-x], staart + kop, bron[x:]])
    return uit[:lengte]


def lijnklik() -> np.ndarray:
    """De lijn gaat open: 25 ms smalbandige ruis met een tik, heel zacht — je voelt het meer dan je het hoort."""
    n = int(0.025 * SR)
    ruis = rng.standard_normal(n).astype(np.float32)
    ruis = filt(ruis, laag=900, hoog=3200) * np.exp(-np.linspace(0, 6, n))
    return rms_norm(ruis, -34)


# ── materiaal ────────────────────────────────────────────────────────────

class Materiaal:
    def __init__(self, decor: str = "stadion"):
        self.decor = decor
        meta_pad = GELUID / "materiaal.json"
        self.meta = json.loads(meta_pad.read_text()) if meta_pad.exists() else {}
        jury_pad = GELUID / "jury_achtergrond.json"
        self.jury = {Path(k).name: v for k, v in json.loads(jury_pad.read_text()).items()} if jury_pad.exists() else {}
        self.cache: dict[str, np.ndarray] = {}

    def wav(self, pad: Path) -> np.ndarray:
        if str(pad) not in self.cache:
            self.cache[str(pad)] = laad2(pad)
        return self.cache[str(pad)]

    def bedden(self) -> list[Path]:
        """Stadionsfeer zonder commentator: goedgekeurde bedden + door de jury als 'sfeer' aangemerkte goal-knipsels."""
        if self.decor == "sportpark":
            return sorted((GELUID / "sportpark").glob("bed_*.mp3"))
        bedden = sorted((GELUID / "stadion").glob("*.wav"))
        bedden += [p for p in sorted((GELUID / "goal").glob("*.wav")) if self.jury.get(p.name, {}).get("bruikbaar_als") == "sfeer"]
        return bedden or [GELUID / "bed.wav"]

    def goal(self) -> np.ndarray:
        """Echt gejuich (jury: 'goal') met de gegenereerde piek eronder voor de eerste explosie."""
        if self.decor == "sportpark":
            return rms_norm(self.wav(GELUID / "sportpark" / "goal_ouders.mp3"), -20)
        echt = [p for p in sorted((GELUID / "goal").glob("*.wav")) if self.jury.get(p.name, {}).get("bruikbaar_als") == "goal"]
        piek = rms_norm(self.wav(GELUID / "goal.mp3"), -20)
        if not echt:
            return piek
        e = self.wav(echt[rng.integers(len(echt))])
        # Het juichmoment zit ±3 s in het knipsel (knip begon 3 s vóór het woord 'goal')
        e = rms_norm(e[int(2.6 * SR): int(14 * SR)], -20)
        n = max(len(e), len(piek))
        uit = np.zeros((n, 2), dtype=np.float32)
        uit[: len(e)] += e
        uit[: len(piek)] += piek * np.linspace(1, 0.3, len(piek))[:, None] * db(-3)
        return uit

    def basis(self, n: int) -> np.ndarray:
        """Het kolkende fundament: alle bedden gestapeld (elk breed, eigen startpunt) — dicht, zonder herkenbare lus."""
        uit = np.zeros((n, 2), np.float32)
        for p in self.bedden():
            b = breed(self.wav(p))
            uit += rms_norm(lus(b, n, start=int(rng.integers(0, max(len(b) - 1, 1)))), -20)
        return uit

    def tune(self) -> tuple[np.ndarray, int] | None:
        """De volledige tune + het sample waar de slotklap begint."""
        pad = HIER / "bron" / "tune.wav"
        if not pad.exists():
            return None
        x = self.wav(pad)
        staart = mono(x[-int(12 * SR):])
        f = SR // 20
        r = np.array([np.sqrt(np.mean(staart[i:i + f] ** 2)) for i in range(0, len(staart) - f, f)])
        top = int(np.argmax(r))
        onset = next(i for i in range(top, -1, -1) if r[i] < r[top] * db(-6)) + 1
        return x, len(x) - len(staart) + onset * f

    def effect(self, naam: str) -> np.ndarray | None:
        if self.decor == "sportpark":
            naam = {"kans": "kans_ouders", "eindsignaal": "fluit"}.get(naam, naam)
            pad = next((GELUID / "sportpark").glob(f"{naam}.*"), None)
            if pad:
                return self.wav(pad)
        pad = next(GELUID.glob(f"{naam}.*"), None)
        return self.wav(pad) if pad else None

    def jingle(self, naam: str) -> np.ndarray | None:
        pad = GELUID / "jingles" / naam
        return self.wav(pad) if pad.exists() else None

    def echt(self, key: str) -> np.ndarray:
        return mono(self.wav(GELUID / "echt" / f"{key}.wav"))


# ── stemmen ──────────────────────────────────────────────────────────────

def referentie(key: str, soort: str) -> Path:
    """Referentie voor een stem: refs[soort] als die er is, anders de algemene; gecached als mp3."""
    info = STEMMEN[key]
    refs = info.get("refs") or {}
    bron = refs.get(soort) or (info.get("opgewonden") if soort == "goal" else None) or info["bron"]
    doel = CACHE / "ref" / f"{key}_{soort}.mp3"
    is_bestand = bool(Path(bron).suffix)
    if doel.exists() and (not is_bestand or doel.stat().st_mtime >= (ROOT / bron).stat().st_mtime):
        return doel
    doel.parent.mkdir(parents=True, exist_ok=True)
    if is_bestand:
        pad = ROOT / bron
    else:
        index = json.loads((BANK / "index.json").read_text())
        e = next(e for e in index.values() if e["naam"] == bron)
        pad = max((BANK / e["actief_id"] / "samples").iterdir(), key=lambda p: p.stat().st_size)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(pad), "-t", "25", "-ac", "1", str(doel)], check=True)
    return doel


# Afkortingen zoals een verslaggever ze uitspreekt (alleen voor de TTS; het script blijft leesbaar)
UITSPRAAK = [
    (r"\bJO(\d+)-(\d+)\b", r"jee-oo \1 \2"),
    (r"\bMO(\d+)-(\d+)\b", r"em-oo \1 \2"),
    (r"\bSVMM\b", "es-vee-em-em"),
    (r"\bSV\b", "es-vee"),
    (r"\bDVSU\b", "dee-vee-es-uu"),
    (r"\bVAR\b", "var"),
]


def uitspraak(tekst: str) -> str:
    for patroon, vervanging in UITSPRAAK:
        tekst = re.sub(patroon, vervanging, tekst)
    return tekst


def spreek(key: str, tekst: str, expressiveness: float, soort: str) -> np.ndarray:
    """TTS met bewaking: Voxtral ontspoort soms (14 woorden → 45 s gebrabbel, of afgekapt).
    Buiten 1,1–4,5 woord/s: opnieuw, met een minimaal andere expressiveness (andere cache-sleutel)."""
    woorden = max(len(tekst.split()), 1)
    for poging in range(4):
        x = kort_pauzes(_spreek(key, tekst, round(expressiveness + 0.1 * poging, 2), soort))
        tempo_ws = woorden / (len(x) / SR + 1e-9)
        # Korte presentatorzinnen mogen snel (Henry praat vlot); lange zinnen boven 4,5 w/s zijn afgekapt
        # Lange zinnen onder 1,8 w/s = gaten/gebrabbel (DVSU v4: 32 woorden in 25 s)
        if woorden <= 3 or (1.1 if woorden <= 10 else 1.8) <= tempo_ws <= (5.6 if woorden <= 12 else 4.5):
            return x
        console.print(f"    [yellow]TTS ontspoord[/] ({tempo_ws:.1f} woord/s) — opnieuw: {tekst[:40]}")
    if tempo_ws > 4.5:
        # Blijft afgeraffeld (Voxtral doet dat soms hardnekkig bij korte vragen): oprekken naar ±3,8 w/s
        x = tempo(x, max(3.8 / tempo_ws, 0.6))
        console.print(f"    [yellow]opgerekt[/] naar ±3,8 woord/s: {tekst[:40]}")
    return x


def _spreek_el(key: str, tekst: str, expressiveness: float) -> np.ndarray:
    """ElevenLabs (eleven_v4) met de eigen kloon; expressiveness 1–5 → minder stability, meer style."""
    # Weinig 'style' (overdrijving klonk kinderachtig), similarity hoog
    stijl = round(min(max((expressiveness - 1) / 4 * 0.35, 0), 0.35), 2)
    stabiel = round(min(max(0.6 - (expressiveness - 1) * 0.06, 0.35), 0.6), 2)
    instel = {"stability": stabiel, "similarity_boost": 0.95, "style": stijl}
    vid = STEMMEN[key]["elevenlabs_id"]
    h = hashlib.sha1(f"{MODEL_EL}|{vid}|{tekst}|{instel}".encode()).hexdigest()[:16]
    pad = CACHE / "tts" / f"{key}_el_{h}.mp3"
    if not pad.exists():
        pad.parent.mkdir(parents=True, exist_ok=True)
        for poging in range(5):
            r = requests.post(f"https://api.elevenlabs.io/v1/text-to-speech/{vid}",
                              headers={"xi-api-key": os.environ["ELEVENLABS_API_KEY"]},
                              json={"text": tekst, "model_id": MODEL_EL, "language_code": "nl", "voice_settings": instel},
                              timeout=180)
            if r.status_code not in (429, 500, 502, 503):
                break
            time.sleep(2 ** poging * 2)
        r.raise_for_status()
        pad.write_bytes(r.content)
    return trim_stilte(laad(pad))


def _spreek(key: str, tekst: str, expressiveness: float, soort: str) -> np.ndarray:
    tekst = uitspraak(tekst)
    if ENGINE == "elevenlabs" and STEMMEN[key].get("elevenlabs_id"):
        return _spreek_el(key, tekst, expressiveness)
    ref = referentie(key, soort)
    h = hashlib.sha1(f"{MODEL_TTS}|{hashlib.sha1(ref.read_bytes()).hexdigest()}|{tekst}|{expressiveness}".encode()).hexdigest()[:16]
    pad = CACHE / "tts" / f"{key}_{h}.mp3"
    if not pad.exists():
        pad.parent.mkdir(parents=True, exist_ok=True)
        for poging in range(4):
            r = requests.post(
                "https://api.mistral.ai/v1/audio/speech",
                headers={"Authorization": "Bearer " + os.environ["MISTRAL_API_KEY"]},
                json={"model": MODEL_TTS, "input": tekst, "response_format": "mp3", "expressiveness": expressiveness,
                      "ref_audio": base64.b64encode(ref.read_bytes()).decode()},
                timeout=180,
            )
            if r.status_code not in (429, 500, 502, 503):
                break
            time.sleep(2 ** poging * 2)
        r.raise_for_status()
        pad.write_bytes(base64.b64decode(r.json()["audio_data"]))
    return trim_stilte(laad(pad))


_emb = None


def stemvector(x: np.ndarray) -> np.ndarray:
    """Sprekerembedding (pyannote) van audio op SR; model één keer geladen."""
    global _emb
    import torch
    from scipy.signal import resample_poly
    if _emb is None:
        import warnings
        warnings.filterwarnings("ignore")
        from pyannote.audio import Inference, Model
        _emb = Inference(Model.from_pretrained("pyannote/wespeaker-voxceleb-resnet34-LM",
                                               token=os.environ.get("HF_API_KEY")), window="whole")
    y = resample_poly(mono(x), 16000, SR).astype(np.float32)
    v = _emb({"waveform": torch.from_numpy(y)[None], "sample_rate": 16000})
    return v / np.linalg.norm(v)


def beste_take(key: str, tekst: str, expressiveness: float, soort: str, n: int = 3) -> np.ndarray:
    """Sleutelzinnen (opening, nieuws, goal): n takes, kies de take die het meest op de echte stem lijkt,
    met een natuurlijk tempo. Deterministisch — gpt-audio bleek te grillig om takes te rangschikken."""
    ref = stemvector(laad(ROOT / (STEMMEN[key].get("refs") or {}).get("kalm", STEMMEN[key]["bron"])))
    woorden = max(len(tekst.split()), 1)
    takes = [spreek(key, tekst, round(expressiveness + d, 2), soort) for d in (0.0, -0.25, 0.3)[:n]]
    def score(x):
        return float(stemvector(x) @ ref) - 0.05 * abs(woorden / (len(x) / SR) - 2.8)
    return max(takes, key=score)


def bewerk_stem(x: np.ndarray, studio: bool) -> np.ndarray:
    if studio:
        # Studio: vol, dichtbij, strak gecomprimeerd zoals een radiostudio-microfoonkanaal
        x = filt(x, laag=80)
        x = comp(rms_norm(x, -18), drempel_db=-21, ratio=3.5, attack=0.004, release=0.1)
    else:
        # Verslaggever: reportagemicrofoon via de lijn — smaller, harder gecomprimeerd
        x = filt(x, laag=180, hoog=7000)
        x = comp(rms_norm(x, -18), drempel_db=-23, ratio=5, attack=0.002, release=0.08)
    return rms_norm(x, -17)


# ── mix ──────────────────────────────────────────────────────────────────
#
# Stereo, in drie bussen: stem (midden) · publiek (breed, hard gecomprimeerd: het kolkt) · muziek
# (openingstune + de volledige Langs de Lijn-tune doorlopend eronder, slotklap op het laatste woord).
# Alles duckt onder de stem en zwelt aan in elke adempauze.

def leg(bus: np.ndarray, pos: int, x: np.ndarray):
    """Tel x op in bus vanaf pos (mono → midden bij een stereobus)."""
    pos = max(pos, 0)
    if pos >= len(bus):
        return
    x = x[: len(bus) - pos]
    if bus.ndim == 2 and x.ndim == 1:
        x = x[:, None]
    bus[pos: pos + len(x)] += x


def buiten(s: dict) -> bool:
    """Buiten het programma: nieuws en reclame."""
    return s["locatie"].lower() in ("nieuws", "reclame")


def stadion(s: dict) -> bool:
    """Een verslaggeverslocatie (stadion/sportpark), dus niet studio, nieuws of reclame."""
    return s["locatie"].lower() not in ("studio", "nieuws", "reclame")


def mix(script: dict) -> np.ndarray:
    mat = Materiaal(script.get("decor", "stadion"))
    segs = script["segmenten"]

    # Stemmen vooraf renderen — parallel (Voxtral-aanroepen zijn het trage deel)
    def instelling(s: dict) -> tuple[float, float, str]:
        if buiten(s):
            return 1.6, 1.02, "kalm"
        expr, tmp, soort, _, _ = SFEER[s["sfeer"]]
        if stadion(s) and soort == "kalm":
            # Hete avond: in het stadion is niemand echt kalm
            soort, expr = "opbouw", max(expr, 2.4)
        return expr, tmp, soort

    eerste_studio = next((i for i, s in enumerate(segs) if s["locatie"].lower() == "studio" and not s.get("echt")), None)
    sleutel = {i for i, s in enumerate(segs) if not s.get("echt")
               and (i == eerste_studio or s["locatie"].lower() == "nieuws" or s["sfeer"] == "goal")}

    def render_stem(i: int) -> np.ndarray:
        s = segs[i]
        if s.get("echt"):
            return rms_norm(mat.echt(s["echt"]), -17)
        expr, tmp, soort = instelling(s)
        if i in sleutel:
            x = beste_take(s["stem"], s["tekst"], expr, soort)
        else:
            x = spreek(s["stem"], s["tekst"], expr, soort)
        return bewerk_stem(tempo(x, tmp), not stadion(s))

    for s in segs:  # referenties eerst, zodat threads niet tegelijk dezelfde ref aanmaken
        if not s.get("echt"):
            referentie(s["stem"], instelling(s)[2])
    with ThreadPoolExecutor(6) as pool:
        audio = list(pool.map(render_stem, range(len(segs))))
    for i, s in enumerate(segs):
        console.print(f"  {i + 1:>2}. [cyan]{STEMMEN[s['stem']]['naam'][:16]:<16}[/] {s['locatie'][:14]:<14} "
                      f"{s['sfeer']:<11} {'[echt] ' if s.get('echt') else ''}{s['tekst'][:52]}")

    # ── tijdlijn: radio-montage ──
    opening = mat.jingle("jingle_382.wav")
    starts = [0] * len(segs)
    los: list[tuple[int, np.ndarray]] = []   # jingles buiten de muziekbus (tune duckt eronder)
    reclamebed: list[tuple[int, np.ndarray]] = []
    stil: list[tuple[int, int]] = []         # buiten het programma: geen tune, geen stadion
    t, i = 0, 0

    # Nieuws vooraf: echte NOS Journaal-aankondiging, dan de nieuwslezer
    if segs and segs[0]["locatie"].lower() == "nieuws":
        intro = mat.jingle("jingle_10813.wav")
        if intro is not None:
            los.append((0, rms_norm(intro, -16)))
            t = len(intro) - int(0.1 * SR)
        while i < len(segs) and segs[i]["locatie"].lower() == "nieuws":
            starts[i] = t + int(0.12 * SR)
            t = starts[i] + len(audio[i])
            i += 1
        # Echte nieuws-outro, daarna valt de Langs de Lijn-opening in
        outro = mat.jingle("nieuws_uit.wav")
        if outro is not None:
            los.append((t + int(0.25 * SR), rms_norm(outro, -17)))
            t = t + int(0.25 * SR) + len(outro) - int(0.35 * SR)
        else:
            t += int(0.6 * SR)
        stil.append((0, t))

    opening_pos = t
    t = opening_pos + (len(opening) - int(0.22 * SR) if opening is not None else int(0.5 * SR))
    vorige_loc = "studio"
    sid = mat.jingle("jingle_5563.wav")
    programma = [j for j in range(i, len(segs)) if not buiten(segs[j])]
    laatste_wissel = max((j for j in programma if j > i and segs[j]["locatie"] != segs[j - 1]["locatie"]
                          and not buiten(segs[j - 1])), default=None)
    reclame_start = 0
    for j in range(i, len(segs)):
        s = segs[j]
        if s["locatie"].lower() == "reclame":
            # STER-blok zoals op de radio: STER-tune → direct de spot → overgangsping + Langs de Lijn-tune
            if vorige_loc.lower() != "reclame":
                ster = mat.jingle("ster_in.wav")
                reclame_start = t + int(0.3 * SR)
                if ster is not None:
                    los.append((reclame_start, rms_norm(ster, -17)))
                    t = reclame_start + len(ster) - int(0.1 * SR)
                else:
                    t = reclame_start
            starts[j] = t + int(0.05 * SR)
            t = starts[j] + len(audio[j])
            if j + 1 >= len(segs) or segs[j + 1]["locatie"].lower() != "reclame":
                # Muziekbed onder de spot; de 'ta-da' aan het eind valt net na het laatste woord
                bed = mat.jingle("reclamebed.mp3")
                spot_start = next(starts[k] for k in range(j, -1, -1)
                                  if k == 0 or segs[k - 1]["locatie"].lower() != "reclame")
                if bed is not None:
                    lengte = t - spot_start + int(0.6 * SR)
                    stuk = bed[-lengte:] if len(bed) >= lengte else bed
                    reclamebed.append((spot_start - int(0.15 * SR), fade(rms_norm(stuk, -22), 0.15, 0.05)))
                terug = mat.jingle("ster_uit.wav")
                if terug is not None:
                    los.append((t + int(0.6 * SR), rms_norm(terug, -16)))
                    t = t + int(0.6 * SR) + len(terug) - int(0.3 * SR)
                stil.append((reclame_start - int(0.2 * SR), t))
            vorige_loc = "reclame"
            continue
        studio = not stadion(s)
        wissel = s["locatie"] != vorige_loc
        onderbreekt = s.get("onderbreking") and j > i and not buiten(segs[j - 1])
        if j == laatste_wissel and studio and sid is not None and not onderbreekt:
            # Scharnier naar het slot: 'NPO Radio 1 — NOS Langs de Lijn' (niet als iemand erdoorheen valt)
            los.append((t + int(0.25 * SR), rms_norm(sid, -16)))
            t = t + int(0.25 * SR) + len(sid) - int(0.15 * SR)
        if onderbreekt:
            start = max(t - int(0.45 * SR), 0)  # valt erdoorheen: vorige stem zakt weg onder de eerste woorden
            v = audio[j - 1]
            staart = min(max(start - starts[j - 1], 0), len(v))
            if staart < len(v):
                v[staart:] *= np.linspace(1, db(-14), len(v) - staart)
        elif studio and wissel:
            start = t + int(0.45 * SR)  # adem: de tune zwelt even aan, dan pakt de studio het op
        elif wissel:
            start = t + int(0.55 * SR)  # adem + het stadion komt al op voordat de verslaggever begint
        else:
            start = t + int(0.07 * SR)
        starts[j] = start
        t = start + len(audio[j])
        vorige_loc = s["locatie"]
    eind_stem = t
    script["_tijden"] = [round(x / SR, 2) for x in starts]  # voor de jury: vensters op spraakbegin

    # Blokken per locatie (doorlopende lijn)
    blokken: list[dict] = []
    for i, s in enumerate(segs):
        if blokken and blokken[-1]["locatie"] == s["locatie"] and not s.get("onderbreking"):
            blokken[-1]["eind"] = starts[i] + len(audio[i])
            blokken[-1]["segs"].append(i)
        else:
            blokken.append({"locatie": s["locatie"], "start": starts[i], "eind": starts[i] + len(audio[i]), "segs": [i]})

    tune = mat.tune()
    staart = int(3.5 * SR)
    if tune is not None:
        # Slotklap ±0,35 s na het laatste woord; daarna uitklinken
        staart = max(staart, len(tune[0]) - tune[1] + int(0.35 * SR))
    N = eind_stem + staart

    stem = np.zeros(N, np.float32)
    publiek = np.zeros((N, 2), np.float32)  # fundament: kolk + bedden (gecomprimeerd → dicht)
    golven = np.zeros((N, 2), np.float32)   # goals, koren, reacties: ongecomprimeerd, mogen exploderen
    muziek = np.zeros((N, 2), np.float32)
    adem: list[tuple[int, int]] = []  # goal-explosies: publiek even niet ducken

    jingles = np.zeros((N, 2), np.float32)
    for i, x in enumerate(audio):
        leg(stem, starts[i], x)
    for pos, x in los:
        leg(jingles, pos, x)
    rbed = np.zeros((N, 2), np.float32)
    for pos, x in reclamebed:
        leg(rbed, pos, x)
    # Buiten het programma (nieuws, reclame): tune en stadion stil, met zachte overgangen
    open_ = np.ones(N, np.float32)
    for a, b in stil:
        open_[max(a, 0):min(b, N)] = 0
    open_ = np.convolve(open_, np.ones(int(0.25 * SR)) / int(0.25 * SR), mode="same").astype(np.float32)

    # ── publiek ──
    kolk = mat.basis(N)
    niveau = np.full(N, db(-27), np.float32)  # in de studio hoor je het stadion op de achtergrond
    for b in blokken:
        if stadion(b):
            a, e = max(b["start"] - int(0.3 * SR), 0), min(b["eind"] + int(0.6 * SR), N)
            niveau[a:e] = db(-23)
    niveau = np.convolve(niveau, np.ones(int(1.2 * SR)) / int(1.2 * SR), mode="same").astype(np.float32)
    publiek += rms_norm(kolk, 0) * (niveau * open_)[:, None]
    # Het stadion begint pas bij de Langs de Lijn-opening (na het nieuws)
    publiek[:opening_pos] = 0

    bedden = mat.bedden()
    bed_van: dict[str, Path] = {}
    for b in blokken:
        if not stadion(b):
            continue
        luidst = max(SFEER[segs[i]["sfeer"]][3] for i in b["segs"])
        bron = breed(mat.wav(bed_van.setdefault(b["locatie"], bedden[len(bed_van) % len(bedden)])))
        a = b["start"] - int(0.7 * SR)
        lengte = b["eind"] + int(1.1 * SR) - a
        stuk = lus(bron, lengte, start=int(rng.integers(0, max(len(bron) - lengte, 1))))
        leg(publiek, a, fade(rms_norm(stuk, luidst + 6), 0.6, 1.0))  # bedden vloeien in elkaar over
        leg(stem, b["start"] - int(0.18 * SR), lijnklik())
        # Een golf in het blok: spreekkoor of 'oooh', in de ruimte tussen de zinnen
        if b["eind"] - b["start"] > 5 * SR and not any(segs[i]["sfeer"] == "goal" for i in b["segs"]):
            golf = mat.effect("spreekkoor" if rng.random() < 0.6 else "kans")
            if golf is not None:
                leg(golven, b["start"] + int((b["eind"] - b["start"]) * 0.45), fade(rms_norm(golf, -24), 0.6, 1.5))

    for i, s in enumerate(segs):
        if not stadion(s):
            continue
        reactie = SFEER[s["sfeer"]][4]
        if reactie == "goal":
            g = mat.goal()
            leg(golven, starts[i] - int(0.05 * SR), fade(rms_norm(g[: int(9 * SR)], -13), 0.02, 5.5))
            koor = mat.effect("spreekkoor")
            if koor is not None:  # na de explosie zet het stadion een lied in
                leg(golven, starts[i] + int(3.2 * SR), fade(rms_norm(koor, -21), 1.0, 2.0))
            adem.append((starts[i], starts[i] + int(2.0 * SR)))
        elif reactie:
            r = mat.effect(reactie)
            if r is not None:
                leg(golven, starts[i] + int(len(audio[i]) * 0.35), fade(rms_norm(r, -23), 0.05, 1.5))

    # ── muziek ──
    if opening is not None:
        leg(muziek, opening_pos, rms_norm(opening, -14))
    if tune is not None:
        x, klap = tune
        begin = opening_pos + (len(opening) - int(1.2 * SR) if opening is not None else 0)
        klap_doel = eind_stem + int(0.35 * SR)
        offset = klap - (klap_doel - begin)
        if offset < 0:  # stuk langer dan de tune: vooraan stilte
            begin, offset = begin - offset, 0
        stuk = fade(x[offset:].copy(), 1.6, 0.3)
        tune_bus = np.zeros((N, 2), np.float32)
        leg(tune_bus, begin, rms_norm(stuk, -17))
        muziek += tune_bus * open_[:, None]

    # ── ducking (sidechain op de stem) ──
    actief = (np.abs(stem + mono(jingles)) > db(-38)).astype(np.float32)
    env = np.convolve(actief, np.ones(int(0.03 * SR)) / int(0.03 * SR), mode="same")
    env = np.clip(np.convolve(env, np.ones(int(0.45 * SR)) / int(0.45 * SR), mode="same") * 3, 0, 1)
    env_p = env.copy()
    for a, b in adem:
        env_p[a:b] *= np.linspace(0, 1, b - a) ** 2

    # Muziek wijkt tijdens een goal-explosie voor het publiek
    env_m = env.copy()
    for a, b in adem:
        e = min(b + int(3 * SR), N)
        env_m[a:e] = np.maximum(env_m[a:e], np.concatenate([np.linspace(0, 1, int(0.2 * SR)), np.ones(e - a - int(0.2 * SR))])[: e - a] * 1.4)

    publiek = comp(publiek, drempel_db=-28, ratio=3, attack=0.01, release=0.25) + golven
    uit = (stem[:, None] + jingles + rbed * (1 - env * (1 - db(-6)))[:, None] + publiek * (1 - env_p * (1 - db(-6)))[:, None]
           + muziek * np.clip(1 - env_m * (1 - db(-11)), db(-20), 1)[:, None])

    # Master: subsonisch filter + zachte lijm (dynamiek blijft: geen AGC)
    uit = filt(uit, laag=30)
    return comp(uit, drempel_db=-15, ratio=1.5, attack=0.015, release=0.25)


def schrijf(y: np.ndarray, pad: Path):
    """Vaste gain naar −16 LUFS + true-peak-limiter. Geen eenpass-loudnorm: die werkt als AGC en strijkt
    de golven glad (goal-explosie, tune die aanzwelt)."""
    pad.parent.mkdir(parents=True, exist_ok=True)
    kanalen = "2" if y.ndim == 2 else "1"
    ruw = y.astype(np.float32).tobytes()
    meting = subprocess.run(["ffmpeg", "-nostats", "-f", "f32le", "-ar", str(SR), "-ac", kanalen, "-i", "-",
                             "-af", "ebur128", "-f", "null", "-"], input=ruw, capture_output=True).stderr.decode()
    lufs = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", meting)[-1])
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", kanalen, "-i", "-",
                    "-af", f"volume={-16 - lufs:.2f}dB,alimiter=limit=0.76:attack=1:release=60:level=disabled",
                    "-ar", str(SR), "-b:a", "192k", str(pad)], input=ruw, check=True)


def lees_formulier(pad: Path) -> tuple[dict, str]:
    """Wedstrijdformulier: 'veld: waarde'-regels, daarna '## Verslag' met vrije tekst."""
    tekst = re.sub(r"<!--.*?-->", "", pad.read_text(), flags=re.S)
    kop, _, verslag = tekst.partition("## Verslag")
    velden = {}
    for regel in kop.splitlines():
        m = re.match(r"\s*([\w ]+?)\s*:\s*(.*)", regel)
        if m and not regel.lstrip().startswith("#"):
            waarde = m.group(2).strip()
            velden[m.group(1).strip().lower()] = "" if waarde.startswith("(") else waarde
    return velden, verslag.strip()


def wedstrijd_opdracht(velden: dict, verslag: str) -> tuple[str, str]:
    """Onderwerp + extra regels voor het script-LLM uit een ingevuld formulier."""
    team = velden.get("team") or "het team"
    gegevens = "\n".join(f"- {k}: {v}" for k, v in velden.items() if v and k not in ("nieuws", "reclame"))
    onderwerp = f"Wedstrijd van {team}:\n{gegevens}\n\nVerslag van een ouder:\n\"\"\"\n{verslag}\n\"\"\""
    extra = VERSLAG_EXTRA.format(teamnaam=team, wedstrijd="- Gebruik clubinfo en 'bijzonder' als smaakmaker "
                                 "(tenuekleuren, dorp, discutabele beslissing) — kort, met een knipoog.")
    nieuws_stem = next((k for k, v in STEMMEN.items() if v["rol"] == "nieuwslezer"), None)
    if velden.get("nieuws") and nieuws_stem:
        extra += "\n" + NIEUWS_EXTRA.format(stem=nieuws_stem, feitjes=velden["nieuws"])
    reclame = velden.get("reclame", "").lower()
    reclame_stem = next((k for k, v in STEMMEN.items() if v["rol"] == "reclame"), None)
    if reclame and reclame != "nee" and reclame_stem:
        idee = "" if reclame in ("ja", "j") else f" (idee: {velden['reclame']})"
        extra += "\n" + RECLAME_EXTRA.format(stem=reclame_stem, idee=idee)
    return onderwerp, extra


def slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", s.lower()).strip("_")[:50]


def main():
    p = argparse.ArgumentParser(description="NOS Radio Langs de Lijn-parodie")
    p.add_argument("thema", nargs="?", help="onderwerp in één zin")
    p.add_argument("--wedstrijd", type=Path, help="ingevuld wedstrijdformulier (zie langsdelijn/wedstrijd_formulier.md)")
    p.add_argument("--verslag", type=Path, help="alleen een verslagtekst (zonder formulier)")
    p.add_argument("--team", default="het team", help="teamnaam bij --verslag, bv. 'SVMM JO8-2'")
    p.add_argument("--script", type=Path, help="bestaand script-JSON opnieuw mixen")
    p.add_argument("--woorden", type=int, default=190, help="lengte; ±190 woorden ≈ 75 s (bij --wedstrijd 250 ≈ 110 s)")
    p.add_argument("--naam", help="bestandsnaam (standaard: uit titel)")
    p.add_argument("--engine", choices=["elevenlabs", "voxtral"], help="stemmen (standaard: voxtral)")
    p.add_argument("--redactie", action="store_true", help="eindredactie ook op een bestaand --script")
    p.add_argument("--decor", choices=["stadion", "sportpark"], help="achtergrond (standaard: stadion — ook een JO8-wedstrijd verdient een avond onder de lichten)")
    args = p.parse_args()
    if args.engine:
        global ENGINE
        ENGINE = args.engine

    if args.script:
        script = json.loads(args.script.read_text())
        naam = args.naam or args.script.stem
        if args.redactie:
            script = orden(eindredactie(script))
    elif args.thema or args.verslag or args.wedstrijd:
        if args.wedstrijd:
            onderwerp, extra = wedstrijd_opdracht(*lees_formulier(args.wedstrijd))
        elif args.verslag:
            onderwerp, extra = wedstrijd_opdracht({"team": args.team}, args.verslag.read_text().strip())
        else:
            onderwerp, extra = args.thema, ""
        console.print(f"[bold]Script schrijven[/] ({MODEL_LLM})…")
        if args.wedstrijd:
            global SEGMENTEN, DUUR
            SEGMENTEN, DUUR = "20–26", "150–200"
        woorden = args.woorden if args.woorden != 190 or not args.wedstrijd else 420
        script = schrijf_script(onderwerp, woorden, extra)
        script["onderwerp"] = onderwerp
        script["_met_nieuws"] = "nieuwslezer" in extra
        script = orden(eindredactie(script))
        script["decor"] = args.decor or "stadion"
        naam = args.naam or slug(script["titel"])
        OUT.mkdir(parents=True, exist_ok=True)
        (OUT / f"{naam}.json").write_text(json.dumps(script, indent=1, ensure_ascii=False))
    else:
        p.error("geef een thema, --wedstrijd, --verslag of --script")

    if args.decor:
        script["decor"] = args.decor
    console.print(f"[bold]{script['titel']}[/]  ·  decor {script.get('decor', 'stadion')}  ·  stemmen: {', '.join(v['naam'] for v in STEMMEN.values())}")
    y = mix(script)
    schrijf(y, OUT / f"{naam}.mp3")
    (OUT / f"{naam}.json").write_text(json.dumps(script, indent=1, ensure_ascii=False))
    console.print(f"[green]✓[/] {OUT.relative_to(ROOT) / (naam + '.mp3')}  ({len(y) / SR:.0f} s)")


if __name__ == "__main__":
    main()

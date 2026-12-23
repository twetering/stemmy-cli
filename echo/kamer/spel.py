#!/usr/bin/env python3
"""
De drie spelen van de Echokamer: echte zinnen uit de transcripten, geknipt zoals zinnen.py.

    # op de server (zelfde .env en gehoord-login als de site):
    PYTHONPATH=. venv/bin/python -m echo.kamer.spel tel            → hoeveel kandidaten per groep, met voorbeelden
    PYTHONPATH=. venv/bin/python -m echo.kamer.spel oogst [groep…] → data/spel.json + clips in data/clips

  NEEN, VOORZITTER  ja/nee-vragen aan het kabinet (de projectielen), en de ontwijkformules van Bull & Mayer
                    uit de mond van bewindspersonen (terug, vooruit, goed, al, nietover); de voorzitter die zegt
                    dat de minister over zijn eigen antwoorden gaat.
  DE AANZET         zinnen die beginnen met een vaste aanzet ('Is de minister het met mij eens dat…'), met de
                    seconde waarop de afmaker begint; en de Kamerpraatschool: ~100 formules, alleen de formule.
  NA DE ZOMER       uitstel van het kabinet, met hoeveel tijd elk antwoord kost; toezeggingen.
  SCOREN            soundbites die het doen op sociale media (fel, aanval, theaterwoorden, wij-zij, klemzetten; naar
                    Utrecht Data School, 'Spelen met vuur', 2023) tegenover inhoud (amendementen, procenten, uitvoering).
                    De keuze staat in scoren.json (gekozen met een taalmodel uit de transcripten).
  DWALEN            per fractie een paar woorden die zij 'bezit' (Fightin' Words), elk in een echte zin.

Geen nieuwe zoekvragen: alles komt uit de transcripten die al in data/transcript staan.
"""
from __future__ import annotations

import json
import random
import re
import subprocess
import sys
import tempfile
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path

from . import debatdirect, gehoord, knip, zinnen
from .vlag import LR

DATA = knip.DATA
UIT = DATA / "spel.json"
LINK = "https://gehoord.de/beraadslagingen/{d}?segment={s}"

KABINET = re.compile(r"minister|staatssecretaris|premier", re.I)


def rol(spreker: str) -> tuple[str, str | None]:
    m = re.search(r"\(([^)]*)\)\s*$", spreker or "")
    r = m[1] if m else ""
    if KABINET.search(r):
        return "kabinet", None
    if r in LR or r in ("Groep Markuszower", "Lid Keijzer", "50PLUS"):
        return "lid", r
    return "?", None


# ── groepen: (id, wie, test op de zin in kleine letters, min/max woorden, hoeveel clips) ──────────────
_JN = r"(is|kan|wil|gaat|erkent|deelt|klopt|vindt|staat|zegt|blijft|garandeert|sluit|durft|neemt|heeft|zal)"
NEEN = [
    ("vraag", "lid", lambda z: z.endswith("?") and ("ja of nee" in z or re.match(
        _JN + r" (de |het |deze )?(minister|staatssecretaris|premier|minister-president|kabinet|regering)\b", z)), 5, 22, 40),
    ("terug", "kabinet", lambda z: re.search(r"\bkom (ik )?(er|daar|hier|daarop)?\s?(\w+ ){0,4}op terug|kom ik (\w+ ){0,4}op terug", z), 4, 24, 12),
    ("vooruit", "kabinet", lambda z: re.search(r"vooruit ?(te )?lopen|vooruitloop|loop ik (daar |niet )*(op )?vooruit", z), 4, 24, 12),
    ("goed", "kabinet", lambda z: re.search(r"(goede|terechte|belangrijke|interessante|mooie|scherpe|relevante) vraag", z), 3, 22, 12),
    ("al", "kabinet", lambda z: re.search(r"zoals ik (al|net|eerder|zojuist)|(heb|had) ik (\w+ ){0,3}(al|net|zojuist|eerder) (\w+ ){0,2}"
                                         r"(gezegd|aangegeven|beantwoord|gemeld|toegelicht)|ik herhaal", z), 4, 24, 12),
    ("nietover", "kabinet", lambda z: re.search(r"ga ik niet over|gaat (de )?(minister|kabinet|staatssecretaris) niet over|"
                                               r"(is|dat is) niet aan mij|niet aan mij om|is aan de kamer|aan de kamer om|"
                                               r"niet mijn verantwoordelijkheid", z), 4, 24, 12),
    ("eigen", "*", lambda z: re.search(r"gaat over (zijn|haar|z'n|de|het) (eigen )?antwoord", z), 4, 24, 6),
]

AANZETTEN = [   # id, de aanzet (zoals de speler hem zegt), patroon aan het begin van de zin
    ("eens", "Is de minister het met mij eens dat", r"^(en |dus |maar )?is de (minister|staatssecretaris|premier) het (dan )?(ook )?met mij eens dat "),
    ("bereid", "Is de minister bereid om", r"^(en |dus |maar )?is de (minister|staatssecretaris|premier) (dan )?(ook )?bereid (om )?"),
    ("kantoch", "Het kan toch niet zo zijn dat", r"^(want |maar |en )?het kan (toch )?niet (zo )?zijn dat "),
    ("kijkt", "Hoe kijkt de minister naar", r"^(en )?hoe kijkt de (minister|staatssecretaris|premier) (daar |dan |er )?(naar )?"),
    ("vraag", "Mijn vraag aan de minister is", r"^(dus |en )?mijn vraag aan de (minister|staatssecretaris|premier) is (dan ook |dus |eigenlijk )?"),
    ("vinden", "Wij vinden dat", r"^(en |dus |want )?wij vinden (het |dus |ook |echt |eigenlijk )*(dat )?"),
    ("zorgen", "Ik maak mij zorgen over", r"^(en |want )?ik maak (mij|me) (grote |ernstige |echt |wel |ook )*zorgen (over|om|dat) "),
    ("blij", "Ik ben blij dat", r"^(en |dus )?ik ben (heel |erg |ook |echt )*blij (dat|met) "),
]

# de Kamerpraatschool: formules, in tien niveaus van makkelijk naar Kamer
SCHOOL = [
    ("het woord", ["dank u wel voorzitter", "dank u wel", "ja voorzitter", "via de voorzitter", "ik dank de minister voor de beantwoording",
                   "dank aan de minister", "ik geef het woord aan", "het woord is aan", "gaat u verder", "een korte vraag"]),
    ("de vraag", ["is de minister bereid", "is de minister het met mij eens", "hoe kijkt de minister daarnaar", "mijn vraag aan de minister is",
                  "kan de minister toezeggen", "kan de minister uitleggen", "deelt de minister", "erkent de minister", "klopt het dat",
                  "graag een reactie van de minister", "ik zou de minister willen vragen", "ik ben benieuwd hoe", "ja of nee"]),
    ("het oordeel", ["daar ben ik het mee eens", "daar ben ik het niet mee eens", "dat klopt niet", "dat is niet waar", "dat is onacceptabel",
                     "dat is onzin", "dat is schandalig", "het kan toch niet zo zijn dat", "dat is toch bizar", "dat vind ik ernstig"]),
    ("het denken", ["ik denk dat het belangrijk is", "volgens mij", "als het gaat om", "aan de andere kant", "op het moment dat", "ik weet niet of",
                    "met andere woorden", "wat mij betreft", "eerlijk gezegd", "laat ik helder zijn", "laat ik vooropstellen", "het gaat erom dat"]),
    ("de mensen", ["de mensen thuis", "mensen in het land", "de gewone nederlander", "hardwerkende nederlanders", "het vertrouwen",
                   "de rechtsstaat", "bestaanszekerheid", "de samenleving", "onze democratie", "het is wat het is"]),
    ("het ritueel", ["ik maak me zorgen", "ik ben blij dat", "ik schrik daarvan", "dat is een goed punt", "dat is precies het punt",
                     "tot slot", "afrondend", "nog één vraag", "dan kom ik bij", "in de eerste termijn", "namens mijn fractie", "de collega"]),
    ("de motie", ["constaterende dat", "overwegende dat", "verzoekt de regering", "en gaat over tot de orde van de dag", "ik heb twee moties",
                  "de motie is aangenomen", "de motie is verworpen", "het amendement", "voor de stemmingen", "ik heb een motie"]),
    ("het ontwijken", ["daar kom ik op terug", "daar kom ik zo op terug", "ik ga niet vooruitlopen op", "zoals ik al zei", "dat is een goede vraag",
                       "daar ga ik niet over", "dat herken ik niet", "dat begrijp ik", "ik neem dat mee", "we zijn in gesprek"]),
    ("het uitstel", ["voor de zomer", "na de zomer", "in het eerste kwartaal", "voor het einde van het jaar", "zorgvuldig", "op korte termijn",
                     "de kamer informeren", "een brief sturen", "dat zeg ik toe", "te zijner tijd"]),
    ("de stemming", ["ontraden", "oordeel kamer", "het oordeel aan de kamer", "dat gezegd hebbende", "daar zit het probleem",
                     "dit kabinet", "het kabinet", "ik schors de vergadering", "ik open de vergadering", "ik sluit de vergadering"]),
]

# Na de zomer: wat een antwoord kost, in maanden (de kalender aan de muur loopt mee)
UITSTEL = [   # (patroon, maanden, label)
    (r"te zijner tijd", 14, "te zijner tijd"), (r"volgend jaar", 12, "volgend jaar"), (r"na de zomer", 7, "na de zomer"),
    (r"voor de zomer", 5, "voor de zomer"), (r"(eind|einde) van (dit|het) jaar", 6, "eind van het jaar"),
    (r"(eerste|tweede|derde|vierde) kwartaal", 4, "kwartaal"), (r"in het (voorjaar|najaar)", 5, "voorjaar/najaar"),
    (r"voor het (kerst|zomer)?reces", 3, "voor het reces"), (r"nader onderzoek|laten onderzoeken|onderzoek(en)? (laten )?doen", 8, "onderzoek"),
    (r"zorgvuldig", 3, "zorgvuldig"), (r"(brief|kamer)\b.{0,30}(informeren|sturen|toesturen)|(informeer|stuur) (ik )?(u|de kamer)", 2, "een brief"),
    (r"op korte termijn|zo snel mogelijk|zo spoedig mogelijk", 2, "op korte termijn"), (r"in gesprek", 2, "in gesprek"),
    (r"op terug", 1, "kom ik op terug"), (r"vooruit ?(te )?lopen", 2, "niet vooruitlopen"),
]
_WIE_NOOD = r"\b(mensen|gezinnen|kinderen|kindjes|ouders|ouderen|huurders|groningers|slachtoffers|vluchtelingen|families|jongeren|" \
            r"patiënten|moeders|vaders|boeren|zorgverleners|mantelzorgers|nederlanders|inwoners|bewoners|meisjes|vrouwen|burgers)\b"
_NOOD = r"wacht(en|ten)? (al|nog|maanden|jaren|nu)|in nood|belanden op straat|op straat (staan|belanden|terecht)|in de kou|niet (meer )?rond(komen)?|kunnen (het )?niet meer|" \
        r"voedselbank|radeloos|wanhopig|aan (hun|hun eigen) lot|in de steek|hulp nodig|dakloos|slapen (in|op)|schulden|geen dak|" \
        r"zitten (klem|vast)|niet gehoord|geen hulp|honger|armoede|wachtlijst|verdrinken|in angst|" \
        r"geen (huis|woning|zorg|plek)|tussen wal en schip|wachten op"
_NIET_NOOD = r"islam|hoofddoek|gelukzoekers|illegalen|eruit|terugsturen|uitzetten|grenzen dicht|weg met"
ZOMER = [
    ("nood", "lid", lambda z: re.search(_WIE_NOOD, z) and re.search(_NOOD, z) and not re.search(_NIET_NOOD, z), 7, 24, 30),
    ("uitstel", "kabinet", lambda z: any(re.search(p, z) for p, *_ in UITSTEL), 5, 26, 40),
    ("toezeg", "kabinet", lambda z: re.search(r"(dat )?zeg ik (u |graag |bij dezen |bij deze |dan ook |dus )*toe\b|ik zeg (u |graag |dat )*toe\b|"
                                              r"dat kan ik toezeggen|die toezegging (doe|geef) ik", z), 3, 20, 10),
]

# Scoren: de gekozen zinnen (debat, fragment, zin) → groep viraal of inhoud
_SC = json.loads((Path(__file__).parent / "scoren.json").read_text()) if (Path(__file__).parent / "scoren.json").exists() else {}
SCOREN = {(r["d"], r["f"], r["z"]): (g, r.get("soort")) for g in ("viraal", "inhoud") for r in _SC.get(g, [])}

BEZIT = {"PVV": "asielzoekers, grenzen, hamas, wolf, boodschappen, islam, nederlanders, asielstop",
         "GL-PvdA": "zekerheid, kraamzorg, extreem, uitzendkrachten, sociale, abonnement",
         "VVD": "motie, amendement, ondernemers, defensie, veiligheid",
         "D66": "studenten, europa, europese, kansen, onderwijs, schone",
         "CDA": "verenigingen, samenleving, maatschappelijke, elkaar, aanpak",
         "PRO": "bijles, dakloos, bezuiniging, miljard, gewone",
         "JA21": "agent, industrie, speelveld, lastenverlichting, netwerkkosten, instroom",
         "BBB": "boeren, boer, regio, voedsel, platteland, friesland, dorpen",
         "SP": "huishoudelijke, huurders, winsten, bezuinigingen, wapens, zorg",
         "FVD": "immigratie, jeugdbescherming, democratie, aivd, massale",
         "CU": "dekking, fosfaatrechten, ammoniak, gebiedsgerichte, generieke",
         "SGP": "draagmoederschap, prostitutie, joodse, kindjes, opvattingen",
         "DENK": "israël, genocide, discriminatie, palestijnen, gaza, moslims",
         "PvdD": "dieren, veehouderij, klimaat, natuur, fossiele, pfas, dierenwelzijn",
         "Volt": "europa, verenigde staten, desinformatie, rekenkracht, technologie, asml",
         "50PLUS": "ouderen, pensioen, pensioenfondsen, zorgfraude",
         "Groep Markuszower": "paspoort, grutto, asielstop, voedingscentrum, nederland"}


# ── het corpus ───────────────────────────────────────────────────────────────────────────────────
def titels() -> dict[str, str]:
    uit = {}
    for f in gehoord.ZOEKCACHE.glob("*.json"):
        try:
            t = gehoord.tekst(json.loads(f.read_text()))
        except Exception:
            continue
        for m in re.finditer(r"^- (.+?) \(#(\d+), (Tweede|Eerste) Kamer\)", t, re.M):
            uit[m[2]] = m[1]
    return uit


def zinnen_uit_corpus():
    """Elke zin uit elk transcript, met zijn treffer (zoals de zoekcache die zou geven)."""
    T = titels()
    for f in sorted((DATA / "transcript").glob("*.json")):
        debat = f.stem
        if debat not in T:
            continue
        for seg, v in json.loads(f.read_text())["fragmenten"].items():
            wie, partij = rol(v.get("spreker") or "")
            tekst = " ".join((v.get("tekst") or "").split())
            t = dict(debat=debat, fragment=seg, moment=v["t"], titel=T[debat], tekst=tekst, spreker=v.get("spreker"),
                     link=LINK.format(d=debat, s=seg), kamer="Tweede Kamer")
            for z in re.split(r"(?<=[.?!])\s+", tekst):
                z = z.strip()
                if z:
                    yield t, wie, partij, z


def kies(lijst: list[dict], n: int, per_spreker: int = 1) -> list[dict]:
    """Verspreid over sprekers (en fracties); korte zinnen iets vaker."""
    random.seed(11)
    per = defaultdict(list)
    for k in sorted(lijst, key=lambda k: k["n"] + random.random() * 8):
        per[k["partij"] or k["t"]["spreker"]].append(k)
    uit, sprekers, gezien = [], Counter(), set()
    while len(uit) < n and any(per.values()):
        for p in sorted(per, key=lambda p: len(per[p])):
            while per[p]:
                k = per[p].pop(0)
                if sprekers[k["t"]["spreker"]] < per_spreker and knip.norm(k["zin"]) not in gezien:
                    uit.append(k); sprekers[k["t"]["spreker"]] += 1; gezien.add(knip.norm(k["zin"])); break
            if len(uit) >= n:
                break
    return uit


def kandidaten() -> dict[str, list[dict]]:
    per = defaultdict(list)
    bezit = {(p, w.strip()) for p, ws in BEZIT.items() for w in ws.split(",")}
    school = {f: niv for niv, (_, fs) in enumerate(SCHOOL) for f in fs}
    for t, wie, partij, z in zinnen_uit_corpus():
        l, n = z.lower(), len(z.split())
        if ":" in z:
            continue
        basis = dict(t=t, zin=z, n=n, wie=wie, partij=partij)
        sc = SCOREN.get((t["debat"], t["fragment"], z))
        if sc:
            per[sc[0]].append(dict(basis, groep=sc[0], soort=sc[1]))
        for gid, rol_, test, lo, hi, _ in NEEN + ZOMER:
            if lo <= n <= hi and (rol_ == "*" or rol_ == wie) and test(l):
                per[gid].append(dict(basis, groep=gid))
        if wie == "lid" and 7 <= n <= 30:
            for aid, _, pat in AANZETTEN:
                m = re.match(pat, l)
                if m and len(l[m.end():].split()) >= 3:
                    per["aanzet:" + aid].append(dict(basis, groep="aanzet", aanzet=aid))
        if wie == "lid" and 5 <= n <= 18 and partij in BEZIT:
            for w in (w for (p, w) in bezit if p == partij):
                if re.search(rf"\b{re.escape(w)}\b", l):
                    per[f"bezit:{partij}:{w}"].append(dict(basis, groep="bezit", woord=w))
        # schoolformules: alleen de formule; de zin eromheen mag lang zijn, het fragment telt
        nl = " " + knip.norm(z) + " "
        for f, niv in school.items():
            if f" {knip.norm(f)} " in nl:
                per["school:" + f].append(dict(basis, groep="school", formule=f, niveau=niv))
    return per


# ── knippen: zoals zinnen._knip_zin, maar we onthouden waar elk woord valt (voor de afmaker) ────────────
def knip_met_woorden(k: dict, wat: str, voorkeur: str = "deepinfra", ruim: float = 7) -> dict | None:
    t = k["t"]
    sid = zinnen.sleutel(t["fragment"], wat)
    mp3, meta = knip.CLIPS / f"{sid}.mp3", knip.CLIPS / f"{sid}.json"
    if meta.exists():
        m = json.loads(meta.read_text())
        if m.get("ok") and "woorden" in m:
            return m
        if not m.get("ok"):
            return None
    pr = knip.precies(t, wat, wachten=True)
    if not pr:
        return None
    begin, sch, onz = pr
    zaal = debatdirect.zaal(begin, t.get("titel", ""))
    if not zaal:
        return None
    lengte, marge = len(wat.split()) / zinnen.PER_S, min(onz, ruim)
    a, b = sch - marge - 1, sch + lengte + marge + 1
    res = None
    with tempfile.TemporaryDirectory(prefix="spel_") as tmp:
        wav = Path(tmp) / "v.wav"
        if debatdirect.venster(zaal, begin + timedelta(seconds=a), begin + timedelta(seconds=b), wav) is None:
            return None
        try:
            w = knip.verstaan(wav.read_bytes(), voorkeur=voorkeur)["words"]
        except Exception as e:
            print(f"  ⚠ verstaan: {e}", flush=True)
            return None
        g = zinnen.lijn_uit(w, wat)
        if g and g[2] >= .78:
            i, j, r = g
            s, e = w[i]["start"], w[j]["end"]
            voor = w[i - 1]["end"] if i > 0 else 0
            na = w[j + 1]["start"] if j + 1 < len(w) else e + 1
            s0 = max(0, max(s - .22, min(s - .04, voor + .03)))
            e1 = min(e + .38, max(e + .1, na - .03))
            if 0.3 < e1 - s0 < 14:
                p = subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-ss", f"{s0:.3f}", "-to", f"{e1:.3f}", "-i", str(wav),
                                    "-af", "afade=t=in:d=0.03,areverse,afade=t=in:d=0.08,areverse",
                                    "-ar", "44100", "-ac", "1", "-c:a", "libmp3lame", "-q:a", "4", str(mp3)], capture_output=True)
                if p.returncode == 0:
                    res = dict(ok=True, id=sid, duur=round(e1 - s0, 2), gelijk=round(r, 2),
                               woorden=[[x["text"], round(x["start"] - s0, 2), round(x["end"] - s0, 2)] for x in w[i:j + 1]])
    if res:
        try:
            r, terug = zinnen.controle(mp3, wat)
        except Exception as e:
            print(f"  ⚠ controle: {e}", flush=True)
            r, terug = 1.0, None
        res.update(controle=round(r, 2), terug=terug)
        if r < .7:
            mp3.unlink(missing_ok=True)
            if voorkeur == "deepinfra":
                return knip_met_woorden(k, wat, "eleven", ruim)
            res = {"ok": False, "controle": round(r, 2), "terug": terug}
    res = res or {"ok": False}
    knip.CLIPS.mkdir(parents=True, exist_ok=True)
    meta.write_text(json.dumps({**res, "zin": wat, "spreker": t.get("spreker")}, ensure_ascii=False))
    return res if res.get("ok") else None


def vanaf(m: dict, aanzet_pat: str) -> float | None:
    """Waar begint de afmaker: na het laatste woord van de aanzet (in de woorden van de clip)."""
    toks = [knip.norm(x[0]) for x in m["woorden"]]
    zin = " ".join(toks)
    a = re.match(aanzet_pat.replace("^", "^"), zin + " ")
    if not a:
        return None
    n = len(zin[:a.end()].split())
    if n >= len(toks) - 1:
        return None
    return round(max(0, m["woorden"][n][1] - .05), 2)


def maanden(zin: str) -> tuple[int, str]:
    l = zin.lower()
    best = max(((m, lab) for p, m, lab in UITSTEL if re.search(p, l)), default=(1, "later"))
    return best


# ── oogsten ────────────────────────────────────────────────────────────────────────────────────────
def plan(per: dict[str, list[dict]]) -> list[tuple[str, dict, str]]:
    """(groep-sleutel, kandidaat, wat te knippen) in volgorde van belang."""
    taken = []
    for gid, _, _, _, _, n in NEEN + ZOMER:
        if gid == "uitstel":            # gelijk verdeeld over de soorten uitstel, het duurste eerst
            per_lab = defaultdict(list)
            for k in per[gid]:
                per_lab[maanden(k["zin"])[1]].append(k)
            for lab in sorted(per_lab, key=lambda l: -max(m for _, m, x in UITSTEL if x == l)):
                for k in kies(per_lab[lab], 4):
                    taken.append((gid, k, k["zin"]))
            continue
        for k in kies(per[gid], int(n * 1.5)):
            taken.append((gid, k, k["zin"]))
    for g in ("viraal", "inhoud"):
        for k in per[g]:
            taken.append((g, k, k["zin"]))
    for aid, *_ in AANZETTEN:
        for k in kies(per["aanzet:" + aid], 12):
            taken.append(("aanzet:" + aid, k, k["zin"]))
    for niv, (_, fs) in enumerate(SCHOOL):
        for f in fs:
            for k in kies([k for k in per["school:" + f] if len(k["t"]["tekst"]) > 30], 3):
                taken.append(("school:" + f, k, f))
    for p, ws in BEZIT.items():
        for i, w in enumerate(w.strip() for w in ws.split(",")):
            for k in kies(per[f"bezit:{p}:{w}"], 6 if i < 3 else 2, per_spreker=2):
                taken.append((f"bezit:{p}:{w}", k, k["zin"]))
    return taken


DOEL = {**{g: n for g, *_, n in NEEN + ZOMER}, "viraal": 60, "inhoud": 60}


def bezit_doel(g: str) -> int:
    """De eerste drie woorden van een fractie hoor je vaak (vier stemmen), de rest één keer."""
    _, p, w = g.split(":", 2)
    ws = [x.strip() for x in BEZIT.get(p, "").split(",")]
    return 4 if w in ws[:3] else 1


def woordtijd(woorden: list | None, woord: str) -> dict:
    """Begin en eind van het partijwoord in de clip (zodat je alleen 'boeren' kunt horen)."""
    doel = knip.norm(woord).split()
    toks = [knip.norm(x[0]) for x in woorden or []]
    for i in range(len(toks) - len(doel) + 1):
        if all(toks[i + j] == d or (len(d) > 4 and toks[i + j].startswith(d)) for j, d in enumerate(doel)):
            return dict(w0=round(max(0, woorden[i][1] - .06), 2), w1=round(woorden[i + len(doel) - 1][2] + .12, 2))
    return {}


def oogst(alleen: list[str] | None = None):
    from dotenv import load_dotenv
    from . import server as s
    load_dotenv(s.ROOT / ".env", override=True)
    per = kandidaten()
    taken = [x for x in plan(per) if not alleen or x[0].split(":")[0] in alleen]
    print(f"{len(taken)} te knippen", flush=True)
    oud = json.loads(UIT.read_text()) if UIT.exists() else {"items": {}}
    items, tel = dict(oud["items"]), Counter()
    for it in items.values():           # wat al geknipt was: waar het partijwoord valt, uit de woorden van de clip
        if it["groep"] == "bezit" and "w0" not in it:
            meta = knip.CLIPS / f"{it['id']}.json"
            if meta.exists():
                it.update(woordtijd(json.loads(meta.read_text()).get("woorden"), it["woord"]))
    for it in items.values():
        tel[it["groep_sleutel"]] += 1

    def een(x):
        g, k, wat = x
        doel = DOEL.get(g) or (bezit_doel(g) if g.startswith("bezit:") else 1 if g.startswith("school:") else 8)
        if tel[g] >= doel:
            return None
        try:
            m = knip_met_woorden(k, wat)
        except Exception as e:
            print(f"  ⚠ {g}: {e}", flush=True)
            return None
        if not m or tel[g] >= doel:
            return None
        t = k["t"]
        it = dict(id=m["id"], groep=g.split(":")[0], groep_sleutel=g, zin=k["zin"], tekst=wat, spreker=t["spreker"],
                  partij=k["partij"], wie=k["wie"], titel=t["titel"], moment=t["moment"], link=t["link"], duur=m["duur"])
        if g.startswith("aanzet:"):
            aid = g.split(":")[1]
            pat = next(p for a, _, p in AANZETTEN if a == aid)
            v = vanaf(m, pat)
            if v is None:
                return None
            it.update(aanzet=aid, vanaf=v)
        if g.startswith("school:"):
            it.update(formule=k["formule"], niveau=k["niveau"])
        if g.startswith("bezit:"):
            it.update(woord=k["woord"], **woordtijd(m.get("woorden"), k["woord"]))
        if g in ("viraal", "inhoud"):
            it["soort"] = k.get("soort")
        if g == "uitstel":
            it["maanden"], it["label"] = maanden(k["zin"])
        tel[g] += 1
        print(f"  ✓ {g:28s} {wat[:70]}", flush=True)
        return it

    t0 = time.time()
    with ThreadPoolExecutor(5) as ex:
        for i, it in enumerate(ex.map(een, taken)):
            if it:
                items[it["id"]] = it
            if i % 25 == 0:
                bewaar(items)
    bewaar(items)
    print(f"klaar in {time.time() - t0:.0f}s: {len(items)} clips · " + ", ".join(
        f"{g} {n}" for g, n in sorted(Counter(i["groep"] for i in items.values()).items())), flush=True)


def bewaar(items: dict):
    groepen = defaultdict(list)
    for it in items.values():
        groepen[it["groep_sleutel"]].append(it["id"])
    UIT.write_text(json.dumps(dict(versie=int(time.time()), groepen=groepen, items=items,
                                   aanzetten=[dict(id=a, tekst=t) for a, t, _ in AANZETTEN],
                                   school=[dict(naam=n, formules=fs) for n, fs in SCHOOL]), ensure_ascii=False))


def tel():
    per = kandidaten()
    for g, *_ in NEEN + ZOMER:
        print(f"\n{g}: {len(per[g])} ({len({k['t']['spreker'] for k in per[g]})} sprekers)")
        for k in random.sample(per[g], min(5, len(per[g]))):
            print("   ", k["zin"][:150])
    for aid, *_ in AANZETTEN:
        l = per["aanzet:" + aid]
        print(f"\naanzet {aid}: {len(l)} ({len({k['partij'] for k in l})} fracties)")
        for k in random.sample(l, min(3, len(l))):
            print("   ", k["zin"][:150])
    print("\nschool:")
    for niv, (naam, fs) in enumerate(SCHOOL):
        print(f"  {naam}: " + ", ".join(f"{f} {len(per['school:' + f])}" for f in fs))
    print("\nbezit:", sum(1 for p, ws in BEZIT.items() for w in ws.split(",") if per[f"bezit:{p}:{w.strip()}"]), "woorden met een zin")


if __name__ == "__main__":
    if sys.argv[1:2] == ["tel"]:
        tel()
    elif sys.argv[1:2] == ["oogst"]:
        oogst(sys.argv[2:] or None)

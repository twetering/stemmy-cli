"""Speltest-metingen van de Echokamer VR: opslaan en samenvatten voor het dashboard.

Wat de bril stuurt (kern.js `meet()`): anonieme gebeurtenissen per sessie (sessie, modus_start/-einde, bril, mic,
spraak, spel, einde, menu, fps, fout, weg). Geen cookies en geen bewaarde id: een sessie-id leeft alleen zolang de
pagina open is. De server voegt een bezoekerscode per dag toe (gezouten hash van ip + datum), zodat we unieke
bezoekers per dag kunnen tellen zonder iemand over dagen heen te volgen. Tekst van wat iemand zei komt alleen mee
als die bezoeker daar zelf het vinkje voor zette.

Bestanden: data/meet/JJJJ-MM-DD.jsonl, één regel per gebeurtenis.
"""
from __future__ import annotations

import hashlib
import json
import re
import statistics
import threading
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from . import knip

MAP = knip.DATA / "meet"
NL = ZoneInfo("Europe/Amsterdam")
_slot = threading.Lock()
SOORTEN = {"sessie", "modus_start", "modus_einde", "bril", "mic", "spraak", "spel", "einde", "menu", "fps", "fout", "weg", "toestemming", "stt", "oor"}
VELDEN = {"s", "t", "m", "vr", "modus", "sec", "meters", "hoe", "aan", "hz", "staat", "woorden", "live", "tekst", "wat", "missers",
          "stem", "spel", "knop", "fps", "traag", "waar", "xr", "mic", "spraak", "b", "h", "ref", "eigen",
          "score", "ms", "bron", "verwacht", "gehoord"}
MODI = {"gehoor": "Luisteren", "katheder": "Spreken", "ontwijk": "Ontwijken", "archief": "Herbeleven", "aanzet": "Aanzetten", "zomer": "Na de zomer (oud)", "klok": "Uitstellen", "scoren": "Scoren", "talkshow": "Aanschuiven"}


def _zout() -> bytes:
    f = knip.DATA / "roepen_zout"
    return f.read_bytes() if f.exists() else b"echokamer"


def opslaan(body: bytes, ip: str) -> int:
    j = json.loads(body)
    sid = str(j.get("sid", ""))
    if not re.fullmatch(r"[0-9a-z]{6,16}", sid):
        raise ValueError("sid")
    versie = j.get("versie") if j.get("versie") in ("lab", "publiek") else "?"
    apparaat = j.get("apparaat") if j.get("apparaat") in ("quest", "desktop", "mobiel") else "?"
    nu = datetime.now(NL)
    dag = nu.strftime("%Y-%m-%d")
    bez = hashlib.sha256(_zout() + dag.encode() + ip.encode()).hexdigest()[:10]
    regels = []
    for e in (j.get("ev") or [])[:200]:
        if not isinstance(e, dict) or e.get("s") not in SOORTEN:
            continue
        r = {k: (v[:600] if isinstance(v, str) else v) for k, v in e.items()
             if k in VELDEN and isinstance(v, (str, int, float, bool, type(None)))}
        regels.append(json.dumps({"ts": nu.isoformat(timespec="seconds"), "sid": sid, "versie": versie,
                                  "apparaat": apparaat, "bez": bez, **r}, ensure_ascii=False))
    if regels:
        MAP.mkdir(parents=True, exist_ok=True)
        with _slot, (MAP / f"{dag}.jsonl").open("a") as f:
            f.write("\n".join(regels) + "\n")
    return len(regels)


def _lees(dagen: int):
    if not MAP.exists():
        return
    grens = (datetime.now(NL) - timedelta(days=dagen)).strftime("%Y-%m-%d") if dagen else ""
    for f in sorted(MAP.glob("*.jsonl")):
        if f.stem < grens:
            continue
        for regel in f.read_text().splitlines():
            try:
                yield json.loads(regel)
            except ValueError:
                pass


def _med(x):
    return round(statistics.median(x), 1) if x else None


def _pct(a, b):
    return round(100 * a / b) if b else None


STOP = set("""de het een en van ik je jij u we wij ze zij hij is zijn was wat dat die dit in op aan met voor niet
ook maar dan als er om of te tot bij naar nog wel nu al zo hoe heb hebt heeft kan kun kunt moet wil mijn me mij uw
eh uh ehm nou ja nee oké ok gaat gaan doen even toch hier daar want omdat door uit over meer""".split())


def samenvatting(dagen: int = 30, versie: str = "alle") -> dict:
    s = defaultdict(lambda: {"ev": []})
    for e in _lees(dagen):
        if versie != "alle" and e.get("versie") != versie:
            continue
        s[e["sid"]]["ev"].append(e)
    sessies = []
    per_modus = defaultdict(lambda: {"starts": 0, "sessies": set(), "sec": [], "kort": 0, "einde": 0, "meters": [], "fps": [], "traag": 0, "frames": 0})
    menu, fouten, overgang, laatst, hoe = Counter(), Counter(), Counter(), Counter(), Counter()
    woorden, uitspraken, spel = Counter(), [], Counter()
    oor_per = defaultdict(lambda: {"n": 0, "herkend": 0, "score": []})       # verstaan: per ervaring herkend of niet
    oor_lat, oor_mis, oor_live = defaultdict(list), [], Counter()
    per_dag = defaultdict(lambda: {"sessies": 0, "bril": 0, "bezoekers": set()})
    for sid, d in s.items():
        ev = sorted(d["ev"], key=lambda e: e.get("t", 0))
        if not ev:
            continue
        eerste = ev[0]
        dag = eerste["ts"][:10]
        info = next((e for e in ev if e["s"] == "sessie"), {})
        duur = max(e.get("t", 0) for e in ev) / 1000
        bril = any(e["s"] == "bril" and e.get("aan") for e in ev)
        mic = any(e["s"] == "mic" and e.get("staat") == "aan" for e in ev) or info.get("mic") == "granted"
        gestart = [e for e in ev if e["s"] == "modus_start"]
        eindes = [e for e in ev if e["s"] == "modus_einde"]
        spraak = [e for e in ev if e["s"] == "spraak"]
        lang = any((e.get("sec") or 0) >= 60 for e in eindes)
        afgerond = any(e["s"] == "einde" for e in ev)
        per_dag[dag]["sessies"] += 1
        per_dag[dag]["bril"] += bril
        per_dag[dag]["bezoekers"].add(eerste.get("bez"))
        sessies.append({"sid": sid, "dag": dag, "ts": eerste["ts"], "duur": round(duur), "apparaat": eerste.get("apparaat"),
                        "versie": eerste.get("versie"), "bril": bril, "mic": mic, "xr": info.get("xr"),
                        "toestemming": any(e.get("spraak") for e in ev if e["s"] in ("sessie", "toestemming")),
                        "modi": [MODI.get(e.get("modus"), e.get("modus")) for e in gestart], "lang": lang, "afgerond": afgerond,
                        "uitspraken": len(spraak), "fout": any(e["s"] == "fout" for e in ev)})
        vorige = None
        for e in gestart:
            m = e.get("modus")
            per_modus[m]["starts"] += 1
            per_modus[m]["sessies"].add(sid)
            if vorige and vorige != m:
                overgang[(MODI.get(vorige, vorige), MODI.get(m, m))] += 1
            vorige = m
        for e in eindes:
            m, sec = e.get("modus"), e.get("sec") or 0
            per_modus[m]["sec"].append(sec)
            per_modus[m]["kort"] += sec < 30
            if e.get("meters") is not None:
                per_modus[m]["meters"].append(e["meters"])
            hoe[e.get("hoe") or "?"] += 1
        if gestart:
            laatst[MODI.get(gestart[-1].get("modus"), "?")] += 1
        for e in ev:
            if e["s"] == "einde" and e.get("modus"):
                per_modus[e["modus"]]["einde"] += 1
            elif e["s"] == "fps" and e.get("m") and e.get("vr"):
                pm = per_modus[e["m"]]
                pm["fps"].append(e.get("fps") or 0)
                pm["traag"] += e.get("traag") or 0
                pm["frames"] += (e.get("fps") or 0) * 10
            elif e["s"] == "menu":
                menu[e.get("knop") or "?"] += 1
            elif e["s"] == "fout":
                fouten[(e.get("tekst") or "?")[:140] + (f"  ({e['waar']})" if e.get("waar") else "")] += 1
            elif e["s"] == "oor":
                w = e.get("wat")
                if w == "latentie" and e.get("ms") is not None:
                    oor_lat[e.get("bron") or "?"].append(e["ms"])
                elif w in ("herkend", "mis"):
                    o = oor_per[e.get("waar") or "?"]; o["n"] += 1; o["herkend"] += w == "herkend"
                    if isinstance(e.get("score"), (int, float)):
                        o["score"].append(e["score"])
                    if w == "mis":
                        oor_mis.append({"ts": e["ts"], "waar": e.get("waar"), "verwacht": e.get("verwacht"), "gehoord": e.get("gehoord"),
                                        "score": e.get("score"), "bron": e.get("bron")})
            elif e["s"] == "stt" and e.get("live") is not None:
                oor_live["live" if e["live"] else "terugval"] += 1
            elif e["s"] == "spel":

                spel[(MODI.get(e.get("m"), e.get("m") or "?"), e.get("wat") or "?")] += 1
            elif e["s"] == "spraak" and e.get("tekst"):
                uitspraken.append({"ts": e["ts"], "modus": MODI.get(e.get("m"), e.get("m") or "lobby"), "sec": e.get("sec"),
                                   "tekst": e["tekst"], "versie": eerste.get("versie")})
                woorden.update(w for w in re.findall(r"[a-zà-ÿ']{3,}", e["tekst"].lower()) if w not in STOP)

    n = len(sessies)
    met_mic = [x for x in sessies if x["mic"]]
    kozen = [x for x in sessies if x["modi"]]
    modi = []
    for m, p in per_modus.items():
        if m not in MODI:
            continue
        modi.append({"modus": MODI[m], "starts": p["starts"], "sessies": len(p["sessies"]), "mediaan_sec": _med(p["sec"]),
                     "kort_pct": _pct(p["kort"], len(p["sec"])), "einde_pct": _pct(p["einde"], p["starts"]) if m not in ("katheder", "archief") else None,
                     "meters": _med(p["meters"]), "fps_quest": _med(p["fps"]), "fps_laag": min(p["fps"]) if p["fps"] else None,
                     "traag_pct": round(100 * p["traag"] / p["frames"], 1) if p["frames"] else None})
    modi.sort(key=lambda x: -x["starts"])
    roepen = []
    f = knip.DATA / "roepen.jsonl"
    if f.exists():
        for regel in f.read_text().splitlines()[-300:]:
            try:
                r = json.loads(regel)
            except ValueError:
                continue
            if r.get("ui") == "vr" and r.get("ruw"):
                roepen.append({"ts": r["t"], "tekst": r["ruw"], "woord": r.get("woord"), "modus": r.get("modus"), "stemmen": r.get("stemmen")})
    return {
        "dagen": dagen, "versie": versie, "gemaakt": datetime.now(NL).isoformat(timespec="seconds"),
        "kpi": {"sessies": n, "bezoekers": sum(len(d["bezoekers"]) for d in per_dag.values()),
                "bril_pct": _pct(sum(x["bril"] for x in sessies), n), "duur_mediaan": _med([x["duur"] for x in sessies]),
                "duur_bril_mediaan": _med([x["duur"] for x in sessies if x["bril"]]),
                "mic_pct": _pct(len(met_mic), n), "toestemming_pct": _pct(sum(x["toestemming"] for x in met_mic), len(met_mic)),
                "uitspraken_per_mic": round(sum(x["uitspraken"] for x in met_mic) / len(met_mic), 1) if met_mic else None,
                "ervaringen_per_sessie": round(sum(len(x["modi"]) for x in kozen) / len(kozen), 1) if kozen else None,
                "fout_pct": _pct(sum(x["fout"] for x in sessies), n)},
        "trechter": [{"stap": "pagina geopend", "n": n}, {"stap": "ervaring gekozen", "n": len(kozen)},
                     {"stap": "≥ 1 min in een ervaring", "n": sum(x["lang"] for x in sessies)},
                     {"stap": "spel uitgespeeld", "n": sum(x["afgerond"] for x in sessies)},
                     {"stap": "tweede ervaring", "n": sum(len(set(x["modi"])) >= 2 for x in sessies)}],
        "per_dag": [{"dag": d, "sessies": v["sessies"], "bril": v["bril"], "bezoekers": len(v["bezoekers"])} for d, v in sorted(per_dag.items())],
        "modi": modi,
        "apparaten": Counter(x["apparaat"] for x in sessies).most_common(),
        "laatste_ervaring": laatst.most_common(), "hoe_verlaten": hoe.most_common(),
        "overgangen": [{"van": a, "naar": b, "n": k} for (a, b), k in overgang.most_common(12)],
        "menu": menu.most_common(15), "spel": [{"ervaring": a, "wat": b, "n": k} for (a, b), k in spel.most_common(20)],
        "fouten": fouten.most_common(12), "woorden": woorden.most_common(40),
        "uitspraken": sorted(uitspraken, key=lambda x: x["ts"], reverse=True)[:150],
        "roepen": list(reversed(roepen))[:150],
        "verstaan": {
            "per": sorted(({"waar": w, "n": o["n"], "herkend_pct": _pct(o["herkend"], o["n"]), "score_mediaan": _med(o["score"])}
                           for w, o in oor_per.items()), key=lambda x: -x["n"]),
            "latentie": [{"bron": b, "n": len(v), "mediaan": _med(v), "p90": sorted(v)[int(len(v) * .9)]} for b, v in oor_lat.items() if v],
            "live": oor_live.get("live", 0), "terugval": oor_live.get("terugval", 0),
            "mis": sorted(oor_mis, key=lambda x: x["ts"], reverse=True)[:80]},

        "sessies": sorted(sessies, key=lambda x: x["ts"], reverse=True)[:60],
    }

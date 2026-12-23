"""
Het koor: Kamerleden over de Kamer zelf, en zinnen uit dezelfde mal. Met de hand gekozen (koor.json), hier geknipt.

    KAMER_STT=lokaal KAMER_SR=48000 PYTHONPATH=. venv/bin/python -m echo.kamer.koor [groepen]      # eigen oor (oor_server.py), vol geluid
    PYTHONPATH=. venv/bin/python -m echo.kamer.koor            # knipt wat er nog niet is → data/koor/koor.json + mp3's

Draait op de Mac, niet op de server: de clips gaan mee met een gewone uitrol (deploy/bijwerken.sh).
Nodig: de transcripten van de gekozen debatten in data/transcript/ (kopie van de server; hier wordt niets opgevraagd).
Elke clip wordt na het knippen nog eens verstaan en met de tekst vergeleken; onder .7 valt hij af, onder .85 zelf naluisteren.
"""
import json
import re
import shutil
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from . import debatdirect, knip, krenten, spel

LIJST = Path(__file__).parent / "koor.json"
UIT = knip.DATA / "koor"
GROEPEN = ("koor", "social", "tekst", "luxe", "mal", "cliche")


def een(x, titels):
    groep, r = x
    p = knip.DATA / "transcript" / f"{r['d']}.json"
    f = json.loads(p.read_text())["fragmenten"][r["f"]]
    wie, partij = spel.rol(f.get("spreker") or "")
    t = dict(debat=r["d"], fragment=r["f"], moment=f["t"], titel=titels[r["d"]], tekst=" ".join((f.get("tekst") or "").split()),
             spreker=f.get("spreker"), link=spel.LINK.format(d=r["d"], s=r["f"]), kamer="Tweede Kamer")
    wat = r.get("knip") or r["z"]
    try:
        k = dict(t=t, zin=r["z"], wie=wie, partij=partij)
        m = spel.knip_met_woorden(k, wat)
        if not m:               # in een lange toespraak kan de schatting een halve minuut ernaast zitten: nog eens, met een ruim venster
            (knip.CLIPS / f"{spel.zinnen.sleutel(t['fragment'], wat)}.json").unlink(missing_ok=True)
            m = spel.knip_met_woorden(k, wat, ruim=45)
    except Exception as e:
        return groep, r, None, str(e)
    if not m:
        return groep, r, None, "niet gelukt"
    if debatdirect.SR >= 44100:              # vol geluid (KAMER_SR=48000): meteen even luid maken, zoals de krenten
        krenten.schrijf(krenten.even(krenten.lees(knip.CLIPS / f"{m['id']}.mp3")), UIT / f"{m['id']}.mp3")
    else:
        shutil.copyfile(knip.CLIPS / f"{m['id']}.mp3", UIT / f"{m['id']}.mp3")
    return groep, r, dict(id=m["id"], groep=groep, groep_sleutel=groep, soort=r.get("soort"), zin=wat, tekst=wat, spreker=t["spreker"], partij=partij,
                          wie=wie, titel=t["titel"], moment=t["moment"], link=t["link"], duur=m["duur"], woorden=m.get("woorden"),
                          controle=m.get("controle"), terug=m.get("terug")), None


def maak():
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parent.parent.parent / ".env", override=True)
    UIT.mkdir(parents=True, exist_ok=True)
    d = json.loads(LIJST.read_text())
    alleen = sys.argv[1:] or GROEPEN
    taken = [(g, r) for g in alleen for r in d[g]]
    oud = json.loads((UIT / "koor.json").read_text()) if (UIT / "koor.json").exists() else {"items": {}}
    items = {i: v for i, v in oud["items"].items() if v["groep"] not in alleen}
    with ThreadPoolExecutor(6) as ex:
        for g, r, it, waarom in ex.map(lambda x: een(x, d["titels"]), taken):
            if it:
                items[it["id"]] = it
                print(f"  {'✓' if (it['controle'] or 0) >= .85 else '?'} {g:7s} {it['controle']} {it['duur']:4.1f}s {re.sub(' .Minister.*', '', it['spreker'])[:26]:26s} {it['zin'][:60]}"
                      + ("" if (it["controle"] or 0) >= .85 else f"\n      hoort: {it['terug']}"), flush=True)
            else:
                print(f"  ✗ {g:7s} {(r.get('knip') or r['z'])[:70]} — {waarom}", flush=True)
    groepen = {g: [i for i, v in items.items() if v["groep"] == g] for g in GROEPEN}
    (UIT / "koor.json").write_text(json.dumps(dict(groepen=groepen, items=items), ensure_ascii=False, indent=1))
    print(f"{len(items)} clips: " + ", ".join(f"{g} {len(v)}" for g, v in groepen.items()))


if __name__ == "__main__":
    maak()

#!/usr/bin/env python3
"""Stemmenbank — ElevenLabs voice clones lokaal bewaren, parkeren en terugzetten.

Het Starter-abo staat 10 clones toe; deze tool maakt het mogelijk om met een
grotere collectie te werken door stemmen te "parkeren" (backup + verwijderen)
en later te "activeren" (opnieuw klonen uit de bewaarde samples).

    python scripts/stemmenbank.py backup                 # alles downloaden (idempotent)
    python scripts/stemmenbank.py status                 # account vs. bank
    python scripts/stemmenbank.py parkeer --alles --ja   # verwijder geback-upte clones van account
    python scripts/stemmenbank.py activeer TourKoomen    # opnieuw klonen uit backup

Per stem: data/stemmenbank/<voice_id>/{voice.json, samples/*, preview.mp3}.
Let op: opnieuw klonen geeft een NIEUW voice_id. `activeer` werkt daarom
voices.elevenlabs_id in de DB bij en houdt de mapping bij in index.json.
"""

import argparse
import json
import os
import sqlite3
import sys
import time
from pathlib import Path

import requests
from dotenv import load_dotenv
from rich.console import Console
from rich.table import Table

ROOT = Path(__file__).resolve().parents[1]
BANK = ROOT / "data" / "stemmenbank"
INDEX = BANK / "index.json"
DB = ROOT / "data" / "stemmy-replica.db"
API = "https://api.elevenlabs.io"

console = Console()
load_dotenv(ROOT / ".env", override=True)
H = {"xi-api-key": os.environ.get("ELEVENLABS_API_KEY", "")}


def _get(path, **kw):
    for poging in range(4):
        r = requests.get(API + path, headers=H, timeout=60, **kw)
        if r.status_code == 429 or r.status_code >= 500:
            time.sleep(2 ** poging)
            continue
        r.raise_for_status()
        return r
    r.raise_for_status()


def account_stemmen() -> list[dict]:
    stemmen, token = [], None
    while True:
        params = {"page_size": 100}
        if token:
            params["next_page_token"] = token
        data = _get("/v2/voices", params=params).json()
        stemmen += data["voices"]
        if not data.get("has_more"):
            return stemmen
        token = data["next_page_token"]


def laad_index() -> dict:
    return json.loads(INDEX.read_text()) if INDEX.exists() else {}


def bewaar_index(index: dict):
    INDEX.write_text(json.dumps(index, indent=1, ensure_ascii=False))


def db_verwijzingen(voice_id: str) -> list[str]:
    with sqlite3.connect(DB) as con:
        rows = con.execute(
            "SELECT name FROM voices WHERE COALESCE(elevenlabs_id, voice_id) = ?", (voice_id,)
        ).fetchall()
    return [r[0] for r in rows]


def backup_stem(v: dict) -> dict:
    """Download metadata + alle samples van één stem. Slaat bestaande bestanden over."""
    vid = v["voice_id"]
    map_ = BANK / vid
    (map_ / "samples").mkdir(parents=True, exist_ok=True)

    detail = _get(f"/v1/voices/{vid}", params={"with_settings": "true"}).json()
    (map_ / "voice.json").write_text(json.dumps(detail, indent=1, ensure_ascii=False))

    bestanden = []
    for s in detail.get("samples") or []:
        ext = Path(s.get("file_name") or "x.mp3").suffix or ".mp3"
        doel = map_ / "samples" / f"{s['sample_id']}{ext}"
        if not doel.exists() or doel.stat().st_size != s.get("size_bytes"):
            doel.write_bytes(_get(f"/v1/voices/{vid}/samples/{s['sample_id']}/audio").content)
        bestanden.append(doel.name)

    if detail.get("preview_url") and not (map_ / "preview.mp3").exists():
        try:
            (map_ / "preview.mp3").write_bytes(requests.get(detail["preview_url"], timeout=60).content)
        except requests.RequestException:
            pass

    return {
        "naam": detail["name"],
        "categorie": detail.get("category"),
        "samples": bestanden,
        "db_namen": db_verwijzingen(vid),
        "op_account": True,
        "actief_id": vid,
        "geback_upt": time.strftime("%Y-%m-%d %H:%M"),
    }


def cmd_backup(args):
    BANK.mkdir(parents=True, exist_ok=True)
    index = laad_index()
    stemmen = [v for v in account_stemmen() if v.get("category") in ("cloned", "generated", "professional")]
    console.print(f"[bold]{len(stemmen)}[/] eigen stemmen op account, backup naar {BANK.relative_to(ROOT)}")
    fouten = []
    for i, v in enumerate(stemmen, 1):
        try:
            # Mapping op origineel id; actief_id kan na activeer anders zijn
            sleutel = next((k for k, e in index.items() if e.get("actief_id") == v["voice_id"]), v["voice_id"])
            entry = backup_stem(v)
            entry["origineel_id"] = sleutel
            index[sleutel] = {**index.get(sleutel, {}), **entry}
            console.print(f"  {i:>3}/{len(stemmen)} [green]✓[/] {v['name']} ({len(entry['samples'])} samples)")
        except Exception as e:  # noqa: BLE001 — doorgaan, achteraf rapporteren
            fouten.append((v["name"], str(e)))
            console.print(f"  {i:>3}/{len(stemmen)} [red]✗[/] {v['name']}: {e}")
        bewaar_index(index)
    console.print(f"\n[bold green]Klaar.[/] {len(stemmen) - len(fouten)} ok, {len(fouten)} fout.")


def cmd_status(args):
    index = laad_index()
    op_account = {v["voice_id"]: v for v in account_stemmen()}
    t = Table(title="Stemmenbank")
    for kol in ("naam", "samples", "op account", "DB-namen"):
        t.add_column(kol)
    for e in sorted(index.values(), key=lambda e: e["naam"].lower()):
        aanwezig = e.get("actief_id") in op_account
        t.add_row(e["naam"], str(len(e["samples"])), "✓" if aanwezig else "—", ", ".join(e["db_namen"])[:50])
    console.print(t)
    eigen = [v for v in op_account.values() if v.get("category") != "premade"]
    console.print(f"Op account: {len(eigen)} eigen stemmen · in bank: {len(index)}")


def cmd_parkeer(args):
    index = laad_index()
    op_account = {v["voice_id"]: v for v in account_stemmen()}
    houden = set(args.behalve or [])
    kandidaten = [
        (k, e) for k, e in index.items()
        if e.get("actief_id") in op_account and e["naam"] not in houden
        and (args.alles or e["naam"] in (args.namen or []))
    ]
    # Alleen verwijderen wat aantoonbaar compleet op schijf staat
    veilig = []
    for k, e in kandidaten:
        map_ = BANK / e["actief_id"]
        ok = (map_ / "voice.json").exists() and all((map_ / "samples" / s).stat().st_size > 0 for s in e["samples"])
        if e["samples"] and ok:
            veilig.append((k, e))
        else:
            console.print(f"  [yellow]overgeslagen[/] {e['naam']}: backup onvolledig of zonder samples")
    console.print(f"[bold]{len(veilig)}[/] stemmen worden van het account verwijderd.")
    if not args.ja:
        console.print("Droogloop. Voeg [bold]--ja[/] toe om echt te verwijderen.")
        return
    for k, e in veilig:
        r = requests.delete(f"{API}/v1/voices/{e['actief_id']}", headers=H, timeout=60)
        if r.ok:
            e["op_account"] = False
            console.print(f"  [green]geparkeerd[/] {e['naam']}")
        else:
            console.print(f"  [red]✗[/] {e['naam']}: {r.status_code} {r.text[:120]}")
        bewaar_index(index)


def cmd_activeer(args):
    index = laad_index()
    for naam in args.namen:
        hits = [(k, e) for k, e in index.items() if e["naam"] == naam]
        if not hits:
            console.print(f"[red]Onbekend in bank:[/] {naam}")
            continue
        k, e = hits[0]
        map_ = BANK / e["actief_id"]
        meta = json.loads((map_ / "voice.json").read_text())
        files = [("files", (s, open(map_ / "samples" / s, "rb"))) for s in e["samples"]]
        r = requests.post(
            f"{API}/v1/voices/add", headers=H, timeout=300, files=files,
            data={"name": naam, "description": meta.get("description") or "",
                  "labels": json.dumps(meta.get("labels") or {})},
        )
        if not r.ok:
            console.print(f"[red]✗[/] {naam}: {r.status_code} {r.text[:200]}")
            continue
        nieuw = r.json()["voice_id"]
        oud = e["actief_id"]
        # Backupmap meeverhuizen zodat actief_id altijd naar de juiste map wijst
        (BANK / oud).rename(BANK / nieuw)
        e.update(actief_id=nieuw, op_account=True)
        with sqlite3.connect(DB) as con:
            n = con.execute("UPDATE voices SET elevenlabs_id = ? WHERE elevenlabs_id = ?", (nieuw, oud)).rowcount
        bewaar_index(index)
        console.print(f"[green]✓[/] {naam} actief als {nieuw} ({n} DB-rij(en) bijgewerkt)")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("backup").set_defaults(fn=cmd_backup)
    sub.add_parser("status").set_defaults(fn=cmd_status)
    pk = sub.add_parser("parkeer")
    pk.add_argument("namen", nargs="*")
    pk.add_argument("--alles", action="store_true")
    pk.add_argument("--behalve", nargs="*")
    pk.add_argument("--ja", action="store_true", help="echt verwijderen (anders droogloop)")
    pk.set_defaults(fn=cmd_parkeer)
    ac = sub.add_parser("activeer")
    ac.add_argument("namen", nargs="+")
    ac.set_defaults(fn=cmd_activeer)
    args = p.parse_args()
    if not H["xi-api-key"]:
        sys.exit("ELEVENLABS_API_KEY ontbreekt")
    args.fn(args)


if __name__ == "__main__":
    main()

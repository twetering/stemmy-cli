#!/usr/bin/env python3
"""
Controle: komen nieuw getranscribeerde items (bv. DeepInfra/Nemotron) overeen met de bestaande
AssemblyAI-transcripties van hetzelfde format? Kijkt naar items-kolommen, transcript_data-structuur,
tijden en dekking, en de fragments-rijen die eruit zijn gemaakt.

    python scripts/audit_transcripts.py --format dcacd05c-ff24-4403-84b1-c89857052dcb
"""
from __future__ import annotations

import argparse
import json
import sqlite3
import statistics as st
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "src"))


def profile(td: dict, dur_s: float) -> dict:
    W, U = td.get("words") or [], td.get("utterances") or []
    D = [(u["end"] - u["start"]) / 1000 for u in U] or [0]
    h = max(dur_s, 1) / 3600
    return dict(
        words_per_h=len(W) / h,
        utts_per_h=len(U) / h,
        utt_mean_s=st.mean(D),
        utt_max_s=max(D),
        speakers=len({u.get("speaker") for u in U}),
        last_word_vs_dur=(W[-1]["end"] / 1000 - dur_s) if W else None,
        max_gap_s=max(((W[i + 1]["start"] - W[i]["end"]) / 1000 for i in range(len(W) - 1)), default=0),
    )


def problems(td: dict, row: sqlite3.Row, frags: list) -> list[str]:
    p = []
    W, U = td.get("words") or [], td.get("utterances") or []
    dur = float(row["duration_seconds"] or row["duration"] or 0)
    if not W or not U:
        p.append("geen words/utterances")
        return p
    if any(not isinstance(w.get(k), int) for w in W for k in ("start", "end")):
        p.append("woordtijden niet allemaal int (ms)")
    if any(W[i + 1]["start"] < W[i]["start"] for i in range(len(W) - 1)):
        p.append("woorden niet op tijd gesorteerd")
    if any(w["end"] < w["start"] for w in W):
        p.append("woord met end < start")
    if W[-1]["end"] / 1000 > dur + 2:
        p.append(f"laatste woord ({W[-1]['end'] / 1000:.0f}s) na einde audio ({dur:.0f}s)")
    if sum(len(u["words"]) for u in U) != len(W):
        p.append("utterance-woorden ≠ words")
    if td.get("text") != " ".join(u["text"] for u in U):
        p.append("text ≠ join(utterances)")
    if len(frags) != len(U):
        p.append(f"fragments ({len(frags)}) ≠ utterances ({len(U)})")
    for i, (f, u) in enumerate(zip(frags, U)):
        if int(f["order_index"]) != i:
            p.append("order_index niet doorlopend")
            break
        if abs(float(f["start_time_seconds"]) - u["start"] / 1000) > 0.001 or abs(float(f["end_time_seconds"]) - u["end"] / 1000) > 0.001:
            p.append(f"fragment {i}: seconden ≠ utterance-ms/1000")
            break
        if f["item_audio_url"] != row["audio_url"]:
            p.append("fragment item_audio_url ≠ items.audio_url")
            break
        if f["text"] != u["text"] or len(json.loads(f["words"])) != len(u["words"]):
            p.append(f"fragment {i}: tekst/woorden ≠ utterance")
            break
    if not row["duration_seconds"] or not row["duration"]:
        p.append("items.duration(_seconds) leeg")
    from stemmy_cli.storage.deepinfra import letter_soup
    soup = letter_soup([dict(word=w["text"], start=w["start"] / 1000) for w in W])
    if soup:
        p.append(f"lettersoep (model schreef per letter) rond {', '.join(f'{t / 60:.0f} min' for t in soup[:5])}")
    return p


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", default=str(ROOT / "data" / "stemmy-replica.db"))
    ap.add_argument("--format", required=True)
    ap.add_argument("--transcriber", default="deepinfra", help="transcriber.provider van de nieuwe items")
    a = ap.parse_args()
    db = sqlite3.connect(a.db)
    db.row_factory = sqlite3.Row

    rows = db.execute("SELECT * FROM items WHERE format_id=? AND transcript_status='completed' "
                      "AND length(transcript_data) > 100 ORDER BY published_at", (a.format,)).fetchall()
    groups: dict[str, list] = {"referentie": [], "nieuw": []}
    keysets: dict[str, Counter] = {"referentie": Counter(), "nieuw": Counter()}
    issues = {}
    for r in rows:
        td = json.loads(r["transcript_data"])
        g = "nieuw" if (td.get("transcriber") or {}).get("provider") == a.transcriber else "referentie"
        dur = float(r["duration_seconds"] or r["duration"] or td.get("audio_duration") or 0)
        groups[g].append(profile(td, dur))
        keysets[g][(tuple(sorted(set(td) - {"transcriber"})),
                    tuple(sorted(td["words"][0])) if td.get("words") else (),
                    tuple(sorted(td["utterances"][0])) if td.get("utterances") else ())] += 1
        if g == "nieuw":
            frags = db.execute("SELECT * FROM fragments WHERE item_id=? ORDER BY CAST(order_index AS INT)", (r["id"],)).fetchall()
            p = problems(td, r, frags)
            if p:
                issues[r["title"]] = p

    print(f"referentie: {len(groups['referentie'])} items, nieuw: {len(groups['nieuw'])} items\n")
    print(f"{'kenmerk':18s} {'referentie (mediaan, min–max)':>34s} {'nieuw (mediaan, min–max)':>34s}")
    for k in groups["nieuw"][0] if groups["nieuw"] else []:
        cells = []
        for g in ("referentie", "nieuw"):
            v = [x[k] for x in groups[g] if x[k] is not None]
            cells.append(f"{st.median(v):9.1f} ({min(v):7.1f} – {max(v):7.1f})" if v else "-")
        print(f"{k:18s} {cells[0]:>34s} {cells[1]:>34s}")

    print("\nstructuur (top-keys / word-keys / utterance-keys):")
    ref = {k for k, _ in keysets["referentie"].most_common(1)}
    for k, n in keysets["nieuw"].items():
        print(f"  nieuw {n}x {'== referentie' if k in ref else '≠ referentie: ' + str(k)}")

    print(f"\nproblemen in nieuwe items: {len(issues)}")
    for t, p in issues.items():
        print(f"  {t[:60]}: {'; '.join(p)}")

    # kolomprofiel: welke kolommen zijn gevuld bij nieuw vs bestaand
    # (items: AssemblyAI-items van dit format; fragments: alle bestaande CLI-utterance-fragments)
    new_ids = [r["id"] for r in rows if (json.loads(r["transcript_data"]).get("transcriber") or {}).get("provider") == a.transcriber]
    ref_ids = [r["id"] for r in rows if r["id"] not in set(new_ids)]
    db.execute("CREATE TEMP TABLE nieuw(id TEXT PRIMARY KEY)")
    db.executemany("INSERT INTO nieuw VALUES (?)", [(i,) for i in new_ids])
    db.execute("CREATE TEMP TABLE ref(id TEXT PRIMARY KEY)")
    db.executemany("INSERT INTO ref VALUES (?)", [(i,) for i in ref_ids])
    for table, where_new, where_ref in [
        ("items", "id IN nieuw", "id IN ref"),
        ("fragments", "item_id IN nieuw",
         "source_type='utterances' AND import_source IS NULL AND item_id NOT IN nieuw"),
    ]:
        cols = [c[1] for c in db.execute(f"PRAGMA table_info({table})")]
        counts = lambda where: db.execute(f"SELECT COUNT(*), {', '.join(f'COUNT({c})' for c in cols)} FROM {table} WHERE {where}").fetchone()
        cn, cr = counts(where_new), counts(where_ref)
        diff = [f"{c} (gevuld nieuw {cn[i + 1] / max(cn[0], 1):.0%} vs bestaand {cr[i + 1] / max(cr[0], 1):.0%})"
                for i, c in enumerate(cols) if abs(cn[i + 1] / max(cn[0], 1) - cr[i + 1] / max(cr[0], 1)) > 0.2]
        print(f"\n{table}: kolommen die anders gevuld zijn ({cn[0]} nieuw vs {cr[0]} bestaand):")
        print("  " + ("\n  ".join(diff) if diff else "geen"))


if __name__ == "__main__":
    main()

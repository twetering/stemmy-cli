"""Evaluatie STT-benchmark: WER tegen consensus (mediaan over andere systemen) en tegen Scribe v2."""
import json, re, unicodedata, statistics
from pathlib import Path
import jiwer

OUT = Path(__file__).resolve().parents[2] / "output" / "stt_bench"
FILLERS = {"uh", "eh", "ehm", "uhm", "um", "hmm", "hm", "mm", "mmm", "ah", "oh"}


def norm(t: str) -> str:
    t = unicodedata.normalize("NFKC", t.lower())
    t = re.sub(r"[^\w\s']", " ", t)
    return " ".join(w for w in t.split() if w not in FILLERS)


R = {}
for p in sorted((OUT / "results").glob("*.json")):
    d = json.load(open(p))
    name = p.stem.replace("__", ":")
    if all("error" not in v for v in d.values()):
        R[name] = {k: norm(v["text"]) for k, v in d.items()}
clips = list(next(iter(R.values())))
systems = list(R)
wer = lambda a, b: jiwer.wer(a, b)
rows = []
for s in systems:
    vs_cons = [statistics.median(wer(R[o][c], R[s][c]) for o in systems if o != s) for c in clips]
    vs_scribe = [wer(R["scribe_v2"][c], R[s][c]) for c in clips] if s != "scribe_v2" else [0] * len(clips)
    rows.append((s, statistics.mean(vs_cons), statistics.mean(vs_scribe), dict(zip(clips, vs_cons))))
rows.sort(key=lambda r: r[1])
print(f"{'systeem':32s} {'WER~consensus':>14s} {'WER~scribe_v2':>14s}   per clip (consensus)")
for s, c, sc, per in rows:
    print(f"{s:32s} {c*100:13.1f}% {sc*100:13.1f}%   " + "  ".join(f"{k[:6]} {v*100:4.1f}" for k, v in per.items()))
json.dump([dict(system=s, wer_consensus=c, wer_scribe_v2=sc, per_clip=per) for s, c, sc, per in rows],
          open(OUT / "eval.json", "w"), indent=1)

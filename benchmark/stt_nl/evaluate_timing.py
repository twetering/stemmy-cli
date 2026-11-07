"""Woordtijd-evaluatie: lijn per clip de woorden van elk systeem uit op Scribe v2 (exacte woordmatch via difflib)
en meet de afwijking van de woordstart. Geen echte grondwaarheid, wel een goede relatieve vergelijking."""
import json, re, statistics, unicodedata
from difflib import SequenceMatcher
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / "output" / "stt_bench"
REF = "scribe_v2"


def norm(w):
    return re.sub(r"[^\w']", "", unicodedata.normalize("NFKC", w.lower()))


def load(name):
    d = json.load(open(OUT / "results" / f"{name}.json"))
    f = 1000 if name.startswith("runpod__") else 1      # de RunPod-whisperworker geeft milliseconden
    return {c: [(norm(w["w"]), w["s"] / f, w["e"] / f) for w in v.get("words") or [] if w.get("s") is not None and norm(w["w"])]
            for c, v in d.items() if "error" not in v}


ref = load(REF)
print(f"{'systeem':34s} {'match%':>7s} {'|Δstart| med':>13s} {'p90':>7s} {'>0.5s':>7s}")
for p in sorted((OUT / "results").glob("*.json")):
    if p.stem == REF:
        continue
    sysw = load(p.stem)
    if not any(sysw.values()):
        continue
    diffs, n_ref = [], 0
    for c, rw in ref.items():
        sw = sysw.get(c) or []
        n_ref += len(rw)
        sm = SequenceMatcher(None, [w[0] for w in rw], [w[0] for w in sw], autojunk=False)
        for b in sm.get_matching_blocks():
            diffs += [abs(rw[b.a + k][1] - sw[b.b + k][1]) for k in range(b.size)]
    diffs.sort()
    print(f"{p.stem.replace('__', ':'):34s} {100 * len(diffs) / n_ref:6.1f}% {statistics.median(diffs) * 1000:10.0f} ms "
          f"{diffs[int(.9 * len(diffs))] * 1000:5.0f}ms {100 * sum(d > .5 for d in diffs) / len(diffs):6.1f}%")

"""Maandtotalen van kernbegrippen in gehoord.de (draait op de server, rustig: ~18 vragen/min)."""
import json, re, sys, time
from echo.kamer import gehoord
TERMEN = ["mensen thuis", "gewone nederlander", "hardwerkende nederlanders", "polarisatie", "genocide", "asielstop",
          "nepparlement", "kartel", "ik schaam me", "schandalig", "excuses", "geen actieve herinnering", "kom ik op terug",
          "niet op vooruitlopen", "minderheidskabinet", "tribunaal", "links", "woke", "chatgpt", "kunstmatige intelligentie",
          "het is wat het is", "dat klopt niet", "u liegt", "stikstof", "wooncrisis", "bestaanszekerheid", "brede welvaart",
          "democratie", "rechtsstaat", "via de voorzitter", "eh"]
MAANDEN = [("2026-04-01", "2026-04-30"), ("2026-05-01", "2026-05-31"), ("2026-06-01", "2026-06-30"), ("2026-07-01", "2026-07-31"),
           ("2026-08-01", "2026-08-31"), ("2026-09-01", "2026-09-30"), ("2026-10-01", "2026-10-31"), ("2026-11-01", "2026-11-30"), ("2026-12-01", "2026-12-31")]
uit = {}
for w in TERMEN + ["voorzitter"]:
    uit[w] = {}
    for a, b in MAANDEN:
        try:
            r = gehoord.tool("search_transcripts", q=w, limit=1, match="phrase", **{"from": a, "to": b})
            m = re.search(r"(\d+) treffer", gehoord.tekst(r)); uit[w][a[:7]] = int(m[1]) if m else 0
        except Exception as e:
            uit[w][a[:7]] = None; print(w, a, e, flush=True)
        time.sleep(3.3)
    print(w, uit[w], flush=True)
    json.dump(uit, open("/tmp/trend.json", "w"), ensure_ascii=False)
print("klaar", flush=True)

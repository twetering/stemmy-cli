import pandas as pd, re, collections, math, numpy as np
df = pd.read_pickle("/private/tmp/claude-503/s/357018328757/scratchpad/studie/corpus.pkl")
df = df[df.spreker != "Onbekende spreker"]
tok = lambda s: re.findall(r"[a-zà-ÿ0-9]+", s.lower())
# 1. letterlijk herhaalde zinsdelen (8 woorden) door ≥3 verschillende sprekers
N = 8; wie = collections.defaultdict(set); voorbeeld = {}
for r in df.itertuples():
    w = tok(r.tekst)
    for i in range(len(w) - N + 1):
        g = " ".join(w[i:i + N]); wie[g].add((r.spreker, r.fractie or r.rol[:20])); voorbeeld.setdefault(g, r.debat)
STOP = re.compile(r"voorzitter|motie|interruptie|dank u wel|het woord|de vergadering|termijn|amendement|stemmingen|verzoekt de regering|constaterende|overwegende|gaat over tot de orde|beraadslaging|spreektijd|ik geef|minuten")
gedeeld = sorted([(len(s), g, s) for g, s in wie.items() if len(s) >= 3 and not STOP.search(g)], key=lambda x: -x[0])
print("== zelfde 8 woorden, door ≥3 sprekers (kernboodschappen? echo's?)")
gezien = []
for n, g, s in gedeeld:
    if any(len(set(g.split()) & set(x.split())) >= 6 for x in gezien): continue
    gezien.append(g); f = collections.Counter(p for _, p in s)
    print(f"{n:3d} · {g}  ← {dict(f.most_common(4))}")
    if len(gezien) >= 40: break
# 2. jij/jullie: de norm 'via de voorzitter' breken
print("\n== tutoyeren: jij/jou/jouw per 10.000 woorden (Kamerleden)")
k = df[df.fractie.notna()]
c = k.groupby("fractie").tekst.apply(lambda s: s.str.lower().str.count(r"\b(jij|jou|jouw)\b").sum()) / k.groupby("fractie").n.sum() * 1e4
print(c.sort_values().round(2).to_string())
# 3. woorden die een fractie 'bezit' (log-odds met informatieve prior, Monroe e.a.)
tel = {p: collections.Counter() for p in k.fractie.unique()}
for r in k.itertuples(): tel[r.fractie].update(tok(r.tekst))
alle = collections.Counter(); [alle.update(c) for c in tel.values()]; a0 = sum(alle.values())
prior = {w: alle[w] / a0 * 500 for w in alle}
print("\n== woorden die een fractie bezit")
for p, c in sorted(tel.items(), key=lambda x: -sum(x[1].values())):
    n = sum(c.values()); rest = a0 - n; uit = []
    for w, x in c.items():
        if x < 15 or len(w) < 4: continue
        y = alle[w] - x; aw = prior[w]
        d = math.log((x + aw) / (n + 500 - x - aw)) - math.log((y + aw) / (rest + 500 - y - aw))
        v = 1 / (x + aw) + 1 / (y + aw); uit.append((d / math.sqrt(v), w))
    print(f"{p:18s} {', '.join(w for _, w in sorted(uit, reverse=True)[:16])}")

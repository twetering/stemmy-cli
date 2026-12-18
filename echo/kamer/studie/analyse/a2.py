import pandas as pd, re, collections, math, sqlite3
df = pd.read_pickle("/private/tmp/claude-503/s/357018328757/scratchpad/studie/corpus.pkl")
tok = lambda s: re.findall(r"[a-zà-ÿ]+(?:-[a-zà-ÿ]+)?", s.lower())
K = collections.Counter(); 
for s in df.tekst: K.update(tok(s))
con = sqlite3.connect("/Users/tom/projects/stemmy_cli/data/stemmy-replica.db")
P = collections.Counter()
for (t,) in con.execute("select text from fragments where text is not null and length(text)>20"):
    P.update(tok(t))
nK, nP = sum(K.values()), sum(P.values())
def ll(a, b):   # log-likelihood (Dunning), a in K, b in P
    e1 = nK * (a + b) / (nK + nP); e2 = nP * (a + b) / (nK + nP)
    return 2 * ((a * math.log(a / e1) if a else 0) + (b * math.log(b / e2) if b else 0))
rij = [(w, K[w], P[w], ll(K[w], P[w]), (K[w] / nK) / ((P[w] + .5) / nP)) for w in K if K[w] >= 30]
kamer = sorted([r for r in rij if r[4] > 1], key=lambda r: -r[3])
huis = sorted([(w, K[w], P[w], ll(K[w], P[w])) for w in P if P[w] >= 60 and (K[w] / nK) < (P[w] / nP)], key=lambda r: -r[3])
print(f"Kamer {nK:,} woorden · podcasts {nP:,}")
print("KAMERTAAL:", ", ".join(f"{w}({r:.0f}×)" for w, a, b, l, r in kamer[:70]))
print("\nKAMERTAAL, zeldzaam elders (≥40× vaker, ≥50 keer):", ", ".join(f"{w}" for w, a, b, l, r in sorted(kamer, key=lambda r: -r[4]) if a >= 50)[:1500])
print("\nHUISKAMERTAAL (in de Kamer haast niet):", ", ".join(f"{w}" for w, a, b, l in huis[:70]))

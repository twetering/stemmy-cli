import pandas as pd, re
df = pd.read_pickle("/private/tmp/claude-503/s/357018328757/scratchpad/studie/corpus.pkl")
v = df[df.titel.str.contains("verhoor", case=False)]
print(v.titel.value_counts().head(20).to_string(), len(v))
GEHEUGEN = r"weet ik niet meer|herinner ik me niet|kan ik me niet herinneren|kan ik mij niet herinneren|herinner ik mij niet|geen herinnering|weet ik niet precies|dat weet ik niet|kan ik niet meer terughalen|zou ik niet meer weten"
v = v.assign(g=v.tekst.str.lower().str.count(GEHEUGEN))
print(v.groupby("titel").agg(geheugen=("g", "sum"), woorden=("n", "sum")).assign(per10k=lambda d: (d.geheugen / d.woorden * 1e4).round(1)).sort_values("per10k").to_string())
for r in v[v.g > 0].sample(min(6, (v.g > 0).sum()), random_state=1).itertuples():
    m = re.search(r"[^.?!]{0,120}(" + GEHEUGEN + r")[^.?!]{0,80}", r.tekst.lower()); print("-", r.spreker, "|", m[0] if m else "")

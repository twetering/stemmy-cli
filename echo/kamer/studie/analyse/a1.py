import pandas as pd, re, collections, numpy as np
df = pd.read_pickle("/private/tmp/claude-503/s/357018328757/scratchpad/studie/corpus.pkl")
df["low"] = df.tekst.str.lower()
W = df.groupby(df.kabinet.map({True: "kabinet", False: "kamer"})).n.sum()
def per10k(pat, groep):
    c = df[df.low.str.contains(pat, regex=True)].groupby(groep).low.apply(lambda s: s.str.count(pat).sum())
    return (c / df.groupby(groep).n.sum() * 1e4).round(2)
print("== ontwijkingstaal: per 10.000 woorden, kabinet vs Kamer")
ONTW = {"kom ik op terug|kom daarop terug|kom ik later op terug|kom erop terug|kom ik nog op terug": "ik kom erop terug",
        "niet vooruitlopen|niet op vooruit": "niet op vooruitlopen", "te zijner tijd": "te zijner tijd", "in samenhang": "in samenhang",
        "in de brief|per brief|kamerbrief": "in de brief", "ik zeg toe|ik kan toezeggen|toezegging": "toezegging",
        "kan ik niet toezeggen|geen toezegging": "kan niet toezeggen", "daar ga ik niet over": "daar ga ik niet over",
        "zorgvuldig": "zorgvuldig", "goede vraag|terechte vraag": "goede/terechte vraag", "ik ga ervan uit|ik ga er vanuit": "ik ga ervan uit",
        "na de zomer|voor de zomer|voor het kerstreces|in het voorjaar|eind van het jaar": "tijdsbelofte"}
df["groep"] = df.kabinet.map({True: "kabinet", False: "kamer"})
rows = []
for pat, naam in ONTW.items():
    r = per10k(pat, "groep"); rows.append((naam, r.get("kabinet", 0), r.get("kamer", 0)))
print(pd.DataFrame(rows, columns=["formule", "kabinet", "kamer"]).assign(ratio=lambda d: (d.kabinet / d.kamer.replace(0, np.nan)).round(1)).to_string(index=False))

print("\n== interrupties aangekondigd door de voorzitter: de heer vs mevrouw")
h = df.low.str.count(r"interruptie van de heer").sum(); m = df.low.str.count(r"interruptie van mevrouw").sum()
gh = df.low.str.count(r"het woord is aan de heer|het woord aan de heer|dan geef ik het woord aan de heer").sum(); gm = df.low.str.count(r"het woord is aan mevrouw|het woord aan mevrouw|dan geef ik het woord aan mevrouw").sum()
print(f"interruptie van de heer {h}, van mevrouw {m}  → aandeel vrouw {m/(h+m):.2f}")
print(f"woord aan de heer {gh}, aan mevrouw {gm} → aandeel vrouw {gm/(gh+gm):.2f}")

print("\n== spreektempo (woorden/s) per fractie en kabinet (fragmenten 20–120 s, ≥40 woorden)")
ok = df[(df.duur.between(20, 120)) & (df.n >= 40)]
t = ok.groupby(ok.fractie.fillna(ok.groep)).wps.agg(["median", "count"]).sort_values("median")
print(t[t["count"] > 80].round(2).to_string())
sp = ok.groupby("spreker").wps.agg(["median", "count"]); sp = sp[sp["count"] >= 25].sort_values("median")
print("traagst:", sp.head(5).round(2).to_dict("index")); print("snelst:", sp.tail(5).round(2).to_dict("index"))

print("\n== het volk: per 10.000 woorden per fractie")
VOLK = r"mensen thuis|gewone nederlander|hardwerkende|de nederlander|nederlanders|ons land|onze mensen|het volk|de burger"
ELITE = r"den haag|haagse|elite|kartel|bubbel|achterkamer|ambtenaren"
r = pd.DataFrame({"volk": per10k(VOLK, "fractie"), "elite": per10k(ELITE, "fractie"), "gewoon": per10k(r"\bgewoon\b", "fractie"),
                  "echt": per10k(r"\becht\b", "fractie"), "vraag?": per10k(r"\?", "fractie")}).sort_values("volk")
print(r.to_string())

print("\n== AI-achtige formuleringen per 10.000 woorden (fractie), en per maand")
AI = r"cruciaal|essentieel|van cruciaal belang|het is van belang|laten we|in een tijd waarin|robuust|een stevige|niet alleen .{3,40} maar ook|toekomstbestendig|daadkrachtig|met oog voor"
print(per10k(AI, "fractie").sort_values().to_string())
df["maand"] = df.t.dt.strftime("%Y-%m")
print(per10k(AI, "maand").to_string())

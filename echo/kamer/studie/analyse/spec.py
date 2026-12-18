import pandas as pd, re, json
df = pd.read_pickle("/private/tmp/claude-503/s/357018328757/scratchpad/studie/corpus.pkl")
df["low"] = df.tekst.str.lower(); ix = {(r.debat, r.seg): r for r in df.itertuples()}
L = [("jaofnee_klaver","345603","255019","nee","ja of nee"),("jaofnee_jetten","345603","255020","sideletters","sideletters"),
     ("jaofnee_vermeer","317780","244179","nee","ja of nee"),("jaofnee_yesilgoz","345603","255097","nee","ja of nee"),
     ("rutte_scherp","195992","180435","scherp","niet zo scherp"),
     ("herinnering_boon","243550","211995","herinnering","actieve herinnering"),("herinnering_keijzer","292945","232960","herinnering","actieve herinnering"),
     ("herinnering_vanweel","366521","264688","herinnering","actieve herinnering"),
     ("eens_wendel","170411","159372","eens","met mij eens"),("eens_kroger","201537","183768","eens","met mij eens"),
     ("eens_maes","201537","183941","eens","met mij eens"),("eens_dassen","261206","221185","eens","met mij eens"),
     ("vooruit_sjoerdsma","118430","120867","vooruitlopen","vooruitlopen"),("vooruit_heerma","201541","187752","vooruitlopen","vooruitlopen"),
     ("vooruit_eerenberg","219445","200688","vooruitlopen","vooruitlopen"),
     ("thuis_wilders","216395","196413","thuis","mensen thuis"),("thuis_heutink","164787","155821","thuis","mensen thuis"),
     ("thuis_prickaertz","164786","153452","thuis","mensen thuis"),("liegt_klaver","216394","195389","liegt","u liegt")]
# tempo: snelste en traagste spreker
ok = df[(df.duur.between(20, 90)) & (df.n.between(50, 200))]
for naam, wie in [("tempo_snel", "Pepijn van Houwelingen"), ("tempo_traag", "Corrie van Brenk")]:
    s = ok[ok.spreker == wie]; med = s.wps.median(); r = s.iloc[(s.wps - med).abs().argsort().iloc[0]]
    w = next(x for x in re.findall(r"[a-zà-ÿ]{9,}", r.low))
    L.append((naam, r.debat, r.seg, w, w))
uit = []
for naam, deb, seg, woord, frase in L:
    r = ix[(deb, seg)]; i = r.low.find(frase); stuk = r.tekst[max(0, i - 120): i + 160] if i >= 0 else r.tekst[:250]
    uit.append(dict(naam=naam, woord=woord, spreker=r.spreker, rol=r.rol, datum=f"{r.t:%Y-%m-%d}", titel=r.titel,
                    t=dict(debat=deb, fragment=seg, moment=r.t.isoformat(), titel=r.titel, tekst=stuk)))
json.dump(uit, open("/private/tmp/claude-503/s/357018328757/scratchpad/studie/spec.json", "w"), ensure_ascii=False, indent=0)
print(len(uit), [u["t"]["tekst"][:50] for u in uit[-2:]], [u["woord"] for u in uit[-2:]])

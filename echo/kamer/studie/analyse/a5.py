import pandas as pd, re
df = pd.read_pickle("/private/tmp/claude-503/s/357018328757/scratchpad/studie/corpus.pkl").sort_values(["debat", "t"]).reset_index(drop=True)
df["low"] = df.tekst.str.lower()
VRAAG = r"ja of nee|is de minister het met mij eens|is de minister het met .{2,30} eens|kan de minister toezeggen|is de minister bereid"
uit = []
for i in df.index[df.low.str.contains(VRAAG) & df.fractie.notna()]:
    for j in range(i + 1, min(i + 4, len(df))):
        r = df.loc[j]
        if r.debat != df.loc[i, "debat"]: break
        if r.kabinet:
            a = re.sub(r"^(dank u wel|dank u|voorzitter|ja, voorzitter|nou|eh)[,. ]*", "", r.low.strip()); a = re.sub(r"^(voorzitter)[,. ]*", "", a)
            kop = " ".join(a.split()[:12])
            soort = ("ja" if re.match(r"^(ja|jazeker|zeker|absoluut|dat ben ik met .* eens|ik ben het .*eens|dat zeg ik toe|ik zeg toe)\b", kop) else
                     "nee" if re.match(r"^(nee|neen|dat ben ik niet|ik ben het niet|dat kan ik niet toezeggen|dat zeg ik niet toe)\b", kop) else "anders")
            uit.append(dict(vraag=df.loc[i, "tekst"][-160:], vsp=df.loc[i, "spreker"], antw=r.tekst[:220], asp=r.spreker, soort=soort, ja_of_nee="ja of nee" in df.loc[i, "low"]))
            break
u = pd.DataFrame(uit)
print(len(u)); print(u.groupby("ja_of_nee").soort.value_counts(normalize=True).round(2).to_string())
for r in u[(u.ja_of_nee) & (u.soort == "anders")].sample(5, random_state=2).itertuples():
    print("\nV", r.vsp, ":", r.vraag[-120:]); print("A", r.asp, ":", r.antw[:200])
u.to_pickle("/private/tmp/claude-503/s/357018328757/scratchpad/studie/janee.pkl")

import parselmouth, numpy as np, json, re, glob, os, pandas as pd, warnings
warnings.filterwarnings("ignore")
S = "/private/tmp/claude-503/s/357018328757/scratchpad"
p = json.load(open(f"{S}/pakket.json"))["stemmen"]
def maat(pad, tekst):
    s = parselmouth.Sound(pad)
    pi = s.to_pitch_ac(time_step=.01, pitch_floor=70, pitch_ceiling=450)
    f = pi.selected_array["frequency"]; v = f[f > 0]
    st = 12 * np.log2(v / 100) if len(v) > 10 else np.array([np.nan])
    it = s.to_intensity(time_step=.01).values[0]; drempel = np.percentile(it, 95) - 22
    spraak = (it > drempel).mean() * s.duration
    lettergrepen = len(re.findall(r"[aeiouyáéíóúäëïöü]+", tekst.lower()))
    # pauzes: aaneengesloten stille stukken > 250 ms binnen de clip
    stil = (it <= drempel).astype(int); runs = np.diff(np.r_[0, stil, 0]); lens = (np.where(runs == -1)[0] - np.where(runs == 1)[0]) * .01
    return dict(duur=s.duration, f0=np.nanmedian(st), bereik=np.nanpercentile(st, 90) - np.nanpercentile(st, 10), var=np.nanstd(np.diff(st)) if len(st) > 2 else np.nan,
                tempo=lettergrepen / max(spraak, .3), pauzes=(lens > .25).sum() / s.duration * 10, luid=np.percentile(it, 90) - np.percentile(it, 30))
rij = []
for k, v in p.items():
    if not v.get("zin"): continue
    f = f"{S}/audio/zin/{v['zin']['id']}.mp3"
    if not os.path.exists(f): continue
    m = re.search(r"\(([^)]*)\)", v["spreker"]); rij.append(dict(id=v["zin"]["id"], spreker=v["spreker"], partij=m[1], woord=v["woord"], tekst=v["zin"]["tekst"], **maat(f, v["zin"]["tekst"])))
z = pd.DataFrame(rij)
lr = {"SP": -.85, "PvdD": -.85, "PRO": -.75, "GL-PvdA": -.75, "DENK": -.6, "Volt": -.5, "D66": -.3, "CU": -.1, "CDA": .1, "50PLUS": .15, "Lid Keijzer": .45, "BBB": .45, "VVD": .5, "SGP": .6, "JA21": .7, "Groep Markuszower": .85, "PVV": .85, "FVD": .95}
z["lr"] = z.partij.map(lr)
z.to_pickle(f"{S}/studie/zinprosodie.pkl")
print(z[["bereik", "var", "tempo", "pauzes", "luid"]].describe().round(2).to_string())
print("\ncorrelatie met links–rechts:", {c: round(z[c].corr(z.lr, method="spearman"), 2) for c in ["bereik", "var", "tempo", "pauzes", "luid"]})
g = z.groupby("partij")[["bereik", "tempo", "pauzes"]].median().join(z.partij.value_counts()).sort_values("bereik")
print(g.round(2).to_string())
print("\nmeest melodieus:"); print(z.nlargest(4, "bereik")[["spreker", "bereik", "tempo", "tekst"]].to_string(max_colwidth=90))
print("\nmeest monotoon:"); print(z.nsmallest(4, "bereik")[["spreker", "bereik", "tempo", "tekst"]].to_string(max_colwidth=90))

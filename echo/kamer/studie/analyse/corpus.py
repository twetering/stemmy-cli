"""Kamercorpus uit de gehoord-transcriptcache → corpus.pkl (pandas)."""
import json, glob, os, re, pandas as pd
from datetime import datetime
D = "/private/tmp/claude-503/s/357018328757/scratchpad/corpus"
# debat-titels uit de zoekcache
titels = {}
for f in glob.glob(f"{D}/zoek/*.json"):
    t = "\n".join(c.get("text", "") for c in json.load(open(f)).get("content", []) if c.get("type") == "text")
    for m in re.finditer(r"^- (.+?) \(#(\d+), (Tweede|Eerste) Kamer\)", t, re.M):
        titels[m[2]] = m[1]
rij = []
for f in glob.glob(f"{D}/transcript/*.json"):
    deb = os.path.basename(f)[:-5]
    for seg, v in json.load(open(f))["fragmenten"].items():
        t = datetime.fromisoformat(v["t"]); e = datetime.fromisoformat(v["eind"]) if v.get("eind") else None
        sp = v.get("spreker") or ""
        m = re.search(r"\(([^)]*)\)\s*$", sp)
        rij.append(dict(debat=deb, titel=titels.get(deb, ""), seg=seg, t=t, duur=(e - t).total_seconds() if e else None,
                        spreker=re.sub(r"\s*\(.*$", "", sp), rol=m[1] if m else "", tekst=v["tekst"], n=len(v["tekst"].split())))
df = pd.DataFrame(rij)
FRACTIES = {"PVV","GL-PvdA","VVD","NSC","D66","BBB","CDA","SP","DENK","PvdD","FVD","SGP","CU","Volt","JA21","50PLUS","Groep Markuszower","Lid Keijzer","PRO"}
df["fractie"] = df.rol.where(df.rol.isin(FRACTIES))
df["kabinet"] = df.rol.str.contains("Minister|Staatssecretaris|minister", na=False)
df["wps"] = df.n / df.duur
df.to_pickle(f"{D}/../studie/corpus.pkl")
print(len(df), df.debat.nunique(), (df.titel != "").mean().round(2))
print(df.rol.value_counts().head(30).to_string())

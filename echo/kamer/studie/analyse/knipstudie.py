"""Knip de voorbeeldzinnen voor de studiepagina → data/studie/<naam>.mp3 + studie.json"""
import json, shutil, sys
from dotenv import load_dotenv; load_dotenv("/opt/echokamer/.env", override=True)
from echo.kamer import vlag, knip
D = knip.DATA / "studie"; D.mkdir(exist_ok=True)
spec = json.load(open("/tmp/spec.json")); uit = {}
f = D / "clips.json"
if f.exists(): uit = json.loads(f.read_text())
for s in spec:
    if s["naam"] in uit: continue
    try:
        r = vlag.zin_rond_woord(s["t"], s["woord"])
    except Exception as e:
        r = None; print(s["naam"], "fout", e, flush=True)
    if r and r.get("ok"):
        shutil.copy(vlag.ZINMAP / f"{r['id']}.mp3", D / f"{s['naam']}.mp3")
        uit[s["naam"]] = dict(zin=r.get("zin"), duur=r.get("duur"), exact=r.get("exact"), **{k: s[k] for k in ("spreker", "rol", "datum", "titel")})
        print("✓", s["naam"], round(r["duur"], 1), r.get("zin", "")[:90], flush=True)
    else:
        print("✗", s["naam"], flush=True)
    f.write_text(json.dumps(uit, ensure_ascii=False, indent=0))

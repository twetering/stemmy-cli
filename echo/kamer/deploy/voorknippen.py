# Knipt de clips voor de voorbeelden alvast (rustig: één voorbeeld tegelijk).
# Op de server: cd /opt/echokamer && sudo -u echokamer venv/bin/python echo/kamer/deploy/voorknippen.py echo/kamer/probeer.txt
import sys, time
from echo.kamer import server
for w in [l.strip() for l in open(sys.argv[1]) if l.strip() and not l.startswith("#")]:
    t0 = time.time()
    try:
        r = server.roep(w)
        ids = [s["id"] for s in r.get("stemmen", [])] + [s["id"] for k in r.get("ketting", []) for s in k["stemmen"]]
        klaar = 0
        for f in list(server._jobs.values()):
            try: klaar += f.result(timeout=120) is not None
            except Exception: pass
        server._jobs.clear()
        print(f"{w}\t{r.get('modus')}\t{r.get('totaal')}\t{klaar}/{len(ids)}\t{time.time()-t0:.0f}s", flush=True)
    except Exception as e:
        print(f"{w}\tFOUT {e}", flush=True)
    time.sleep(2)

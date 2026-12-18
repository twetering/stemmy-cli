import sys, glob, os, numpy as np
sys.path.insert(0, "/private/tmp/claude-503/s/357018328757/scratchpad/studie")
import importlib.util
spec = importlib.util.spec_from_file_location("p2", "/private/tmp/claude-503/s/357018328757/scratchpad/studie/p2.py")
src = open(spec.origin).read().split("K = {i:")[0]          # alleen de functies
src = src.replace('f"{S}/audio/woord/{i}.mp3"', 'i')
exec(src)
N = "/private/tmp/claude-503/s/357018328757/scratchpad/audio/na"
R = kenmerken(f"{N}/ref.mp3")
pogingen = sorted(glob.glob(f"{N}/[a-e]_*.mp3"))
rij = []
for p in pogingen:
    K = kenmerken(p)
    d = [dtw(R[x], K[x]) for x in ("melodie", "ritme", "klank")] + [abs(np.log(R["duur"] / K["duur"]))]
    rij.append((os.path.basename(p)[:-4], d))
D = np.array([d for _, d in rij]); ijk = np.array([0.9, 0.55, 0.85, 0.25])  # schaal: 'zelfde-formule'-medianen uit p2
score = np.clip(100 - 100 * (D / ijk / 2) @ np.array([.3, .25, .35, .1]), 0, 100)
for (n, d), s in sorted(zip(rij, score), key=lambda x: -x[1]): print(f"{n:20s} {s:5.0f}   melodie {d[0]:.2f} ritme {d[1]:.2f} klank {d[2]:.2f} duur {d[3]:.2f}")

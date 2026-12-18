"""Doe-het-na-score: hoe lijkt clip A op clip B? DTW op melodie (F0 in halve tonen, t.o.v. eigen mediaan),
luidheid (ritme) en klank (MFCC, eigen gemiddelde eraf). Toets: zelfde formule door twee Kamerleden vs. andere formule."""
import parselmouth, numpy as np, json, itertools, warnings
warnings.filterwarnings("ignore")
S = "/private/tmp/claude-503/s/357018328757/scratchpad"
meta = json.load(open(f"{S}/audio/woord_meta.json"))
def kenmerken(i):
    s = parselmouth.Sound(f"{S}/audio/woord/{i}.mp3").convert_to_mono()
    it = s.to_intensity(time_step=.01).values[0]
    a = np.where(it > it.max() - 25)[0]; s = s.extract_part(a[0] * .01, min(s.duration, (a[-1] + 3) * .01))   # stilte eraf
    f = s.to_pitch_ac(time_step=.01, pitch_floor=70, pitch_ceiling=450).selected_array["frequency"]
    st = np.where(f > 0, 12 * np.log2(np.maximum(f, 1) / 100), np.nan)
    if np.isfinite(st).sum() < 5: return None
    st = st - np.nanmedian(st); idx = np.arange(len(st)); ok = np.isfinite(st); st = np.interp(idx, idx[ok], st[ok])
    it = s.to_intensity(time_step=.01).values[0]; it = (it - it.mean()) / (it.std() + 1e-6)
    m = s.to_mfcc(number_of_coefficients=12, time_step=.01).to_array()[1:].T; m = (m - m.mean(0)) / (m.std(0) + 1e-6)
    return dict(melodie=st[:, None], ritme=it[:, None], klank=m, duur=s.duration)
def dtw(A, B):
    n, m = len(A), len(B); C = np.linalg.norm(A[:, None, :] - B[None, :, :], axis=2)
    D = np.full((n + 1, m + 1), np.inf); D[0, 0] = 0
    for i in range(1, n + 1):
        for j in range(max(1, i - int(.4 * n) - abs(n - m)), min(m, i + int(.4 * n) + abs(n - m)) + 1):
            D[i, j] = C[i - 1, j - 1] + min(D[i - 1, j], D[i, j - 1], D[i - 1, j - 1])
    return D[n, m] / (n + m)
K = {i: k for i in meta if (k := kenmerken(i))}
ids = list(K); paren = list(itertools.combinations(ids, 2))
rng = np.random.default_rng(1); rng.shuffle(paren)
rij = []
for a, b in paren[:2500]:
    zelfde = meta[a]["woord"].lower() == meta[b]["woord"].lower()
    rij.append((zelfde, *(dtw(K[a][x], K[b][x]) for x in ("melodie", "ritme", "klank")), abs(np.log(K[a]["duur"] / K[b]["duur"]))))
R = np.array(rij, dtype=float)
def auc(score, y):     # kans dat een 'zelfde'-paar dichterbij ligt dan een 'ander'-paar
    p, n = score[y == 1], score[y == 0]; return (p[:, None] < n[None, :]).mean()
y = R[:, 0]
print(f"paren: {len(R)} ({int(y.sum())} zelfde formule)")
for k, naam in enumerate(["melodie", "ritme", "klank", "duur"], 1): print(f"  {naam:8s} AUC {auc(R[:, k], y):.2f}")
z = (R[:, 1:] - R[:, 1:].mean(0)) / R[:, 1:].std(0); comb = z @ np.array([.25, .25, .4, .1])
print(f"  samen    AUC {auc(comb, y):.2f}")
np.save(f"{S}/studie/dtw_paren.npy", R)

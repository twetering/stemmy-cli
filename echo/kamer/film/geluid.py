"""De geluidsband van de film. Het geluid is de regisseur: elke klank heeft een tijd en een plek, en het beeld (film.js)
licht alleen op waar iets klinkt. Alle Kamerstemmen zijn echt; de muziek is gemaakt van diezelfde stemmen, zo ver
uitgerekt dat er een akkoord overblijft. De voorlichter en de binnenstem zijn computerstemmen (net als in de ervaring).

  venv/bin/python echo/kamer/film/geluid.py      → data/film/band.wav + data/film/tijdlijn.json
"""
import json
import subprocess
from pathlib import Path

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt, sosfiltfilt

D = Path(__file__).resolve().parent.parent / "data"
F = D / "film"
SR, DUUR = 48000, 95.0
N = int(SR * DUUR)
rng = np.random.default_rng(11)
droog, nat = np.zeros((N, 2)), np.zeros((N, 2))
muziek = np.zeros((N, 2)); ritme = np.zeros((N, 2))      # de slag van de machine wijkt voor wie er praat
lijn = {}                                   # naam → {t, duur, env}


def lees(p, sr=SR):
    r = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(p), "-ac", "1", "-ar", str(sr), "-f", "f32le", "-"], capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.float32).astype(float)


def band(x, lo=None, hi=None, orde=2):
    if lo: x = sosfilt(butter(orde, lo, "high", fs=SR, output="sos"), x, axis=0)
    if hi: x = sosfilt(butter(orde, hi, "low", fs=SR, output="sos"), x, axis=0)
    return x


def gelijk(x, doel=.12):
    n = len(x) // 960; r = np.sqrt((x[:n * 960].reshape(n, 960) ** 2).mean(1)) if n else np.array([1.]); hard = np.sqrt((np.sort(r)[-max(1, n // 2):] ** 2).mean())
    x = x * doel / (hard + 1e-9); return np.tanh(x * 1.6) / 1.6


def rand(x, i=.006, o=.03):
    x = x.copy(); a, b = min(len(x), int(i * SR)), min(len(x), int(o * SR)); x[:a] *= np.linspace(0, 1, a); x[-b:] *= np.linspace(1, 0, b); return x


def plaats(x, az):
    """twee oren: looptijdverschil en hoofdschaduw. az in graden, 0 = recht voor, 90 = rechts, 180 = achter"""
    a = np.radians(az); s = np.sin(a); d = int(abs(s) * .00066 * SR); ver = band(x, hi=float(np.clip(9000 * (1 - .82 * abs(s)), 1400, 18000)), orde=1) * (1 - .42 * abs(s))
    if np.cos(a) < 0: x = band(x, hi=6500, orde=1); ver = band(ver, hi=5000, orde=1)
    na, ver = np.concatenate([x, np.zeros(d)]) * (1 + .12 * abs(s)), np.concatenate([np.zeros(d), ver])
    return np.stack([ver, na] if s > 0 else [na, ver], 1)


def zet(x, t, gain=1., az=0., gal=.2, bus=None, stereo=False):
    y = (x if stereo else plaats(x, az)) * gain; i = int(t * SR); k = min(len(y), N - i)
    if k <= 0: return
    (droog if bus is None else bus)[i:i + k] += y[:k]; nat[i:i + k] += y[:k] * gal


def omhullende(x, hz=60):
    n = int(SR / hz); k = len(x) // n + 1; y = np.pad(np.abs(x), (0, k * n - len(x))).reshape(k, n); e = np.sqrt((y ** 2).mean(1)); e = e / (np.percentile(e, 96) + 1e-9); return np.clip(e, 0, 1.3)


def merk(naam, t, x=None, duur=None, **meer):
    lijn[naam] = {"t": round(t, 3), "duur": round(duur if duur is not None else len(x) / SR, 3), **({"env": [round(float(v), 2) for v in omhullende(x)]} if x is not None else {}), **meer}


# ── stemmen ──
keur = json.loads((F / "keur.json").read_text())
STEM = {}
def stem(i, doel=.12):
    if i not in STEM: STEM[i] = rand(band(lees(F / f"stem/{i}.mp3"), lo=85), .008, .05)
    return gelijk(STEM[i], doel)
def groep(g): return [k[0] for k in keur if k[1] == g]
def zeg(naam, i, t, gain=1., az=0., gal=.22, **m): x = stem(i); zet(x, t, gain, az, gal); merk(naam, t, x, **m); return t + len(x) / SR


# ── gemaakte klanken ──
def tijd(s): return np.arange(int(s * SR)) / SR
def dreun(s=3.2, hoog=95, laag=31, kracht=1.):
    t = tijd(s); f = laag + (hoog - laag) * np.exp(-t * 9); x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 1.5)
    k = band(rng.normal(size=len(t)), lo=60, hi=900) * np.exp(-t * 22) * .5; return np.tanh((x + k) * 1.7 * kracht) * .55
def klik(f=1900, s=.09, hol=420): t = tijd(s); return (np.sin(2 * np.pi * hol * t) * np.exp(-t * 60) * .7 + band(rng.normal(size=len(t)), lo=f * .6, hi=f * 1.5) * np.exp(-t * 150)) * .8
def stap(): t = tijd(.35); return np.sin(2 * np.pi * (48 + 46 * np.exp(-t * 45)) * t) * np.exp(-t * 15) * .8 + np.pad(klik(1500, .06, 330) * .30, (0, len(t) - int(.06 * SR)))
def zoef(s, lo, hi, op=True):
    n = int(s * SR); x = rng.normal(size=n); uit = np.zeros(n); blok = 1024
    X = np.arange(0, n, blok); w = np.linspace(0, 1, len(X)); st = None
    for i, k in zip(X, w):
        fc = lo * (hi / lo) ** (k if op else 1 - k); sos = butter(2, [fc * .7, min(fc * 1.4, 22000)], "band", fs=SR, output="sos"); st = np.zeros((sos.shape[0], 2)) if st is None else st
        uit[i:i + blok], st = sosfilt(sos, x[i:i + blok], zi=st)
    e = np.linspace(0, 1, n); return uit * (e ** 2.2 if op else (1 - e) ** 2.2)
def tril(s):       # een telefoon die op hout ligt te trillen
    t = tijd(s); x = np.sign(np.sin(2 * np.pi * 157 * t)) * (.6 + .4 * np.sin(2 * np.pi * 31 * t)); x = band(x, lo=95, hi=900) * .5 + band(rng.normal(size=len(t)), lo=1500, hi=2800) * .025 * (np.sin(2 * np.pi * 157 * t) > .6); return rand(x, .02, .05)
def klapper():
    """één persoon die klapt: eigen handen (klankkleur), eigen tempo, nooit twee keer precies hetzelfde"""
    f = rng.uniform(620, 1500); s2 = tijd(.075); vorm = np.exp(-s2 * rng.uniform(55, 95)); basis = []
    for _ in range(3):
        x = rng.normal(size=len(s2)); y = sosfilt(butter(2, [f * .8, f * 1.3], "band", fs=SR, output="sos"), x) * 2.2 + sosfilt(butter(2, [f * 2, min(f * 3.6, 7000)], "band", fs=SR, output="sos"), x) * .45
        y = y * vorm; y[:int(.0012 * SR)] *= np.linspace(0, 1, int(.0012 * SR)); basis.append(y / np.abs(y).max())
    return basis, rng.uniform(3.1, 4.7)
def applaus(t0, s, mensen, g, weg=.35):
    """mensen vallen één voor één in en houden weer op; tot[] = uiterste tijd"""
    for _ in range(mensen):
        basis, hz = klapper(); az = rng.uniform(-80, 80); ver = rng.uniform(.25, 1.) ** 1.5; t = t0 + rng.uniform(0, .45 * s); tot = t0 + s * rng.uniform(.75, 1.25)
        while t < tot and t < (UITT - .05):
            zet(basis[rng.integers(3)], t, g * ver * rng.uniform(.75, 1.), az, weg + .5 * (1 - ver)); t += (1 / hz) * rng.normal(1, .045)


def rek(x, keer, venster=.32):
    """paulstretch: willekeurige fases, zodat alleen de klankkleur van de stemmen overblijft"""
    w = int(venster * SR) // 2 * 2; h = w // 2; ven = np.hanning(w); n = int(len(x) * keer / h); uit = np.zeros(n * h + w); x = np.pad(x, (w, w))
    for i in range(n):
        p = int(i * h / keer) % max(1, len(x) - w); X = np.abs(np.fft.rfft(x[p:p + w] * ven)); uit[i * h:i * h + w] += np.fft.irfft(X * np.exp(2j * np.pi * rng.random(len(X)))) * ven
    return uit / (np.abs(uit).max() + 1e-9)


def snaar(x, f, q=.992, demp=.35):
    """kamfilter gestemd op f: stemmen worden toon"""
    from scipy.signal import lfilter
    n = SR / f; i = int(n); fr = n - i; a = np.zeros(i + 2); a[0] = 1; a[i] = -q * (1 - fr) * (1 - demp * .1); a[i + 1] = -q * fr * (1 - demp * .1); return lfilter([1 - q], a, x)


def noot(f): return 440 * 2 ** ((f - 69) / 12)


koorstemmen = [stem(i) for i in groep("dank u wel voorzitter")]
grond = np.zeros(int(4.5 * SR))
for j, x in enumerate(koorstemmen): p = int(j * .27 * SR); grond[p:p + len(x)] += x
def akkoord(noten, s, licht=2600):
    x = rek(grond, s / 4.5 * 1.08)[:int(s * SR)]; x = np.pad(x, (0, int(s * SR) - len(x))); L, R = 0, 0
    for k, n_ in enumerate(noten):
        a = snaar(np.roll(x, k * 4801), noot(n_)); b = snaar(np.roll(x, k * 7703 + 991), noot(n_) * 1.0015); g = 1. / (1 + .16 * k); L, R = L + a * g * (1.1 if k % 2 else .8), R + b * g * (.8 if k % 2 else 1.1)
    y = band(np.stack([L, R], 1), lo=38, hi=licht); return y / (np.abs(y).max() + 1e-9)
def zwel(y, punten):       # [(t 0..1, sterkte)]
    e = np.interp(np.linspace(0, 1, len(y)), [p[0] for p in punten], [p[1] for p in punten]); return y * e[:, None]


# ════════ de film ════════
# 1 · een lege zetel
for i, t in enumerate((.9, 2.05)): x = tril(.8); zet(x, t, .34, 18, .12); merk(f"tril{i}", t, x)
zet(klik(1500, .08, 300), 3.0, .2, 0, .1)
def telefoon(x): return np.tanh(band(x, lo=240, hi=3600, orde=3) * 2.) * .6
x = telefoon(gelijk(lees(D / "verteller/proloog_1.mp3"), .14)); zet(x, 3.25, 1.15, -12, .03); merk("gekozen", 3.25, x)
# 2 · stappen, de donkere zaal in
T0 = 9.55; stappen = [T0, 10.3, 11.0, 11.62, 12.16, 12.62]
for i, t in enumerate(stappen): x = stap(); zet(x, t, .75 + .06 * i, -8 if i % 2 else 8, .5); merk(f"stap{i}", t, duur=.3)
murmel = np.zeros((int(6 * SR), 2)); alle = [k[0] for k in keur if k[2] > 1.4][:70]
for i in alle: x = stem(i, .05); p = int(rng.uniform(0, 5.9 - min(5.5, len(x) / SR)) * SR); y = plaats(band(x, hi=1500), rng.uniform(-150, 150))[:len(murmel) - p]; murmel[p:p + len(y)] += y
zet(zwel(murmel[:int(3.75 * SR)], [(0, 0), (.75, .5), (1, 1.)]) * .5, 9.42, .7, stereo=True, gal=.7)
zet(zoef(2.4, 180, 5200), 10.78, .10, 0, .3)
# 3 · de hamer
HAMER = 13.2; ham = lees(D.parent / "vr/geluid/hamer.mp3"); ham = ham[np.argmax(np.abs(ham) > .05):]; ham /= np.abs(ham).max()
def hamer(t, g=1., naam=None): zet(ham[:int(1.2 * SR)], t, .95 * g, 0, .9); zet(dreun(4.2, 150, 28, 1.25), t, 1.3 * g, 0, .3); zet(klik(1300, .12, 240), t, .75 * g, 0, 1.2); naam and merk(naam, t, duur=1.)
hamer(HAMER, 1.05, "hamer"); zeg("open", groep("school:ik open de vergadering")[0], 14.55, 1.35, 0, .4)
# 4 · de microfoon
adem = band(rng.normal(size=int(1.15 * SR)), lo=700, hi=5200) * np.sin(np.linspace(0, np.pi, int(1.15 * SR))) ** 1.6; zet(adem, 19.35, .035, 0, .03); merk("adem", 19.35, adem)
x = gelijk(lees(F / "jij/vraag_a.mp3"), .14); zet(x, 20.55, 1.15, 0, .5); merk("vraag", 20.55, x)
# 5 · ik hoor u
zeg("hoor1", "f43c5e1b4f59c4f9", 24.45, 1.05, -38); zeg("hoor2", "b683fb4e911afcd8", 25.75, 1.1, 42); zeg("luister", "d3dc66ba45545ad9", 26.75, 1.2, -5)
hoor = [i for i in groep("ik hoor u") if i in ("f43c5e1b4f59c4f9", "b683fb4e911afcd8", "deeb1bc3c56afd05", "5632fd5a52f27525", "85c66d3475d75d5e")]; koor = []
for j in range(58):
    t = 27.85 + 3.1 * (j / 58) ** .62 + rng.uniform(0, .06); az = float(np.sign(rng.uniform(-1, 1)) * rng.uniform(25, 100)); x = band(stem(hoor[j % len(hoor)], .1), lo=260); x = np.interp(np.arange(0, len(x), rng.uniform(.93, 1.07)), np.arange(len(x)), x)
    zet(x, t, .22 + .16 * j / 58, az, .55); koor.append([round(t, 3), round(az, 1)])
lijn["koor"] = {"t": 27.85, "duur": 3.7, "stemmen": koor}
zeg("hoorniet", "83a2d3854a959b24", 32.0, 1.25, 0, .3)
# 6 · de machine: 120 slagen per minuut, een halve tel is .25 s
B0, TEL = 33.2, .5
def tel(b): return B0 + b * TEL
CUES = [("m0", "63d7604793f70faf", 0, -30), ("m1", "e7c804c2508ba89c", 3, 25), ("m2", "dce5de44ecc393e3", 5, 0), ("m3", "5e16e90a214d5650", 7, 35), ("m4", "a3a2c20795853410", 9.5, -40),
        ("m5", "9154b627a64d2555", 11, 0), ("m6", "82bc7111548e50dd", 13.5, 20), ("m7", "abd57832196c49c9", 15, -15), ("m8", "6ea8b55acd12fc42", 17.25, 0), ("m9", "a33337a9714010db", 19.75, -25)]
for n_, i, b, az in CUES: zeg(n_, i, tel(b), 1.02, az, .14)
zet_ = groep("herhaling van zetten"); zet_ = [i for i in ("9fb99468754da737", "18c9e3d7ea375294", "dbb94b9919ae2690", "829ad37a18ed0309", "c482796c57fb26b6") if i in zet_]
hh = [21.25, 22.75, 23.75, 24.5, 25., 25.5, 25.75, 26., 26.25, 26.5, 26.75, 27.]
for j, b in enumerate(hh): x = stem(zet_[j % len(zet_)]); x = x[:int((.98 if j < 3 else .5) * SR)]; zet(rand(x), tel(b), .78 - .02 * j, (-1) ** j * (15 + 6 * j), .2 + .03 * j); merk(f"h{j}", tel(b), x)
EIND = tel(27.75)
for b in np.arange(0, 27.5, 1): sterk = b % 4 == 0; zet(dreun(.55, 120, 44), tel(b), 0.50 if sterk else .34, 0, .05, ritme); (b % 4 == 2) and zet(ham[:int(.35 * SR)], tel(b), .30, 0, .3, ritme); merk(f"tel{int(b)}", tel(b), duur=.2)
for b in np.arange(0, 27.5, .25 if 0 else .5): zet(klik(2600, .05, 900), tel(b + .25), .10 + .06 * (b > 12), 55 * (-1) ** int(b * 2), .1, ritme)
for b in np.arange(12, 27.5, .25): zet(klik(4200, .03, 1600), tel(b), .07, -60 * (-1) ** int(b * 4), .08, ritme)
t = tijd(EIND - B0); bas = np.sign(np.sin(2 * np.pi * noot(38) * t)) * .5 + np.sin(2 * np.pi * noot(26) * t); puls = np.exp(-((t % .25) / .25) * 3.4) * (1 - .75 * np.exp(-(t % .5) * 18)); bas = band(bas * puls, hi=260) * np.linspace(.35, 1, len(t)); zet(np.stack([bas, bas], 1), B0, .20, stereo=True, gal=.02, bus=ritme)
zet(zoef(3.2, 250, 9000), EIND - 3.2, .17, 0, .3)
# 7 · omgedraaid: de mensen thuis
S0 = EIND + .1; hamer(EIND, .55)
zeg("thuis", "a36173c9ed226b25", S0 + 1.0, 1.1, 0, .3)
SB = [("s1", "e5c1a712f7ac947f", 4.0), ("s2", "aac5b39b76855f20", 6.45), ("s3", "bede473161abadec", 8.5), ("s4", "33277ebe25d772c1", 12.1)]
for n_, i, t in SB: zeg(n_, i, S0 + t, 1.3, 0, .3)
KL = [(3.2, 5, 1.5), (5.85, 16, 2.0), (7.85, 34, 2.2), (11.4, 70, 2.8)]
VOL = S0 + 15.6; UITT = VOL + 4.0
for k, (t, n, s) in enumerate(KL): applaus(S0 + t, s, n, .17); applaus(S0 + t + .15, s * .8, 2, .34); merk(f"klap{k}", S0 + t, duur=s)
applaus(VOL - .3, 5.5, 190, .115)
hamer(VOL, 1.1, "vol")
storm = [k[0] for k in keur if k[1] in ("onacceptabel", "poppenkast", "theater", "onbestaanbaar", "de mensen thuis", "ja of nee")]
for j in range(60): t = VOL + .5 + 3.2 * rng.random() ** .8; x = rand(stem(storm[j % len(storm)], .1)); zet(x[:max(1, int((UITT - .03 - t) * SR))], t, .12 + .10 * (t - VOL) / 4, rng.uniform(-130, 130), .3)
for k in range(4): zet(dreun(1.2, 110, 36), VOL + k, .38 + .06 * k, 0, .1)
zet(zoef(3.9, 160, 11000), VOL + .05, .13, 0, .3); lijn["uit"] = {"t": round(UITT, 3), "duur": 0}
# 8 · stilte
x = gelijk(lees(F / "jij/niemand.mp3"), .11); NM = UITT + 1.35; zet(x, NM, 1.1, 0, .05); merk("niemand", NM, x)
t = tijd(2.6); zet(np.sin(2 * np.pi * 34 * t) * np.exp(-t * 1.7), UITT, .5, 0, 0)     # alleen de vloer dreunt nog na
t = tijd(6); zet(np.sin(2 * np.pi * 6100 * t) * np.exp(-t * .8), UITT, .010, 20, .0)
# 9 · stof
ST = NM + 5.0; merk("stof", ST, duur=9.)
x = gelijk(lees(F / "jij/alles.mp3"), .11); zet(x, ST + 2.2, 1.1, 0, .12); merk("alles", ST + 2.2, x)
for j, i in enumerate((groep("dank u wel voorzitter") * 2 + groep("echokamer"))[:26]): zet(band(stem(i, .08), hi=2600), ST + .4 + j * .3 + rng.uniform(0, .2), .16 * (1 - j / 34), rng.uniform(-150, 150), 1.1)
# 10 · titel
TI = ST + 8.9; merk("titel", TI, duur=6.); zet(dreun(4.5, 60, 29), TI + .9, .55, 0, .4)
# 11 · neem gewoon op
SL = TI + 7.6; x = tril(.8); zet(x, SL, .34, 18, .12); merk("slottril", SL, x)
v = telefoon(gelijk(lees(D / "verteller/proloog_2.mp3"), .14)); e = omhullende(v, 50); st = np.where(np.convolve(e[:-45] < .06, np.ones(6), "same") > 5)[0]; snee = int(st[-1] / 50 * SR) if len(st) else int(2.4 * SR); neem = rand(v[snee:], .02, .05); zet(neem, SL + 1.25, 1.75, -12, .03); merk("neem", SL + 1.25, neem)
EINDE = SL + 1.25 + len(neem) / SR + .8; lijn["einde"] = {"t": round(EINDE, 3)}

# ── muziek van stemmen ──
def speel(noten, t, s, pt, g, licht=2600): y = zwel(akkoord(noten, s, licht), pt); i = int(t * SR); k = min(len(y), N - i); muziek[i:i + k] += y[:k] * g
speel([38, 45], 2.6, 10.8, [(0, 0), (.5, .5), (1, 1)], .20, 700)
speel([26, 38, 45, 50, 53, 57], HAMER, 6.6, [(0, 1), (.35, .75), (1, 0)], .42)
speel([50, 57, 62], 19.2, 9.0, [(0, 0), (.4, .35), (.93, .8), (1, 0)], .12, 1800)
speel([38, 45, 50, 53, 57, 60, 64], 27.6, 4.35, [(0, 0), (.9, 1), (1, 0)], .42, 5200)
speel([38, 45, 50, 53], B0, EIND - B0, [(0, .25), (.5, .5), (.99, 1), (1, 0)], .26, 2200)
speel([34, 41, 46, 50], S0, 8.6, [(0, 0), (.3, .4), (1, .8)], .30, 1500)
speel([31, 43, 46, 50, 55, 58], S0 + 8.3, 7.4, [(0, .7), (1, 1.1)], .36, 3400)
speel([26, 38, 45, 50, 53, 57, 62, 65, 69], VOL, 4.0, [(0, 1), (.995, 1.3), (1, 0)], .42, 7000)
speel([46, 53, 58, 62], ST - .6, 6.2, [(0, 0), (.4, .7), (.8, .7), (1, 0)], .34, 3600)
speel([41, 48, 53, 57, 60, 65], ST + 3.9, 6.6, [(0, 0), (.35, .8), (.8, .9), (1, 0)], .27, 5200)
speel([38, 45, 50, 57, 62, 66, 69], TI - .3, 7.6, [(0, 0), (.16, 1), (.5, .8), (1, 0)], .44, 7000)

# ── zaal en eindmix ──
t = tijd(2.7); ir = np.stack([rng.normal(size=len(t)), rng.normal(size=len(t))], 1); ir = band(ir, lo=140, hi=6200, orde=1) * np.exp(-t * 2.7)[:, None]; k = band(ir, hi=1400) * np.exp(-t * .4)[:, None]; ir = ir * np.exp(-t * 2.2)[:, None] + k; ir /= np.sqrt((ir ** 2).sum(0)); ir = np.pad(ir, ((int(.022 * SR), 0), (0, 0)))
galm = np.stack([fftconvolve(nat[:, c], ir[:, c])[:N] for c in (0, 1)], 1) + muziek * 0
i0, i1 = int(UITT * SR), int((UITT + 1.15) * SR); galm[i0:i1] *= np.geomspace(1, .02, i1 - i0)[:, None]; galm[i1:int(ST * SR)] *= np.interp(np.arange(i1, int(ST * SR)), [i1, int(NM * SR), int(NM * SR) + 1], [0.02, .02, 1.])[:, None]     # na het applaus klapt de zaal dicht
stemduk = sosfiltfilt(butter(1, 3, fs=SR, output="sos"), np.abs(droog).max(1)); muziek *= (1 / (1 + 3.2 * np.clip(stemduk, 0, 1)))[:, None]
snel = sosfiltfilt(butter(1, 9, fs=SR, output='sos'), np.abs(droog).max(1)); ritme *= (1 / (1 + 5 * np.clip(snel, 0, .5)))[:, None]
mix = droog + ritme + galm * .8 + muziek; mix = mix - .35 * (mix - sosfiltfilt(butter(1, 6500, fs=SR, output='sos'), mix, axis=0)); print('piek voor limiter', np.abs(mix).max().round(2)); mix[int(EINDE * SR):] = 0; mix = mix[:int(EINDE * SR)]
(F / "band.f32").write_bytes(mix.astype("<f4").tobytes())       # geen automatische normalisatie: stil moet stil blijven
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", str(F / "band.f32"), "-af", "volume=-1.5dB,alimiter=limit=0.86:attack=4:release=90:level=false", str(F / "band.wav")], check=True); (F / "band.f32").unlink()
(F / "tijdlijn.json").write_text(json.dumps(lijn, ensure_ascii=False))
for k in ("gekozen", "hamer", "vraag", "hoor1", "koor", "hoorniet", "m0", "h0", "h11", "thuis", "s1", "s4", "vol", "uit", "niemand", "stof", "alles", "titel", "slottril", "neem", "einde"): print(f"{k:9} {lijn[k]['t']:7.2f}  {lijn[k].get('duur', 0)}")

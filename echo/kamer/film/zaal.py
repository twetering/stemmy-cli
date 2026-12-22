"""De zaal van de film: dezelfde plattegrond als de ervaring (hoefijzer rond C, spreekgestoelte op de oorsprong, voorzitter en
publieke tribune erachter), maar nu echt gebouwd: tafelbladen, treden, stoelen, microfoons, lamellen, een plafond van ringen.

  venv/bin/python echo/kamer/film/zaal.py
Uit: data/film/model/zaal.net/.stof (alles), katheder.net/.stof (fijn, voor dichtbij), stoel.net/.stof, plaatsen.json
Meters, y omhoog. Net: losse driehoeken met eigen normalen (vlakke belichting, scherpe randen).
"""
import json
from pathlib import Path

import numpy as np

UIT = Path(__file__).resolve().parent.parent / "data" / "film" / "model"
UIT.mkdir(parents=True, exist_ok=True)
CZ, ARM = -6.5, 3.2
RIJEN, STAP = [4.9, 6.1, 7.3, 8.5, 9.7, 10.9], .40
rng = np.random.default_rng(7)


def pad(r, n=140):
    """hoefijzer: rechte arm, halve cirkel, rechte arm → punten (x, z), richting naar het midden, afgelegde weg"""
    L = 2 * ARM + np.pi * r; d = np.linspace(0, L, n); x, z, nx, nz = (np.empty(n) for _ in range(4))
    for i, s in enumerate(d):
        if s < ARM: x[i], z[i], nx[i], nz[i] = -r, CZ + ARM - s, 1, 0
        elif s < ARM + np.pi * r:
            a = np.pi - (s - ARM) / r; x[i], z[i], nx[i], nz[i] = r * np.cos(a), CZ - r * np.sin(a), -np.cos(a), np.sin(a)
        else: x[i], z[i], nx[i], nz[i] = r, CZ + s - ARM - np.pi * r, -1, 0
    return x, z, nx, nz, d


class Bouw:
    def __init__(s): s.t = []; s.g = []                       # driehoeken en hoe dicht het stof erop ligt
    def tri(s, T, gew=1.): T = np.asarray(T, "f4").reshape(-1, 3, 3); s.t.append(T); s.g.append(np.full(len(T), gew, "f4"))
    def vlak(s, a, b, c, d, gew=1.): s.tri([[a, b, c], [a, c, d]], gew)

    def blok(s, x0, x1, y0, y1, z0, z1, gew=1., schuin=.012):
        """doos met afgeschuinde randen (die vangen het licht)"""
        h = min(schuin, (x1 - x0) / 3, (y1 - y0) / 3, (z1 - z0) / 3); lo, hi = np.array([x0, y0, z0]), np.array([x1, y1, z1]); mid, half = (lo + hi) / 2, (hi - lo) / 2
        for as_ in range(3):
            u, v = (as_ + 1) % 3, (as_ + 2) % 3
            for sg in (-1, 1):
                def P(a, b, i=0): p = np.zeros(3); p[as_] = sg * (half[as_] - i); p[u] = a; p[v] = b; return p + mid
                U, W = half[u] - h, half[v] - h
                q = [P(-U, -W), P(U, -W), P(U, W), P(-U, W)]; s.vlak(*(q if sg > 0 else q[::-1]), gew)
                for sv in (-1, 1):                              # schuine randen: elke rand één keer
                    if True:
                        a, b = P(-U, sv * W), P(U, sv * W); c, d = P(U, sv * half[v], h), P(-U, sv * half[v], h); q = [a, b, c, d]
                        s.vlak(*(q if sg * sv < 0 else q[::-1]), gew * 1.6)

    def veeg(s, prof, pts, nrm, gew=1., dicht=False, y=0.):
        """profiel [(naar het midden, hoogte)] langs een pad vegen"""
        prof = np.asarray(prof, float); P = np.stack([np.stack([pts[0] + nrm[0] * a, np.full(len(pts[0]), y + h), pts[1] + nrm[1] * a], 1) for a, h in prof], 1)
        for j in range(len(prof) - 1):
            a, b, c, d = P[:-1, j], P[1:, j], P[1:, j + 1], P[:-1, j + 1]
            s.tri(np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)]), gew)
        if dicht:
            for k in (0, -1):
                m = P[k].mean(0); s.tri([[m, P[k, j], P[k, j + 1]] for j in range(len(prof) - 1)], gew)

    def buis(s, pts, r, zij=10, gew=1.):
        pts = np.asarray(pts, float); r = np.broadcast_to(r, len(pts)); T = np.gradient(pts, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-9
        ref = np.array([1., 0, 0]) if abs(T[0, 0]) < .8 else np.array([0, 1., 0]); ringen = []
        for p, t, q in zip(pts, T, r):
            a = np.cross(t, ref); a /= np.linalg.norm(a); b = np.cross(t, a); w = np.linspace(0, 2 * np.pi, zij + 1)
            ringen.append(p + q * (np.cos(w)[:, None] * a + np.sin(w)[:, None] * b))
        R = np.array(ringen); a, b, c, d = R[:-1, :-1], R[1:, :-1], R[1:, 1:], R[:-1, 1:]
        s.tri(np.concatenate([np.stack([a, b, c], 2).reshape(-1, 3, 3), np.stack([a, c, d], 2).reshape(-1, 3, 3)]), gew)

    def draai(s, prof, c, zij=28, gew=1., as_=(0, 1, 0)):
        """omwentelingslichaam: [(straal, langs de as)] rond een as door c"""
        as_ = np.array(as_, float); as_ /= np.linalg.norm(as_); c = np.array(c, float); prof = np.asarray(prof, float)
        s.buis(c + prof[:, 1:2] * as_ + np.linspace(0, 1e-6, len(prof))[:, None] * as_, prof[:, 0], zij, gew) if False else None
        ref = np.array([1., 0, 0]) if abs(as_[0]) < .8 else np.array([0, 1., 0]); a = np.cross(as_, ref); a /= np.linalg.norm(a); b = np.cross(as_, a)
        w = np.linspace(0, 2 * np.pi, zij + 1); R = c + prof[:, None, 1:2] * as_ + prof[:, None, :1] * (np.cos(w)[None, :, None] * a + np.sin(w)[None, :, None] * b)
        p, q, r, t = R[:-1, :-1], R[1:, :-1], R[1:, 1:], R[:-1, 1:]
        s.tri(np.concatenate([np.stack([p, q, r], 2).reshape(-1, 3, 3), np.stack([p, r, t], 2).reshape(-1, 3, 3)]), gew)

    def schrijf(s, naam, punten, keer=None):
        T = np.concatenate(s.t); G = np.concatenate(s.g); N = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); opp = np.linalg.norm(N, axis=1); ok = opp > 1e-9; T, G, N, opp = T[ok], G[ok], N[ok], opp[ok]
        N /= opp[:, None]                                          # de shader belicht beide kanten: richting maakt niet uit
        V = np.concatenate([T.reshape(-1, 3), np.repeat(N, 3, 0), np.ones((len(T) * 3, 1)), np.zeros((len(T) * 3, 1))], 1).astype("<f4")
        (UIT / f"{naam}.net").write_bytes(np.array([len(V), 0], "<u4").tobytes() + V.tobytes())
        k = rng.choice(len(T), punten, p=opp * G / (opp * G).sum()); a, b = rng.random((2, punten, 1)); m = a + b > 1; a, b = np.where(m, 1 - a, a), np.where(m, 1 - b, b)
        S = T[k, 0] + a * (T[k, 1] - T[k, 0]) + b * (T[k, 2] - T[k, 0])
        P = np.concatenate([S, N[k], np.ones((punten, 1)), np.zeros((punten, 1))], 1).astype("<f4"); (UIT / f"{naam}.stof").write_bytes(P.tobytes())
        print(f"✓ {naam:10} {len(T):7d} driehoeken · {punten} stof")


def zaal():
    b = Bouw(); pl = {"lid": [], "kabinet": [], "voorzitter": [], "tribune": [], "interruptie": []}
    # vloer: ringen van ingelegd hout, zodat stappen iets hebben om over te lopen
    for r0, r1 in [(i * .55, i * .55 + .535) for i in range(0, 34)]:
        n = max(16, int(r1 * 14)); w = np.linspace(0, 2 * np.pi, n + 1); o = lambda r, h=0.: np.stack([r * np.cos(w), np.full(n + 1, h), CZ + 2 + r * np.sin(w)], 1)
        A, B = o(r0), o(r1); b.tri(np.concatenate([np.stack([A[:-1], B[:-1], B[1:]], 1), np.stack([A[:-1], B[1:], A[1:]], 1)]), .5)
        C, D = o(r1), o(r1 + .015, -.02); b.tri(np.concatenate([np.stack([C[:-1], D[:-1], D[1:]], 1), np.stack([C[:-1], D[1:], C[1:]], 1)]), 2.)
    # rijen: trede, tafel met een lip en een paneel eronder; vier gangpaden
    gang = np.array([.17, .39, .61, .83])
    for ri, r in enumerate(RIJEN):
        y = ri * STAP
        x, z, nx, nz, d = pad(r + .62, 160); b.veeg([(1.2, y), (1.2, y + .02), (1.17, y + .03), (0, y + .03), (-.02, y + .02), (-.02, y - STAP)][::-1] if 0 else [(1.2, y - STAP), (1.2, y - .02), (1.17, y), (-.02, y)], (x, z), (nx, nz), .8)
        x, z, nx, nz, d = pad(r - .55, 480); f = d / d[-1]
        stuk = np.searchsorted(gang, f)
        breed = .62 / d[-1]
        for k in range(5):
            m = (stuk == k) & (np.min(np.abs(f[:, None] - gang[None]), 1) > breed)
            if m.sum() < 4: continue
            b.veeg([(.0, y + .02), (.03, y + .02), (.03, y + .66), (.09, y + .70), (.10, y + .735), (.085, y + .755), (-.42, y + .775), (-.435, y + .765), (-.435, y + .735), (.0, y + .72), (.0, y + .02)], (x[m], z[m]), (nx[m], nz[m]), 1.25, True)
            # dunne ribben op het paneel
            for i in np.where(m)[0][3:-3:2]:
                p = np.array([x[i] + nx[i] * .036, 0, z[i] + nz[i] * .036]); t = np.array([-nz[i], 0, nx[i]]) * .012
                b.vlak(p - t + [0, y + .06, 0], p + t + [0, y + .06, 0], p + t + [nx[i] * .014, y + .62, nz[i] * .014], p - t + [nx[i] * .014, y + .62, nz[i] * .014], 1.5)
        n = round(150 * (r + 1.) / sum(q + 1. for q in RIJEN)); xx, zz, ax, az, dd = pad(r + .1, 900); ff = dd / dd[-1]
        goed = np.min(np.abs(ff[:, None] - gang[None]), 1) > .78 / dd[-1]; idx = np.where(goed & (ff > .012) & (ff < .988))[0]
        for i in idx[np.linspace(0, len(idx) - 1, n).round().astype(int)]:
            pl["lid"].append([xx[i], y, zz[i], float(np.arctan2(ax[i], az[i]))])
            # bureaumicrofoon en papier
            e = np.array([ax[i], 0, az[i]]); s_ = np.array([-az[i], 0, ax[i]]); o = np.array([xx[i], y + .77, zz[i]]) + e * .5 + s_ * .17
            w = np.linspace(0, 1, 8); b.buis(o + np.outer(w, [0, .3, 0]) - np.outer(w ** 2 * .12, e), .0045, 5, 3.); b.buis([o + [0, .30, 0] - e * .12, o + [0, .325, 0] - e * .165], [.011, .013], 6, 3.)
            if rng.random() < .75:
                q = np.array([xx[i], y + .782, zz[i]]) + e * (.36 + .05 * rng.random()) - s_ * (.02 + .1 * rng.random()); g = rng.normal(0, .25); u, v = np.cos(g) * s_ + np.sin(g) * e, -np.sin(g) * s_ + np.cos(g) * e
                b.vlak(q - u * .105 - v * .15, q + u * .105 - v * .15, q + u * .105 + v * .15, q - u * .105 + v * .15, 2.)
    # vak K: het kabinet, aan weerszijden van het gestoelte
    for sx in (-1, 1):
        for i in range(6):
            pl["kabinet"].append([sx * (2.5 + i * .68), .0, 1.25, np.pi])
        x0, x1 = sorted((sx * 2.1, sx * 6.3)); b.blok(x0, x1, .72, .77, .45, .95); b.blok(x0, x1, .03, .72, .47, .52)
        for i in range(24): xq = x0 + .1 + i * .174; b.blok(xq, xq + .03, .05, .7, .445, .47, 1.5, .004)
    # voorzitter: een verhoging met een brede, licht gebogen tafel
    for i, h in enumerate((.35, .7, 1.05)): b.blok(-3.0 + i * .18, 3.0 - i * .18, h - .35, h, 2.15 + i * .3, 5.0)
    t = np.linspace(-1, 1, 40); px, pz = t * 2.3, 3.05 + .28 * t ** 2; nrm = np.stack([-.56 * t / 2.3, -np.ones(40)], 0); nrm /= np.linalg.norm(nrm, axis=0)
    b.veeg([(0, 1.05), (.04, 1.05), (.04, 1.78), (.12, 1.83), (.12, 1.87), (-.45, 1.89), (-.45, 1.85), (0, 1.83), (0, 1.05)], (px, pz), nrm, 1.3, True)
    for i in range(0, 40): b.blok(px[i] - .012, px[i] + .012, 1.08, 1.76, pz[i] - .075, pz[i] - .04, 1.5, .003)
    for dx in (-1.15, 0, 1.15): pl["voorzitter"].append([dx, 1.05, 3.62, np.pi])
    b.blok(.33, .40, 1.89, 1.93, 3.02, 3.2, 3.)                       # het blokje waar de hamer op slaat
    # interruptiemicrofoons, in een boog voor het gestoelte
    for a in (-46, -16, 16, 46):
        w = np.radians(a); p = np.array([2.7 * np.sin(w), 0, -2.7 * np.cos(w)]); pl["interruptie"].append([*p.tolist(), float(np.arctan2(-p[0], -p[2]))])
        b.draai([(.0, .03), (.19, .025), (.2, 0.)], p, 24, 2.); b.buis([p, p + [0, 1.05, 0]], .022, 10, 2.); u = -p / np.linalg.norm(p)
        b.blok(p[0] - .15, p[0] + .15, 1.05, 1.08, p[2] - .1, p[2] + .1, 2.); q = p + [0, 1.08, 0]; w2 = np.linspace(0, 1, 12)
        b.buis(q + np.outer(w2, [0, .33, 0]) - np.outer(w2 ** 2 * .14, u), .006, 7, 3.); b.buis([q + [0, .33, 0] - u * .14, q + [0, .36, 0] - u * .2], [.014, .017], 8, 3.)
    # publieke tribune: boven en achter de voorzitter, steil oplopend, met een balustrade
    TR = 9
    for k in range(TR):
        y, z = 4.6 + k * .52, 5.4 + k * .92; br = 9.2 + k * .55; t = np.linspace(-1, 1, 70); px, pz = t * br, z - 1.5 * t ** 2 * (1 + k * .04)
        nrm = np.stack([3. * t / br, -np.ones(70)], 0); nrm /= np.linalg.norm(nrm, axis=0)
        b.veeg([(.46, y - .52), (.46, y - .01), (.44, y), (-.46, y)], (px, pz), nrm, .8)
        b.veeg([(-.33, y + .42), (-.29, y + .95), (-.33, y + .97), (-.37, y + .42)], (px, pz), nrm, 1.)      # rugleuning, doorlopend
        n = 26 + k * 2
        for i in range(n):
            u = -1 + 2 * (i + .5) / n + rng.normal(0, .004); xq = u * br * .97
            pl["tribune"].append([xq, y, z - 1.5 * u * u * (1 + k * .04) + .12, float(np.pi + np.arctan2(3. * u, br) * -.6 + rng.normal(0, .07))])
    t = np.linspace(-1, 1, 90); px, pz = t * 9.4, 4.72 - 1.5 * t ** 2; nrm = np.stack([3. * t / 9.4, -np.ones(90)], 0); nrm /= np.linalg.norm(nrm, axis=0)
    b.veeg([(0, 3.7), (.12, 3.66), (.14, 4.0), (.12, 5.05), (.18, 5.12), (.16, 5.18), (-.1, 5.18), (-.1, 5.1), (0, 5.05), (0, 4.6)], (px, pz), nrm, 1.3)
    for i in range(0, 90): q = np.array([px[i] + nrm[0, i] * .13, 0, pz[i] + nrm[1, i] * .13]); b.blok(q[0] - .015, q[0] + .015, 4.05, 5.0, q[2] - .02, q[2] + .02, 1.5, .004)
    # wand: hoge lamellen rondom, en boven het plafond van ringen
    x, z, nx, nz, d = pad(12.6, 230)
    b.veeg([(0, 0), (0, 12.5)], (x, z), (nx, nz), .35)
    for i in range(0, 230):
        h = 11.2 + .9 * np.sin(i * .37) * np.sin(i * .11); p = np.array([x[i], 0, z[i]]); n_ = np.array([nx[i], 0, nz[i]]); t_ = np.array([-nz[i], 0, nx[i]]) * .035
        a, c = p + t_, p - t_; b.vlak(a + n_ * .04, a + n_ * .34, a + n_ * .34 + [0, h, 0], a + n_ * .04 + [0, h, 0], .9); b.vlak(c + n_ * .04, c + n_ * .34, c + n_ * .34 + [0, h, 0], c + n_ * .04 + [0, h, 0], .9)
        b.vlak(a + n_ * .34, c + n_ * .34, c + n_ * .34 + [0, h, 0], a + n_ * .34 + [0, h, 0], 2.)
    for sx in (-1, 1):                                                  # zijwanden naast de tribune
        for i in range(28): zz = -3.3 + i * .55; b.blok(sx * 12.6 - .03, sx * 12.6 + .03, 0, 11.5, zz, zz + .3, .7)
    for i, r in enumerate((2.2, 3.7, 5.2, 6.7, 8.2, 9.7, 11.2)):
        w = np.linspace(0, 2 * np.pi, 150); y = 11.6 - .16 * i; px, pz = r * np.cos(w), CZ + 1.5 + r * np.sin(w); nrm = np.stack([-np.cos(w), -np.sin(w)], 0)
        b.veeg([(-.14, 0), (.14, 0), (.16, .03), (.16, .5), (-.16, .5), (-.16, .03), (-.14, 0)], (px, pz), nrm, 1.1, y=y)
    for i in range(48):
        w = 2 * np.pi * i / 48; p = lambda r, h: np.array([r * np.cos(w), h, CZ + 1.5 + r * np.sin(w)]); s_ = np.array([-np.sin(w), 0, np.cos(w)]) * .03; b.vlak(p(2.2, 12.1) - s_, p(2.2, 12.1) + s_, p(11.2, 11.2) + s_, p(11.2, 11.2) - s_, .8)
    b.schrijf("zaal", 2600000); (UIT / "plaatsen.json").write_text(json.dumps(pl)); print({k: len(v) for k, v in pl.items()})


def katheder():
    """het spreekgestoelte met de microfoon: fijn genoeg om er met de camera bijna tegenaan te staan"""
    b = Bouw(); y0 = np.linspace(0, 1, 24); br = .30 + .05 * y0 ** 2; di = .17 + .03 * y0
    for i in range(23):                                                 # een voet die naar boven uitloopt, met verticale lamellen
        for k in range(26):
            u0, u1 = -1 + 2 * k / 26 + .012, -1 + 2 * (k + 1) / 26 - .012; bol_ = lambda u: -.16 * np.sqrt(max(0, 1 - u * u * .8)) - .1
            h0, h1 = y0[i] * 1.02, y0[i + 1] * 1.02
            b.vlak([u0 * br[i], h0, bol_(u0) - .02 * y0[i]], [u1 * br[i], h0, bol_(u1) - .02 * y0[i]], [u1 * br[i + 1], h1, bol_(u1) - .02 * y0[i + 1]], [u0 * br[i + 1], h1, bol_(u0) - .02 * y0[i + 1]])
        for s in (-1, 1): b.vlak([s * br[i], y0[i] * 1.02, -.17], [s * br[i], y0[i] * 1.02, .12], [s * br[i + 1], y0[i + 1] * 1.02, .12], [s * br[i + 1], y0[i + 1] * 1.02, -.17])
    # leesvlak: schuin, met een opstaande rand
    def lv(x, d, h=0.): return [x, 1.13 - .30 * (d + .28) + h, d]
    for a, c, e, f, h in [(-.40, .40, -.30, .20, 0)]:
        b.vlak(lv(a, e), lv(c, e), lv(c, f), lv(a, f), 1.5); b.vlak(lv(a, e, -.035), lv(c, e, -.035), lv(c, f, -.035), lv(a, f, -.035)); b.vlak(lv(a, e), lv(c, e), lv(c, e, -.035), lv(a, e, -.035), 3); b.vlak(lv(a, f), lv(c, f), lv(c, f, -.035), lv(a, f, -.035), 3)
        for s in (a, c): b.vlak(lv(s, e), lv(s, f), lv(s, f, -.035), lv(s, e, -.035), 3)
    for q in range(3): dx = .012 * q; b.vlak(lv(-.15 + dx, -.2, .003 + q * .001), lv(.06 + dx, -.21, .003 + q * .001), lv(.07 + dx, .1, .003 + q * .001), lv(-.14 + dx, .11, .003 + q * .001), 2)
    # zwanenhals: een spiraal van ringetjes, dan de kop met gaas en een ring van licht
    n = 90; t = np.linspace(0, 1, n); hals = np.stack([.0 + 0 * t, 1.145 + .30 * np.sin(t * np.pi / 2) ** 1.1, -.24 + .06 * t + .13 * t ** 2.6], 1)
    b.buis(hals, .0048 + .0009 * (np.arange(n) % 2), 18, 14.)
    b.draai([(0, .012), (.026, .012), (.03, .006), (.031, 0)], [0, 1.137, -.24], 40, 12.)
    e = hals[-1]; r = np.array([0, .42, .9]); r /= np.linalg.norm(r)
    b.draai([(.006, 0), (.0105, .004), (.0115, .012), (.0115, .034), (.0135, .036), (.0135, .041), (.0115, .043)], e, 44, 22., r)
    for k in range(9): a = .043 + k * .0036; b.draai([(.0118, a), (.0128, a + .0008), (.0128, a + .002), (.0118, a + .0028)], e, 44, 26., r)
    b.draai([(.0128, .0755), (.0122, .080), (.0100, .0845), (.0062, .0875), (.0, .0885)], e, 44, 26., r)
    k = e + r * .0385; print("ring", k.round(4).tolist(), "kop", (e + r * .088).round(4).tolist())
    b.schrijf("katheder", 620000)


def stoel():
    """draaistoel met een hoge, omsluitende schelp"""
    b = Bouw(); u, v = np.linspace(-1, 1, 22), np.linspace(0, 1, 18)
    def schelp(o): return np.array([[[(.27 + .03 * w) * np.sin(q * 1.35) * (1 - .18 * w ** 4), .46 + .62 * w, -.02 - .25 * np.cos(q * 1.35) * (1 + .12 * w) - .06 * w + o * np.cos(q)] for q in u] for w in v])
    for o in (0, -.035):
        P = schelp(o); a, c, d, e = P[:-1, :-1], P[1:, :-1], P[1:, 1:], P[:-1, 1:]; b.tri(np.concatenate([np.stack([a, c, d], 2).reshape(-1, 3, 3), np.stack([a, d, e], 2).reshape(-1, 3, 3)]), 1.)
    A, B = schelp(0), schelp(-.035)
    for x, y in ((A[-1], B[-1]), (A[:, 0], B[:, 0]), (A[:, -1], B[:, -1])): b.tri(np.concatenate([np.stack([x[:-1], y[:-1], y[1:]], 1), np.stack([x[:-1], y[1:], x[1:]], 1)]), 4.)
    b.blok(-.25, .25, .40, .47, -.2, .26, 1., .03); b.buis([[0, .05, 0], [0, .4, 0]], .03, 10); b.draai([(0, .05), (.22, .03), (.24, .0)], [0, 0, 0], 20)
    b.schrijf("stoel", 9000)


zaal(); katheder(); stoel()

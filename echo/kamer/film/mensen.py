"""De mensen van de film: gebeeldhouwd uit afstandsvelden (SDF), gemesht met OpenVDB in Blender.

Niemand lijkt op iemand: anonieme koppen, dichte ogen. Elk model levert een net (om licht en schaduw te vangen) en een
wolk van punten met normaal en 'ao' (hoe diep iets in een plooi of oogkas ligt).

  /Applications/Blender.app/Contents/MacOS/Blender -b --python echo/kamer/film/mensen.py -- [naam ...]

Uit: echo/kamer/data/film/model/<naam>.net / <naam>.stof  (float32: x y z nx ny nz ao w; het net als losse driehoeken-index erbij)
w: 0 lijf · 1 kaak (gaat open bij spreken) · 2/3 linker/rechter onderarm (klappen)
Maten in cm, y omhoog, het gezicht kijkt naar +z.
"""
import sys
from pathlib import Path

import numpy as np
import openvdb

UIT = Path(__file__).resolve().parent.parent / "data" / "film" / "model"
UIT.mkdir(parents=True, exist_ok=True)
A = np.array


# ── bouwstenen ──
def norm(p): return np.sqrt((p * p).sum(-1))
def bol(p, c, r): return norm(p - A(c, "f4")) - r


def ei(p, c, r, draai=None):
    """ellipsoïde (benaderde afstand); draai = (as, graden)"""
    q = p - A(c, "f4")
    if draai: q = q @ rot(*draai)
    r = A(r, "f4"); k0 = norm(q / r); k1 = norm(q / (r * r)) + 1e-6
    return k0 * (k0 - 1) / k1


def rot(as_, gr):
    a = np.radians(gr); c, s = np.cos(a), np.sin(a)
    return A({"x": [[1, 0, 0], [0, c, -s], [0, s, c]], "y": [[c, 0, s], [0, 1, 0], [-s, 0, c]], "z": [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[as_], "f4")


def staaf(p, a, b, ra, rb=None):
    """capsule die van dikte ra naar rb loopt"""
    rb = ra if rb is None else rb
    a, b = A(a, "f4"), A(b, "f4"); ba = b - a
    h = np.clip(((p - a) @ ba) / (ba @ ba), 0, 1)
    return norm(p - a - h[..., None] * ba) - (ra + (rb - ra) * h)


def blok(p, c, h, r=0.):
    q = np.abs(p - A(c, "f4")) - (A(h, "f4") - r)
    return norm(np.maximum(q, 0)) + np.minimum(q.max(-1), 0) - r


def en(a, b, k):
    """zacht samenvoegen"""
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * .25


def uit(a, b, k):
    """b zacht uit a halen"""
    h = np.maximum(k - np.abs(-b - a), 0) / k
    return np.maximum(a, -b) + h * h * k * .25


def glad(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def spiegel(p): q = p.copy(); q[..., 0] = np.abs(q[..., 0]); return q


# ── een hoofd: oorsprong tussen de oren, 23 cm hoog ──
def hoofd(p, kaak=1., neus=1., haar="kort", bril=False, open_=0., smal=1., leeftijd=0.):
    q = p.copy(); q[..., 0] /= smal
    s = spiegel(q)
    d = ei(q, (0, 4.3, -1.5), (7.3, 8.2, 9.3))                              # schedel
    d = en(d, ei(q, (0, 4.4, 3.4), (6.2, 6.0, 5.0)), 3.)                    # voorhoofd
    d = en(d, ei(q, (0, -2.6, 2.6), (5.7 * (.6 + .4 * kaak), 8.4, 6.3)), 3.)
    d = en(d, staaf(s, (4.7 * kaak, -4.8, -.4), (1.7, -9.7, 6.4), 1.7, 1.5), 3.6)           # kaaklijn
    d = en(d, ei(s, (3.3, -3.9, 4.6), (2.7 * kaak, 4.0, 3.3)), 3.)                          # wang
    d = en(d, ei(q, (0, -9.8, 7.0), (2.1 * kaak, 1.6, 1.6)), 2.4)                            # kin
    d = en(d, ei(s, (4.5, -1.0, 5.6), (1.9, 1.2, 2.0), ("y", -30)), 3.2)                     # jukbeen
    d = en(d, staaf(s, (1.0, 2.3, 8.35), (4.9, 2.55, 6.1), .8, .7), 2.)                      # wenkbrauwboog
    d = uit(d, ei(s, (3.2, .55, 9.5), (2.35, 1.45, 1.9)), 1.9)                               # oogkas
    d = en(d, bol(s, (3.15, .25, 6.35), 1.68), .3)                                           # oogbol, dicht
    plooi = np.abs(s[..., 1] - (-.55 + .06 * (s[..., 0] - 3.15) ** 2)) - .05                 # de naad van de oogleden
    d = uit(d, np.maximum(np.maximum(plooi, np.abs(s[..., 0] - 3.15) - 1.6), 6.4 - s[..., 2]), .2)
    n = staaf(q, (0, 2.0, 8.3), (0, -2.6 * neus, 10.3 + .5 * neus), .6, .78)                  # neus
    n = en(n, bol(q, (0, -2.9 * neus, 10.55 + .5 * neus), .84), .8)
    n = en(n, ei(s, (1.05, -3.2 * neus, 9.7), (.62, .66, 1.0)), .75)
    d = en(d, n, 1.25)
    d = uit(d, ei(s, (.6, -3.95 * neus, 10.1), (.3, .4, .65)), .25)                         # neusgaten
    d = uit(d, staaf(s, (2.3, -3.7, 8.9), (3.5, -6.4, 7.7), .1), 1.0 + leeftijd)            # neus-lippenplooi
    d = en(d, ei(q, (0, -6.3, 7.1), (3.0, 2.5, 2.1)), 1.8)                                  # mondgebied
    lq = s.copy(); lq[..., 2] += .1 * lq[..., 0] ** 2; lq[..., 1] += .05 * lq[..., 0] ** 1.5   # lippen buigen mee met het gezicht
    d = uit(d, staaf(q, (0, -4.5, 9.6), (0, -5.25, 9.5), .15), .55)                         # philtrum
    d = en(d, ei(lq, (.62, -5.85, 8.72), (1.55, .42, .62), ("z", -9)), .5)                  # bovenlip
    d = en(d, ei(lq, (0, -7.0 - open_, 8.6), (1.75, .56, .72)), .55)                        # onderlip
    d = uit(d, ei(lq, (0, -8.15, 9.0), (1.8, .4, .6)), 1.)                                  # onder de lip
    mond = ei(lq, (0, -6.38 - open_ * .45, 8.8), (2.15, .07 + open_ * .55, 2.2))
    d = uit(d, mond, .25)
    # oren
    o = ei(s, (7.35, -.6, -1.3), (.7, 2.9, 1.75), ("x", 12))
    o = uit(o, ei(s, (8.0, -.1, -.9), (.5, 1.9, .95), ("x", 12)), .4)
    d = en(d, o, .7)
    # hals
    h = staaf(q, (0, -6.5, -2.8), (0, -21, -4.8), 4.9 * (.5 + .5 * kaak), 5.5 * (.5 + .5 * kaak))
    h = en(h, staaf(s, (4.9, -4.5, -2.6), (1.5, -19.5, -.1), 1.15), 2.4)
    if kaak > .95: h = en(h, bol(q, (0, -13.0, 1.5), .9), 2.)
    d = en(d, h, 2.4)
    # haar: een schil om de schedel; de lokken stralen uit vanaf de kruin
    if haar != "kaal":
        fi = np.arctan2(q[..., 0], q[..., 2] + 3.4); st = np.sqrt(q[..., 0] ** 2 + (q[..., 2] + 3.4) ** 2)
        fk = fi * 23 + 1.3 * np.sin(q[..., 1] * .33 + fi * 5)
        lok = (.17 * np.sin(fk) + .09 * np.sin(fk * 2.3 + 1.7)) * glad(.5, 4.5, st)
        c = ei(q, (0, 4.9, -1.3), (8.0, 8.7, 10.5))
        grens = 5.6 - np.clip(-q[..., 2] + 4.4, 0, 9) * 1.05 + .3 * np.sin(fi * 9)            # haarlijn: hoog voor, laag achter
        if haar == "scheiding":
            c = en(c, ei(q, (1.6, 9.4, 3.4), (6.6, 3.7, 5.8), ("z", 9)), 2.5); lok = lok * 1.5
        if haar in ("kort", "scheiding"):
            dun = .85 * glad(3.4, 0, q[..., 1] - grens) * glad(-2, 5, q[..., 2])                   # naar het voorhoofd toe steeds dunner
            k = np.maximum(c + lok + dun, (grens + .5 * np.sin(fi * 5 + 1) - q[..., 1]) * .7)
        if haar == "bob":
            c = en(c, ei(s, (5.4, -2.6, -1.8), (3.0, 8.8, 7.2)), 3.5)
            gezicht = ei(q, (0, -2.4, 9.8), (5.9, 8.9, 8.2))
            k = uit(np.maximum(c + lok * 1.6, -10.4 - q[..., 1] + .35 * np.sin(fi * 14)), gezicht, 1.)
        if haar == "lang":
            c = en(c, ei(s, (5.0, -8.6, -3.4), (3.4, 15., 5.8)), 3.5)
            gezicht = ei(q, (0, -3.7, 10.6), (5.8, 11.0, 8.8))
            k = uit(np.maximum(c + lok * 1.9, -23. - q[..., 1]), gezicht, 1.)
        if haar == "knot":
            k = np.maximum(c + .15 + lok * .7, (grens - .8 - q[..., 1]) * .7)
            k = en(k, ei(q, (0, 9.8, -9.2), (4.0, 3.7, 3.7)) + lok, 1.2)
        d = en(d, k, .4)
    if bril:
        x, y, z = s[..., 0] - 3.3, s[..., 1] - .1, s[..., 2] - 9.0 + .055 * s[..., 0] ** 2 * .9
        ring = np.sqrt((np.sqrt((x / 1.16) ** 2 + y ** 2) - 2.0) ** 2 + z ** 2) - .17
        br = staaf(s, (0, .7, 9.4), (1.1, .5, 9.0), .15); poot = staaf(s, (5.6, .8, 7.7), (7.7, 1.4, -1.6), .16)
        d = np.minimum(d, np.minimum(ring, np.minimum(br, poot)))
    return d


# ── een lijf: pak of blouse; oorsprong op de vloer ──
def lijf(p, stand="zit", pak=True, breed=1., armen="tafel", variant=0):
    s = spiegel(p); sch = 100. if stand == "zit" else 146.        # schouderhoogte
    q = p - A((0, sch, 0), "f4"); sq = spiegel(q)
    d = ei(q, (0, -14, .4), (18.4 * breed, 18, 11.6))              # borst
    d = en(d, ei(q, (0, -36, 1.2), (14.6 * breed, 20, 11.)), 7.)
    d = en(d, staaf(sq, (0, -1.6, -2.6), (18.2 * breed, -4.4, -2.4), 5.4, 5.0), 4.)
    d = en(d, staaf(sq, (0, 3.6, -4.2), (10., -.6, -3.2), 4.9, 4.2), 4.)   # monnikskap
    d = en(d, bol(sq, (19.6 * breed, -6.4, -2.4), 5.0), 5.)          # schouderkop
    if stand == "zit":
        d = en(d, ei(q, (0, -52, 2), (17.5 * breed, 9, 14)), 6.)
        d = en(d, staaf(s, (8.5, 49, 6), (10.5, 49, 44), 8.2, 6.4), 3.)
        d = en(d, staaf(s, (10.5, 48, 44), (10.5, 9, 40), 5.8, 4.6), 2.)
        d = en(d, ei(s, (10.8, 4, 46), (4.6, 4., 12)), 2.)
    else:
        d = en(d, ei(q, (0, -52, .6), (16.6 * breed, 13, 11.6)), 6.)
        d = en(d, staaf(s, (8.6, 88, 0), (10.2, 48, 1.5), 8.4, 6.4), 4.)
        d = en(d, staaf(s, (10.2, 48, 1.5), (10.8, 8, -1), 6.2, 5.0), 2.)
        d = en(d, ei(s, (11.4, 4., 5), (4.8, 4., 13)), 2.)
    if pak and stand == 'sta': d = d - 1.1 * glad(-64, -63, q[..., 1]) * glad(-20, -45, q[..., 1])     # de zoom van het jasje
    # armen
    SCH = A((20.6 * breed, sch - 7.5, -2.4))
    doel = {"tafel": ((25.5, sch - 27, 9), (13.5, sch - 21.5, 36)), "katheder": ((29.5, sch - 29, 7), (25.5, sch - 37, 34)),
            "klap": ((24., sch - 27, 9), (6.8, sch - 10, 29)), "hang": ((23.5, sch - 30, -4), (24.5, sch - 56, 3))}[armen]
    El, Po = A(doel[0], "f4"), A(doel[1], "f4")
    arm = staaf(s, SCH, El, 5.2, 4.5); onder = staaf(s, El, Po, 4.5, 3.4)
    vouw = .28 * np.sin((s @ A((.5, .9, .4), "f4")) * 1.25) * np.exp(-norm(s - El) / 9) + .16 * np.sin((s @ A((-.3, .8, .7), "f4")) * .9 + variant)
    arm = en(arm, onder, 2.2) + vouw
    rich = (Po - El) / np.linalg.norm(Po - El)
    ha = hand(s, Po + rich * 1.5, rich, armen)
    # jas: revers, overhemd, das
    x, y, z = np.abs(q[..., 0]), q[..., 1], q[..., 2]
    voor = glad(0, 5, z)
    if pak:
        vrand = np.clip((y + 33) / 33, 0, 1) * 7.4                    # de V van het jasje
        hemd = glad(.5, -.5, x - vrand) * glad(-34, -32, y) * voor
        rev = glad(.4, -.4, x - vrand - 4.2 * np.clip(1 - np.abs(y + 14) / 22, 0, 1)) * glad(-.2, .4, x - vrand) * glad(-33, -30, y) * glad(3, 0, y) * voor
        inkeep = glad(.5, .1, np.abs(y + 6.5 + (x - 7) * .5)) * glad(6.5, 7.5, x)
        d = d + hemd * .9 - rev * .75 * (1 - inkeep)
        das = glad(.35, -.35, x - (1.5 + np.clip(-y, 0, 40) * .055)) * glad(-40, -38, y) * voor * (variant != 1)
        d = d - das * hemd * .85
        d = d + .35 * glad(.25, .05, np.abs(x - .0) + np.where(y < -33, 0, 9)) * voor        # sluiting
        d = en(d, ei(q, (0, -35.5, 12.6), (.8, .8, .5)), .1)
    else:
        d = d + .22 * np.sin(q[..., 1] * .55 + 1.5 * np.sin(q[..., 0] * .22)) * glad(-5, -20, y)
        d = d + .5 * glad(.7, 0, np.abs(x - np.clip(y + 12, 0, 20) * .5)) * voor * glad(-13, -9, y)
    d = en(d, arm, 3.2)
    # kraag
    kr = np.maximum(np.abs(ei(q, (0, 5.4, -4.0), (7.0, 5.6, 7.2), ("x", -14))) - .45, np.maximum(-(y - .8), y - 7.2 + z * .28))
    if pak: d = en(d, kr, .5)
    d = np.minimum(d, ha)
    return d, El, Po


def hand(s, c, r, armen):
    """handpalm met vier vingers en een duim; ligt plat (tafel), grijpt (katheder) of staat rechtop (klap)"""
    op = A((-.12, .8, .55)) if armen == "klap" else r * A((1, .15, 1)) + A((0, -.12, 0)); op = op / np.linalg.norm(op)
    zij = np.cross(op, A((1, 0, 0)) if armen == "klap" else A((0, 1, 0))); zij /= np.linalg.norm(zij)
    d = staaf(s, c - op * 2, c + op * 4.2, 2.3, 2.7)
    palm = np.cross(zij, op)
    d = np.maximum(d, np.abs((s - c) @ palm.astype("f4")) - 1.45)
    for i, (u, l) in enumerate([(-2.2, 6.2), (-.75, 7.4), (.75, 7.), (2.2, 5.6)]):
        a = c + op * 4.6 + zij * u; b = a + op * l * .55 + zij * u * .06; e = b + op * l * .45 - palm * (.9 if armen != "klap" else .15) * np.sign(palm[1] or 1)
        d = en(d, en(staaf(s, a, b, .92, .84), staaf(s, b, e, .84, .66), .3), .55)
    a = c + op * .6 + zij * -2.4; b = a + op * 3. - zij * 1.9
    return en(d, staaf(s, a, b, 1.15, .85), 1.)


# ── van veld naar net en stof ──
def maak(naam, f, lo, hi, vox, punten, w=None, schaal=.01, zaad=1, ao_ver=6.):
    lo, hi = A(lo, "f4"), A(hi, "f4"); n = np.ceil((hi - lo) / vox).astype(int)
    ax = [lo[i] + np.arange(n[i], dtype="f4") * vox for i in range(3)]
    veld = np.empty(n, "f4")
    for i in range(0, n[0], 24):                                    # in plakken: past in het geheugen
        g = np.stack(np.meshgrid(ax[0][i:i + 24], ax[1], ax[2], indexing="ij"), -1)
        veld[i:i + 24] = f(g)
    grid = openvdb.FloatGrid(background=4 * vox); grid.copyFromArray(np.clip(veld, -4 * vox, 4 * vox))
    pts, quads = grid.convertToQuads(isovalue=0.)
    P = lo + pts.astype("f4") * vox
    grad = np.stack(np.gradient(veld, vox), -1).astype("f4")

    def monster(v, p):
        u = np.clip((p - lo) / vox, 0, n - 1.001); i = u.astype(int); t = (u - i)[..., None] if v.ndim == 4 else (u - i)
        uitk = 0
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1):
                    fr = u - i; g = np.where(a, fr[:, 0], 1 - fr[:, 0]) * np.where(b, fr[:, 1], 1 - fr[:, 1]) * np.where(c, fr[:, 2], 1 - fr[:, 2])
                    x = v[i[:, 0] + a, i[:, 1] + b, i[:, 2] + c]; uitk = uitk + (x * (g[:, None] if v.ndim == 4 else g))
        return uitk

    def aankleden(p):
        N = monster(grad, p); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
        occ = 0
        for k in range(1, 6):
            h = ao_ver * k / 5; occ = occ + np.maximum(0, h - monster(veld, p + N * h)) / h * (.62 ** (k - 1))
        ao = np.clip(1 - occ * .62, 0, 1)
        ww = w(p) if w else np.zeros(len(p), "f4")
        return np.concatenate([p * schaal, N, ao[:, None], ww[:, None]], 1).astype("<f4")

    tri = np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]]).astype("<u4")
    V = aankleden(P)
    e1, e2 = P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]]
    fn = np.cross(e1, e2); opp = np.linalg.norm(fn, axis=1)
    keer = (fn * V[tri[:, 0], 3:6]).sum(1).mean() < 0
    if keer: tri = tri[:, [0, 2, 1]]
    rng = np.random.default_rng(zaad)
    k = rng.choice(len(tri), punten, p=opp / opp.sum()); a, b = rng.random((2, punten, 1)).astype("f4")
    m = a + b > 1; a, b = np.where(m, 1 - a, a), np.where(m, 1 - b, b)
    S = P[tri[k, 0]] + a * (P[tri[k, 1]] - P[tri[k, 0]]) + b * (P[tri[k, 2]] - P[tri[k, 0]])
    (UIT / f"{naam}.net").write_bytes(np.array([len(V), len(tri)], "<u4").tobytes() + V.tobytes() + tri.tobytes())
    (UIT / f"{naam}.stof").write_bytes(aankleden(S).tobytes())
    print(f"✓ {naam:14} {len(V):7d} hoekpunten · {punten:7d} stof")


def kaakgewicht(p):       # wat meebeweegt als iemand praat: onder de mondspleet, voor de kaakhoek
    y, z = p[:, 1], p[:, 2]
    return (glad(-6.35, -6.75, y) * glad(-15, -10.6, y) * glad(-1.5, 5, z)).astype("f4")


HOOFDEN = {
    "h1": dict(haar="kort"), "h2": dict(kaak=.84, neus=.9, haar="bob", smal=.95), "h3": dict(haar="scheiding", bril=True, kaak=1.03),
    "h4": dict(kaak=.82, neus=.92, haar="lang", smal=.94), "h5": dict(haar="kaal", kaak=1.06, neus=1.06, leeftijd=.5, bril=True),
    "h6": dict(kaak=.86, neus=.88, haar="knot", bril=True, smal=.95),
}
LIJVEN = {
    "zit1": dict(armen="tafel"), "zit2": dict(armen="tafel", pak=False, breed=.88, variant=2), "zit3": dict(armen="tafel", breed=1.1, variant=1),
    "klap1": dict(armen="klap", pak=False, breed=.95), "klap2": dict(armen="klap", pak=False, breed=.86, variant=3), "klap3": dict(armen="klap", breed=1.05, variant=1),
    "sta": dict(stand="sta", armen="katheder"), "sta2": dict(stand="sta", armen="hang", breed=.92, variant=1),
}


def main(wat):
    for k, o in HOOFDEN.items():
        if not wat or k in wat:
            maak(k, lambda p, o=o: hoofd(p, **o), (-12, -25, -15), (12, 16, 14), .85, 9000, w=kaakgewicht)
        if not wat or k + "_groot" in wat:
            maak(k + "_groot", lambda p, o=o: hoofd(p, open_=.12, **o), (-12, -25, -15), (12, 16, 14), .16, 420000, w=kaakgewicht, ao_ver=3.2)
    for k, o in LIJVEN.items():
        sta = o.get("stand") == "sta"; top = 158 if sta else 112
        doe = lambda p, o=o: lijf(p, **o)[0]
        _, El, Po = lijf(np.zeros((1, 3), "f4"), **o)
        def armgewicht(p, El=El, Po=Po):
            r = Po - El; h = ((np.abs(p[:, [0]]) * A((1, 0, 0)) + p * A((0, 1, 1))) - El) @ r / (r @ r)
            vlak = norm((np.abs(p[:, [0]]) * A((1, 0, 0)) + p * A((0, 1, 1))) - (El + np.clip(h, 0, 1.6)[:, None] * r)) < 7
            return np.where(vlak & (h > .02), np.clip(h, 0, 1) * np.sign(p[:, 0]) * -1, 0).astype("f4")
        w = armgewicht if o["armen"] == "klap" else None
        lo, hi = (-37, -1, -17), (37, top, 56)
        if not wat or k in wat: maak(k, doe, lo, hi, 1.7, 16000, w=w)
        if (not wat or k + "_groot" in wat) and k in ("zit1", "zit2", "sta"): maak(k + "_groot", doe, lo, hi, .42, 500000, w=w)


main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])

"""
Woordpool: één woord, frase of klank (lach) uit het hele archief oogsten → knippen → meten →
verifiëren, plus de mix- en controlegereedschappen die bij JA. en NEE. nodig bleken.

Pijplijn (zie .claude/skills/woordkoor/SKILL.md):
    eps   = episodes("POM%")                       # woorden met ms-timing per aflevering (gecachet)
    cands = harvest(eps, words={"nee"})             # of phrases=[...], of gaps(eps) voor lachjes
    cands = cut(cands)                              # parallel knippen + SNR/f0/duur meten (~6 clips/s)
    good  = [c for c in cands if c["snr"] > 4]
    verify(good, expect_words(["nee"]))             # één ElevenLabs-call per ~35 min audio
    pool  = [c for c in good if c["ok"]]

Bronnen: items.transcript_data (AssemblyAI/Nemotron, ms) waar die woorden heeft, anders de ontdubbelde
fragments. Let op: de POM-items met AssemblyAI hebben bijna geen fragments; de supercut.corpus-index
mist ze daardoor — gebruik dus deze module voor POM.
"""

from __future__ import annotations

import json
import os
import pickle
import re
import sqlite3
import tempfile
import unicodedata
from pathlib import Path

import numpy as np
import requests

from .audio import SR, level, refine, write_wav
from .corpus import ROOT
from .laughs import extract, load_mp3
from .mix import f0, highpass, lowpass, pitch, stretch

DB = ROOT / "data" / "stemmy-replica.db"
CACHE = ROOT / "supercut" / "cache" / "pool"


def norm(w: str) -> str:
    w = unicodedata.normalize("NFKD", w.lower())
    w = "".join(c for c in w if not unicodedata.combining(c))
    return re.sub(r"[^\w']", "", w).strip("'")


# ── 1. bronnen ───────────────────────────────────────────────────────────

def episodes(fmt_like: str = "%", refresh: bool = False) -> dict:
    """{item_id: {fmt, title, pub, src, url, dur, w=[(start_ms, end_ms, tekst, spreker)], n=[genormaliseerd]}}"""
    CACHE.mkdir(parents=True, exist_ok=True)
    key = CACHE / f"eps_{re.sub(r'[^A-Za-z0-9]', '_', fmt_like)}_{int(DB.stat().st_mtime)}.pkl"
    if key.exists() and not refresh:
        return pickle.load(open(key, "rb"))
    db = sqlite3.connect(DB)
    rows = db.execute("SELECT i.id, f.title, i.title, i.transcript_data, COALESCE(i.duration_seconds, i.duration), "
                      "i.published_at, i.audio_url FROM items i JOIN formats f ON f.id = i.format_id "
                      "WHERE i.transcript_status = 'completed' AND f.title LIKE ?", (fmt_like,)).fetchall()
    eps = {}
    for iid, fmt, title, td, dur, pub, url in rows:
        words, src = None, "fragments"
        try:
            d = json.loads(td) if td else None
            if d and d.get("words") and isinstance(d["words"][0].get("start"), (int, float)):
                words = [(int(w["start"]), int(w["end"]), w["text"], str(w.get("speaker") or "")) for w in d["words"]]
                src = (d.get("transcriber") or {}).get("provider", "assemblyai")
        except (ValueError, TypeError, KeyError):
            pass
        if words is None:                       # fragments: ontdubbelen (staan soms meermaals in de DB)
            ws = []
            for (wj,) in db.execute("SELECT words FROM fragments WHERE item_id = ? AND words LIKE '[{%'", (iid,)):
                try:
                    ws += [(int(w.get("start", 0)), int(w.get("end", 0)), w.get("text", ""), str(w.get("speaker") or ""))
                           for w in json.loads(wj)]
                except ValueError:
                    pass
            seen, words = set(), []
            for w in sorted(ws):
                k = (w[0] // 30, norm(w[2]))
                if k in seen or (words and w[0] < words[-1][1] - 30):
                    continue
                seen.add(k)
                words.append(w)
        if words:
            eps[iid] = dict(fmt=fmt, title=title, pub=(pub or "")[:10], src=src, url=url,
                            dur=float(dur or 0) or words[-1][1] / 1000, w=words, n=[norm(w[2]) for w in words])
    pickle.dump(eps, open(key, "wb"))
    return eps


def _cand(iid, e, k0, k1, kind):
    W = e["w"]
    return dict(iid=iid, url=e["url"], pub=e["pub"], src=e["src"], kind=kind,
                start=W[k0][0] / 1000, end=W[k1][1] / 1000,
                gb=W[k0][0] - W[k0 - 1][1] if k0 else 9999,
                ga=W[k1 + 1][0] - W[k1][1] if k1 + 1 < len(W) else 9999,
                text=" ".join(w[2] for w in W[k0:k1 + 1]))


def harvest(eps: dict, words: set[str] = frozenset(), phrases: list[str] = (), max_dur: float = 0.9) -> list[dict]:
    """Kandidaten voor losse woorden en/of frases. Alleen woorden die niet overlappen met hun buren."""
    out = []
    ph = [p.split() for p in phrases]
    for iid, e in eps.items():
        N = e["n"]
        for k, t in enumerate(N):
            if t in words:
                c = _cand(iid, e, k, k, t)
                if c["gb"] >= 0 and c["ga"] >= 0 and 0.12 < c["end"] - c["start"] < max_dur:
                    out.append(c)
            for p in ph:
                if N[k:k + len(p)] == p:
                    c = _cand(iid, e, k, k + len(p) - 1, " ".join(p))
                    if c["gb"] >= 0 and c["ga"] >= 0 and c["end"] - c["start"] < 2.5 * len(p):
                        out.append(c)
    return out


def gaps(eps: dict, lo_ms: int = 600, hi_ms: int = 3000) -> list[dict]:
    """Tussenruimtes zonder woorden: daar zitten lachjes, adem, 'hmm' (transcribers schrijven ze niet uit)."""
    out = []
    for iid, e in eps.items():
        W = e["w"]
        for k in range(len(W) - 1):
            d = W[k + 1][0] - W[k][1]
            if lo_ms <= d <= hi_ms:
                out.append(dict(iid=iid, url=e["url"], pub=e["pub"], src=e["src"], kind="gap",
                                start=(W[k][1] + 40) / 1000, end=(W[k + 1][0] - 40) / 1000, gb=0, ga=0,
                                text="", before=W[k][2], after=W[k + 1][2]))
    return out


# ── 2. knippen + meten ───────────────────────────────────────────────────

def _rms(v):
    return (float(np.sqrt(np.mean(v ** 2))) if len(v) else 0.0) + 1e-9


def features(x: np.ndarray) -> dict:
    """Klankkenmerken: grondtoon, helderheid (spectraal zwaartepunt), 'ha'-pulsen per seconde."""
    spec = np.abs(np.fft.rfft(x * np.hanning(len(x)))) if len(x) > 64 else np.zeros(2)
    fr = np.fft.rfftfreq(len(x), 1 / SR) if len(x) > 64 else np.zeros(2)
    env = np.sqrt(np.convolve(x ** 2, np.ones(480) / 480, "same"))[::240]          # 5 ms
    env = env / (env.max() + 1e-9)
    peaks = [i for i in range(2, len(env) - 2) if env[i] > 0.35 and env[i] == env[i - 2:i + 3].max()]
    pulses = [p for k, p in enumerate(peaks) if k == 0 or p - peaks[k - 1] > 16]   # ≥ 80 ms uit elkaar
    return dict(f0=f0(x), centroid=float((spec * fr).sum() / (spec.sum() + 1e-9)),
                pulses=len(pulses), rate=len(pulses) / max(len(x) / SR, 0.1), dur=len(x) / SR)


def cut(cands: list[dict], pad: float = 0.25, pre: float = 0.05, post: float = 0.10, edges: bool = True) -> list[dict]:
    """Parallel knippen (byte-range, ~6 clips/s, met herkansing), randen naar stilte, SNR + kenmerken meten.
    Voegt toe: raw (met pad), x (verfijnd), snr (kern vs ±150 ms omgeving, dB) en features()."""
    segs = [dict(id=f"c{k}", audio_url=c["url"], start_time=max(0.0, c["start"] - pad), end_time=c["end"] + pad)
            for k, c in enumerate(cands)]
    clips = extract(segs)
    out = []
    for k, c in enumerate(cands):
        raw = clips.get(f"c{k}")
        if raw is None:
            continue
        a = int(min(pad, c["start"]) * SR)
        b = min(len(raw), a + int((c["end"] - c["start"]) * SR))
        core = raw[a:b]
        ctx = np.concatenate([raw[max(0, a - int(.15 * SR)):max(0, a - int(.02 * SR))], raw[b + int(.02 * SR):b + int(.15 * SR)]])
        c = dict(c, raw=raw, a=a, b=b, snr=20 * np.log10(_rms(core) / _rms(ctx)))
        if edges:
            s, e = refine(raw, a / SR, b / SR, pre=pre, post=post,
                          gap_before=max(c["gb"], 10) / 1000, gap_after=max(c["ga"], 10) / 1000)
        else:
            s, e = a / SR, b / SR
        x = raw[int(s * SR):int(e * SR)].astype(np.float32).copy()
        x -= x.mean()
        c["x"] = x
        c.update(features(x))
        out.append(c)
    return out


# ── 3. verifiëren met ElevenLabs STT ─────────────────────────────────────

def _stt(path: Path, events: bool) -> dict:
    """ElevenLabs Scribe; is het tegoed op (401/402) of STT=deepinfra, dan Nemotron via DeepInfra (zonder events)."""
    from dotenv import load_dotenv
    load_dotenv(ROOT / ".env", override=True)
    if os.environ.get("STT") != "deepinfra":
        r = requests.post("https://api.elevenlabs.io/v1/speech-to-text",
                          headers={"xi-api-key": os.environ["ELEVENLABS_API_KEY"]},
                          data=dict(model_id="scribe_v1", language_code="nld", tag_audio_events=str(events).lower()),
                          files={"file": open(path, "rb")}, timeout=900)
        if r.status_code not in (401, 402):
            r.raise_for_status()
            return r.json()
        print("  (ElevenLabs weigert: tegoed op? → DeepInfra/Nemotron)", flush=True)
        os.environ["STT"] = "deepinfra"
    from stemmy_cli.storage.deepinfra import transcribe_file
    d = transcribe_file(str(path), language="nl")
    return {"text": " ".join(w["word"] for w in d["words"]),
            "words": [dict(type="word", text=w["word"], start=w["start"], end=w["end"]) for w in d["words"]]}


def verify(cands: list[dict], expect, events: bool = False, gap: float = 0.7, max_min: float = 35) -> list[dict]:
    """Plak clips met stilte ertussen, één STT-call per ~35 min, map woorden/events terug per clip.
    Zet c['heard'] (tokens), c['events'] [(tekst, t0, t1) relatief aan clip] en c['ok'] = expect(c)."""
    if os.environ.get("STT") == "deepinfra":
        gap = max(gap, 1.6)                 # Nemotron-tijden zijn losser: meer lucht tussen de clips
    sil = np.zeros(int(gap * SR), np.float32)
    batch, t = [], 0.0
    batches = []
    for c in cands:
        dur = len(c["x"]) / SR
        if t + dur > max_min * 60 and batch:
            batches.append(batch)
            batch, t = [], 0.0
        batch.append(c)
        t += dur + gap
    if batch:
        batches.append(batch)
    for bt in batches:
        parts, marks, pos = [], [], 0
        for c in bt:
            x = c["x"] / (np.abs(c["x"]).max() + 1e-9) * 0.5
            marks.append((pos / SR, (pos + len(x)) / SR))
            parts += [x, sil]
            pos += len(x) + len(sil)
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "v.wav"
            write_wav(p, np.concatenate(parts))
            res = _stt(p, events)
        ws = [w for w in res.get("words", []) if w.get("type") in ("word", "audio_event")]
        schoon = []                          # Nemotron geeft woorden soms dubbel, overlappend in tijd
        for w in ws:
            if schoon and norm(w["text"]) == norm(schoon[-1]["text"]) and w["start"] < schoon[-1]["end"] + 0.05:
                continue
            schoon.append(w)
        ws = schoon
        # elk woord hoort bij precies één clip: die waar zijn midden in valt (of de dichtstbijzijnde)
        def bij(w):
            m = (w["start"] + w["end"]) / 2
            return min(range(len(marks)), key=lambda i: 0 if marks[i][0] <= m <= marks[i][1] else min(abs(m - marks[i][0]), abs(m - marks[i][1])))
        toewijzing = [bij(w) for w in ws]
        for i, (c, (a, b)) in enumerate(zip(bt, marks)):
            mine = [w for w, j in zip(ws, toewijzing) if j == i]
            c["heard"] = [norm(w["text"]) for w in mine if w["type"] == "word"]
            c["events"] = [(w["text"], max(0.0, w["start"] - a), min(b - a, w["end"] - a)) for w in mine
                           if w["type"] == "audio_event"]
            c["ok"] = bool(expect(c))
    return cands


def expect_words(tokens: list[str]):
    """ok als STT precies deze woorden hoort (geen buurwoorden, geen overspraak)."""
    want = [norm(t) for t in tokens]
    return lambda c: c["heard"] == want


def expect_text():
    """ok als STT precies de transcripttekst van de kandidaat hoort (voor frases)."""
    return lambda c: c["heard"] == [norm(t) for t in c["text"].split() if norm(t)]


def expect_laugh(max_words: int = 0):
    return lambda c: any(re.search(r"lach|laugh|giechel|grinnik", e[0].lower()) for e in c["events"]) \
        and len(c["heard"]) <= max_words


def trim_to_event(c: dict, pre: float = 0.06, post: float = 0.25) -> np.ndarray:
    """Knip een clip bij tot de (lach-)events die STT erin vond."""
    if not c.get("events"):
        return c["x"]
    t0 = max(0.0, min(e[1] for e in c["events"]) - pre)
    t1 = min(len(c["x"]) / SR, max(e[2] for e in c["events"]) + post)
    return c["x"][int(t0 * SR):int(t1 * SR)]


# ── 4. klank ─────────────────────────────────────────────────────────────

def hz(m: float) -> float:
    return 440 * 2 ** ((m - 69) / 12)


def shift_to(c: dict, midi: int) -> float:
    """Halve tonen om clip c naar noot `midi` te brengen, in het dichtstbijzijnde octaaf."""
    s = 12 * np.log2(hz(midi) / c["f0"])
    return float(s - 12 * round(s / 12))


def nearest(pool: list[dict], midi: int, k: int, spread: int = 8) -> dict:
    """Een clip waarvan de eigen toonhoogte dicht bij de doelnoot ligt (minste vervorming), roterend over k."""
    order = sorted((c for c in pool if c.get("f0")), key=lambda c: abs(shift_to(c, midi)))
    return order[k % min(spread, len(order))]


def tune(c: dict, midi: int, db: float = -21, hp: float = 110) -> np.ndarray:
    return fade(level(highpass(pitch(c["x"], shift_to(c, midi)), hp), db))


def hold(c: dict, midi: int, dur: float, db: float = -30) -> np.ndarray:
    """Koorstem: een klinker uitgerekt tot `dur` s op noot `midi` ('jaaaaa'), gefilterd tot pad."""
    x = stretch(c["x"], dur / (len(c["x"]) / SR))
    x = lowpass(highpass(pitch(x, shift_to(c, midi)), 220), 2600)
    n = len(x)
    env = np.clip(np.minimum(np.arange(n) / (0.35 * SR), (n - np.arange(n)) / (0.6 * SR)), 0, 1)
    return level((x * env).astype(np.float32), db)


def fade(x: np.ndarray, ms: float = 8) -> np.ndarray:
    x = np.asarray(x, np.float32).copy()
    n = min(len(x) // 3, int(ms / 1000 * SR))
    if n:
        x[:n] *= np.linspace(0, 1, n)
        x[-n:] *= np.linspace(1, 0, n)
    return x


def fit(x: np.ndarray, dur: float) -> np.ndarray:
    return stretch(x, dur / (len(x) / SR)) if abs(len(x) / SR - dur) > 0.02 else x


# ── 5. mix ───────────────────────────────────────────────────────────────

def duck(voice: np.ndarray, depth_db: float = 10.0) -> np.ndarray:
    """Sidechain-gain voor de muziekbus: zakt tot -depth_db zolang de stembus klinkt (30/350 ms)."""
    hop = 240
    e = np.sqrt(np.mean(voice[: len(voice) // hop * hop].reshape(-1, hop, voice.shape[1] if voice.ndim > 1 else 1) ** 2, axis=(1, 2)))
    on = (20 * np.log10(e + 1e-9) > -45).astype(np.float32)
    g, cur = np.empty_like(on), 0.0
    a, r = 1 - np.exp(-hop / (0.03 * SR)), 1 - np.exp(-hop / (0.35 * SR))
    for i, v in enumerate(on):
        cur += (v - cur) * (a if v > cur else r)
        g[i] = cur
    gain = 10 ** (-depth_db * g / 20)
    return np.interp(np.arange(len(voice)), np.arange(len(gain)) * hop, gain).astype(np.float32)


def export_chapters(mix: np.ndarray, bounds: list[tuple[str, float, float]], out_dir: Path, name: str) -> list[Path]:
    """Elk hoofdstuk apart mastereren (-14 LUFS) met korte fades, plus het geheel. bounds: [(titel, t0, t1)]."""
    from .mix import master
    out_dir.mkdir(parents=True, exist_ok=True)
    paths = []
    for k, (title, t0, t1) in enumerate(bounds, 1):
        seg = mix[int(t0 * SR):int(t1 * SR)].copy()
        n = int(0.02 * SR)
        seg[:n] *= np.linspace(0, 1, n)[:, None]
        seg[-int(0.4 * SR):] *= np.linspace(1, 0, int(0.4 * SR))[:, None] ** 2
        p = out_dir / f"{name}_{k}_{re.sub(r'[^a-z0-9]+', '_', title.lower()).strip('_')}"
        master(seg, p)
        paths.append(p.with_suffix(".mp3"))
    master(mix, out_dir / name)
    return paths + [out_dir / f"{name}.mp3"]


# ── 6. controleren (zonder zelf te luisteren) ────────────────────────────

def check(path: Path, sections: list[tuple[str, float, float]], stt_windows: list[tuple[str, float, float]] = ()) -> None:
    """Niveau per sectie, spectrogram-png naast het bestand, en STT op losse sleutelmomenten.
    STT over een hele dichte mix is onbetrouwbaar (haakt af of hallucineert) — check momenten, niet het geheel."""
    import subprocess
    path = Path(path)
    x = load_mp3(path)
    for name, a, b in sections:
        s = x[int(a * SR):int(b * SR)]
        print(f"  {name:22s} {a:6.1f}–{b:6.1f}s  {20 * np.log10(_rms(s)):6.1f} dB")
    png = path.with_name(path.stem + "_spectrum.png")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(path), "-lavfi",
                    "showspectrumpic=s=1400x380:legend=1:scale=log:fscale=log:start=60:stop=9000,format=rgb24", str(png)])
    print(f"  spectrogram: {png}")
    for name, a, b in stt_windows:
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "w.wav"
            write_wav(p, x[int(a * SR):int(b * SR)])
            print(f"  STT {name}: {_stt(p, True).get('text', '')[:200]}")

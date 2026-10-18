"""
Aflevering → videoclip, voorbereiding: alles wat je over één video-aflevering moet weten
voordat je er een clip van maakt. Elke stap is gecachet in output/clip/afl/<video-id>/.

    PYTHONPATH=src:. python -m supercut.clip.aflevering <youtube-url> [--sprekers 3]
        [--profiel alexander=output/clip/pom4/stem_alex.npy --profiel ernst=output/clip/pom4/stem_ernst.npy]

Uitvoer (json, in de map van de aflevering):
  stt.json          ElevenLabs-transcript met sprekers en woordtijden (hele aflevering)
  sprekers.json     speaker_id → naam (stemprofielen; onbekend = gast_N)
  panelen.json      paneelgrenzen (pixelexact) en welk paneel bij wie hoort; frames zonder drieluik
  luister.json      per persoon: vensters (≥4 s) waarin die persoon zwijgt én het drieluik in beeld is
  knikken.json      per persoon: knikmomenten (optical flow) binnen de luistervensters
  zinnen.json       hele zinnen met spreker, tijden en Decisions-scores (songregel, hook, grappig, ongemak, …)
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
from pathlib import Path

import numpy as np
import requests

from ..corpus import ROOT

AFL = ROOT / "output" / "clip" / "afl"
FPS_ANALYSE = 5


def _env():
    from dotenv import load_dotenv
    load_dotenv(ROOT / ".env", override=True)


def map_voor(url: str) -> Path:
    vid = re.search(r"(?:v=|youtu\.be/)([\w-]{11})", url).group(1)
    d = AFL / vid
    d.mkdir(parents=True, exist_ok=True)
    return d


# ── 1. bron ──────────────────────────────────────────────────────────────

def download(url: str, d: Path) -> Path:
    mp4 = d / "video.mp4"
    if not mp4.exists():
        subprocess.run([str(ROOT / "venv/bin/yt-dlp"), "-q", "--no-progress", "-f",
                        "bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720]", "--merge-output-format", "mp4",
                        "-o", str(mp4), "--write-info-json", url], check=True)
        for p in d.glob("video*.info.json"):
            p.rename(d / "info.json")
    if not (d / "audio48k.wav").exists():
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(mp4), "-vn", "-ac", "1", "-ar", "48000",
                        "-c:a", "pcm_f32le", str(d / "audio48k.wav")], check=True)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(mp4), "-vn", "-ac", "1", "-ar", "16000",
                        "-b:a", "48k", str(d / "audio16k.mp3")], check=True)
    return mp4


def transcribeer_assembly(d: Path, sprekers: int) -> dict:
    """Alternatief als ElevenLabs-tegoed op is: AssemblyAI (sprekers + woordtijden), omgezet naar hetzelfde formaat."""
    import time
    _env()
    H = {"authorization": os.environ["ASSEMBLY_API_KEY"]}
    up = requests.post("https://api.assemblyai.com/v2/upload", headers=H, data=open(d / "audio16k.mp3", "rb"), timeout=600).json()
    tid = requests.post("https://api.assemblyai.com/v2/transcript", headers=H, timeout=60,
                        json=dict(audio_url=up["upload_url"], language_code="nl", speaker_labels=True,
                                  speakers_expected=sprekers)).json()["id"]
    while True:
        r = requests.get(f"https://api.assemblyai.com/v2/transcript/{tid}", headers=H, timeout=60).json()
        if r["status"] in ("completed", "error"):
            break
        time.sleep(10)
    if r["status"] == "error":
        raise RuntimeError(r.get("error"))
    words = [dict(text=w["text"], start=w["start"] / 1000, end=w["end"] / 1000, type="word",
                  speaker_id=f"speaker_{w.get('speaker') or 'A'}") for w in r["words"]]
    return dict(text=r["text"], words=words, bron="assemblyai")


def transcribeer(d: Path, sprekers: int) -> dict:
    p = d / "stt.json"
    if not p.exists() and os.environ.get("STT") == "assembly":
        p.write_text(json.dumps(transcribeer_assembly(d, sprekers), ensure_ascii=False))
    if not p.exists():
        _env()
        r = requests.post("https://api.elevenlabs.io/v1/speech-to-text", headers={"xi-api-key": os.environ["ELEVENLABS_API_KEY"]},
                          data=dict(model_id="scribe_v1", language_code="nld", diarize="true", num_speakers=str(sprekers),
                                    tag_audio_events="true", timestamps_granularity="word"),
                          files={"file": open(d / "audio16k.mp3", "rb")}, timeout=3600)
        r.raise_for_status()
        p.write_text(json.dumps(r.json(), ensure_ascii=False))
    return json.load(open(p))


def audio48(d: Path) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(d / "audio48k.wav"), "-f", "f32le", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.float32)


# ── 2. wie is wie ────────────────────────────────────────────────────────

def sprekers_koppelen(d: Path, stt: dict, profielen: dict[str, Path]) -> dict:
    p = d / "sprekers.json"
    if p.exists():
        return json.load(open(p))
    from ..harvest import voice
    x = audio48(d)
    W = [w for w in stt["words"] if w["type"] == "word"]
    runs, cur = [], None
    for w in W:
        if cur and cur[0] == w["speaker_id"] and w["start"] - cur[2] < 0.6:
            cur[2] = w["end"]
        else:
            if cur:
                runs.append(cur)
            cur = [w["speaker_id"], w["start"], w["end"]]
    runs.append(cur)
    prof = {n: np.load(f) for n, f in profielen.items()}
    emb, uit, gast = {}, {}, 0
    for spk in sorted({r[0] for r in runs}):
        lang = sorted([r for r in runs if r[0] == spk], key=lambda r: -(r[2] - r[1]))[:4]
        es = [voice(x[int(r[1] * 48000):int(min(r[2], r[1] + 8) * 48000)]) for r in lang]
        v = np.mean(es, 0)
        emb[spk] = v / np.linalg.norm(v)
    # gulzig: hoogste overeenkomst eerst, elke naam één keer, drempel 0.6
    paren = sorted(((float(emb[s] @ prof[n]), s, n) for s in emb for n in prof), reverse=True)
    for sim, s, n in paren:
        if sim >= 0.6 and s not in uit and n not in uit.values():
            uit[s] = n
    for s in emb:
        if s not in uit:
            gast += 1
            uit[s] = f"gast{gast}" if gast > 1 else "gast"
    aandeel = {s: sum(w["end"] - w["start"] for w in W if w["speaker_id"] == s) for s in emb}
    res = dict(namen=uit, aandeel={uit[s]: round(a / 60, 1) for s, a in aandeel.items()},
               gelijkenis={uit[s]: {n: round(float(emb[s] @ prof[n]), 2) for n in prof} for s in emb})
    p.write_text(json.dumps(res, indent=1, ensure_ascii=False))
    return res


def spreekmatrix(d: Path, stt: dict, namen: dict, n: int) -> tuple[np.ndarray, list[str]]:
    wie = sorted(set(namen.values()))
    m = np.zeros((n, len(wie)))
    for w in stt["words"]:
        if w["type"] == "word":
            m[int(w["start"] * FPS_ANALYSE):int(w["end"] * FPS_ANALYSE) + 1, wie.index(namen[w["speaker_id"]])] = 1
    return m, wie


# ── 3. beeld: panelen, beweging, luistervensters, knikken ───────────────

def grijs(d: Path, mp4: Path) -> np.ndarray:
    p = d / "grijs.npy"
    if not p.exists():
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(mp4), "-vf", f"fps={FPS_ANALYSE},format=gray",
                              "-s", "640x360", "-f", "rawvideo", "-"], capture_output=True).stdout
        np.save(p, np.frombuffer(raw, np.uint8).reshape(-1, 360, 640))
    return np.load(p, mmap_mode="r")


def panelen(d: Path, mp4: Path, stt: dict, namen: dict) -> dict:
    p = d / "panelen.json"
    if p.exists():
        return json.load(open(p))
    G = grijs(d, mp4)
    n = len(G)
    idx = np.linspace(n * 0.1, n * 0.9, 40).astype(int)
    rand = np.mean([np.abs(np.diff(G[i].astype(float), axis=1)).mean(0) for i in idx], 0)     # 639 kolommen
    kand = [c for c in range(20, 619) if rand[c] > 3 * np.median(rand) and rand[c] == rand[max(0, c - 6):c + 7].max()]
    # naden: sterke, consistente verticale randen; schaal terug naar 1280
    probe = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                            "-of", "csv=p=0", str(mp4)], capture_output=True, text=True).stdout.strip().split(",")
    W_, H_ = int(probe[0]), int(probe[1])
    # alleen randen die panelen van ≥ 15 % breed opleveren, sterkste eerst
    gekozen = []
    for c in sorted(kand, key=lambda c: -rand[c]):
        x = (c + 1) * W_ / 640
        if min([x, W_ - x] + [abs(x - g) for g in gekozen]) >= 0.15 * W_:
            gekozen.append(x)
    kand = sorted(round(x * 640 / W_) - 1 for x in gekozen)
    # verfijnen op volle resolutie: de kolom met de sterkste sprong (±4 px)
    vol = []
    for t in np.linspace(n * 0.2, n * 0.8, 6) / FPS_ANALYSE:
        raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.1f}", "-i", str(mp4), "-frames:v", "1", "-f", "rawvideo",
                              "-pix_fmt", "gray", "-"], capture_output=True).stdout
        vol.append(np.abs(np.diff(np.frombuffer(raw, np.uint8).reshape(-1, W_).astype(float), axis=1)).mean(0))
    vol = np.mean(vol, 0)
    naden = []
    for x in sorted(gekozen):
        a = int(x) - 5
        naden.append(a + int(np.argmax(vol[a:a + 10])) + 1)
    grenzen = [0] + naden + [W_]
    pan = [(a, b - a) for a, b in zip(grenzen, grenzen[1:])]
    # drieluik in beeld? (titelkaarten en schermvullende shots overslaan)
    sterk = np.stack([np.abs(np.diff(G[:, :, max(0, c - 1):c + 2].astype(np.int16), axis=2)).mean((1, 2)) for c in kand], 1) \
        if kand else np.zeros((n, 1))
    drieluik = (sterk.min(1) > 2 * np.median(rand)).tolist() if kand else [True] * n
    # welk paneel hoort bij wie: beweging in de bovenste helft vs. spreken
    m, wie = spreekmatrix(d, stt, namen, n)
    mot = np.zeros((n, len(pan)))
    for k, (x0, w) in enumerate(pan):
        a, b = int(x0 / W_ * 640 + w / W_ * 640 * 0.2), int((x0 + w * 0.8) / W_ * 640)
        reg = G[:, int(360 * 0.12):int(360 * 0.55), a:b]
        mot[1:, k] = np.abs(np.diff(reg.astype(np.int16), axis=0)).mean((1, 2))
    cor = np.array([[np.corrcoef(m[:, i], mot[:, k])[0, 1] for k in range(len(pan))] for i in range(len(wie))])
    toewijzing, vrij = {}, set(range(len(pan)))
    for i, k in sorted(((i, k) for i in range(len(wie)) for k in range(len(pan))), key=lambda ik: -cor[ik]):
        if wie[i] not in toewijzing and k in vrij:
            toewijzing[wie[i]] = k
            vrij.discard(k)
    res = dict(breedte=W_, hoogte=H_, panelen=[dict(x0=x0, w=w) for x0, w in pan],
               wie={n_: pan[k] for n_, k in toewijzing.items()}, correlatie={wie[i]: cor[i].round(3).tolist() for i in range(len(wie))},
               drieluik_aandeel=round(float(np.mean(drieluik)), 3))
    np.save(d / "drieluik.npy", np.array(drieluik))
    np.save(d / "spreekt.npy", m)
    p.write_text(json.dumps(res, indent=1))
    return res


def luistervensters(d: Path, pan: dict, min_s: float = 4.0) -> dict:
    p = d / "luister.json"
    if p.exists():
        return json.load(open(p))
    from scipy.ndimage import binary_dilation
    m = np.load(d / "spreekt.npy")
    drie = np.load(d / "drieluik.npy")
    wie = sorted(pan["wie"])
    alle = sorted(set(json.load(open(d / "sprekers.json"))["namen"].values()))
    out = {}
    for who in wie:
        praat = binary_dilation(m[:, alle.index(who)] > 0, iterations=3)
        stil = (~praat) & drie
        runs, i = [], 0
        while i < len(stil):
            if stil[i]:
                j = i
                while j < len(stil) and stil[j]:
                    j += 1
                if (j - i) / FPS_ANALYSE >= min_s:
                    runs.append((i / FPS_ANALYSE, j / FPS_ANALYSE))
                i = j
            else:
                i += 1
        out[who] = runs
    p.write_text(json.dumps(out))
    return out


def knikken(d: Path, mp4: Path, pan: dict, luister: dict) -> dict:
    p = d / "knikken.json"
    if p.exists():
        return json.load(open(p))
    import cv2
    from scipy.ndimage import uniform_filter1d
    from scipy.signal import find_peaks
    out = {}
    for who, (x0, w) in pan["wie"].items():
        res = []
        for a, b in luister[who]:
            if b - a < 6:
                continue
            raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(a), "-i", str(mp4), "-t", str(b - a), "-vf",
                                  f"crop={w - w % 2}:{pan['hoogte']}:{x0}:0,scale=214:360,fps=25,format=gray",
                                  "-f", "rawvideo", "-"], capture_output=True).stdout
            V = np.frombuffer(raw, np.uint8).reshape(-1, 360, 214)
            dy = [0.0] + [float(np.median(cv2.calcOpticalFlowFarneback(V[i - 1][30:165, 30:185], V[i][30:165, 30:185],
                                                                     None, 0.5, 3, 15, 3, 5, 1.1, 0)[..., 1])) * 2
                          for i in range(1, len(V))]
            y = np.cumsum(dy)
            y -= uniform_filter1d(y, 50)
            pk, pr = find_peaks(y, prominence=2.0, distance=8)
            res.append(dict(van=a, tot=b, knikken=[[a + q / 25, float(pr["prominences"][k])] for k, q in enumerate(pk)]))
        out[who] = res
        print(f"  knikken {who}: {sum(len(r['knikken']) for r in res)}", flush=True)
    p.write_text(json.dumps(out))
    return out


# ── 4. zinnen + scores ──────────────────────────────────────────────────

def zinnen(d: Path, stt: dict, namen: dict) -> list[dict]:
    p = d / "zinnen.json"
    if p.exists():
        return json.load(open(p))
    W = [w for w in stt["words"] if w["type"] == "word"]
    groepen, cur = [], []
    for w in W:
        if cur and (w["speaker_id"] != cur[-1]["speaker_id"] or w["start"] - cur[-1]["end"] > 0.7):
            groepen.append(cur)
            cur = []
        cur.append(w)
        if re.search(r"[.?!]$", w["text"]):
            groepen.append(cur)
            cur = []
    if cur:
        groepen.append(cur)
    Z = [dict(text=" ".join(x["text"] for x in z), start=z[0]["start"], end=z[-1]["end"], wie=namen[z[0]["speaker_id"]])
         for z in groepen]
    Z = [z for z in Z if 0.6 <= z["end"] - z["start"] <= 6 and len(z["text"].split()) >= 2]
    from ..decide import decide_many
    from .score import LEAD, VRAGEN
    Q = VRAGEN + [dict(type="predicate", name="ongemak", instructions="Is de zin ongemakkelijk, pijnlijk eerlijk of cringe om terug te horen?"),
                  dict(type="predicate", name="thema", instructions="Gaat de zin over het hoofdonderwerp van deze aflevering?")]
    titel = json.load(open(d / "info.json")).get("title", "") if (d / "info.json").exists() else ""
    R = decide_many([f"{LEAD}{z['text']}\n\n(Aflevering: {titel})" for z in Z], workers=16, questions=Q)
    out = [{**z, **{k: v for k, v in r.items() if not k.startswith("_")}} for z, r in zip(Z, R) if "_error" not in r]
    p.write_text(json.dumps(out, ensure_ascii=False))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("url")
    ap.add_argument("--sprekers", type=int, default=3)
    ap.add_argument("--profiel", action="append", default=[], help="naam=pad/naar/stem.npy")
    ap.add_argument("--knikken", action="store_true", help="knikanalyse (alleen zinvol als de clip een duidelijke beat heeft)")
    a = ap.parse_args()
    d = map_voor(a.url)
    print("map:", d)
    mp4 = download(a.url, d)
    stt = transcribeer(d, a.sprekers)
    prof = dict(x.split("=", 1) for x in a.profiel) or {"alexander": ROOT / "output/clip/pom4/stem_alex.npy",
                                                        "ernst": ROOT / "output/clip/pom4/stem_ernst.npy"}
    sp = sprekers_koppelen(d, stt, {k: Path(v) for k, v in prof.items()})
    print("sprekers:", sp["namen"], "minuten:", sp["aandeel"])
    pan = panelen(d, mp4, stt, sp["namen"])
    print("panelen:", pan["panelen"], "wie:", pan["wie"], f"drieluik {pan['drieluik_aandeel'] * 100:.0f}% van de tijd")
    lu = luistervensters(d, pan)
    print("luistervensters:", {k: f"{len(v)} / {sum(b - a for a, b in v) / 60:.0f} min" for k, v in lu.items()})
    if a.knikken:
        knikken(d, mp4, pan, lu)
    Z = zinnen(d, stt, sp["namen"])
    (d / "grijs.npy").unlink(missing_ok=True)                 # 2 GB tussenbestand; alle afgeleiden zijn bewaard
    key = lambda s: -(s["songregel"] * 0.5 + s["hook"] * 0.6 + s["grappig"] * 0.5 + s["ongemak"] * 0.4 + s["thema"] * 0.3 + s["zelfstandig"] * 0.3)
    print(f"{len(Z)} zinnen; top 40:")
    for s in sorted(Z, key=key)[:40]:
        print(f"  {s['start']:7.1f} {s['wie'][:6]:6s} {s['end'] - s['start']:.1f}s h{s['hook']:.1f} g{s['grappig']:.1f} o{s['ongemak']:.1f} | {s['text']}")


if __name__ == "__main__":
    main()

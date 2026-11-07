"""
Transcriptie via DeepInfra (NVIDIA Nemotron-3.5-Transcribe), omgezet naar het AssemblyAI-formaat
dat commands.transcripts._import_transcript_to_db en de rest van stemmy verwachten.

- Woord- en utterancetijden in milliseconden (int), sprekers als "A", "B", ... (volgorde van eerste optreden).
- Utterances = Nemotron-zinssegmenten, samengevoegd tot ~AssemblyAI-lengte (nieuwe bij spreker-
  wissel, pauze > 1 s of > 15 s); woorden horen bij het segment waarin ze beginnen.
- Diarize staat standaard uit: DeepInfra geeft dan per spreker een eigen woordstroom die op tijd
  gesorteerd door elkaar loopt (back-channels midden in zinnen), en de labels verspringen per ~5 min
  venster. Zonder diarize is alles spreker "A".
- Nemotron geeft geen woord-confidence; die staat op 1.0. `transcriber` in de payload zegt waar het vandaan komt.
- DeepInfra accepteert max 3600 s per request: langere audio wordt op stiltes geknipt met overlap;
  in de overlap worden de sprekerlabels van opeenvolgende stukken op elkaar afgestemd.

Environment: DEEPINFRA_API_KEY.
"""

from __future__ import annotations

import math
import os
import re
import subprocess
import time
from collections import Counter
from typing import Any, Dict, List, Optional, Tuple

import httpx

MODEL = "nvidia/NVIDIA-Nemotron-3.5-Transcribe-30B-A4B"
URL = f"https://api.deepinfra.com/v1/inference/{MODEL}"
MAX_CHUNK_S = 3300     # ruim onder de 3600 s-limiet
OVERLAP_S = 30         # aan weerszijden van een knip
UTT_MAX_S = 10.0       # utterance niet langer dan dit (AssemblyAI POM: gemiddeld ~9 s)
UTT_GAP_S = 1.0        # pauze waarbij een nieuwe utterance begint


def probe_duration(path_or_url: str) -> float:
    out = subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                                   "-of", "csv=p=0", path_or_url])
    return float(out)


def _silences(path: str, start: float, length: float) -> List[Tuple[float, float]]:
    """Stiltes (absolute seconden) in [start, start+length]."""
    r = subprocess.run(["ffmpeg", "-v", "info", "-ss", str(start), "-t", str(length), "-i", path,
                        "-af", "silencedetect=noise=-35dB:d=0.3", "-f", "null", "-"],
                       capture_output=True, text=True)
    s = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", r.stderr)]
    e = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", r.stderr)]
    return [(start + a, start + b) for a, b in zip(s, e)]


def plan_cuts(path: str, duration: float) -> List[float]:
    """Knippunten (midden van de langste stilte rond elk doelpunt). Leeg als het in één keer past."""
    if duration <= MAX_CHUNK_S:
        return []
    n = math.ceil(duration / MAX_CHUNK_S)
    cuts = []
    for k in range(1, n):
        target = k * duration / n
        sil = _silences(path, target - 20, 40)
        if sil:
            a, b = max(sil, key=lambda x: x[1] - x[0])
            cuts.append((a + b) / 2)
        else:
            cuts.append(target)
    return cuts


def _encode(path: str, start: float, length: Optional[float]) -> bytes:
    """Stuk audio als 16 kHz mono mp3 (wat het model intern gebruikt; houdt de upload klein)."""
    cmd = ["ffmpeg", "-v", "error", "-ss", str(start)]
    if length is not None:
        cmd += ["-t", str(length)]
    cmd += ["-i", path, "-ac", "1", "-ar", "16000", "-c:a", "libmp3lame", "-b:a", "48k", "-f", "mp3", "-"]
    return subprocess.run(cmd, capture_output=True, check=True).stdout


def _request(audio: bytes, language: str, diarize: bool, retries: int = 3) -> Dict[str, Any]:
    data = {"language": language, "chunk_level": "word"}
    if diarize:
        data["diarize"] = "true"
    for attempt in range(retries):
        try:
            with httpx.Client(timeout=900.0) as client:
                r = client.post(URL, headers={"Authorization": f"bearer {os.environ['DEEPINFRA_API_KEY']}"},
                                data=data, files={"audio": ("audio.mp3", audio, "audio/mpeg")})
            if r.status_code < 500 and r.status_code != 429:
                r.raise_for_status()
                return r.json()
            err = f"HTTP {r.status_code}: {r.text[:200]}"
        except httpx.TransportError as e:
            err = str(e)
        time.sleep(10 * (attempt + 1))
    raise RuntimeError(f"DeepInfra faalde na {retries} pogingen: {err}")


def _align_speakers(prev: List[Dict[str, Any]], new: List[Dict[str, Any]], lo: float, hi: float) -> Dict[str, str]:
    """Map sprekerlabels van `new` op die van `prev` via woorden die in beide voorkomen binnen [lo, hi]."""
    pw = [w for w in prev if lo <= w["start"] <= hi]
    votes: Dict[str, Counter] = {}
    for w in new:
        if not (lo <= w["start"] <= hi):
            continue
        best = min(pw, key=lambda p: abs(p["start"] - w["start"]), default=None)
        if best and abs(best["start"] - w["start"]) < 0.3 and best["word"].lower() == w["word"].lower():
            votes.setdefault(w["speaker"], Counter())[best["speaker"]] += 1
    return {s: c.most_common(1)[0][0] for s, c in votes.items()}


def transcribe_file(path: str, language: str = "nl", diarize: bool = False) -> Dict[str, Any]:
    """Transcribeer een lokaal audiobestand; geeft ruwe woorden en segmenten (absolute seconden) + metadata."""
    duration = probe_duration(path)
    cuts = plan_cuts(path, duration)
    bounds = [0.0] + cuts + [duration]
    words: List[Dict[str, Any]] = []
    segments: List[Dict[str, float]] = []
    meta = {"request_ids": [], "cost_usd": 0.0, "cuts_s": [round(c, 2) for c in cuts]}
    next_label = 0
    prev_chunk: List[Dict[str, Any]] = []

    for i in range(len(bounds) - 1):
        lo = max(0.0, bounds[i] - (OVERLAP_S if i else 0))
        hi = min(duration, bounds[i + 1] + (OVERLAP_S if i < len(bounds) - 2 else 0))
        chunk, segs = _span(path, lo, hi, duration, language, diarize, meta)

        # sprekerlabels globaal maken; in de overlap afstemmen op het vorige stuk
        mapping = _align_speakers(prev_chunk, chunk, bounds[i] - OVERLAP_S, bounds[i] + OVERLAP_S) if i else {}
        local = {}
        for w in chunk:
            s = w["speaker"]
            if s not in local:
                if s in mapping:
                    local[s] = mapping[s]
                else:
                    local[s] = f"spk{next_label}"
                    next_label += 1
            w["speaker"] = local[s]

        words += [w for w in chunk if bounds[i] <= w["start"] < bounds[i + 1]]
        segments += [s for s in segs if bounds[i] <= s["start"] < bounds[i + 1]]
        prev_chunk = chunk

    return {"words": words, "segments": segments, "duration": duration, "meta": meta}


def letter_soup(words: List[Dict[str, Any]], window_s: float = 60.0) -> List[float]:
    """Startmomenten (s) van vensters waarin het model per letter is gaan uitschrijven
    ('s e l a n d …'): >25% van de woorden is één letter. Gewone tekst zit rond 0–2%."""
    bad: List[float] = []
    if not words:
        return bad
    t0, t1 = words[0]["start"], words[-1]["start"]
    t = t0
    while t <= t1:
        ws = [w for w in words if t <= w["start"] < t + window_s]
        if len(ws) >= 20 and sum(len(re.sub(r"\W", "", w["word"])) == 1 for w in ws) / len(ws) > 0.25:
            bad.append(t)
        t += window_s / 2
    return bad


def _span(path: str, lo: float, hi: float, duration: float, language: str, diarize: bool,
          meta: Dict[str, Any], depth: int = 0) -> Tuple[List[Dict[str, Any]], List[Dict[str, float]]]:
    """Transcribeer [lo, hi]; bij lettersoep opnieuw in twee helften (andere context → andere decodering)."""
    whole = lo == 0 and hi >= duration
    d = _request(_encode(path, lo, None if whole else hi - lo), language, diarize)
    st = d.get("inference_status") or {}
    meta["request_ids"].append(d.get("request_id"))
    meta["cost_usd"] += float(st.get("cost") or 0)
    words = [dict(word=w["word"], start=w["start"] + lo, end=w["end"] + lo, speaker=w.get("speaker") or "speaker_0")
             for w in d.get("words") or []]
    segs = [dict(start=s["start"] + lo, end=s["end"] + lo) for s in d.get("segments") or []]

    soup = letter_soup(words)
    if not soup:
        return words, segs
    if depth >= 3 or hi - lo < 120:
        meta.setdefault("suspect_s", []).extend(round(t, 1) for t in soup)
        return words, segs
    sil = _silences(path, (lo + hi) / 2 - 20, 40)
    mid = (lambda a, b: (a + b) / 2)(*max(sil, key=lambda x: x[1] - x[0])) if sil else (lo + hi) / 2
    meta.setdefault("resplit_s", []).append(round(mid, 1))
    w1, s1 = _span(path, lo, mid, duration, language, diarize, meta, depth + 1)
    w2, s2 = _span(path, mid, hi, duration, language, diarize, meta, depth + 1)
    if diarize:   # sprekerlabels van de tweede helft zijn een eigen nummering
        for w in w2:
            w["speaker"] = f"{w['speaker']}~{depth}"
    return ([w for w in w1 if w["start"] < mid] + [w for w in w2 if w["start"] >= mid],
            [s for s in s1 if s["start"] < mid] + [s for s in s2 if s["start"] >= mid])


def to_assemblyai(raw: Dict[str, Any], language: str = "nl", diarize: bool = False) -> Dict[str, Any]:
    """Ruwe DeepInfra-woorden → AssemblyAI-vormige transcript_data."""
    letters: Dict[str, str] = {}
    words = []
    for w in sorted(raw["words"], key=lambda w: w["start"]):
        text = (w["word"] or "").strip()
        if not text:
            continue
        spk = letters.setdefault(w["speaker"], chr(ord("A") + len(letters)) if len(letters) < 26 else f"S{len(letters)}")
        words.append({"text": text, "start": int(round(w["start"] * 1000)), "end": int(round(w["end"] * 1000)),
                      "confidence": 1.0, "speaker": spk})

    # segmentgrenzen (ms): een woord dat op/na een grens begint opent een nieuw segment
    seg_starts = sorted(int(round(s["start"] * 1000)) for s in raw.get("segments") or [])
    utterances: List[Dict[str, Any]] = []
    si, cur_seg = 0, -1
    for w in words:
        while si < len(seg_starts) and seg_starts[si] <= w["start"]:
            si += 1
        new_seg = si != cur_seg
        cur_seg = si
        u = utterances[-1] if utterances else None
        if (u and u["speaker"] == w["speaker"] and w["start"] - u["end"] <= UTT_GAP_S * 1000
                and (not new_seg or w["end"] - u["start"] <= UTT_MAX_S * 1000)):
            u["words"].append(w)
            u["end"] = w["end"]
        else:
            utterances.append({"speaker": w["speaker"], "start": w["start"], "end": w["end"], "words": [w], "confidence": 1.0})
    for u in utterances:
        u["text"] = " ".join(x["text"] for x in u["words"])

    return {
        "text": " ".join(u["text"] for u in utterances),
        "words": words,
        "utterances": utterances,
        "entities": [],
        "chapters": None,
        "confidence": 1.0,
        "language_code": language,
        "language_confidence": None,
        "audio_duration": int(round(raw["duration"])),
        # AssemblyAI-velden voor features die hier niet bestaan
        "summary": None,
        "auto_highlights_result": None,
        "sentiment_analysis_results": None,
        "content_safety_labels": None,
        "iab_categories_result": None,
        "transcriber": {"provider": "deepinfra", "model": MODEL, "diarize": diarize, **raw["meta"]},
    }

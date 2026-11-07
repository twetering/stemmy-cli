#!/usr/bin/env python3
"""
STT-benchmark voor Nederlandse podcastaudio.

Draait elk systeem op dezelfde clips (zie clips.json) en bewaart per systeem/clip:
tekst, of er woordtijden zijn, en de doorlooptijd. Evaluatie: evaluate.py.

    PYTHONPATH=src python benchmark/stt_nl/run.py --systems runpod:large-v3-turbo scribe_v1 voxtral
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))
from dotenv import load_dotenv  # noqa: E402

load_dotenv(ROOT / ".env", override=True)

OUT = ROOT / "output" / "stt_bench"
CLIPS = json.load(open(OUT / "clips.json"))


def _words(ws, key_text="text", key_s="start", key_e="end"):
    return [dict(w=w[key_text], s=w.get(key_s), e=w.get(key_e)) for w in ws]


# ── adapters ─────────────────────────────────────────────────────────────

def runpod(model: str):
    from stemmy_cli.storage.runpod_api import build_worker_input, run_job_async, wait_for_job
    from stemmy_cli.storage.s3 import download_transcript_json_from_s3_uri

    def run(name, clip):
        inp = build_worker_input(item_id=f"sttbench-{name}-{model}", audio_url=clip["s3_url"], language="nl",
                                 model=model, diarize=False, s3_key=f"benchmarks/stt_nl/out/{name}-{model}.json")
        inp["beam_size"] = 5
        job = run_job_async(inp)
        st = wait_for_job(job["id"], timeout_sec=1800, poll_interval_sec=3)
        o = st.get("output") or {}
        d = download_transcript_json_from_s3_uri(o["s3_uri"])
        td = d.get("transcript_data", d)
        words = [w for seg in td.get("segments", td.get("utterances", [])) for w in seg.get("words", [])]
        return dict(text=td.get("text") or " ".join(s.get("text", "") for s in td.get("segments", [])),
                    words=_words(words, "word" if words and "word" in words[0] else "text"),
                    exec_ms=st.get("executionTime"), delay_ms=st.get("delayTime"),
                    seconds_compute=o.get("seconds_compute"))
    return run


def scribe(model: str):
    def run(name, clip):
        r = requests.post("https://api.elevenlabs.io/v1/speech-to-text", headers={"xi-api-key": os.environ["ELEVENLABS_API_KEY"]},
                          data=dict(model_id=model, language_code="nld", cloud_storage_url=clip["s3_url"],
                                    tag_audio_events="false", diarize="false"), timeout=600)
        r.raise_for_status()
        d = r.json()
        return dict(text=d["text"], words=_words([w for w in d.get("words", []) if w.get("type") == "word"]))
    return run


def voxtral(model: str = "voxtral-mini-latest"):
    def run(name, clip):
        r = requests.post("https://api.mistral.ai/v1/audio/transcriptions",
                          headers={"Authorization": f"Bearer {os.environ['MISTRAL_API_KEY']}"},
                          data=dict(model=model, language="nl", file_url=clip["s3_url"]),
                          files={"_": (None, "")}, timeout=600)
        if r.status_code >= 400:
            raise RuntimeError(r.text[:300])
        d = r.json()
        segs = d.get("segments") or []
        return dict(text=d.get("text", ""), words=[], segments=len(segs))
    return run


def deepgram(model: str = "nova-3"):
    def run(name, clip):
        r = requests.post(f"https://api.deepgram.com/v1/listen?model={model}&language=nl&smart_format=true&punctuate=true",
                          headers={"Authorization": f"Token {os.environ['DEEPGRAM_API_KEY']}"},
                          json={"url": clip["s3_url"]}, timeout=600)
        if r.status_code >= 400:
            raise RuntimeError(r.text[:300])
        alt = r.json()["results"]["channels"][0]["alternatives"][0]
        return dict(text=alt["transcript"], words=_words(alt.get("words", []), "punctuated_word"))
    return run


def assembly(model: str = "universal"):
    def run(name, clip):
        H = {"authorization": os.environ["ASSEMBLY_API_KEY"]}
        body = dict(audio_url=clip["s3_url"], language_code="nl", speech_model=model)
        r = requests.post("https://api.assemblyai.com/v2/transcript", headers=H, json=body, timeout=60)
        if r.status_code >= 400:
            raise RuntimeError(r.text[:300])
        tid = r.json()["id"]
        while True:
            d = requests.get(f"https://api.assemblyai.com/v2/transcript/{tid}", headers=H, timeout=60).json()
            if d["status"] in ("completed", "error"):
                break
            time.sleep(3)
        if d["status"] == "error":
            raise RuntimeError(d.get("error"))
        return dict(text=d["text"], words=[dict(w=w["text"], s=w["start"] / 1000, e=w["end"] / 1000) for w in d.get("words", [])])
    return run


def openai_tr(model: str):
    def run(name, clip):
        audio = requests.get(clip["s3_url"], timeout=60).content
        r = requests.post("https://api.openai.com/v1/audio/transcriptions",
                          headers={"Authorization": f"Bearer {os.environ['OPENAI_API_KEY']}"},
                          data=dict(model=model, language="nl", response_format="json"),
                          files={"file": (f"{name}.mp3", audio, "audio/mpeg")}, timeout=600)
        if r.status_code >= 400:
            raise RuntimeError(r.text[:300])
        return dict(text=r.json()["text"], words=[])
    return run


CLEAN = ("Audio transcription. Language: as spoken. Wording: omit fillers and accidental repetitions; keep the remaining "
         "spoken wording unchanged. Formatting: punctuation and capitalization. Output: transcript only.")


def deepinfra_nemotron(model: str = "nvidia/NVIDIA-Nemotron-3.5-Transcribe-30B-A4B", instruction: str | None = None):
    def run(name, clip):
        audio = requests.get(clip["s3_url"], timeout=60).content
        r = requests.post(f"https://api.deepinfra.com/v1/inference/{model}",
                          headers={"Authorization": f"bearer {os.environ['DEEPINFRA_API_KEY']}"},
                          data=dict(language="nl", chunk_level="word", **({"instruction": instruction} if instruction else {})),
                          files={"audio": (f"{name}.mp3", audio, "audio/mpeg")}, timeout=600)
        if r.status_code >= 400:
            raise RuntimeError(r.text[:300])
        d = r.json()
        st = d.get("inference_status", {})
        return dict(text=d["text"], words=_words(d.get("words", []), "word"),
                    exec_ms=st.get("runtime_ms"), cost=st.get("cost"))
    return run


SYSTEMS = {
    "deepinfra:nemotron-3.5-transcribe": lambda: deepinfra_nemotron(),
    "deepinfra:nemotron-3.5-transcribe-clean": lambda: deepinfra_nemotron(instruction=CLEAN),
    "runpod:large-v3-turbo": lambda: runpod("large-v3-turbo"),
    "runpod:large-v3": lambda: runpod("large-v3"),
    "runpod:large-v2": lambda: runpod("large-v2"),
    "scribe_v1": lambda: scribe("scribe_v1"),
    "scribe_v2": lambda: scribe("scribe_v2"),
    "voxtral": lambda: voxtral("voxtral-mini-latest"),
    "deepgram:nova-3": lambda: deepgram("nova-3"),
    "assembly:universal": lambda: assembly("universal"),
    "openai:gpt-4o-transcribe": lambda: openai_tr("gpt-4o-transcribe"),
    "openai:gpt-4o-mini-transcribe": lambda: openai_tr("gpt-4o-mini-transcribe"),
}


def run_system(sysname: str):
    fn = SYSTEMS[sysname]()
    out = {}
    for name, clip in CLIPS.items():
        t0 = time.time()
        try:
            res = fn(name, clip)
            res["wall"] = round(time.time() - t0, 2)
        except Exception as e:
            res = dict(error=str(e)[:300], wall=round(time.time() - t0, 2))
        out[name] = res
        print(f"  {sysname:32s} {name:10s} {'FOUT ' + res['error'][:80] if 'error' in res else str(len(res['text'].split())) + ' woorden'}  ({res['wall']}s)", flush=True)
    path = OUT / "results" / (sysname.replace(":", "__") + ".json")
    path.parent.mkdir(parents=True, exist_ok=True)
    json.dump(out, open(path, "w"), ensure_ascii=False, indent=1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--systems", nargs="+", default=list(SYSTEMS))
    a = ap.parse_args()
    with ThreadPoolExecutor(len(a.systems)) as ex:
        list(ex.map(run_system, a.systems))


if __name__ == "__main__":
    main()

"""STT-benchmark tegen een vLLM-server met NVIDIA Nemotron-3.5-Transcribe (chat/completions + CTC-woordtijden).

    python benchmark/stt_nl/run_nemotron.py https://<pod>-8000.proxy.runpod.net [--load 32]
"""
import argparse, base64, json, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import requests

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "output" / "stt_bench"
PROMPT = ("Audio transcription. Language: as spoken. Wording: verbatim, including fillers and repetitions. "
          "Formatting: punctuation and capitalization. Output: transcript only.")


def transcribe(base, path, timestamps=True):
    audio = base64.b64encode(Path(path).read_bytes()).decode()
    body = dict(model="nemotron", temperature=0, max_tokens=16384,
                messages=[{"role": "user", "content": [
                    {"type": "text", "text": PROMPT},
                    {"type": "audio_url", "audio_url": {"url": f"data:audio/mpeg;base64,{audio}"}}]}],
                chat_template_kwargs={"enable_thinking": False}, skip_special_tokens=False, seed=0)
    if timestamps:
        body["mm_processor_kwargs"] = {"capture_ctc_timestamps": True}
    r = requests.post(f"{base}/v1/chat/completions", json=body, timeout=1800)
    r.raise_for_status()
    d = r.json()
    ts = d.get("ctc_timestamps") or {}
    words = [dict(w=w["word"], s=w["start"], e=w["end"]) for w in ts.get("words") or []]
    return d["choices"][0]["message"]["content"], words, ts.get("error"), d.get("usage", {})


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("base")
    ap.add_argument("--load", type=int, default=0, help="doorvoertest: N gelijktijdige requests over de clips")
    a = ap.parse_args()
    clips = json.load(open(OUT / "clips.json"))

    res = {}
    for name in clips:
        t = time.time()
        text, words, err, usage = transcribe(a.base, OUT / "clips" / f"{name}.mp3")
        res[name] = dict(text=text, words=words, ts_error=err, wall=round(time.time() - t, 2), usage=usage)
        print(f"  {name:10s} {len(text.split())} woorden, {len(words)} woordtijden{' FOUT ' + str(err) if err else ''} ({res[name]['wall']}s)", flush=True)
    json.dump(res, open(OUT / "results" / "vllm__nemotron-3.5-transcribe.json", "w"), ensure_ascii=False, indent=1)

    if a.load:
        jobs = [OUT / "clips" / f"{n}.mp3" for n in clips] * (a.load // len(clips) + 1)
        jobs = jobs[:a.load]
        t0 = time.time()
        with ThreadPoolExecutor(a.load) as ex:
            list(ex.map(lambda p: transcribe(a.base, p), jobs))
        wall = time.time() - t0
        audio_s = 180 * len(jobs)
        print(f"doorvoer: {len(jobs)} x 180s parallel in {wall:.1f}s = {audio_s / wall:.0f}x realtime (met woordtijden)")


if __name__ == "__main__":
    main()

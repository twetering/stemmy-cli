"""STT-benchmark tegen een vLLM-server met Voxtral (OpenAI-compatibele /v1/audio/transcriptions)."""
import json, sys, time, subprocess, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import requests

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "output" / "stt_bench"
BASE, MODEL = sys.argv[1], sys.argv[2]


def transcribe(path, chunk_s=600):
    """Lange audio in stukken van chunk_s (parallel), korte in één keer."""
    dur = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)]))
    starts = [s for s in range(0, int(dur) + 1, chunk_s)] if dur > chunk_s + 30 else [0]
    def one(s):
        if len(starts) == 1:
            data = Path(path).read_bytes()
        else:
            data = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(s), "-t", str(chunk_s), "-i", str(path), "-ac", "1", "-ar", "16000",
                                   "-c:a", "libmp3lame", "-b:a", "64k", "-f", "mp3", "-"], capture_output=True, check=True).stdout
        r = requests.post(f"{BASE}/v1/audio/transcriptions", data=dict(model=MODEL, language="nl", temperature=0),
                          files={"file": ("a.mp3", data, "audio/mpeg")}, timeout=1800)
        r.raise_for_status()
        return r.json()["text"]
    with ThreadPoolExecutor(8) as ex:
        return " ".join(ex.map(one, starts)), dur


if __name__ == "__main__":
    clips = json.load(open(OUT / "clips.json"))
    t0 = time.time()
    def run(name):
        t = time.time()
        text, dur = transcribe(OUT / "clips" / f"{name}.mp3")
        return name, dict(text=text, words=[], wall=round(time.time() - t, 2))
    with ThreadPoolExecutor(6) as ex:
        res = dict(ex.map(run, clips))
    wall = time.time() - t0
    for k, v in res.items():
        print(f"  {k:10s} {len(v['text'].split())} woorden ({v['wall']}s)")
    print(f"6 clips (18 min audio) parallel in {wall:.1f}s = {1080/wall:.0f}x realtime")
    json.dump(res, open(OUT / "results" / f"vllm__{MODEL.split('/')[-1]}.json", "w"), ensure_ascii=False, indent=1)

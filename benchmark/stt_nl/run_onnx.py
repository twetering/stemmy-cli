"""Lokale ONNX-run (onnx-asr) van NVIDIA Parakeet-TDT-0.6b-v3 / Canary-1b-v2 op de STT-testset."""
import json, sys, time
from pathlib import Path
import onnx_asr

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "output" / "stt_bench"
CLIPS = json.load(open(OUT / "clips.json"))
name = sys.argv[1]                      # bv. nemo-parakeet-tdt-0.6b-v3
quant = sys.argv[2] if len(sys.argv) > 2 else "int8"
t = time.time()
model = onnx_asr.load_model(name, quantization=quant, providers=["CPUExecutionProvider"])
vad = onnx_asr.load_vad("silero", providers=["CPUExecutionProvider"])
model = model.with_vad(vad, max_speech_duration_s=25)   # lange audio in stukken op stiltes
print(f"{name} geladen in {time.time()-t:.0f}s", flush=True)
res = {}
for clip in CLIPS:
    t = time.time()
    kw = {"language": "nl"} if "canary" in name else {}
    parts = list(model.recognize(str(OUT / "clips" / f"{clip}.wav"), **kw))
    text = " ".join(p.text.strip() for p in parts)
    res[clip] = dict(text=text, words=[], wall=round(time.time() - t, 2))
    print(f"  {name} {clip:10s} {len(text.split())} woorden ({res[clip]['wall']}s voor 180s audio)", flush=True)
json.dump(res, open(OUT / "results" / f"local__{name}.json", "w"), ensure_ascii=False, indent=1)

import base64, json, os, sys, requests, time
from dotenv import load_dotenv
load_dotenv("/Users/tom/projects/stemmy_cli/.env", override=True)
LOG = "/private/tmp/claude-503/s/357018328757/scratchpad/studie/astra_log.jsonl"
def vraag(clips, tekst, max_out=900, effort="low"):
    inhoud = []
    for c in clips:
        b = base64.b64encode(open(c, "rb").read()).decode()
        inhoud.append({"type": "input_audio", "audio_url": f"data:audio/mpeg;base64,{b}"})
    inhoud.append({"type": "input_text", "text": tekst})
    t0 = time.time()
    r = requests.post("https://api.openai.com/v1/responses", headers={"Authorization": f"Bearer {os.environ['OPENAI_API_KEY']}"},
                      json={"model": "gpt-6.3-astra", "input": [{"role": "user", "content": inhoud}], "reasoning": {"effort": effort},
                            "max_output_tokens": max_out}, timeout=240)
    j = r.json()
    if r.status_code != 200: return {"fout": j}
    uit = "".join(c.get("text", "") for o in j.get("output", []) if o.get("type") == "message" for c in o.get("content", []))
    u = j.get("usage", {})
    kosten = u.get("input_tokens", 0) * 8e-6 + u.get("output_tokens", 0) * 40e-6
    rec = dict(clips=[os.path.basename(c) for c in clips], vraag=tekst[:120], antwoord=uit, usage=u, dollar=round(kosten, 4), s=round(time.time() - t0, 1))
    open(LOG, "a").write(json.dumps(rec, ensure_ascii=False) + "\n")
    return rec
if __name__ == "__main__":
    print(json.dumps(vraag(sys.argv[1:-1], sys.argv[-1]), ensure_ascii=False, indent=1))

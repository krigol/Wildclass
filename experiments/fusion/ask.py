"""Asks the local Ollama for sample fusions. Only talks to localhost and writes answers.json beside itself."""
import json, pathlib, time, urllib.request
here = pathlib.Path(__file__).parent
requests = json.loads((here / "requests.json").read_text(encoding="utf-8"))
answers = []
for i, r in enumerate(requests, 1):
    body = {"model": "qwen3.5:4b", "prompt": r["prompt"], "format": r["format"], "think": False, "stream": False,
            "keep_alive": "5m", "options": {"temperature": 0.7, "num_ctx": 4096, "num_predict": 500}}
    start = time.time()
    try:
        q = urllib.request.Request("http://localhost:11434/api/generate", json.dumps(body).encode(), {"Content-Type": "application/json"})
        g = json.load(urllib.request.urlopen(q, timeout=300))
        a = {"id": r["id"], "seconds": round(time.time() - start, 1), "read": g.get("prompt_eval_count"), "response": g["response"]}
    except Exception as e:
        a = {"id": r["id"], "seconds": round(time.time() - start, 1), "error": str(e) + " " + (e.read().decode()[:300] if hasattr(e, "read") else "")}
    answers.append(a)
    (here / "answers.json").write_text(json.dumps(answers), encoding="utf-8")
    print(i, "of", len(requests), a["id"], a["seconds"], a.get("error", "ok"), flush=True)

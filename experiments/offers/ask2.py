"""Asks the local Ollama for sample level-up offers. Only talks to localhost and writes answers2.json beside itself.
Can be started again: it skips what is already answered. Waits while anything else, such as the game, uses Ollama."""
import json, pathlib, subprocess, time, urllib.request

here = pathlib.Path(__file__).parent
requests = json.loads((here / "requests2.json").read_text(encoding="utf-8"))
out = here / "answers2.json"
answers = json.loads(out.read_text(encoding="utf-8")) if out.exists() else []
done = {a["id"] for a in answers if "response" in a}
answers = [a for a in answers if a["id"] in done]


def busy():
    lines = subprocess.run(["netstat", "-n", "-p", "TCP"], capture_output=True, text=True).stdout.splitlines()
    return any(":11434" in line and "ESTABLISHED" in line for line in lines)


def ask(r):
    waited = 0
    while busy() and waited < 60:
        time.sleep(2)
        waited += 2
    body = {"model": "qwen3.5:4b", "prompt": r["prompt"], "format": r["format"], "think": False, "stream": False,
            "keep_alive": "5m", "options": {"temperature": r["temperature"], "num_ctx": 4096, "num_predict": r["max"]}}
    start = time.time()
    try:
        q = urllib.request.Request("http://localhost:11434/api/generate", json.dumps(body).encode(), {"Content-Type": "application/json"})
        with urllib.request.urlopen(q, timeout=300) as g:
            g = json.load(g)
        a = {"id": r["id"], "seconds": round(time.time() - start, 2), "response": g["response"]}
    except Exception as e:
        a = {"id": r["id"], "seconds": round(time.time() - start, 2), "error": str(e)}
    answers.append(a)
    out.write_text(json.dumps(answers), encoding="utf-8")
    return a


for i, r in enumerate(requests, 1):
    follow = r["id"].replace("D-", "P-")
    if r["id"] in done and follow in done:
        continue
    a = next((a for a in answers if a["id"] == r["id"] and "response" in a), None) or ask(r)
    # The second question depends on the idea that the first one picked.
    if "then" in r and "response" in a and follow not in done:
        a = ask(r["then"][json.loads(a["response"])["best"]])
    if i % 25 == 0 or "error" in a:
        print(i, "of", len(requests), a["id"], a["seconds"], a.get("error", "ok"), flush=True)
print("finished", len(answers), "answers,", sum("error" in a for a in answers), "errors", flush=True)

"""Sends sample wishes to the local Ollama and prints what it understood. Temporary.

Usage: python ask_cost.py
"""
import json
import pathlib
import time
import urllib.request

data = json.loads((pathlib.Path(__file__).parent / "cost.json").read_text("utf-8"))
print("n|asked_cost|asked_cooldown|cost|drawback|effects|seconds")
for number, item in enumerate(data["items"], 1):
    body = {
        "model": "qwen3.5:4b",
        "prompt": item["prompt"],
        "format": data["format"],
        "stream": False,
        "think": False,
        "keep_alive": "30m",
        "options": {"temperature": 0.7, "num_ctx": 4096, "num_predict": 500},
    }
    request = urllib.request.Request(
        "http://localhost:11434/api/generate",
        json.dumps(body).encode(),
        {"Content-Type": "application/json"},
    )
    start = time.time()
    try:
        with urllib.request.urlopen(request, timeout=180) as response:
            a = json.loads(json.load(response)["response"])
        effects = " + ".join(
            "/".join([e["effect"], e["when"], e["boost"], e["lasts"]])
            for e in a["effects"]
        )
        line = [a["asked_cost"], a["asked_cooldown"], a["cost"], a["drawback"], effects]
    except Exception as error:  # A failed wish must not stop the others.
        line = ["ERROR", str(error)[:80]]
    print(number, *line, round(time.time() - start, 1), sep="|", flush=True)

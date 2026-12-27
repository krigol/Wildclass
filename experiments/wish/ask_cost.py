"""Compares two ways to read the cost and cooldown of a wish. Temporary.

Usage: python ask_cost.py
"""
import json
import pathlib
import time
import urllib.request

data = json.loads((pathlib.Path(__file__).parent / "cost.json").read_text("utf-8"))


def ask(prompt, form, temperature, tokens):
    body = {
        "model": "qwen3.5:4b",
        "prompt": prompt,
        "format": form,
        "stream": False,
        "think": False,
        "keep_alive": "30m",
        "options": {"temperature": temperature, "num_ctx": 4096, "num_predict": tokens},
    }
    request = urllib.request.Request(
        "http://localhost:11434/api/generate",
        json.dumps(body).encode(),
        {"Content-Type": "application/json"},
    )
    start = time.time()
    try:
        with urllib.request.urlopen(request, timeout=180) as response:
            answer = json.loads(json.load(response)["response"])
    except Exception as error:  # A failed wish must not stop the others.
        answer = {"error": str(error)[:80]}
    return answer, round(time.time() - start, 1)


def asked(a):
    keys = ("cost_words", "asked_cost", "cooldown_words", "asked_cooldown")
    return [a.get(key, a.get("error")) for key in keys]


print("LONG n|cost_words|asked_cost|cooldown_words|asked_cooldown|cost|drawback|effects|seconds")
for number, item in enumerate(data["items"], 1):
    a, seconds = ask(item["prompt"], data["format"], 0.7, 500)
    effects = " + ".join(
        "/".join([e["effect"], e["when"], e["boost"], e["lasts"]])
        for e in a.get("effects", [])
    )
    print(number, *asked(a), a.get("cost"), a.get("drawback"), effects, seconds, sep="|", flush=True)
print("SHORT n|cost_words|asked_cost|cooldown_words|asked_cooldown|seconds")
for number, item in enumerate(data["items"], 1):
    a, seconds = ask(item["short"], data["short"], 0, 120)
    print(number, *asked(a), seconds, sep="|", flush=True)

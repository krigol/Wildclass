"""Sends sample wishes to the local Ollama and saves the answers. Temporary."""
import json
import pathlib
import urllib.request

here = pathlib.Path(__file__).parent
answers = []
for item in json.loads((here / "requests.json").read_text("utf-8")):
    request = urllib.request.Request(
        "http://localhost:11434/api/generate",
        json.dumps(item["body"]).encode(),
        {"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=300) as response:
        body = json.load(response)
    seconds = round(body["total_duration"] / 1e9, 1)
    answers.append({"seconds": seconds, "read": body.get("prompt_eval_count"), "answer": body["response"]})
    print(json.dumps(answers[-1], ensure_ascii=False), flush=True)
(here / "answers.json").write_text(json.dumps(answers, ensure_ascii=False), "utf-8")

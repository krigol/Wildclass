"""Sends the sample wishes to the local Ollama. Temporary.

Usage: python ask.py OUTPUT_FILE [MODEL] [think]
"""
import json
import pathlib
import sys
import time
import urllib.request

here = pathlib.Path(__file__).parent
output = pathlib.Path(sys.argv[1])
model = sys.argv[2] if len(sys.argv) > 2 else "qwen3.5:4b"
think = "think" in sys.argv[3:]
with output.open("w", encoding="utf-8") as file:
    for item in json.loads((here / "requests.json").read_text("utf-8")):
        body = {**item["body"], "model": model, "think": think}
        if think:
            body["options"] = {**body["options"], "num_ctx": 8192, "num_predict": 5000}
        request = urllib.request.Request(
            "http://localhost:11434/api/generate",
            json.dumps(body).encode(),
            {"Content-Type": "application/json"},
        )
        start = time.time()
        try:
            with urllib.request.urlopen(request, timeout=180) as response:
                result = json.load(response)
            answer = result["response"]
            try:
                answer = json.loads(answer)
            except ValueError:
                pass
            line = {
                "wish": item["wish"],
                "seconds": round(time.time() - start, 1),
                "written": result.get("eval_count"),
                "answer": answer,
            }
        except Exception as error:  # A failed wish must not stop the others.
            line = {"wish": item["wish"], "error": str(error)}
        file.write(json.dumps(line, ensure_ascii=False, separators=(",", ":")) + "\n")
        file.flush()
        print(line["wish"], line.get("seconds"), line.get("error", ""), flush=True)

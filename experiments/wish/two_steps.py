"""The model writes a skill's rules, reads them back in plain words, and corrects them. Temporary.

Usage: python two_steps.py OUTPUT_FILE [MODEL]
"""
import json
import pathlib
import sys
import time
import urllib.request

from make_rules_test import EVENTS, PROMPT, SCHEMA, WISHES, record

output = pathlib.Path(sys.argv[1])
model = sys.argv[2] if len(sys.argv) > 2 else "qwen3.5:4b"

# Written down before the first run of this script, and never used to improve it.
NEW_WISHES = """
the enemy bleeds more each time I hit it
my health can't go below half
two ghosts that take turns attacking
trade my allies for one huge hit
my shield grows every time my pets bite
I get tired but my next skills are free
when the enemy hits me it falls asleep
hurt the enemy for all the health I have healed
a time bomb that gets stronger with each hit I take
make the enemy weaker the more it burns
I want to be a mirror
one very strong wolf instead of many
half of my pain goes to my allies' strength
every turn I don't attack, my next attack gets bigger
suck the energy out of the enemy
a wall of ice that hits back
""".strip().splitlines()

GENERAL = """How to choose well:
- "I", "me" and "my" are the hero. A poison, bomb, fire or curse in a wish is for the enemy.
- "every second turn" is when turn_ends with every 2. "every third attack" is when hero_attacks with every 3.
- Something that gets worse or stronger every turn changes again at every turn_ends.
- "double damage" adds the same amount once more: when hero_attacks, by -amount.
- To take something from one side, use two changes: minus for one, plus for the other.
- To use something up, change it by minus its own value, such as -hero.shield.
- Something that happens later is when turn_ends with a delay, and nothing before it.
- Allies have no health. Their stats are attack and turns_left.
- "permanent" and "forever" are 99. "for a while" is 3.

"""


def fields(**names: int) -> dict:
    return record(**{name: {"type": "string", "maxLength": size} for name, size in names.items()})["properties"]


def ordered(first: dict) -> dict:
    """Puts short notes before the rules, so that the model decides those first."""
    properties = {**first, **{k: v for k, v in SCHEMA["properties"].items() if k != "understood"}}
    return {"type": "object", "properties": properties, "required": list(properties)}


WRITE = ordered(fields(who_gains=60, who_suffers=60, which_event=80, how_often_and_how_long=80, understood=240))
REVIEW = ordered(fields(what_the_rules_do_wrong=200, understood=240))


def ask(prompt: str, schema: dict, seed: int) -> dict:
    body = {
        "model": model,
        "prompt": prompt,
        "format": schema,
        "think": False,
        "stream": False,
        "keep_alive": "30m",
        "options": {"temperature": 0.3, "num_ctx": 6144, "num_predict": 900, "seed": seed},
    }
    request = urllib.request.Request(
        "http://localhost:11434/api/generate", json.dumps(body).encode(), {"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(request, timeout=180) as response:
        return json.loads(json.load(response)["response"])


def spoken(action: dict) -> str:
    if action["action"] == "summon":
        return f"summon {action['count']} allies with attack {action['attack']} for {action['turns_left']} turns"
    if action["action"] == "repeat_skill":
        return "repeat the skill used before"
    return f"change the {action['stat']} of {action['who']} by {action['by']}"


def read_back(answer: dict) -> str:
    lines = []
    for rule in answer["rules"]:
        often = "" if rule["every"] == 1 else f", but only every {rule['every']}th time"
        start = f"After {rule['delay']} turns, " if rule["delay"] else ""
        time_ = "" if rule["when"] == "skill_used" else f" This works for {rule['lasts']} turns."
        condition = "" if rule["if"] == "always" else f", if {rule['if']}"
        event = EVENTS[rule["when"]].split(";")[0].split(":")[0]
        lines.append(f"- {start}{rule['when']} ({event}){often}{condition}: {', and '.join(map(spoken, rule['do']))}.{time_}")
    return "\n".join(lines)


start_of_wish = "\nWish: "
RULES = PROMPT[: PROMPT.rindex(start_of_wish)]
examples = RULES.index("Examples:")
RULES = RULES[:examples] + GENERAL + RULES[examples:]

with output.open("w", encoding="utf-8") as file:
    for wish in WISHES + NEW_WISHES:
        line: dict = {"wish": wish}
        start = time.time()
        try:
            quoted = json.dumps(wish, ensure_ascii=False)
            first = ask(f"{RULES}\nWish: {quoted}", WRITE, 1)
            line["first_seconds"] = round(time.time() - start, 1)
            line["first"] = {key: first[key] for key in ("understood", "rules", "cost")}
            second = ask(
                f"{RULES}\nWish: {quoted}\nA helper wrote these rules for it:\n{json.dumps(first['rules'])}\n"
                f"In plain words, they do this:\n{read_back(first)}\n\n"
                "Compare that with the wish, word for word. In what_the_rules_do_wrong, name what is missing, added or "
                'aimed at the wrong side, or write "nothing". Then write the corrected rules. '
                "If nothing is wrong, repeat the same rules.",
                REVIEW,
                2,
            )
            line["second"] = {k: second[k] for k in ("what_the_rules_do_wrong", "rules", "cost", "types", "name")}
        except Exception as error:  # A failed wish must not stop the others.
            line["error"] = str(error)
        line["seconds"] = round(time.time() - start, 1)
        file.write(json.dumps(line, ensure_ascii=False, separators=(",", ":")) + "\n")
        file.flush()
        print(line["seconds"], wish, line.get("error", ""), flush=True)

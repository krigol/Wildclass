"""Prints the answers in a short form, and how often a name or flavour hints at a type that the skill doesn't have."""
import collections, json, pathlib, re

here = pathlib.Path(__file__).parent
answers = {a["id"]: a for a in json.loads((here / "answers2.json").read_text(encoding="utf-8"))}
requests = {r["id"]: r for r in json.loads((here / "requests2.json").read_text(encoding="utf-8"))}
E = dict(damage="d", burn="b", freeze="f", shield="s", heal="h", weaken="w", empower="e", summon="u", drain="r")
W = dict(now="n", hit="h", skill="s", block="k", bloom="m", thaw="t")
WORDS = dict(fire="fire|flame|ember|burn|blaz|ash|cinder|pyre|scorch", frost="frost|ice|icy|snow|frozen|freez|winter|rime|glaci",
             storm="storm|lightning|thunder|gale|spark", nature="thorn|root|vine|briar|bloom|moss|leaf|leaves|bramble",
             shadow="shadow|dark|void|gloom|midnight|dusk|smoke", holy="holy|sacred|bless|divine|radian|oath")
leaks, seconds, said = collections.Counter(), collections.defaultdict(list), []
order = lambda i: (i[0], *map(int, i[2:].split("-")))
lines = collections.defaultdict(list)
for i in sorted(answers, key=order):
    a, kind = answers[i], i[0]
    seconds[kind].append(a["seconds"])
    try:
        r = json.loads(a["response"])
    except Exception:
        lines[kind].append(i[2:] + ":BAD")
        continue
    if kind == "D":
        lines[kind].append(i[2:] + ":" + r["best"])
        continue
    cell = r["drawback"][0].upper() + " " + " ".join(E[e["type"]] + W[e["when"]] + str(e["weight"]) for e in r["effects"])
    lines[kind].append(i[2:] + ":" + (r["idea"] + " " if kind == "Q" else "") + cell)
    prompt = requests["A-" + i[2:]]["prompt"]
    text = r["name"] + ". " + r["flavour"]
    themes = [t for t in WORDS if t + " magic:" in prompt]
    found = [t for t in WORDS if t not in themes and re.search(r"\b(" + WORDS[t] + ")", text, re.I)]
    leaks[kind] += bool(found)
    if int(i[2:].split("-")[0]) % 7 == 3:
        said.append(i + "|" + text)
for kind, cells in lines.items():
    print(kind, "; ".join(cells))
print("hints at another type:", dict(leaks), "of", {k: len(v) for k, v in seconds.items()})
print("seconds:", {k: round(sum(v) / len(v), 2) for k, v in seconds.items()})
print("\n".join(said))

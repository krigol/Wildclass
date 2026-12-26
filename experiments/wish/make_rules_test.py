"""Builds sample requests in which the model writes a skill's rules itself. Temporary."""
import json
import pathlib

EVENTS = {
    "skill_used": "once, at the moment the hero uses this skill",
    "turn_ends": "at the end of each turn",
    "hero_attacks": "the hero hits the enemy; amount = damage dealt",
    "ally_attacks": "an ally hits the enemy; amount = damage dealt",
    "enemy_attacks": "the enemy hits; amount = damage of the hit",
    "hero_loses_health": "amount = health lost",
    "hero_gains_health": "amount = health gained",
    "enemy_loses_health": "for any reason; amount = health lost",
    "hero_uses_other_skill": "amount = its energy cost",
    "shield_blocks": "amount = damage blocked",
    "enemy_wakes": "the enemy's stun ends",
    "ally_leaves": "an ally's time is over",
}
STATS = {
    "health": "minus hurts, plus heals",
    "shield": "blocks damage",
    "attack": "damage of every hit from now on; minus makes hits weaker",
    "energy": "hero only: lets the hero use more skills",
    "burning": "damage at every turn end: fire, poison, bleeding",
    "stunned_turns": "turns in which it can't act: frozen, asleep, scared",
    "turns_left": "allies only: how long they stay; 99 = until the fight ends",
    "cooldowns": "hero only: turns until the other skills are ready",
}
PROMPT = f"""You write the rules of one new skill for a turn-based fight between a hero and one enemy. A player says in their own words what the skill should do. Build exactly that from the parts below, and nothing more.

A skill is a list of rules. Each rule says: when this event happens, if this condition is true, do these actions.

EVENTS (when):
{chr(10).join(f"- {name}: {text}" for name, text in EVENTS.items())}
delay = turns to wait after the skill is used before the rule starts, usually 0.
every = 1 for each time, 2 for every second time, and so on.
lasts = how many turns the rule stays active. 99 = the whole fight. For skill_used it is 1.

ACTIONS (do):
- change: changes a stat of someone by a formula. who: hero, enemy, all_allies, or this_ally (the ally of the event).
- summon: adds allies to the hero's side. count, attack, turns_left (3 is normal, 99 = until the fight ends).
- repeat_skill: the skill used before this one happens again.

STATS (stat):
{chr(10).join(f"- {name}: {text}" for name, text in STATS.items())}

FORMULAS (by, attack, count, if) are short maths with + - * / and:
- P: the skill's power. The game sets it so that the skill is fair. Use P for normal strength, 2*P for strong, P/2 for weak.
- amount: the number that belongs to the event.
- hero.health, hero.max_health, hero.shield, hero.energy, enemy.health, enemy.max_health, enemy.shield, enemy.burning
- allies: number of allies. turn: number of the turn. uses: how often this skill was used before.
An if can compare with < > = and is "always" if there is no condition.

Examples:

Wish: "thorns on my armour that throw back half of what hits me"
{{"understood":"Each time the enemy hits the hero, the enemy loses half of that damage.","rules":[{{"when":"enemy_attacks","delay":0,"every":1,"lasts":99,"if":"always","do":[{{"action":"change","who":"enemy","stat":"health","by":"-amount/2"}}]}}],"types":["nature","physical"],"cost":2,"name":"Bramble Mail"}}

Wish: "two hounds, and they bite harder when the enemy is nearly dead"
{{"understood":"Summon two allies. While the enemy is below half health, each ally bite hurts it more.","rules":[{{"when":"skill_used","delay":0,"every":1,"lasts":1,"if":"always","do":[{{"action":"summon","count":"2","attack":"P","turns_left":"3"}}]}},{{"when":"ally_attacks","delay":0,"every":1,"lasts":3,"if":"enemy.health < enemy.max_health/2","do":[{{"action":"change","who":"enemy","stat":"health","by":"-P"}}]}}],"types":["nature"],"cost":2,"name":"Blood Scent"}}

Wish: "I drink a potion that makes me strong but hurts me later"
{{"understood":"The hero's attacks get stronger at once. After 3 turns the hero loses health.","rules":[{{"when":"skill_used","delay":0,"every":1,"lasts":1,"if":"always","do":[{{"action":"change","who":"hero","stat":"attack","by":"P"}}]}},{{"when":"turn_ends","delay":3,"every":1,"lasts":1,"if":"always","do":[{{"action":"change","who":"hero","stat":"health","by":"-P"}}]}}],"types":["shadow"],"cost":1,"name":"Borrowed Strength"}}

Types to choose from: physical, fire, frost, storm, nature, shadow, holy. cost is 1 for a small skill, 2 for a medium one, 3 for a huge one.
First write in "understood" what must happen, then the rules that do exactly that.

Wish: """

FORMULA = {"type": "string", "maxLength": 60}
WHO = {"enum": ["hero", "enemy", "all_allies", "this_ally"]}


def action(kind: str, **fields: object) -> dict:
    properties = {"action": {"enum": [kind]}, **fields}
    return {"type": "object", "properties": properties, "required": list(properties)}


def record(**properties: object) -> dict:
    return {"type": "object", "properties": properties, "required": list(properties)}


def listed(items: dict, most: int) -> dict:
    return {"type": "array", "minItems": 1, "maxItems": most, "items": items}


NUMBER = {"type": "integer", "minimum": 0, "maximum": 99}
SCHEMA = record(
    understood={"type": "string", "maxLength": 240},
    rules=listed(
        record(
            when={"enum": list(EVENTS)},
            delay=NUMBER,
            every={"type": "integer", "minimum": 1, "maximum": 9},
            lasts=NUMBER,
            **{"if": FORMULA},
            do=listed(
                {
                    "anyOf": [
                        action("change", who=WHO, stat={"enum": list(STATS)}, by=FORMULA),
                        action("summon", count=FORMULA, attack=FORMULA, turns_left=FORMULA),
                        action("repeat_skill"),
                    ]
                },
                3,
            ),
        ),
        4,
    ),
    types=listed({"enum": ["physical", "fire", "frost", "storm", "nature", "shadow", "holy"]}, 3),
    cost={"type": "integer", "minimum": 1, "maximum": 3},
    name={"type": "string", "maxLength": 32},
)

# Kris's own wishes first. The rest were written down before the first test run.
WISHES = """
I summon three permanent demons that grow in strength and summon another copy that lasts until killed every other turn
When I summon a demon, increase the remaining time of my demons and give them more damage permanently
I permanently increase the damage of my allies
every damage i deal the next few turns, heals me
i get healed for a lot
every point of health I lose is a point of health the enemy loses
i stun the enemy
swap my health with the enemy's health
my shield explodes when it breaks
the enemy forgets how to fight for a while and gets weaker each turn
every third attack hits like a truck
my allies die and I get their strength
if I have full health my attacks deal double damage
steal the enemy's armour and wear it
when the enemy is stunned my wolves go crazy
a poison that gets worse every turn
I lose half my health and the enemy loses the same amount
the less energy I have the stronger I hit
a guardian angel that saves me when I'm about to die
nothing happens for three turns and then everything explodes
whenever I heal, my allies get stronger
turn all my shield into fire
I hit harder for each skill I used
a ghost that stuns the enemy every second turn
""".strip().splitlines()

requests = [
    {
        "wish": wish,
        "body": {
            "model": "qwen3.5:4b",
            "prompt": PROMPT + json.dumps(wish, ensure_ascii=False),
            "format": SCHEMA,
            "think": False,
            "stream": False,
            "keep_alive": "30m",
            "options": {"temperature": 0.4, "num_ctx": 6144, "num_predict": 900, "seed": 1},
        },
    }
    for wish in WISHES
]
target = pathlib.Path(__file__).parent / "requests.json"
target.write_text(json.dumps(requests, ensure_ascii=False), "utf-8")
print(len(requests), len(PROMPT))

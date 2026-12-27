import {
  balance,
  budgetFor,
  cooldownFor,
  MAX_COOLDOWN,
  type WeightedEffect,
} from "./balance";
import { GUARD } from "./baseSkills";
import { describeSkill } from "./describe";
import { describeGear, type Gear } from "./gear";
import {
  type Boost,
  DRAWBACKS,
  type Drawback,
  type Effect,
  type EffectPlan,
  type EffectType,
  InvalidSkillError,
  isHonest,
  isRecord,
  MAX_COST,
  MAX_EFFECTS,
  MAX_FLAVOUR_LENGTH,
  MAX_NAME_LENGTH,
  MAX_WEIGHT,
  pick,
  readFlavour,
  SHAPES,
  type Shape,
  type Skill,
  SPELL_CLASSES,
  type SpellClass,
  type Trigger,
  text,
  wholeNumber,
} from "./skill";
import type { Proposal } from "./skillMaker";
import type { ModelWork, SkillTiming } from "./timing";

/**
 * A skill the player asks for in their own words. Unlike the other choices, code
 * picks no types, idea or cost. The model turns the wish into rules, and code only
 * checks that they can work and sets the numbers.
 */
export interface WishRequest {
  readonly wish: string;
  /** What the hero can do now, so a wish can build on it. */
  readonly skills: readonly Skill[];
  readonly gear?: readonly Gear[];
  readonly level: number;
  /** How the last fight went, in one line. */
  readonly lastFight?: string;
}

export const MAX_WISH_LENGTH = 200;
const MAX_TYPES = 3;
const MAX_PLAN_LENGTH = 200;
const MAX_ASKED_LENGTH = 60;

export const TYPE_MEANINGS: Readonly<Record<SpellClass, string>> = {
  physical: "weapons, steel, strength",
  fire: "flames, heat",
  frost: "ice, cold",
  storm: "lightning, wind, speed",
  nature: "plants, beasts, growth",
  shadow: "darkness, blood, curses",
  holy: "light, blessings, protection",
};

/**
 * The model reads and writes these words instead of the game's own, because a small
 * model understands "each_time_ally_attacks" much better than "ally".
 */
type Word<T extends string> = readonly [value: T, meaning: string];
export type Words<T extends string> = Readonly<Record<string, Word<T>>>;

export const EFFECT_WORDS = {
  hurt_enemy: ["damage", "hits the enemy"],
  burn_enemy: ["burn", "hurts the enemy a little every turn: fire, poison"],
  freeze_enemy: ["freeze", "the enemy skips its next move: ice, sleep, stun"],
  weaken_enemy: ["weaken", "the enemy hits less hard"],
  curse_enemy: ["curse", "the enemy's own attack hurts the enemy"],
  break_enemy_armour: ["strip", "destroys the enemy's shield"],
  double_the_burn: ["stoke", "makes the burn on the enemy twice as strong"],
  explode_the_burn: ["detonate", "all burn on the enemy explodes at once"],
  steal_life: ["drain", "hits the enemy and heals the hero by as much"],
  heal_hero: ["heal", "gives the hero health"],
  shield_hero: ["shield", "blocks damage: armour, hiding, protection"],
  keep_shield: ["keep", "the hero's shield stays one more turn"],
  summon_ally: [
    "summon",
    "a creature fights beside the hero: a wolf, skeleton, swarm, tree, pet",
  ],
  strengthen_next_attack: ["empower", "the next attack hits harder"],
  strengthen_all_attacks: ["momentum", "all attacks hit harder from now on"],
  repeat_last_skill: ["echo", "the skill used before this one happens again"],
  ready_all_skills: ["refresh", "all other skills can be used again"],
  give_energy: ["energy", "the hero can use more skills: speed, extra time"],
} as const satisfies Words<EffectType>;

export const WHEN_WORDS = {
  at_once: ["now", "when the skill is used"],
  when_ice_breaks: ["thaw", "when a frozen enemy thaws"],
  each_time_enemy_hits_hero: ["hit", "revenge, thorns, striking back"],
  each_time_shield_blocks: ["block", "when the hero's shield stops a hit"],
  each_time_hero_attacks: ["attack", "with every other attack of the hero"],
  each_time_hero_uses_same_type: [
    "skill",
    "with every other skill that shares a type with this one",
  ],
  each_time_ally_attacks: ["ally", "when a summoned creature bites or hits"],
  each_time_enemy_burns: ["burn", "when burn hurts the enemy"],
  each_time_hero_heals: ["heal", "when the hero gets health back"],
  every_turn: ["turn", "at the end of every turn"],
  two_turns_later: [
    "bloom",
    "once, after a delay: a bomb, a trap, a slow heavy blow",
  ],
} as const satisfies Words<Trigger | "now">;

export const BOOST_WORDS = {
  none: ["none", "always the same"],
  double_if_enemy_burns: ["burning", ""],
  triple_if_enemy_frozen: ["frozen", ""],
  double_if_enemy_nearly_dead: ["finish", ""],
  double_if_hero_nearly_dead: ["wounded", ""],
  more_the_less_health_hero_has: ["missing", ""],
  more_each_time_it_is_used: ["ramp", "grows during the fight"],
  more_for_each_ally: ["pack", ""],
  more_for_each_skill_this_turn: ["chain", ""],
  more_from_hero_shield: ["spend", "uses up the shield to hit harder"],
  ally_grows_each_turn: ["grow", "only for summon_ally"],
  extra_healing_becomes_shield: ["overflow", "only for heal_hero"],
} as const satisfies Words<Boost | "none">;

/**
 * What the player says about the energy cost and the cooldown. Unlike the rest of the
 * answer, these are fixed, and the strength is balanced around them.
 */
const COST_WORDS = {
  not_mentioned: [0, "the wish says nothing about energy or cost"],
  "1_energy": [1, "low cost, cheap, the minimum"],
  "2_energy": [2, "medium cost"],
  "3_energy": [3, "high cost, expensive, all energy"],
} as const;

const COOLDOWN_WORDS = {
  not_mentioned: [undefined, "the wish says nothing about how often it works"],
  no_cooldown: [0, "usable again and again, several times a turn"],
  "1_turn": [1, "low or short cooldown"],
  "2_turns": [2, "medium cooldown"],
  "3_turns": [3, ""],
  "4_turns": [4, "high or long cooldown"],
  "5_turns": [MAX_COOLDOWN, "the longest cooldown"],
} as const;

/**
 * The order matters: the model copies what the wish says about cost and cooldown
 * before it plans, because its plan leaves that out. It names the skill last.
 */
export const WISH_SCHEMA = {
  type: "object",
  properties: {
    cost_words: { type: "string", maxLength: MAX_ASKED_LENGTH },
    asked_cost: { enum: Object.keys(COST_WORDS) },
    cooldown_words: { type: "string", maxLength: MAX_ASKED_LENGTH },
    asked_cooldown: { enum: Object.keys(COOLDOWN_WORDS) },
    plan: { type: "string", maxLength: MAX_PLAN_LENGTH },
    types: {
      type: "array",
      minItems: 1,
      maxItems: MAX_TYPES,
      items: { enum: SPELL_CLASSES },
    },
    cost: { type: "integer", minimum: 1, maximum: MAX_COST },
    drawback: { enum: ["none", ...DRAWBACKS] },
    effects: {
      type: "array",
      minItems: 1,
      maxItems: MAX_EFFECTS,
      items: {
        type: "object",
        properties: {
          when: { enum: Object.keys(WHEN_WORDS) },
          effect: { enum: Object.keys(EFFECT_WORDS) },
          boost: { enum: Object.keys(BOOST_WORDS) },
          lasts: { enum: ["few_turns", "whole_fight"] },
          weight: { type: "integer", minimum: 1, maximum: MAX_WEIGHT },
        },
        required: ["when", "effect", "boost", "lasts", "weight"],
      },
    },
    shape: { enum: SHAPES },
    name: { type: "string", maxLength: MAX_NAME_LENGTH },
    flavour: { type: "string", maxLength: MAX_FLAVOUR_LENGTH },
  },
  required: [
    "cost_words",
    "asked_cost",
    "cooldown_words",
    "asked_cooldown",
    "plan",
    "types",
    "cost",
    "drawback",
    "effects",
    "shape",
    "name",
    "flavour",
  ],
} as const;

/** Turns the model's word into the game's own. */
export function fromWord<T extends string>(
  words: Words<T>,
  value: unknown,
  field: string,
): T {
  return (words[pick(value, Object.keys(words), field)] as Word<T>)[0];
}

const DRAWBACK_MEANINGS: Readonly<Record<Drawback, string>> = {
  health: "the hero pays health for more power",
  once: "works once per fight, but much stronger",
};

export function meanings(
  title: string,
  words: Readonly<Record<string, readonly [unknown, string] | string>>,
): string[] {
  const lines = Object.entries(words).map(([word, about]) => {
    const meaning = typeof about === "string" ? about : about[1];
    return meaning ? `- ${word}: ${meaning}` : `- ${word}`;
  });
  return [title, ...lines];
}

interface ExampleEffect {
  readonly when: keyof typeof WHEN_WORDS;
  readonly effect: keyof typeof EFFECT_WORDS;
  readonly boost?: keyof typeof BOOST_WORDS;
  readonly lasts?: "whole_fight";
}

/** Shows the model that a wish can need one effect or several, and how they join. */
function example(
  wish: string,
  plan: string,
  types: readonly SpellClass[],
  effects: readonly ExampleEffect[],
  [shape, name, flavour]: readonly [Shape, string, string],
  {
    askedCost = ["", "not_mentioned"],
    askedCooldown = ["", "not_mentioned"],
    cost = 2,
    drawback = "none",
  }: {
    askedCost?: readonly [string, keyof typeof COST_WORDS];
    askedCooldown?: readonly [string, keyof typeof COOLDOWN_WORDS];
    cost?: number;
    drawback?: string;
  } = {},
): string[] {
  const answer = {
    cost_words: askedCost[0],
    asked_cost: askedCost[1],
    cooldown_words: askedCooldown[0],
    asked_cooldown: askedCooldown[1],
    plan,
    types,
    cost,
    drawback,
    effects: effects.map(({ when, effect, boost = "none", lasts }) => ({
      when,
      effect,
      boost,
      lasts: lasts ?? "few_turns",
      weight: 2,
    })),
    shape,
    name,
    flavour,
  };
  return [`Wish: ${JSON.stringify(wish)}`, JSON.stringify(answer), ""];
}

const WISH_EXAMPLES = [
  ...example(
    "my ghosts should steal life for me",
    "Summon a ghost. Each time an ally attacks, steal life.",
    ["shadow"],
    [
      { when: "at_once", effect: "summon_ally" },
      { when: "each_time_ally_attacks", effect: "steal_life" },
    ],
    [
      "summon",
      "Choir of the Hungry",
      "Pale hands reach out of the mist and come back glowing.",
    ],
  ),
  ...example(
    "thorns on my armour",
    "Each time the enemy hits the hero, hurt the enemy, for the whole fight.",
    ["nature", "physical"],
    [
      {
        when: "each_time_enemy_hits_hero",
        effect: "hurt_enemy",
        lasts: "whole_fight",
      },
    ],
    ["shield", "Bramble Mail", "Black thorns curl out between steel plates."],
  ),
  ...example(
    "a punch that hurts more when I'm angry and wounded",
    "Hurt the enemy, with more damage the less health the hero has.",
    ["physical"],
    [
      {
        when: "at_once",
        effect: "hurt_enemy",
        boost: "more_the_less_health_hero_has",
      },
    ],
    ["slash", "Red Knuckles", "A bloodied fist swings out of the dust."],
    { cost: 1 },
  ),
  ...example(
    "cover him in snow until he sleeps, then wake him with a bang",
    "Freeze the enemy. When the ice breaks, hurt the enemy.",
    ["frost", "storm"],
    [
      { when: "at_once", effect: "freeze_enemy" },
      { when: "when_ice_breaks", effect: "hurt_enemy" },
    ],
    ["rain", "Rude Awakening", "Soft snow piles up, then a thunderclap."],
  ),
  ...example(
    "a deal with the devil: one huge heal, but only once",
    "Heal the hero a lot, once per fight.",
    ["shadow"],
    [{ when: "at_once", effect: "heal_hero" }],
    ["burst", "The Devil's Loan", "A smiling shadow signs in red."],
    { cost: 3, drawback: "once" },
  ),
  ...example(
    "a clock that gives me more time every turn",
    "At the end of every turn, give energy for the next turn.",
    ["storm"],
    [{ when: "every_turn", effect: "give_energy" }],
    ["burst", "Stolen Minutes", "Brass hands spin backwards in blue sparks."],
  ),
  ...example(
    "a cheap ember I can throw again and again",
    "Burn the enemy.",
    ["fire"],
    [{ when: "at_once", effect: "burn_enemy" }],
    ["bolt", "Restless Ember", "A red spark hops from palm to palm."],
    {
      askedCost: ["cheap", "1_energy"],
      askedCooldown: ["again and again", "no_cooldown"],
      cost: 1,
    },
  ),
  ...example(
    "a quick stab with a low cooldown",
    "Hurt the enemy.",
    ["physical"],
    [{ when: "at_once", effect: "hurt_enemy" }],
    ["slash", "Rat's Tooth", "A short knife flickers out and back."],
    { askedCooldown: ["low cooldown", "1_turn"], cost: 1 },
  ),
  ...example(
    "a flood that drinks all the energy I have",
    "Hurt the enemy.",
    ["frost"],
    [{ when: "at_once", effect: "hurt_enemy" }],
    ["rain", "The River Rises", "Black water climbs over the banks."],
    { askedCost: ["all the energy", "3_energy"], cost: 3 },
  ),
  ...example(
    "call a bear, long cooldown is fine",
    "Summon a bear.",
    ["nature"],
    [{ when: "at_once", effect: "summon_ally" }],
    ["summon", "Old Cave Waker", "A huge shape yawns behind the pines."],
    { askedCooldown: ["long cooldown", "4_turns"] },
  ),
];

/** What works for the hero in every fight, so new things can build on it. */
export function gearLines(gear: readonly Gear[], level: number): string[] {
  return [
    "The hero's equipment, which always works by itself:",
    ...gear.map(
      (piece) => `- ${piece.name}: ${describeGear(piece, level).join(". ")}.`,
    ),
  ];
}

/** The rules come first and never change, so Ollama can reuse its work on them. */
export function wishPrompt({
  wish,
  skills,
  gear = [],
  level,
  lastFight,
}: WishRequest): string {
  const known = skills.map(
    (skill) =>
      `- ${skill.name} (${skill.types.join(", ")}): ${describeSkill(skill, level).join(". ")}.`,
  );
  return [
    "You turn a player's wish into one new skill for a turn-based RPG on a dark fantasy frontier. Follow the wish as closely as the rules allow, even if it is strange. Never add an effect the wish doesn't ask for or need.",
    "",
    ...meanings("types, one to three:", TYPE_MEANINGS),
    "",
    ...meanings("effect:", EFFECT_WORDS),
    "",
    ...meanings("when:", WHEN_WORDS),
    "",
    ...meanings("boost:", BOOST_WORDS),
    "",
    ...meanings("asked_cost:", COST_WORDS),
    "",
    ...meanings("asked_cooldown:", COOLDOWN_WORDS),
    "",
    ...meanings("drawback, or none:", DRAWBACK_MEANINGS),
    "",
    "Answer with JSON:",
    "- cost_words: first copy the words of the wish about its cost or energy, such as low cost, cheap or 3 energy. Empty if there are none.",
    "- asked_cost: what those words mean. not_mentioned only if there are none.",
    "- cooldown_words: copy the words of the wish about its cooldown or how often it can be used. Empty if there are none.",
    "- asked_cooldown: what those words mean. not_mentioned only if there are none.",
    "- plan: say in one short sentence what happens and when, using the words above. Every effect must come from the plan.",
    "- types: the types that fit the wish, the most important one first.",
    "- cost: as asked. If not_mentioned, 1 for a small skill, 2 for a medium one, 3 for a huge one.",
    "- drawback: none, unless the wish asks for a price, a sacrifice or a one-time skill.",
    "- effects: as few as the wish needs. lasts is whole_fight only if the wish is about the whole fight or forever. weight is 1 to 3 for its importance.",
    "- shape: how it looks: bolt, beam, burst, rain, slash, shield or summon. summon is only for creatures.",
    `- name: an evocative name of 2 to 4 words, at most ${MAX_NAME_LENGTH} characters.`,
    "- flavour: one short sentence, at most 15 words, on what the player sees. It shows the things the wish names. No numbers and no rules.",
    "",
    ...WISH_EXAMPLES,
    "The hero's skills:",
    ...known,
    ...(gear.length > 0 ? ["", ...gearLines(gear, level)] : []),
    ...(lastFight ? ["", `The last fight: ${lastFight}`] : []),
    "",
    `Wish: ${JSON.stringify(wish)}`,
  ].join("\n");
}

/** Effects that belong to certain types. A wish for one brings the type with it. */
const OWNERS: Readonly<Partial<Record<EffectType, readonly SpellClass[]>>> = {
  burn: ["fire", "nature", "shadow"], // Poison burns too.
  detonate: ["fire"],
  stoke: ["fire"],
  freeze: ["frost"],
  heal: ["holy", "nature", "shadow"],
  drain: ["shadow"],
  curse: ["shadow"],
  energy: ["storm"],
  echo: ["storm"],
};

function readTypes(
  value: unknown,
  effects: readonly { readonly type: EffectType }[],
): SpellClass[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new InvalidSkillError("The skill has no type");
  }
  const wanted = new Set(
    value.map((type: unknown) => pick(type, SPELL_CLASSES, "type")),
  );
  const needed: SpellClass[] = [];
  for (const { type } of effects) {
    const owners = OWNERS[type];
    const has = (owner: SpellClass) =>
      wanted.has(owner) || needed.includes(owner);
    if (owners?.[0] && !owners.some(has)) needed.push(owners[0]);
  }
  const kept = [...wanted].slice(0, Math.max(0, MAX_TYPES - needed.length));
  return [...kept, ...needed];
}

/** What only works at once, because repeating it would break the game. */
const ONLY_NOW: ReadonlySet<EffectType> = new Set(["echo", "refresh", "keep"]);
const ONLY_ONCE: ReadonlySet<EffectType> = new Set(["stoke", "detonate"]);
const NEVER_CHAINED: ReadonlySet<EffectType> = new Set(["energy", "freeze"]);
const ONCE: ReadonlySet<Trigger> = new Set(["thaw", "bloom"]);
/** These work once or not at all, so nothing can make them stronger. */
const NO_BOOST: ReadonlySet<EffectType> = new Set([
  "freeze",
  "detonate",
  "echo",
  "energy",
  "curse",
  "keep",
  "strip",
  "stoke",
  "refresh",
]);

export function allowedTrigger(
  type: EffectType,
  when: Trigger | undefined,
): Trigger | undefined {
  if (!when || ONLY_NOW.has(type)) return undefined;
  if (ONLY_ONCE.has(type) && !ONCE.has(when)) return undefined;
  if (NEVER_CHAINED.has(type) && ["skill", "attack", "heal"].includes(when)) {
    return undefined;
  }
  if (type === "freeze" && when === "thaw") return undefined;
  // It would wait for what it brings itself.
  if ((type === "heal" || type === "drain") && when === "heal") {
    return undefined;
  }
  if (type === "summon" && when === "ally") return undefined;
  if (type === "burn" && when === "burn") return undefined;
  // A shield gained after the enemy's hit would be gone before the next one.
  if (type === "shield" && ["hit", "block", "thaw", "burn"].includes(when)) {
    return "turn";
  }
  return when;
}

export function allowedBoost(type: EffectType, boost: Boost): boolean {
  if (NO_BOOST.has(type)) return false;
  if (type === "summon") return boost === "grow";
  if (boost === "grow") return false;
  if (boost === "overflow") return type === "heal";
  if (boost === "spend" || boost === "combo") return type === "damage";
  return true;
}

/** Joins effects that do the same at the same time. The more important one stays. */
function withoutTwins(effects: readonly WeightedEffect[]): WeightedEffect[] {
  const joined = new Map<string, WeightedEffect>();
  for (const effect of effects) {
    const key = `${effect.type} ${effect.when}`;
    const twin = joined.get(key);
    const best = twin && twin.weight >= effect.weight ? twin : effect;
    const lasts = effect.lasts ?? twin?.lasts;
    joined.set(key, { ...best, ...(lasts ? { lasts } : {}) });
  }
  return [...joined.values()];
}

function readEffects(value: unknown): WeightedEffect[] {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.length > MAX_EFFECTS
  ) {
    throw new InvalidSkillError(`The effects must be 1 to ${MAX_EFFECTS}`);
  }
  const effects = value.map((effect: unknown): WeightedEffect => {
    if (!isRecord(effect)) throw new InvalidSkillError("Invalid effect");
    const type = fromWord<EffectType>(EFFECT_WORDS, effect.effect, "effect");
    const wanted = fromWord<Trigger | "now">(WHEN_WORDS, effect.when, "time");
    const boost = fromWord<Boost | "none">(BOOST_WORDS, effect.boost, "boost");
    // A shield or a poison for the whole fight has to come back every turn.
    const isRenewed =
      wanted === "now" &&
      effect.lasts === "whole_fight" &&
      (type === "shield" || type === "burn");
    const when = isRenewed
      ? "turn"
      : allowedTrigger(type, wanted === "now" ? undefined : wanted);
    const lasts =
      effect.lasts === "whole_fight" &&
      when &&
      !ONCE.has(when) &&
      type !== "freeze";
    return {
      type,
      weight: wholeNumber(effect.weight, MAX_WEIGHT, "Effect weight"),
      core: true,
      ...(when ? { when } : {}),
      ...(boost !== "none" && allowedBoost(type, boost) ? { boost } : {}),
      ...(lasts ? { lasts: "fight" as const } : {}),
    };
  });
  return withoutTwins(effects);
}

/**
 * What has to be there before an effect can do anything. A boost that uses up the
 * shield needs nothing, because every hero can guard.
 */
export function setupFor({
  type,
  when,
  boost,
}: EffectPlan): EffectType | undefined {
  if (when === "thaw" || boost === "frozen") return "freeze";
  if (when === "heal") return "heal";
  if (when === "ally" || boost === "pack") return "summon";
  if (when === "burn" || boost === "burning") return "burn";
  if (type === "stoke" || type === "detonate") return "burn";
  if (when === "block") return "shield";
  return undefined;
}

export function brings({ type }: EffectPlan, setup: EffectType): boolean {
  return type === setup || (setup === "heal" && type === "drain");
}

const FREEZE: WeightedEffect = { type: "freeze", weight: 1, core: true };

/**
 * Removes "tripled if frozen" where it could never happen. After a thaw, or when
 * the enemy hits, it isn't frozen. And boosts look at the fight before the skill,
 * so a skill's own ice comes too late for what it does at once.
 */
function withoutDeadBoosts(
  effects: readonly WeightedEffect[],
  skills: readonly Skill[],
): WeightedEffect[] {
  const freezes = (list: readonly EffectPlan[]) =>
    list.some((effect) => brings(effect, "freeze"));
  const heroFreezes = skills.some((skill) => freezes(skill.effects));
  const isDead = ({ when, boost }: WeightedEffect) =>
    boost === "frozen" &&
    (when === "thaw" ||
      when === "hit" ||
      when === "block" ||
      (!heroFreezes && (when === undefined || when === "bloom")));
  if (!effects.some(isDead)) return [...effects];
  const kept = effects.map((effect) => {
    if (!isDead(effect)) return effect;
    const { boost: _, ...plain } = effect;
    return plain;
  });
  // The wish is about ice, so it still gets some if there is room.
  return heroFreezes || freezes(kept) || kept.length >= MAX_EFFECTS
    ? kept
    : [FREEZE, ...kept];
}

/** The first effect that waits for something that neither the skill nor the hero has. */
function firstStuck(
  effects: readonly WeightedEffect[],
  skills: readonly Skill[],
): WeightedEffect | undefined {
  const known: EffectPlan[] = skills.flatMap((skill) => skill.effects);
  let stuck = [...effects];
  // An effect that works can set up others, so this looks again until nothing changes.
  for (;;) {
    const still = stuck.filter((effect) => {
      const setup = setupFor(effect);
      return setup && !known.some((other) => brings(other, setup));
    });
    if (still.length === stuck.length) return stuck[0];
    known.push(...stuck.filter((effect) => !still.includes(effect)));
    stuck = still;
  }
}

/**
 * Adds what the wish silently relies on, such as the ice that has to break. If the
 * hero already has a skill for that, the wish builds on it instead.
 */
function withSetup(
  effects: readonly WeightedEffect[],
  skills: readonly Skill[],
): WeightedEffect[] {
  const stuck = firstStuck(effects, skills);
  const type = stuck && setupFor(stuck);
  if (!type) return [...effects];
  return withSetup([{ type, weight: 1, core: true }, ...effects], skills);
}

/**
 * Drops the least important effect. It keeps those that others rely on, and
 * between equals it drops one that relies on something itself last.
 */
function withoutLeast(
  effects: readonly WeightedEffect[],
  skills: readonly Skill[],
): WeightedEffect[] {
  const without = (dropped: WeightedEffect) =>
    effects.filter((effect) => effect !== dropped);
  const stuck = firstStuck(effects, skills);
  const free = effects.filter(
    (effect) => stuck || !firstStuck(without(effect), skills),
  );
  const [least] = [...(free.length > 0 ? free : effects)]
    .reverse()
    .sort(
      (a, b) =>
        a.weight - b.weight ||
        Number(setupFor(a) !== undefined) - Number(setupFor(b) !== undefined),
    );
  return least ? without(least) : [];
}

/** What the player asked for, which the balance has to respect. */
interface Asked {
  readonly cost?: number;
  readonly cooldown?: number;
}

/** Used several times a turn, these would lock the enemy or grow without end. */
const NEEDS_COOLDOWN: ReadonlySet<EffectType> = new Set([
  "freeze",
  "curse",
  "energy",
  "echo",
  "refresh",
  "stoke",
  "momentum",
]);

function shortestCooldown(effects: readonly EffectPlan[]): number {
  return effects.some(
    ({ type, boost }) => NEEDS_COOLDOWN.has(type) || boost === "ramp",
  )
    ? 1
    : 0;
}

interface Deal {
  readonly cost: number;
  readonly cooldown: number;
  readonly drawback: Drawback | undefined;
}

/**
 * What a skill could cost, the best for the player first. What was asked for never
 * changes. Without a cooldown to respect, a skill that is too big for the cost that
 * was asked for waits longer, and works only once per fight if that isn't enough.
 */
function dealsFor(
  effects: readonly WeightedEffect[],
  cost: number,
  drawback: Drawback | undefined,
  asked: Asked,
): Deal[] {
  const costs = [];
  for (let energy = cost; energy <= (asked.cost ?? MAX_COST); energy++) {
    costs.push(energy);
  }
  if (asked.cooldown !== undefined) {
    const cooldown = Math.max(asked.cooldown, shortestCooldown(effects));
    return costs.map((energy) => ({ cost: energy, cooldown, drawback }));
  }
  const deals = costs.map(
    (energy): Deal => ({
      cost: energy,
      cooldown: cooldownFor(energy),
      drawback,
    }),
  );
  if (asked.cost !== undefined && drawback !== "once") {
    for (let turns = cooldownFor(cost) + 1; turns <= MAX_COOLDOWN; turns++) {
      deals.push({ cost, cooldown: turns, drawback });
    }
  }
  // A skill that works once could never grow with each use.
  if (effects.some(({ boost }) => boost === "ramp")) return deals;
  const once = costs.map(
    (energy): Deal => ({
      cost: energy,
      cooldown: cooldownFor(energy),
      drawback: "once",
    }),
  );
  return [...deals, ...once];
}

interface Priced {
  readonly cost: number;
  readonly cooldown: number;
  readonly drawback: Drawback | undefined;
  readonly effects: readonly Effect[];
}

/**
 * Finds the price of the wish, with everything it relies on. If it is too big for
 * its cost, it gets a higher cost, then works only once per fight, then lasts a few
 * turns instead of the whole fight, and only then loses its least important effect.
 * The player should get what they asked for, and pay for it. If they asked for a cost
 * or a cooldown, the rest has to fit it.
 */
function price(
  wanted: readonly WeightedEffect[],
  cost: number,
  drawback: Drawback | undefined,
  asked: Asked,
  skills: readonly Skill[],
): Priced {
  if (wanted.length === 0) throw new InvalidSkillError("The wish is too big");
  const complete = withSetup(wanted, skills);
  if (complete.length > MAX_EFFECTS) {
    return price(withoutLeast(wanted, skills), cost, drawback, asked, skills);
  }
  for (const deal of dealsFor(complete, cost, drawback, asked)) {
    const budget = budgetFor(deal.cost, deal.drawback, deal.cooldown);
    try {
      return { ...deal, effects: balance(complete, budget, false) };
    } catch (error) {
      if (!(error instanceof InvalidSkillError)) throw error;
    }
  }
  if (wanted.some(({ lasts }) => lasts)) {
    const shorter = wanted.map(({ lasts: _, ...effect }) => effect);
    return price(shorter, cost, drawback, asked, skills);
  }
  return price(withoutLeast(wanted, skills), cost, drawback, asked, skills);
}

/** Gives up what was asked for only if not even one effect of the wish fits it. */
function priceAsked(
  wanted: readonly WeightedEffect[],
  cost: number,
  drawback: Drawback | undefined,
  asked: Asked,
  skills: readonly Skill[],
): Priced {
  const { cooldown: _, ...costOnly } = asked;
  for (const kept of [asked, costOnly]) {
    try {
      return price(wanted, kept.cost ?? cost, drawback, kept, skills);
    } catch (error) {
      if (!(error instanceof InvalidSkillError)) throw error;
    }
  }
  return price(wanted, asked.cost ?? cost, drawback, {}, skills);
}

function readAsked(
  proposal: Record<string, unknown>,
  drawback: Drawback | undefined,
): Asked {
  const costWord = pick(
    proposal.asked_cost,
    Object.keys(COST_WORDS) as (keyof typeof COST_WORDS)[],
    "asked cost",
  );
  const cooldownWord = pick(
    proposal.asked_cooldown,
    Object.keys(COOLDOWN_WORDS) as (keyof typeof COOLDOWN_WORDS)[],
    "asked cooldown",
  );
  const [cost] = COST_WORDS[costWord];
  const [cooldown] = COOLDOWN_WORDS[cooldownWord];
  return {
    ...(cost ? { cost } : {}),
    // A skill that works once has no cooldown to speak of.
    ...(cooldown !== undefined && drawback !== "once" ? { cooldown } : {}),
  };
}

/** Says where the skill differs from the cost or the cooldown that was asked for. */
function noteOn(asked: Asked, { cost, cooldown, drawback }: Priced): string {
  const notes: string[] = [];
  if (asked.cost !== undefined && asked.cost !== cost) {
    notes.push(
      `This is too strong for ${asked.cost} energy, so it costs ${cost}.`,
    );
  }
  if (
    asked.cooldown !== undefined &&
    (asked.cooldown !== cooldown || drawback === "once")
  ) {
    notes.push("This is too strong for the cooldown you asked for.");
  }
  return notes.join(" ");
}

/** A skill that works once per fight can't get stronger with each use. */
function withoutGrowth(effects: readonly WeightedEffect[]): WeightedEffect[] {
  return effects.map((effect) => {
    if (effect.boost !== "ramp") return effect;
    const { boost: _, ...plain } = effect;
    return plain;
  });
}

export interface BuiltWish {
  readonly skill: Skill;
  /** What the player should know about it, or nothing. */
  readonly note: string;
}

/** Turns the model's reading of a wish into a balanced skill. */
export function buildWish(
  proposal: unknown,
  { wish, skills }: WishRequest,
): BuiltWish {
  if (!isRecord(proposal)) {
    throw new InvalidSkillError("The proposal is not an object");
  }
  const bargain =
    proposal.drawback === "none"
      ? undefined
      : pick(proposal.drawback, DRAWBACKS, "drawback");
  const read = withoutDeadBoosts(readEffects(proposal.effects), skills);
  const asked = readAsked(proposal, bargain);
  const priced = priceAsked(
    bargain === "once" ? withoutGrowth(read) : read,
    wholeNumber(proposal.cost, MAX_COST, "Cost"),
    bargain,
    asked,
    skills,
  );
  const { cost, cooldown, drawback, effects } = priced;
  const name = text(proposal.name, MAX_NAME_LENGTH, "Name");
  const taken = [...skills, GUARD].map((skill) => skill.name.toLowerCase());
  if (taken.includes(name.toLowerCase())) {
    throw new InvalidSkillError("The name is already taken");
  }
  const flavour = readFlavour(proposal.flavour);
  const summons = effects.some(({ type }) => type === "summon");
  const shape = pick(proposal.shape, SHAPES, "shape");
  const otherShape = shape === "summon" ? "burst" : shape;
  const skill: Skill = {
    name,
    // A sentence that promises too much would confuse, and the wish is on the card.
    flavour: isHonest(flavour, effects) ? flavour : "Your words took shape.",
    types: readTypes(proposal.types, effects),
    shape: summons ? "summon" : otherShape,
    cost,
    cooldown,
    ...(drawback ? { drawback } : {}),
    wish,
    byAi: true,
    effects,
  };
  return { skill, note: noteOn(asked, priced) };
}

/** The only way a wish reaches an AI model. */
export interface WishModel {
  grant(request: WishRequest): Promise<Proposal>;
}

export interface GrantedWish extends BuiltWish {
  /** How the model understood the wish. It is only the model's own words. */
  readonly plan: string;
  readonly timing: SkillTiming;
}

export interface FailedWish {
  readonly problem: string;
  readonly timing: SkillTiming;
}

/** There is no hand-made wish, so a bad answer is reported instead of hidden. */
export async function grantWish(
  request: WishRequest,
  model: WishModel,
): Promise<GrantedWish | FailedWish> {
  const start = performance.now();
  let work: ModelWork | undefined;
  const timing = (): SkillTiming => ({
    ms: performance.now() - start,
    ...(work ? { work } : {}),
  });
  try {
    const proposal = await model.grant(request);
    work = proposal.work;
    const { answer } = proposal;
    const built = buildWish(answer, request);
    const plan =
      isRecord(answer) && typeof answer.plan === "string" ? answer.plan : "";
    return { ...built, plan: plan.trim(), timing: timing() };
  } catch (error) {
    return {
      problem: error instanceof Error ? error.message : String(error),
      timing: timing(),
    };
  }
}

import type { Proposal } from "./askModel";
import {
  balance,
  budgetFor,
  cooldownFor,
  EVERY_OTHER_TURN,
  MAX_UNASKED_COOLDOWN,
  maxOf,
  needsCooldown,
  powerOf,
  priceOf,
  SMALLEST_EFFECT,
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
import {
  ENERGY_BEFORE_SKILL,
  readTerms,
  SIZE_WORDS,
  type Terms,
  withoutRemarks,
} from "./terms";
import type { SkillTiming } from "./timing";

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
export const MAX_TYPES = 3;
const MAX_PLAN_LENGTH = 200;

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

/** Turns the model's word into the game's own. */
export function fromWord<T extends string>(
  words: Words<T>,
  value: unknown,
  field: string,
): T {
  return (words[pick(value, Object.keys(words), field)] as Word<T>)[0];
}

/** Some words need a clearer meaning for a skill than for a monster core. */
export const SKILL_WHEN_WORDS = {
  ...WHEN_WORDS,
  each_time_hero_uses_same_type: [
    "skill",
    "with every other skill the hero plays after this one",
  ],
} as const satisfies Words<Trigger | "now">;
export const SKILL_BOOST_WORDS = {
  ...BOOST_WORDS,
  more_each_time_it_is_used: [
    "ramp",
    "only this same skill grows, each time it is used again",
  ],
  more_for_each_skill_this_turn: [
    "chain",
    "counts the skills used before this one, not the later ones",
  ],
} as const satisfies Words<Boost | "none">;

export const DRAWBACK_MEANINGS: Readonly<Record<Drawback, string>> = {
  health: "the hero pays health for more power",
  once: "works once per fight, but much stronger",
};

export function meanings(
  title: string,
  words: Readonly<Record<string, Word<string> | string>>,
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
    extra = "hurt_enemy",
    cost = 2,
    drawback = "none",
  }: {
    extra?: keyof typeof EXTRA_WORDS;
    cost?: number;
    drawback?: string;
  } = {},
): string[] {
  const answer = {
    plan,
    types,
    cost,
    drawback,
    effects: effects.map(({ when, effect, boost = "none", lasts }) => ({
      effect,
      when,
      boost,
      lasts: lasts ?? "few_turns",
      weight: 2,
    })),
    extra,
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
    { extra: "steal_life" },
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
    { extra: "shield_hero" },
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
    { extra: "shield_hero", cost: 3, drawback: "once" },
  ),
  ...example(
    "a clock that gives me more time every turn",
    "At the end of every turn, give energy for the next turn.",
    ["storm"],
    [{ when: "every_turn", effect: "give_energy" }],
    ["burst", "Stolen Minutes", "Brass hands spin backwards in blue sparks."],
    { extra: "strengthen_next_attack" },
  ),
];

/** What works for the hero in every fight, so new things can build on it. */
export function gearLines(gear: readonly Gear[], level: number): string[] {
  return [
    "The monster cores inside the hero, which always work by themselves:",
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
    ...meanings("when:", SKILL_WHEN_WORDS),
    "",
    ...meanings("boost:", SKILL_BOOST_WORDS),
    "",
    ...meanings("drawback, or none:", DRAWBACK_MEANINGS),
    "",
    "Answer with JSON:",
    "- plan: first say in one short sentence what happens and when, using the words above. Every effect must come from the plan.",
    "- types: the types that fit the wish, the most important one first.",
    "- cost: 1 for a small skill, 2 for a medium one, 3 for a huge one.",
    "- drawback: none, unless the wish asks for a price, a sacrifice or a one-time skill.",
    "- effects: as few as the wish needs. lasts is whole_fight only if the wish is about the whole fight or forever. weight is 1 to 3 for its importance.",
    "- extra: one more simple effect that suits the wish. The game adds it only if the skill would be too weak for its cost.",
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

export function readTypes(
  value: unknown,
  effects: readonly EffectPlan[],
  /** The types of the hero's other skills. */
  known: readonly SpellClass[],
): SpellClass[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new InvalidSkillError("The skill has no type");
  }
  const wanted = new Set(
    value.map((type: unknown) => pick(type, SPELL_CLASSES, "type")),
  );
  // Each effect keeps a type that it belongs to, from the wish if there is one.
  const needed = effects.flatMap(({ type }): SpellClass[] => {
    const owners = OWNERS[type] ?? [];
    const owner = [...wanted].find((other) => owners.includes(other));
    return [owner ?? owners[0] ?? []].flat();
  });
  // The model is told that this effect works with every skill of the hero, so the
  // hero's types join those of the wish.
  const waits = effects.some(({ when }) => when === "skill");
  const shared = waits ? known : [];
  const possible = [...new Set([...wanted, ...needed, ...shared])];
  const choose = (important: readonly SpellClass[]): SpellClass[] => {
    const chosen = [...new Set([...important, ...possible])].slice(
      0,
      MAX_TYPES,
    );
    return possible.filter((type) => chosen.includes(type));
  };
  const types = choose(needed);
  const [own] = shared;
  // Without any of the hero's types it would wait forever, so one takes a place.
  return !own || types.some((type) => shared.includes(type))
    ? types
    : choose([own, ...needed]);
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

/** Whether the game can do this at that time. No time means at once. */
export function canHappen(
  type: EffectType,
  when: Trigger | undefined,
): boolean {
  return allowedTrigger(type, when) === when;
}

/** A shield or a poison for the whole fight comes back every turn. */
function isRenewed(type: EffectType, when: Trigger | undefined): boolean {
  return when === undefined && (type === "shield" || type === "burn");
}

function canLast(type: EffectType, when: Trigger | undefined): boolean {
  return when === undefined
    ? isRenewed(type, when)
    : !ONCE.has(when) && type !== "freeze";
}

/** Which of the effects that work in the game are allowed here. */
export type Allows = (effect: EffectPlan) => boolean;

/** The times that go with the same boosts and lengths. */
interface EffectOptions {
  readonly times: string[];
  readonly boosts: readonly string[];
  readonly lengths: readonly string[];
}

function optionsOf(type: EffectType, allows: Allows): EffectOptions[] {
  const options = new Map<string, EffectOptions>();
  const lasting = ["few_turns", "whole_fight"];
  for (const lengths of [lasting, ["few_turns"]]) {
    for (const [time, [value]] of Object.entries(WHEN_WORDS)) {
      const when = value === "now" ? undefined : value;
      const lasts = canLast(type, when);
      if (!canHappen(type, when) || lasts !== (lengths === lasting)) continue;
      const boosts = Object.entries(BOOST_WORDS)
        .filter(([, [boost]]) => {
          const plan = { type, ...(when ? { when } : {}) };
          return boost === "none"
            ? allows(plan)
            : allowedBoost(type, boost) && allows({ ...plan, boost });
        })
        .map(([word]) => word);
      if (boosts.length === 0) continue;
      const key = JSON.stringify([boosts, lengths]);
      const same = options.get(key);
      if (same) same.times.push(time);
      else options.set(key, { times: [time], boosts, lengths });
    }
  }
  return [...options.values()];
}

/**
 * Every effect the game can do, with its times, boosts and lengths. The model can
 * only answer with these. If it could ask for more, code would have to turn the
 * wish into something else. Effects with the same options share a schema. The effect
 * comes first, so if it can't happen at the time the wish wants, the model picks
 * another time and not another effect.
 */
export function effectSchemas(allows: Allows = () => true) {
  const groups = new Map<string, string[]>();
  for (const [word, [type]] of Object.entries(EFFECT_WORDS)) {
    for (const options of optionsOf(type, allows)) {
      const key = JSON.stringify(options);
      groups.set(key, [...(groups.get(key) ?? []), word]);
    }
  }
  return [...groups].map(([key, effects]) => {
    const { times, boosts, lengths } = JSON.parse(key) as EffectOptions;
    return {
      type: "object",
      properties: {
        effect: { enum: effects },
        when: { enum: times },
        boost: { enum: boosts },
        lasts: { enum: lengths },
        weight: { type: "integer", minimum: 1, maximum: MAX_WEIGHT },
      },
      required: ["effect", "when", "boost", "lasts", "weight"],
    };
  });
}

/**
 * Simple effects that can be as weak or as strong as needed. The model picks one
 * that fits the wish, and it takes the power that the wish itself can't use.
 */
export const EXTRA_WORDS = {
  hurt_enemy: EFFECT_WORDS.hurt_enemy,
  burn_enemy: EFFECT_WORDS.burn_enemy,
  weaken_enemy: EFFECT_WORDS.weaken_enemy,
  steal_life: EFFECT_WORDS.steal_life,
  heal_hero: EFFECT_WORDS.heal_hero,
  shield_hero: EFFECT_WORDS.shield_hero,
  strengthen_next_attack: EFFECT_WORDS.strengthen_next_attack,
} as const satisfies Words<EffectType>;

/** The order matters: the model plans first, and names the skill last. */
export const WISH_SCHEMA = {
  type: "object",
  properties: {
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
      items: { anyOf: effectSchemas() },
    },
    extra: { enum: Object.keys(EXTRA_WORDS) },
    shape: { enum: SHAPES },
    name: { type: "string", maxLength: MAX_NAME_LENGTH },
    flavour: { type: "string", maxLength: MAX_FLAVOUR_LENGTH },
  },
  required: [
    "plan",
    "types",
    "cost",
    "drawback",
    "effects",
    "extra",
    "shape",
    "name",
    "flavour",
  ],
} as const;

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

export function readEffects(value: unknown): WeightedEffect[] {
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
    const asked = wanted === "now" ? undefined : wanted;
    if (!canHappen(type, asked)) {
      throw new InvalidSkillError(
        `${effect.effect} can't happen ${effect.when}`,
      );
    }
    const lasts = effect.lasts === "whole_fight" && canLast(type, asked);
    const when = lasts && isRenewed(type, asked) ? "turn" : asked;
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

function shortestCooldown(effects: readonly EffectPlan[]): number {
  return effects.some(needsCooldown) ? EVERY_OTHER_TURN : 0;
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
  asked: Terms,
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
    for (
      let turns = cooldownFor(cost) + 1;
      turns <= MAX_UNASKED_COOLDOWN;
      turns++
    ) {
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
  /** Whether the extra effect was needed to make the skill worth its cost. */
  readonly hasExtra: boolean;
}

/** What every step of the pricing needs to know. */
interface Bargain {
  readonly cost: number;
  readonly drawback: Drawback | undefined;
  readonly asked: Terms;
  readonly extra: EffectType;
  readonly skills: readonly Skill[];
  readonly power: number;
}

/**
 * The cooldown that counts for the power. Waiting longer is no price for a skill
 * that lasts the whole fight anyway.
 */
function paidWait(
  effects: readonly WeightedEffect[],
  { cost, cooldown }: Deal,
): number {
  return effects.every(({ lasts }) => lasts)
    ? Math.min(cooldown, cooldownFor(cost))
    : cooldown;
}

/** Whether these only prepare another effect of the wish, such as ice for wolves. */
function areSetups(
  effects: readonly WeightedEffect[],
  complete: readonly WeightedEffect[],
  skills: readonly Skill[],
): boolean {
  return effects.every((effect) =>
    firstStuck(
      complete.filter((other) => other !== effect),
      skills,
    ),
  );
}

/** Energy that the skill gives back at once only makes it cheaper. */
function isRefund({ type, when }: EffectPlan): boolean {
  return type === "energy" && !when;
}

/** Whether the skill uses its power, and does more than give back its own energy. */
function isWorth(effects: readonly Effect[], budget: number): boolean {
  const gain = powerOf(effects.filter((effect) => !isRefund(effect)));
  return budget - powerOf(effects) < SMALLEST_EFFECT && gain >= SMALLEST_EFFECT;
}

/**
 * Spends the power that the effects of the wish have no use for. It takes the first
 * effect that can use all of it. It may be a fourth effect, because dropping a part
 * of the wish or losing the power would be worse.
 */
function withExtra(
  effects: readonly Effect[],
  budget: number,
  extra: EffectType,
): Effect[] {
  const left = budget - powerOf(effects);
  for (const type of [extra, "damage", "shield"] as const) {
    const amount = Math.floor(left / priceOf({ type }));
    const isThere = effects.some(
      (effect) => effect.type === type && !effect.when,
    );
    if (!isThere && amount > 0 && amount <= maxOf({ type })) {
      return [...effects, { type, amount }];
    }
  }
  return [...effects];
}

function dealWith(
  effects: readonly WeightedEffect[],
  deal: Deal,
  power: number,
): { readonly budget: number; readonly effects: Effect[] } | undefined {
  const usual = budgetFor(deal.cost, deal.drawback, paidWait(effects, deal));
  const budget = Math.round(usual * power);
  try {
    return { budget, effects: balance(effects, budget, false) };
  } catch (error) {
    if (error instanceof InvalidSkillError) return undefined;
    throw error;
  }
}

interface Offer {
  readonly deal: Deal;
  readonly budget: number;
  readonly effects: readonly Effect[];
}

/** The deal, after the same skill for less energy, the cheapest first. */
function withCheaper(
  offer: Offer,
  effects: readonly WeightedEffect[],
  { asked, power }: Bargain,
): Offer[] {
  if (asked.cost !== undefined) return [offer];
  const cheaper: Offer[] = [];
  for (let cost = 1; cost < offer.deal.cost; cost++) {
    const cooldown =
      asked.cooldown === undefined ? cooldownFor(cost) : offer.deal.cooldown;
    const deal = { ...offer.deal, cost, cooldown };
    const found = dealWith(effects, deal, power);
    // A big wish must not get weaker only because it can't use the last points.
    const isSame = found?.effects.every(
      ({ amount }, index) => amount === offer.effects[index]?.amount,
    );
    if (found && isSame) cheaper.push({ deal, ...found });
  }
  return [...cheaper, offer];
}

/**
 * The first deal that fits. If the wish can't use all of its power, the cost goes
 * down as long as nothing gets weaker, and the extra effect takes the rest.
 */
function bestDeal(
  effects: readonly WeightedEffect[],
  bargain: Bargain,
): Priced | undefined {
  const { cost, drawback, asked, extra, power } = bargain;
  const isFair = (offer: Offer) => isWorth(offer.effects, offer.budget);
  const pricedAs = ({ deal, effects: all }: Offer, hasExtra = false) => ({
    ...deal,
    effects: all,
    hasExtra,
  });
  const withRest = (offer: Offer): Offer => ({
    ...offer,
    effects: withExtra(offer.effects, offer.budget, extra),
  });
  let unfair: Priced | undefined;
  for (const deal of dealsFor(effects, cost, drawback, asked)) {
    const found = dealWith(effects, deal, power);
    if (!found) continue;
    const itself = { deal, ...found };
    if (isFair(itself)) return pricedAs(itself);
    const offers = withCheaper(itself, effects, bargain);
    const fair = offers.find(isFair);
    if (fair) return pricedAs(fair);
    const filled = offers.map(withRest).find(isFair);
    if (filled) return pricedAs(filled, true);
    // It would give back little more than its own energy, so a later deal may do more.
    const rest = withRest(itself);
    unfair ??= pricedAs(rest, rest.effects.length > found.effects.length);
  }
  return unfair;
}

/**
 * Finds the price of the wish, with everything it relies on. If it is too big for
 * its cost, it gets a higher cost, then works only once per fight, then lasts a few
 * turns instead of the whole fight, and only then loses its least important effect.
 * The player should get what they asked for, and pay for it. If they asked for a cost
 * or a cooldown, the rest has to fit it.
 */
function price(wanted: readonly WeightedEffect[], bargain: Bargain): Priced {
  const { asked, skills } = bargain;
  if (wanted.length === 0) throw new InvalidSkillError("The wish is too big");
  const complete = withSetup(wanted, skills);
  if (complete.length > MAX_EFFECTS) {
    return price(withoutLeast(wanted, skills), bargain);
  }
  const priced = bestDeal(complete, bargain);
  if (priced) return priced;
  if (wanted.some(({ lasts }) => lasts)) {
    const shorter = wanted.map(({ lasts: _, ...effect }) => effect);
    return price(shorter, bargain);
  }
  const fewer = withoutLeast(wanted, skills);
  // Nothing would be left of the point of the wish, so what was asked for has to give.
  if (
    (asked.cost !== undefined || asked.cooldown !== undefined) &&
    areSetups(fewer, complete, skills)
  ) {
    throw new InvalidSkillError("The wish doesn't fit what was asked for");
  }
  return price(fewer, bargain);
}

/**
 * What was asked for, and then higher costs and cooldowns, the closest first. One more
 * energy is a bigger change than one more turn.
 */
function closeTo(asked: Terms): Terms[] {
  const { cost, cooldown } = asked;
  if (cooldown === undefined) return [asked];
  const others: Terms[] = [];
  const longest = Math.max(cooldown, MAX_UNASKED_COOLDOWN);
  for (let turns = cooldown; turns <= longest; turns++) {
    if (cost === undefined) others.push({ cooldown: turns });
    else {
      for (let energy = cost; energy <= MAX_COST; energy++) {
        others.push({ cost: energy, cooldown: turns });
      }
    }
  }
  const distance = (terms: Terms) =>
    2 * (terms.cost ?? 0) + (terms.cooldown ?? 0);
  return others.sort((a, b) => distance(a) - distance(b));
}

/** Gives up what was asked for only if not even one effect of the wish fits it. */
function priceAsked(
  wanted: readonly WeightedEffect[],
  bargain: Bargain,
): Priced {
  const { asked, cost } = bargain;
  for (const terms of closeTo(asked)) {
    try {
      return price(wanted, {
        ...bargain,
        cost: terms.cost ?? cost,
        asked: terms,
      });
    } catch (error) {
      if (!(error instanceof InvalidSkillError)) throw error;
    }
  }
  return price(wanted, { ...bargain, cost: asked.cost ?? cost, asked: {} });
}

/** Says what was added, and what had to give because of the cost or the cooldown. */
function noteOn(
  asked: Terms,
  wanted: readonly EffectPlan[],
  { cost, cooldown, drawback, effects, hasExtra }: Priced,
): string {
  const notes: string[] = [];
  const isLost = ({ type, when }: EffectPlan) =>
    !effects.some((effect) => effect.type === type && effect.when === when);
  const lostSome = wanted.some(isLost);
  if (lostSome) {
    notes.push("Not everything you wished for fits into this skill.");
  }
  if (hasExtra) {
    notes.push(
      `${lostSome ? "What fits" : "The wish alone"} can't use all of its power, so it does a bit more.`,
    );
  }
  if (asked.cost !== undefined && asked.cost !== cost) {
    notes.push(
      `This is too strong for ${asked.cost} energy, so it costs ${cost}.`,
    );
  }
  if (
    asked.cooldown !== undefined &&
    (asked.cooldown !== cooldown || drawback === "once")
  ) {
    const instead =
      drawback === "once"
        ? "works once per fight"
        : `takes ${cooldown} ${cooldown === 1 ? "turn" : "turns"}`;
    notes.push(
      `This can't work with the cooldown you asked for, so it ${instead}.`,
    );
  }
  return notes.join(" ");
}

/** A skill that works once per fight can't get stronger with each use. */
export function withoutGrowth<Plan extends EffectPlan>(
  effects: readonly Plan[],
): Plan[] {
  return effects.map((effect) => {
    if (effect.boost !== "ramp") return effect;
    const { boost: _, ...plain } = effect;
    return plain as Plan;
  });
}

const USE = "(?:use|used|usable|cast|play|raise|spam|ready|available)";
const TURN = "(?:turn|round)";
const AMOUNT = "(?:\\d+|no|zero|one|two|three|low|small|medium|high|big)";
/**
 * How often a skill can be used and what it costs. It says nothing about what the skill
 * does. "Every turn" counts only next to a word such as "use" or on its own, because a
 * shield could also come back every turn. These are exact phrases without any free word,
 * which could be a part of the wish.
 */
const TERMS_PHRASES = [
  "\\b(?:whenever|when|as often as|as much as|as many times as) i (?:want|like|need)(?: to)?\\b",
  `\\b${USE} (?:it )?(?:several|multiple|many) times (?:an?|per|each|every) ${TURN}\\b`,
  `\\b(?:always )?${USE} (?:it )?(?:again )?(?:once )?(?:every|each|per|an?) (?:single )?${TURN}\\b`,
  `\\balways ${USE}\\b|\\b${USE} (?:it )?(?:always|all the time)\\b`,
  `(?:^|[,;(])\\s*once (?:per|an?|each|every) ${TURN}(?=\\s*(?:[,;.)]|$))`,
  "\\b(?:over and over|again and again)\\b",
  `\\bcooldown (?:of|is) ${AMOUNT}(?: ${TURN}s?)?\\b|\\b${AMOUNT}[- ]${TURN} cooldown\\b`,
  `\\b${AMOUNT} (?:energy )?costs?\\b|\\b(?:costs?|for) (?:only |just )?${AMOUNT} energy\\b`,
  `\\b${AMOUNT}${ENERGY_BEFORE_SKILL}|(?:^|[,;(])\\s*${AMOUNT} energy(?=\\s*(?:[,;.)]|$))`,
].map((phrase) => new RegExp(phrase, "g"));

/** It stands for a remark that was taken out, and is one of the words that say nothing. */
const REMARK = " plain ";

function withoutTerms(wish: string): string {
  return TERMS_PHRASES.reduce(
    (left, words) => left.replace(words, REMARK),
    wish.toLowerCase(),
  );
}

const wordSet = (words: string) => new Set(words.split(" "));
const SHIELD_WORDS = wordSet(
  "shield shields shielding armour armor barrier protection guard block blocks",
);
const ATTACK_WORDS = wordSet("attack hit punch kick strike slash stab blow");
/** What else a wish can name in one word, without saying how it works. */
const THING_WORDS = wordSet("hits attacks shot bolt blast fireball heal");
/** Words that say nothing about what a skill does. */
const FILLER_WORDS = wordSet(
  [
    "a an the my me i want need would like please just some with and but is has",
    "can could be give gives gain get gets",
    SIZE_WORDS,
    "very really",
    "no zero 0 without low short cooldown cooldowns cheap",
    "use used using usable cast play raise spam repeatedly",
    "again often",
  ].join(" "),
);
/** They stand for the skill, so what comes with them can describe it. */
const SKILL_WORDS = wordSet("skill spell it that which");
/** Every shield does this, so it is no condition. */
const BLOCKS_HITS = new RegExp(
  `\\b(?:against|blocks?|stops?|absorbs?) (?:(?:an?|one|the|all|any|enemy|${SIZE_WORDS.replaceAll(" ", "|")}) )*(?:hits?|attacks?|blows?|damage)\\b`,
  "g",
);

/** The words of a wish that say what the skill does, without how often it can be used. */
function tellingWords(wish: string): string[] {
  const rest = withoutTerms(wish)
    .replace(/^\s*give me\b/, " ")
    .replace(BLOCKS_HITS, " shield ")
    .replace(/['’](?:d|s|ll|m|ve|re)\b/g, "");
  const words = rest.match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.filter((word) => !FILLER_WORDS.has(word));
}

/**
 * Whether the wish names such a thing and says nothing more about it. Any word that
 * isn't known may be a condition or ask for growth, so then the model's reading stays.
 */
function onlyNames(
  things: readonly ReadonlySet<string>[],
  wish: string,
): boolean {
  // "Use my skill again" is about another skill.
  if (/\bmy (?:\w+ )?(?:skill|spell)/i.test(wish)) return false;
  const isThing = (word: string) => things.some((words) => words.has(word));
  const words = tellingWords(wish);
  return (
    words.some(isThing) &&
    words.every((word) => isThing(word) || SKILL_WORDS.has(word))
  );
}

const SIZES = SIZE_WORDS.replaceAll(" ", "|");
/** Only the whole remark is plain, because "a short attack cooldown" is another wish. */
const COOLDOWN_REMARK = new RegExp(
  `\\b(?:(?:no|zero|0|without)[ -](?:an? |any )?|(?:low|short|${SIZES})[ -](?:and )?|with (?:an? )?)cooldown\\b`,
  "g",
);
/**
 * All that a wish can say around an attack and still only name it. "Raise my attack" and
 * "attack again" ask for something else, so words like these aren't here.
 */
const PLAIN_WORDS = wordSet(
  `a an and with but i d want need would like can please just that it skill cheap ${SIZE_WORDS}`,
);
const ANY_ATTACK = `(?:${[...ATTACK_WORDS].join("|")})`;
/** Only plain names, because a guard can also be an ally. */
const NAMED_SHIELDS = wordSet("shield barrier");
const ANY_SHIELD = `(?:${[...NAMED_SHIELDS].join("|")})`;
/** What is left of "with a low cooldown" between the attack and the shield. */
const AFTER_NAME = `(?:,?(?: (?:with|and|that))?(?: an?)?${REMARK.trimEnd()})*`;
const ALSO = `${AFTER_NAME}(?:,| and|, and)`;
const BEFORE_NAME = `(?:(?:an?|cheap|${SIZES}) )*`;
/** An attack and a shield, unlike "a shield attack" or "attack with my shield". */
const WITH_SHIELD = `${AFTER_NAME} with ${BEFORE_NAME}${ANY_SHIELD}\\b`;
const ATTACK_AND_SHIELD = new RegExp(
  [
    `\\b${ANY_ATTACK}${ALSO} ${BEFORE_NAME}${ANY_SHIELD}\\b`,
    `\\b(?:attack|(?:an?|want|need|like|give me|cheap|${SIZES}) ${ANY_ATTACK})${WITH_SHIELD}`,
    `\\b${ANY_SHIELD}(?:${ALSO}|${AFTER_NAME} with) ${BEFORE_NAME}${ANY_ATTACK}\\b`,
  ].join("|"),
);

/** In "hit with a big shield" the shield can also be the weapon. */
const PERHAPS_ARMED = new RegExp(`\\b${ANY_ATTACK}${WITH_SHIELD}`);

/**
 * A wish that only names an attack, or an attack and a shield, always gets them at once.
 * If one is missing, or something else would force a cooldown that the wish rules out,
 * the model misread it, so nothing else stays.
 */
function withNamedAttack(
  effects: readonly WeightedEffect[],
  wish: string,
  { cooldown }: Terms,
  skills: readonly Skill[],
): WeightedEffect[] {
  const rest = withoutTerms(wish)
    .replace(BLOCKS_HITS, " shield ")
    .replace(/\s+/g, " ")
    .replace(COOLDOWN_REMARK, REMARK)
    .replace(/\s+(,?)/g, "$1 ")
    .replace(/, +/g, ", ")
    // "Short" is left of "a short 1 turn cooldown".
    .replace(/\b(?:low|short),? (?=plain\b)/g, "");
  const words = rest.replace(/^ ?give me\b/, "").match(/[\p{L}\p{N}]+/gu) ?? [];
  const hasShield = words.some((word) => NAMED_SHIELDS.has(word));
  const namesBoth = ATTACK_AND_SHIELD.test(rest);
  const isPlain = words.every((word) =>
    [ATTACK_WORDS, NAMED_SHIELDS, PLAIN_WORDS].some((known) => known.has(word)),
  );
  if (
    !isPlain ||
    !words.some((word) => ATTACK_WORDS.has(word)) ||
    (hasShield && !namesBoth && !PERHAPS_ARMED.test(rest))
  ) {
    return [...effects];
  }
  const named: EffectType[] = hasShield ? ["damage", "shield"] : ["damage"];
  const isThere = (type: EffectType) =>
    effects.some((effect) => effect.type === type && !effect.when);
  const isTooSlow =
    cooldown !== undefined &&
    cooldown < EVERY_OTHER_TURN &&
    // With the ice that the game would add for a boost.
    withSetup(withoutDeadBoosts(withoutGrowth(effects), skills), skills).some(
      needsCooldown,
    );
  const needed = hasShield && !namesBoth ? (["damage"] as const) : named;
  return needed.every(isThere) && !isTooSlow
    ? [...effects]
    : named.map((type) => ({ type, weight: 2, core: true }));
}

/**
 * A small model sometimes adds more than the wish asks for. That is a problem if the
 * wish asks to use the skill every turn or more often: growth forces a cooldown, and a
 * shield that waits or lasts has little use for being ready again. So a plain shield
 * is only a shield at once, and a wish that only names a hit or the like gets no growth.
 */
function fitForOftenUse(
  effects: readonly WeightedEffect[],
  wish: string,
  { cooldown }: Terms,
  skills: readonly Skill[],
): { readonly effects: WeightedEffect[]; readonly lostGrowth: boolean } {
  const same = { effects: [...effects], lostGrowth: false };
  if (cooldown === undefined || cooldown >= EVERY_OTHER_TURN) return same;
  const shields = effects.filter(({ type }) => type === "shield");
  if (shields.length > 0 && onlyNames([SHIELD_WORDS], wish)) {
    const plain = shields.map(({ type, weight, core }) => ({
      type,
      weight,
      ...(core ? { core } : {}),
    }));
    return { effects: withoutTwins(plain), lostGrowth: false };
  }
  const steady = withoutGrowth(effects);
  // Losing the growth doesn't help if anything else needs the cooldown as well, such as
  // the ice that the wish relies on.
  const complete = withSetup(withoutDeadBoosts(steady, skills), skills);
  return !effects.some(({ boost }) => boost === "ramp") ||
    !onlyNames([SHIELD_WORDS, ATTACK_WORDS, THING_WORDS], wish) ||
    complete.some(needsCooldown)
    ? same
    : { effects: steady, lostGrowth: true };
}

/** A skill that works once has no cooldown, so asking for one rules that out. */
function drawbackFor(
  wanted: Drawback | undefined,
  { once, cooldown }: Terms,
): Drawback | undefined {
  if (once) return "once";
  return wanted === "once" && cooldown !== undefined ? undefined : wanted;
}

export interface BuiltWish {
  readonly skill: Skill;
  /** What the player should know about it, or nothing. */
  readonly note: string;
}

interface DesignRules {
  /** What the hero has beside the new skill. */
  readonly skills: readonly Skill[];
  readonly asked?: Terms;
  /** The player's own words, if the skill comes from a wish. */
  readonly wish?: string;
  /** How strong the skill is, compared to others with its cost. */
  readonly power?: number;
  /** For the card, if the model's sentence promises too much. */
  readonly plainFlavour: string;
}

/** Turns the effects that the model chose into a balanced skill. */
export function buildDesign(
  proposal: unknown,
  { skills, asked = {}, wish, power = 1, plainFlavour }: DesignRules,
): BuiltWish {
  if (!isRecord(proposal)) {
    throw new InvalidSkillError("The proposal is not an object");
  }
  const wanted =
    proposal.drawback === "none"
      ? undefined
      : pick(proposal.drawback, DRAWBACKS, "drawback");
  const drawback = drawbackFor(wanted, asked);
  const chosen = readEffects(proposal.effects);
  const fit =
    wish === undefined
      ? { effects: chosen, lostGrowth: false }
      : fitForOftenUse(
          withNamedAttack(chosen, wish, asked, skills),
          wish,
          asked,
          skills,
        );
  const read = withoutDeadBoosts(fit.effects, skills);
  const priced = priceAsked(drawback === "once" ? withoutGrowth(read) : read, {
    cost: wholeNumber(proposal.cost, MAX_COST, "Cost"),
    drawback,
    asked,
    extra: fromWord<EffectType>(EXTRA_WORDS, proposal.extra, "extra effect"),
    skills,
    power,
  });
  const { cost, cooldown, effects } = priced;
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
    flavour: isHonest(flavour, effects) ? flavour : plainFlavour,
    types: readTypes(
      proposal.types,
      effects,
      skills.flatMap((known) => known.types),
    ),
    shape: summons ? "summon" : otherShape,
    cost,
    cooldown,
    ...(priced.drawback ? { drawback: priced.drawback } : {}),
    byAi: true,
    effects,
  };
  const notes = [
    fit.lostGrowth
      ? "It doesn't grow with each use, because that needs a longer cooldown."
      : "",
    noteOn(asked, read, priced),
  ];
  return { skill, note: notes.filter(Boolean).join(" ") };
}

/** Turns the model's reading of a wish into a balanced skill. */
export function buildWish(
  proposal: unknown,
  { wish, skills }: WishRequest,
  asked: Terms = {},
): BuiltWish {
  const { skill, note } = buildDesign(proposal, {
    skills,
    asked,
    wish,
    // The wish is on the card, so it says enough.
    plainFlavour: "Your words took shape.",
  });
  return { skill: { ...skill, wish }, note };
}

/** The only way a wish reaches an AI model. */
export interface WishModel {
  /** Finds the cost and the cooldown that the wish asks for. */
  findTerms(wish: string): Promise<Proposal>;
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
  const timing = (): SkillTiming => ({
    ms: performance.now() - start,
  });
  try {
    const found = await model.findTerms(request.wish);
    const terms = readTerms(found.answer, request.wish);
    const wish = withoutRemarks(request.wish, terms);
    const proposal = await model.grant({ ...request, wish });
    const { answer } = proposal;
    const built = buildWish(answer, request, terms);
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

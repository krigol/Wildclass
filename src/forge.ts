import { balance, powerOf, priceOf, type WeightedEffect } from "./balance";
import { describeSkill } from "./describe";
import type { EnemyId } from "./enemies";
import { type Gear, hasLaw, LAW_TEXT, LAWS, type Law } from "./gear";
import type { Random } from "./levelUp";
import {
  type Boost,
  type Effect,
  type EffectPlan,
  type EffectType,
  InvalidSkillError,
  isHonest,
  isRecord,
  MAX_NAME_LENGTH,
  MAX_WEIGHT,
  pick,
  readFlavour,
  type Skill,
  SPELL_CLASSES,
  type SpellClass,
  type Trigger,
  text,
  wholeNumber,
} from "./skill";
import type { Proposal } from "./skillMaker";
import type { ModelWork, SkillTiming } from "./timing";
import {
  allowedBoost,
  allowedTrigger,
  BOOST_WORDS,
  brings,
  EFFECT_WORDS,
  fromWord,
  gearLines,
  meanings,
  setupFor,
  TYPE_MEANINGS,
  WHEN_WORDS,
  type Words,
} from "./wish";

/**
 * Makes gear out of a beaten enemy. The model decides what a piece does, from the
 * fight and the hero's skills. Code picks which options it sees, checks that the
 * piece can work, and sets the numbers.
 */
export type GearGoal = "fits" | "wild";

/** What a piece is worth, in the same points as skills. */
const GEAR_POWER = 26;
/**
 * Healing and shields that come by themselves get less power. With full power, a
 * hero who heals with every attack could hardly lose.
 */
const DEFENCE_SHARE = 0.7;
const DEFENCES: ReadonlySet<EffectType> = new Set(["heal", "shield"]);
/** Every piece makes the slime a bit bigger. Power that nothing used adds to it. */
const GEAR_HEALTH = 6;
const LAW_PRICES: Readonly<Record<Law, number>> = {
  encore: 22,
  spark: 22,
  bulwark: 8,
  haste: 10,
  wildfire: 12,
  pack: 12,
  blend: 10,
  undying: 16,
};
/** With less than this, a power would be too weak to notice. It becomes health. */
const LEAST_POWER = 6;
const MAX_POWERS: Readonly<Record<GearGoal, number>> = { fits: 2, wild: 1 };
const MAX_GEAR_TYPES = 2;
/**
 * Fewer options than there are, so that two runs don't find the same gear. A small
 * model shown everything picked the curse and the same boost half of the time.
 */
const OFFERED_TRIGGERS = 4;
const OFFERED_EFFECTS = 6;
const OFFERED_BOOSTS = 2;
const OFFERED_LAWS = 3;
/** Short, because the player waits for every word. */
const MAX_PLAN_LENGTH = 100;
const MAX_GEAR_FLAVOUR = 110;

const REMAINS: Readonly<Record<EnemyId, string>> = {
  wolf: "a wolf grown through with thorns: fangs, thorny hide, a wild heart",
  sentinel:
    "a dead knight in grave armour: a cracked shield, a rusty helmet, a grave lamp",
  witch: "a swamp witch: hexed beads, a bottle of mist, a crooked wand",
  ogre: "a huge ogre bound in iron: broken chains, an iron tooth, a boulder fist",
  toad: "a bloated swamp toad: a poison sac, a warty hide, a sticky tongue",
  bat: "a huge blood-drinking bat: a long fang, a torn wing, a sharp ear",
  boar: "a raging boar full of brambles: a curved tusk, bristles, a hot snout",
  tree: "a walking gallows tree: an old noose, a black root, a rusty lantern",
  kobold:
    "a kobold with a candle on its head: a fuse, a dented helmet, black powder",
  crawler:
    "a beetle covered in crystals: a glowing shard, a shell plate, a pincer",
  hound: "a hound of burning rock: an ember tooth, a hot coal, a cracked paw",
  miner: "the ghost of a miner: a cold lantern, a rusty pickaxe, a lost ring",
  shaman:
    "a mushroom shaman: a glowing cap, a string of beads, a bag of spores",
  golem: "a golem of slag and iron: a furnace grate, an iron knuckle, hot slag",
  spider: "a giant spider queen: a venom fang, a silk knot, a hairy leg",
  wyrm: "a molten wyrm: a burning scale, a horn, a drop of magma",
  guard:
    "an empty suit of armour: a dented visor, a halberd blade, a cold rivet",
  gargoyle: "a stone gargoyle: a stone claw, a frozen horn, a grey feather",
  banshee: "a wailing ghost: a torn veil, a silver comb, a bottled scream",
  doctor: "a plague doctor: a bone needle, a green bottle, a beak mask",
  jester: "a dead court jester: a golden bell, a thin knife, half a mask",
  headsman: "an executioner: a whetstone, an axe splinter, a black hood",
  colossus: "a giant made of bones: a horned skull, a rib, a heap of teeth",
  king: "a king with nothing inside: a cracked crown, a frozen ring, a sword shard",
  reeve: "a hollow judge of the dead: a scythe, a bone seal, a black robe",
};

const { at_once: _now, two_turns_later: _bloom, ...WAITING_WORDS } = WHEN_WORDS;
const GEAR_WHEN = {
  when_fight_starts: ["start", "once, before the first turn"],
  ...WAITING_WORDS,
} as const satisfies Words<Trigger>;

/**
 * These repeat or move other effects, which makes no sense without a skill. And
 * most enemies have no shield most of the time, so breaking it would do nothing.
 */
const NOT_FOR_GEAR: readonly EffectType[] = [
  "stoke",
  "detonate",
  "keep",
  "echo",
  "refresh",
  "energy",
  "strip",
];
const GEAR_EFFECTS = without(EFFECT_WORDS, NOT_FOR_GEAR);
/**
 * They count uses, spend shield or need a freeze at the right moment. "Double the
 * enemy's burn" and the like only appear if the hero can set them up.
 */
const NOT_BOOSTS: readonly Boost[] = [
  "frozen",
  "ramp",
  "chain",
  "combo",
  "spend",
];
const GEAR_BOOSTS = without(BOOST_WORDS, NOT_BOOSTS);
/** When a fight begins, the enemy is unhurt and nobody has an ally yet. */
const NOT_AT_START: ReadonlySet<Boost> = new Set(["burning", "finish", "pack"]);

const LAW_WORDS = {
  first_skill_happens_twice: ["encore", LAW_TEXT.encore],
  more_energy: ["spark", LAW_TEXT.spark],
  shield_never_fades: ["bulwark", LAW_TEXT.bulwark],
  shorter_cooldowns: ["haste", LAW_TEXT.haste],
  longer_burn: ["wildfire", LAW_TEXT.wildfire],
  longer_allies: ["pack", LAW_TEXT.pack],
  stronger_mixing: ["blend", LAW_TEXT.blend],
  cheat_death: ["undying", LAW_TEXT.undying],
} as const satisfies Words<Law>;

function without<T extends string>(
  words: Words<T>,
  values: readonly string[],
): Words<T> {
  return Object.fromEntries(
    Object.entries(words).filter(([, [value]]) => !values.includes(value)),
  );
}

function only<T extends string>(
  words: Words<T>,
  values: readonly string[],
): Words<T> {
  return Object.fromEntries(
    Object.entries(words).filter(([, [value]]) => values.includes(value)),
  );
}

export interface GearRequest {
  readonly goal: GearGoal;
  readonly enemy: EnemyId;
  readonly enemyName: string;
  readonly skills: readonly Skill[];
  readonly gear: readonly Gear[];
  readonly level: number;
  /** How the fight went, in one line. */
  readonly lastFight: string;
  /** What the model may choose from. */
  readonly types: readonly SpellClass[];
  readonly triggers: readonly Trigger[];
  readonly effects: readonly EffectType[];
  readonly boosts: readonly (Boost | "none")[];
  /** Empty unless the piece bends a rule. */
  readonly laws: readonly Law[];
  readonly avoidNames: readonly string[];
}

type Hero = Pick<GearRequest, "skills" | "gear" | "level">;

/** Whether the hero can do what an effect waits for. Everybody can guard. */
function canSetUp({ skills, gear }: Hero, plan: EffectPlan): boolean {
  const needed = setupFor(plan);
  return (
    !needed ||
    needed === "shield" ||
    [...skills, ...gear].some(({ effects }) =>
      effects.some((effect) => brings(effect, needed)),
    )
  );
}

const ANY: EffectPlan = { type: "damage" };

function usefulLaws(hero: Hero): Law[] {
  const does = (type: EffectType) =>
    [...hero.skills, ...hero.gear].some(({ effects }) =>
      effects.some((effect) => effect.type === type),
    );
  return LAWS.filter((law) => {
    if (hasLaw(hero.gear, law)) return false;
    if (law === "wildfire") return does("burn");
    if (law === "pack") return does("summon");
    if (law === "haste") {
      return hero.skills.some(
        ({ cooldown, drawback }) => cooldown > 0 && drawback !== "once",
      );
    }
    return true;
  });
}

function pickSome<T>(from: readonly T[], count: number, random: Random): T[] {
  const left = [...from];
  const picked: T[] = [];
  while (picked.length < count && left.length > 0) {
    picked.push(...left.splice(Math.floor(random() * left.length), 1));
  }
  return picked;
}

/** What waits for something that this hero does, such as "each time you heal". */
function pickTriggers(hero: Hero, random: Random): Trigger[] {
  const possible = Object.values(GEAR_WHEN)
    .map(([when]): Trigger => when)
    .filter((when) => canSetUp(hero, { ...ANY, when }));
  const own = possible.filter((when) => setupFor({ ...ANY, when }));
  // The hero's own tricks make the best gear, so one of them is always there.
  const [special] = pickSome(own, 1, random);
  const others = possible.filter((when) => when !== special);
  const count = OFFERED_TRIGGERS - (special ? 1 : 0);
  return [...(special ? [special] : []), ...pickSome(others, count, random)];
}

function pickEffects({ skills }: Hero, random: Random): EffectType[] {
  const all = Object.values(GEAR_EFFECTS).map(([type]): EffectType => type);
  const isOwn = (type: EffectType) =>
    skills.some(({ effects }) =>
      effects.some((effect) => effect.type === type),
    );
  const own = pickSome(all.filter(isOwn), OFFERED_EFFECTS / 2, random);
  const others = all.filter((type) => !own.includes(type));
  return [...own, ...pickSome(others, OFFERED_EFFECTS - own.length, random)];
}

function pickBoosts(hero: Hero, random: Random): (Boost | "none")[] {
  const possible = Object.values(GEAR_BOOSTS).flatMap(([boost]): Boost[] =>
    boost !== "none" && canSetUp(hero, { ...ANY, boost }) ? [boost] : [],
  );
  return ["none", ...pickSome(possible, OFFERED_BOOSTS, random)];
}

export interface Trophy extends Hero {
  readonly enemy: EnemyId;
  readonly enemyName: string;
  readonly lastFight: string;
}

export function gearRequest(
  trophy: Trophy,
  goal: GearGoal,
  random: Random,
  offered: readonly Gear[] = [],
): GearRequest {
  const { skills, gear } = trophy;
  const laws =
    goal === "wild" ? pickSome(usefulLaws(trophy), OFFERED_LAWS, random) : [];
  return {
    ...trophy,
    // Without a rule left to bend, it is another piece that fits.
    goal: laws.length > 0 ? "wild" : "fits",
    types: SPELL_CLASSES.filter((type) =>
      skills.some(({ types }) => types.includes(type)),
    ),
    triggers: pickTriggers(trophy, random),
    effects: pickEffects(trophy, random),
    boosts: pickBoosts(trophy, random),
    laws,
    avoidNames: [...skills, ...gear, ...offered].map(({ name }) => name),
  };
}

export function gearSchema({
  goal,
  types,
  triggers,
  effects,
  boosts,
  laws,
}: GearRequest) {
  return {
    type: "object",
    properties: {
      plan: { type: "string", maxLength: MAX_PLAN_LENGTH },
      ...(goal === "wild"
        ? { rule: { enum: Object.keys(only(LAW_WORDS, laws)) } }
        : {}),
      types: {
        type: "array",
        minItems: 1,
        maxItems: MAX_GEAR_TYPES,
        items: { enum: types },
      },
      powers: {
        type: "array",
        minItems: goal === "wild" ? 0 : 1,
        maxItems: MAX_POWERS[goal],
        items: {
          type: "object",
          properties: {
            when: { enum: Object.keys(only(GEAR_WHEN, triggers)) },
            effect: { enum: Object.keys(only(GEAR_EFFECTS, effects)) },
            boost: { enum: Object.keys(only(GEAR_BOOSTS, boosts)) },
            weight: { type: "integer", minimum: 1, maximum: MAX_WEIGHT },
          },
          required: ["when", "effect", "boost", "weight"],
        },
      },
      name: { type: "string", maxLength: MAX_NAME_LENGTH },
      flavour: { type: "string", maxLength: MAX_GEAR_FLAVOUR },
    },
    required: [
      "plan",
      ...(goal === "wild" ? ["rule"] : []),
      "types",
      "powers",
      "name",
      "flavour",
    ],
  };
}

const GOALS: Readonly<Record<GearGoal, string>> = {
  fits: "Make one piece that multiplies what this hero already does best. Look for a power that happens again and again because of the hero's own skills.",
  wild: "Make one strange piece that bends a rule of the game, so that the hero can fight in a way that was impossible before.",
};

export function gearPrompt(request: GearRequest): string {
  const { goal, enemy, enemyName, skills, gear, level, lastFight } = request;
  const isWild = goal === "wild";
  const types = Object.fromEntries(
    request.types.map((type) => [type, TYPE_MEANINGS[type]]),
  );
  return [
    "You make magic equipment for a turn-based RPG on a dark fantasy frontier. The hero is a slime. It swallows a piece of each strong enemy it beats, and the piece works inside it by itself, forever.",
    GOALS[goal],
    "",
    "The hero's skills:",
    ...skills.map(
      (skill) =>
        `- ${skill.name} (${skill.types.join(", ")}): ${describeSkill(skill, level).join(". ")}.`,
    ),
    ...(gear.length > 0 ? ["", ...gearLines(gear, level)] : []),
    "",
    `The hero just beat ${enemyName}, ${REMAINS[enemy]}.`,
    `The fight: ${lastFight}`,
    "",
    ...(isWild
      ? [...meanings("rule:", only(LAW_WORDS, request.laws)), ""]
      : []),
    ...meanings("types:", types),
    "",
    ...meanings("when:", only(GEAR_WHEN, request.triggers)),
    "",
    ...meanings("effect:", only(GEAR_EFFECTS, request.effects)),
    "",
    ...meanings("boost:", only(GEAR_BOOSTS, request.boosts)),
    "",
    "Answer with JSON:",
    "- plan: at most 12 words on why this piece fits the hero's skills.",
    ...(isWild
      ? ["- rule: the one that changes the most for this hero's skills."]
      : []),
    `- types: one or ${MAX_GEAR_TYPES}, the most important one first.`,
    isWild
      ? "- powers: none, or one that works well with the rule. weight is always 1."
      : `- powers: one or ${MAX_POWERS.fits} that work well together. weight is 1 to ${MAX_WEIGHT} for its importance.`,
    `- name: an evocative name of 2 to 4 words for a thing taken from ${enemyName}, at most ${MAX_NAME_LENGTH} characters, clearly different from: ${request.avoidNames.join(", ")}.`,
    "- flavour: how the thing looks inside the slime, and not what it does. One short sentence, at most 12 words.",
  ].join("\n");
}

/** The nearest time at which the effect works well for a whole run. */
function gearTrigger(type: EffectType, wanted: Trigger): Trigger {
  // More often than once per fight, the enemy would hardly ever act.
  if (type === "freeze") return "start";
  if (type === "summon" && ["skill", "attack", "heal"].includes(wanted)) {
    return "turn"; // Three new allies a turn are too many.
  }
  return allowedTrigger(type, wanted) ?? "turn";
}

function waitsFor(
  { boost, ...effect }: Omit<WeightedEffect, "when">,
  when: Trigger,
): WeightedEffect {
  const isStart = when === "start";
  return {
    ...effect,
    when,
    ...(boost && !(isStart && NOT_AT_START.has(boost)) ? { boost } : {}),
    ...(isStart ? {} : { lasts: "fight" }),
  };
}

function readPowers(value: unknown, request: GearRequest): WeightedEffect[] {
  const most = MAX_POWERS[request.goal];
  if (!Array.isArray(value) || value.length > most) {
    throw new InvalidSkillError(`There can be at most ${most} powers`);
  }
  const powers = value.map((power: unknown): WeightedEffect => {
    if (!isRecord(power)) throw new InvalidSkillError("Invalid power");
    const type = fromWord<EffectType>(
      only(GEAR_EFFECTS, request.effects),
      power.effect,
      "effect",
    );
    const boost = fromWord<Boost | "none">(
      only(GEAR_BOOSTS, request.boosts),
      power.boost,
      "boost",
    );
    const when = fromWord<Trigger>(
      only(GEAR_WHEN, request.triggers),
      power.when,
      "time",
    );
    return waitsFor(
      {
        type,
        weight: wholeNumber(power.weight, MAX_WEIGHT, "Power weight"),
        core: true,
        ...(boost !== "none" &&
        allowedBoost(type, boost) &&
        // It would always be doubled, so it isn't a condition.
        !(boost === "burning" && when === "burn")
          ? { boost }
          : {}),
      },
      gearTrigger(type, when),
    );
  });
  return powers.filter(
    ({ type, when }, index) =>
      powers.findIndex(
        (other) => other.type === type && other.when === when,
      ) === index,
  );
}

/**
 * Gives the powers their numbers, and says what is left of the budget. A power too
 * big for its time happens at the start, and the last one goes first.
 */
function priced(
  powers: readonly WeightedEffect[],
  full: number,
): { readonly effects: readonly Effect[]; readonly left: number } {
  if (powers.length === 0 || full < LEAST_POWER) {
    return { effects: [], left: full };
  }
  const defends = powers.some(({ type }) => DEFENCES.has(type));
  const budget = full * (defends ? DEFENCE_SHARE : 1);
  const affordable = powers.map((power) => {
    const { lasts: _, ...effect } = power;
    return priceOf(power) > budget ? waitsFor(effect, "start") : power;
  });
  try {
    const effects = balance(affordable, budget, false);
    return { effects, left: Math.max(0, budget - powerOf(effects)) };
  } catch (error) {
    if (!(error instanceof InvalidSkillError)) throw error;
    return priced(powers.slice(0, -1), full);
  }
}

type Parts = Pick<Gear, "name" | "flavour" | "types"> & {
  readonly law?: Law | undefined;
  readonly powers: readonly WeightedEffect[];
};

function assemble({ law, powers, ...looks }: Parts): Gear {
  const { effects, left } = priced(
    powers,
    GEAR_POWER - (law ? LAW_PRICES[law] : 0),
  );
  return {
    ...looks,
    health: GEAR_HEALTH + Math.round(left),
    ...(law ? { law } : {}),
    effects,
  };
}

/** Turns an untrusted proposal into a fair piece, or throws InvalidSkillError. */
export function buildGear(proposal: unknown, request: GearRequest): Gear {
  if (!isRecord(proposal)) {
    throw new InvalidSkillError("The proposal is not an object");
  }
  const { types } = proposal;
  if (!Array.isArray(types) || types.length === 0) {
    throw new InvalidSkillError("The piece has no type");
  }
  const read = types.map((type: unknown) => pick(type, request.types, "type"));
  const powers = readPowers(proposal.powers, request);
  const law =
    request.goal === "wild"
      ? fromWord<Law>(only(LAW_WORDS, request.laws), proposal.rule, "rule")
      : undefined;
  if (!law && powers.length === 0) {
    throw new InvalidSkillError("The piece does nothing");
  }
  const name = text(proposal.name, MAX_NAME_LENGTH, "Name");
  const isTaken = (other: string) => other.toLowerCase() === name.toLowerCase();
  if (request.avoidNames.some(isTaken)) {
    throw new InvalidSkillError("The name is already taken");
  }
  // Small models sometimes go on with a piece of the question.
  const [flavour] = readFlavour(proposal.flavour, MAX_GEAR_FLAVOUR).split(
    /(?<=[.!?…]) /,
    1,
  ) as [string];
  const piece = assemble({
    name,
    flavour,
    types: [...new Set(read)].slice(0, MAX_GEAR_TYPES),
    law,
    powers,
  });
  return isHonest(flavour, piece.effects)
    ? piece
    : { ...piece, flavour: `It was part of ${request.enemyName} once.` };
}

type Handmade = readonly [name: string, when: Trigger, type: EffectType];

/** Two pieces for each type, for games without AI. */
const HANDMADE: Readonly<Record<SpellClass, readonly Handmade[]>> = {
  physical: [
    ["Whetted Fang", "attack", "damage"],
    ["Dented Breastplate", "turn", "shield"],
  ],
  fire: [
    ["Coal That Never Cools", "attack", "burn"],
    ["Cinder Gland", "hit", "burn"],
  ],
  frost: [
    ["Splinter of Winter", "hit", "weaken"],
    ["Frozen Tear", "start", "freeze"],
  ],
  storm: [
    ["Bottled Thunder", "skill", "damage"],
    ["Humming Nail", "turn", "empower"],
  ],
  nature: [
    ["Beating Seed", "turn", "heal"],
    ["Nest of Thorns", "hit", "damage"],
  ],
  shadow: [
    ["Leech Pearl", "turn", "drain"],
    ["Cracked Black Mirror", "start", "curse"],
  ],
  holy: [
    ["Bell Without a Church", "skill", "shield"],
    ["Candle of the Drowned", "attack", "heal"],
  ],
};

const HANDMADE_LAWS: Readonly<Record<Law, string>> = {
  encore: "Second Tongue",
  spark: "Stolen Heartbeat",
  bulwark: "Ossified Shell",
  haste: "Restless Cog",
  wildfire: "Everburning Wick",
  pack: "Pack Leader's Collar",
  blend: "Prism Eye",
  undying: "Coin for the Ferryman",
};

/** A piece without AI. It only repeats a name if there are no others left. */
export function handmadeGear(request: GearRequest, random: Random): Gear {
  const { types, laws, avoidNames } = request;
  const flavour = "It drifts slowly through the jelly, and never dissolves.";
  const [law] = pickSome(laws, 1, random);
  const [first = "physical"] = types;
  if (law) {
    const name = HANDMADE_LAWS[law];
    return assemble({ name, flavour, types: [first], law, powers: [] });
  }
  const all = types.flatMap((type) =>
    HANDMADE[type].map((made) => ({ type, made })),
  );
  const fresh = all.filter(({ made: [name] }) => !avoidNames.includes(name));
  const [choice] = pickSome(fresh.length > 0 ? fresh : all, 1, random);
  if (!choice) throw new RangeError("The hero has no type");
  const [name, when, type] = choice.made;
  return assemble({
    name,
    flavour,
    types: [choice.type],
    powers: [waitsFor({ type, weight: 1, core: true }, when)],
  });
}

/** The only way gear reaches an AI model. */
export interface GearModel {
  forge(request: GearRequest): Promise<Proposal>;
}

export interface ForgedGear {
  readonly goal: GearGoal;
  readonly gear: Gear;
  /** Why the hand-made piece was used, when a model was asked. */
  readonly problem?: string;
  /** Set when a model was asked, even if its answer was no good. */
  readonly timing?: SkillTiming;
}

async function forgeOne(
  request: GearRequest,
  model: GearModel | null,
  random: Random,
): Promise<ForgedGear> {
  const { goal } = request;
  if (!model) return { goal, gear: handmadeGear(request, random) };
  const start = performance.now();
  let work: ModelWork | undefined;
  const timing = (): SkillTiming => ({
    ms: performance.now() - start,
    ...(work ? { work } : {}),
  });
  try {
    const proposal = await model.forge(request);
    work = proposal.work;
    const gear = { ...buildGear(proposal.answer, request), byAi: true };
    return { goal, gear, timing: timing() };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return {
      goal,
      gear: handmadeGear(request, random),
      problem: `The AI's piece couldn't be used: ${reason}.`,
      timing: timing(),
    };
  }
}

/** Two pieces from one enemy. The player keeps one. */
export async function forgeGear(
  trophy: Trophy,
  model: GearModel | null,
  random: Random,
): Promise<readonly [ForgedGear, ForgedGear]> {
  const fits = await forgeOne(
    gearRequest(trophy, "fits", random),
    model,
    random,
  );
  const wild = await forgeOne(
    gearRequest(trophy, "wild", random, [fits.gear]),
    model,
    random,
  );
  return [fits, wild];
}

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
 * Finds out what is in the core of a beaten monster. The model decides what a core
 * does, from the fight and the hero's skills. Code picks which options it sees,
 * checks that the core can work, and sets the numbers.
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
const MAX_GEAR_TYPES = 3;
/** With three, a power that waits for a skill of these types would hardly wait. */
const MAX_TYPES_TO_WAIT_FOR = 2;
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

/** What a monster was like, because that is what its core is full of. */
const NATURES: Readonly<Record<EnemyId, string>> = {
  wolf: "a wolf grown through with thorns, wild and always hungry",
  sentinel: "a dead knight who guards graves and never puts down the shield",
  witch: "a swamp witch full of hexes, mist and old grudges",
  ogre: "a huge ogre bound in iron, with endless strength and rage",
  toad: "a bloated swamp toad, brimming with poison",
  bat: "a huge bat that drinks blood in the dark",
  boar: "a raging boar full of brambles that never stops charging",
  tree: "a walking gallows tree with deep black roots and old ghosts",
  kobold: "a kobold with a candle on its head, a black powder thief",
  crawler: "a beetle covered in glowing crystals, hard as the mountain",
  hound: "a hound of burning rock with embers for breath",
  miner: "the ghost of a miner, still digging in the cold and dark",
  shaman: "a mushroom shaman, full of spores and slow healing",
  golem: "a golem of slag and iron with a furnace inside",
  spider: "a giant spider queen of venom and silk",
  wyrm: "a molten wyrm as old as the mountain, with magma for blood",
  guard: "an empty suit of armour, moved only by an old oath",
  gargoyle: "a stone gargoyle that has watched over the snow for ages",
  banshee: "a wailing ghost made of grief and cold wind",
  doctor: "a plague doctor who mixes cures and sickness",
  jester: "a dead court jester, cruel, quick and always laughing",
  headsman: "an executioner who never needed a second blow",
  colossus: "a giant made of the bones of an army",
  king: "a king with nothing inside but cold light and hunger for power",
  reeve: "a hollow judge of the dead, who weighs every soul",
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
  fits: "Make a core that multiplies what this hero already does best. Look for a power that happens again and again because of the hero's own skills.",
  wild: "Make a strange core that bends a rule of the game, so that the hero can fight in a way that was impossible before.",
};

export function gearPrompt(request: GearRequest): string {
  const { goal, enemy, enemyName, skills, gear, level, lastFight } = request;
  const isWild = goal === "wild";
  const types = Object.fromEntries(
    request.types.map((type) => [type, TYPE_MEANINGS[type]]),
  );
  return [
    "You make monster cores for a turn-based RPG on a dark fantasy frontier. A monster core is the crystal inside a powerful monster that holds all of its essence. The hero is a slime. It consumes the core of each powerful monster it beats, and the core works inside it by itself, forever.",
    GOALS[goal],
    "",
    "The hero's skills:",
    ...skills.map(
      (skill) =>
        `- ${skill.name} (${skill.types.join(", ")}): ${describeSkill(skill, level).join(". ")}.`,
    ),
    ...(gear.length > 0 ? ["", ...gearLines(gear, level)] : []),
    "",
    `The hero just beat ${enemyName}, ${NATURES[enemy]}.`,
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
    "- plan: at most 12 words on why this core fits the hero's skills.",
    ...(isWild
      ? ["- rule: the one that changes the most for this hero's skills."]
      : []),
    `- types: one to ${MAX_GEAR_TYPES}, the most important one first. Their colours flow through the core.`,
    isWild
      ? "- powers: none, or one that works well with the rule. weight is always 1."
      : `- powers: one or ${MAX_POWERS.fits} that work well together. weight is 1 to ${MAX_WEIGHT} for its importance.`,
    `- name: an evocative name of 2 to 4 words for this core, about the essence of ${enemyName}. Never an object or a body part, and without the word core. At most ${MAX_NAME_LENGTH} characters, clearly different from: ${request.avoidNames.join(", ")}.`,
    "- flavour: how the crystal looks or what stirs inside it, and not what it does. One short sentence, at most 12 words.",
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
    throw new InvalidSkillError("The core has no type");
  }
  const read = types.map((type: unknown) => pick(type, request.types, "type"));
  const powers = readPowers(proposal.powers, request);
  const law =
    request.goal === "wild"
      ? fromWord<Law>(only(LAW_WORDS, request.laws), proposal.rule, "rule")
      : undefined;
  if (!law && powers.length === 0) {
    throw new InvalidSkillError("The core does nothing");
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
    types: [...new Set(read)].slice(
      0,
      powers.some(({ when }) => when === "skill")
        ? MAX_TYPES_TO_WAIT_FOR
        : MAX_GEAR_TYPES,
    ),
    law,
    powers,
  });
  return isHonest(flavour, piece.effects)
    ? piece
    : { ...piece, flavour: `It still beats like ${request.enemyName}.` };
}

type Handmade = readonly [name: string, when: Trigger, type: EffectType];

/** Two cores for each type, for games without AI. */
const HANDMADE: Readonly<Record<SpellClass, readonly Handmade[]>> = {
  physical: [
    ["Whetted Hunger", "attack", "damage"],
    ["Unbroken Guard", "turn", "shield"],
  ],
  fire: [
    ["Heat That Never Cools", "attack", "burn"],
    ["Cinder Grudge", "hit", "burn"],
  ],
  frost: [
    ["Breath of Winter", "hit", "weaken"],
    ["Frozen Heartbeat", "start", "freeze"],
  ],
  storm: [
    ["Bottled Thunder", "skill", "damage"],
    ["Humming Static", "turn", "empower"],
  ],
  nature: [
    ["Beating Seed", "turn", "heal"],
    ["Spite of Thorns", "hit", "damage"],
  ],
  shadow: [
    ["Leeching Dark", "turn", "drain"],
    ["Mirrored Malice", "start", "curse"],
  ],
  holy: [
    ["Echo of a Prayer", "skill", "shield"],
    ["Mercy of the Drowned", "attack", "heal"],
  ],
};

const HANDMADE_LAWS: Readonly<Record<Law, string>> = {
  encore: "Twin Echo",
  spark: "Stolen Heartbeat",
  bulwark: "Ossified Will",
  haste: "Restless Pulse",
  wildfire: "Everburning Wrath",
  pack: "Call of the Pack",
  blend: "Prismatic Soul",
  undying: "Refusal to Die",
};

/** A piece without AI. It only repeats a name if there are no others left. */
export function handmadeGear(request: GearRequest, random: Random): Gear {
  const { types, laws, avoidNames } = request;
  const flavour = "Light turns slowly inside it, and never goes out.";
  const [law] = pickSome(laws, 1, random);
  if (law) {
    const name = HANDMADE_LAWS[law];
    // Without a power that waits for a type, they are only its colours.
    const mixed = types.slice(0, MAX_GEAR_TYPES);
    return assemble({ name, flavour, types: mixed, law, powers: [] });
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
      problem: `The AI's core couldn't be used: ${reason}.`,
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

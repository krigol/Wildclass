import { askUntilGood, type FailedAnswer, type Proposal } from "./askModel";
import {
  BURN_TURNS,
  budgetFor,
  cooldownFor,
  growsWithTraining,
  MAX_COOLDOWN,
  maxOf,
  powerOf,
} from "./balance";
import {
  type Boost,
  DRAWBACKS,
  type Effect,
  type EffectPlan,
  type EffectType,
  InvalidSkillError,
  isRecord,
  MAX_COST,
  MAX_EFFECTS,
  MAX_NAME_LENGTH,
  pick,
  type Skill,
  type SpellClass,
  type Trigger,
} from "./skill";
import type { SkillTiming } from "./timing";
import {
  type Allows,
  BOOST_WORDS,
  brings,
  buildDesign,
  canHappen,
  DRAWBACK_MEANINGS,
  EFFECT_WORDS,
  EXTRA_WORDS,
  effectSchemas,
  type FailedWish,
  MAX_TYPES,
  meanings,
  readEffects,
  readTypes,
  SKILL_BOOST_WORDS,
  SKILL_WHEN_WORDS,
  setupFor,
  TYPE_MEANINGS,
  WHEN_WORDS,
  WISH_SCHEMA,
  type Words,
  withoutGrowth,
} from "./wish";

/**
 * Two skills become one, in three ways. Code adds them up into one stronger skill. The
 * model makes two others, which keep something from both and have a link that neither
 * had: a part of one skill sets off, or makes stronger, a part of the other. The model
 * picks the link, and code makes sure that it is one.
 */
export interface FusionRequest {
  readonly parts: readonly [Skill, Skill];
  /** What the hero knows beside the two. */
  readonly others: readonly Skill[];
  /** What the model made of them already, so that the next one isn't the same. */
  readonly differentFrom?: Skill;
}

/** The two skills, and what the hero has beside them. */
type Ingredients = Pick<FusionRequest, "parts" | "others">;

/** The only way a fusion reaches an AI model. */
export interface FusionModel {
  fuse(request: FusionRequest): Promise<Proposal>;
}

/** How much stronger a fused skill is than others with its cost, by its rank. */
export const FUSION_POWER = { 1: 1.5, 2: 2 } as const;
type Rank = keyof typeof FUSION_POWER;
/** Two big skills in one can be worth even more for their energy, but not endlessly. */
const MOST_POWER = 2.5;
/** The numbers of two skills in one are at least this much higher than before. */
const COMBINED_BOOST = 1.2;

function rankOf(parts: FusionRequest["parts"]): Rank {
  return parts.some(({ fused }) => fused) ? 2 : 1;
}

/** What every fused skill has, however it was made. */
function marksOf(
  parts: FusionRequest["parts"],
): Pick<Skill, "fused" | "trained"> {
  return {
    // Practice isn't lost, or nobody would fuse a skill they trained.
    ...(parts.some(({ trained }) => trained) ? { trained: true } : {}),
    fused: rankOf(parts),
  };
}

/** What both do at the same time becomes one effect. */
function addedUp(all: readonly Effect[]): Effect[] {
  const effects = new Map<string, Effect>();
  for (const { amount, ...plan } of all) {
    const key = [plan.type, plan.when, plan.boost, plan.lasts].join();
    const sum = amount + (effects.get(key)?.amount ?? 0);
    effects.set(key, { ...plan, amount: Math.min(sum, maxOf(plan)) });
  }
  return [...effects.values()];
}

/** The start of one name and the end of the other, such as "Thorn Smite". */
function combinedName({ parts: [one, other], others }: Ingredients): string {
  const words = ({ name }: Skill) => name.replace(/^The /, "").split(" ");
  const join = (from: Skill, to: Skill) =>
    `${words(from)[0]} ${words(to).at(-1)}`;
  const names = [join(one, other), join(other, one)];
  const greater = names.map((name) => `Greater ${name}`);
  // The fight counts how often each name was used, so two skills can't share one.
  const taken = [one, other, ...others].map(({ name }) => name.toLowerCase());
  const free = [...names, ...greater].find(
    (name) => !taken.includes(name.toLowerCase()),
  );
  return free ?? `${one.name} and ${other.name}`;
}

/** For how many turns the fire or the allies of these effects stay. */
function turnsOf(setup: EffectType, effects: readonly Effect[]): number {
  const sources = effects.filter((effect) => brings(effect, setup));
  if (sources.some(({ lasts }) => lasts)) return Number.POSITIVE_INFINITY;
  // An ally stays for as many turns as its amount, and that adds up for two of them.
  return setup === "summon"
    ? Math.max(...sources.map(({ amount }) => amount))
    : BURN_TURNS;
}

/**
 * What a skill does at once can't use its own ice, fire or allies, because they come
 * after it. If only this skill brings them, and they are gone before its next use, a
 * boost from them would be an empty promise. Damage to a frozen enemy then waits for
 * the thaw instead.
 */
function withoutDeadBoosts(
  effects: readonly Effect[],
  { cooldown, drawback }: Pick<Skill, "cooldown" | "drawback">,
  others: readonly Skill[],
): Effect[] {
  // After a skill that works once, there is no next use.
  const wait = drawback === "once" ? Number.POSITIVE_INFINITY : cooldown;
  const known = others.flatMap((skill) => skill.effects);
  return effects.map((effect) => {
    const { boost, ...plain } = effect;
    const setup = boost && setupFor({ type: "damage", boost });
    const isOwn =
      setup !== undefined &&
      effects.some((source) => brings(source, setup)) &&
      !known.some((source) => brings(source, setup));
    // What happens again and again also happens after the ice, fire or allies came.
    const isAgain = effect.lasts || (effect.when && effect.when !== "bloom");
    if (!isOwn || isAgain) return effect;
    if (setup !== "freeze") {
      const isGone = wait >= turnsOf(setup, effects);
      return isGone && !effect.when ? plain : effect;
    }
    // The enemy can't be frozen again right after a thaw, so its ice is always gone.
    return !effect.when && canHappen(effect.type, "thaw")
      ? { ...plain, when: "thaw" }
      : plain;
  });
}

/** Both skills at once, with higher numbers. It needs no model, so it always works. */
export function combineSkills({ parts, others }: Ingredients): Skill {
  const [one, other] = parts;
  const drawback = (["once", "health"] as const).find((price) =>
    parts.some((part) => part.drawback === price),
  );
  const all = parts.flatMap((part) => part.effects);
  const energy = Math.min(MAX_COST, one.cost + other.cost);
  // Without a number to raise, it gets cheaper instead.
  const cost = all.some(growsWithTraining) ? energy : Math.max(1, energy - 1);
  // Skills from before there was a longest cooldown can have even more.
  const cooldown = Math.min(
    MAX_COOLDOWN,
    Math.max(cooldownFor(cost), one.cooldown, other.cooldown),
  );
  const added = addedUp(drawback === "once" ? withoutGrowth(all) : all);
  const timing = { cooldown, ...(drawback ? { drawback } : {}) };
  const effects = addedUp(withoutDeadBoosts(added, timing, others));
  const growing = effects.filter(growsWithTraining);
  const target = FUSION_POWER[rankOf(parts)] * budgetFor(cost, drawback);
  const fixed = powerOf(effects) - powerOf(growing);
  const boost = Math.max(
    COMBINED_BOOST,
    (target - fixed) / Math.max(1, powerOf(growing)),
  );
  const types = [0, 1, 2].flatMap((place) =>
    parts.flatMap((part) => part.types[place] ?? []),
  );
  const known = others.flatMap((skill) => skill.types);
  const shared = known.filter((type) => types.includes(type));
  const isSummon = effects.some(({ type }) => type === "summon");
  return {
    name: combinedName({ parts, others }),
    flavour: `${one.name} and ${other.name}, in one breath.`,
    types: readTypes(
      types,
      effects,
      // A type of the hero joins only if nothing else could set off a waiting effect.
      shared.length > 0 ? shared : known.slice(0, 1),
    ),
    shape: isSummon ? "summon" : one.shape,
    cost,
    cooldown,
    ...(drawback ? { drawback } : {}),
    effects: effects.map((effect) =>
      growsWithTraining(effect)
        ? {
            ...effect,
            amount: Math.min(
              maxOf(effect),
              Math.max(effect.amount + 1, Math.round(effect.amount * boost)),
            ),
          }
        : effect,
    ),
    ...marksOf(parts),
  };
}

/** The model's versions should never be weaker than simply adding the skills up. */
function powerFor(request: FusionRequest): number {
  const { effects, cost, drawback } = combineSkills(request);
  const rate = powerOf(effects) / budgetFor(cost, drawback);
  return Math.min(
    MOST_POWER,
    Math.max(FUSION_POWER[rankOf(request.parts)], rate),
  );
}

interface Gifts {
  readonly when: readonly Trigger[];
  readonly boosts?: readonly Boost[];
}

/**
 * What an effect of one skill can set off in the other, or make stronger. A skill never
 * sets off its own effects that wait for an attack or a skill. Those links make the
 * hero's other skills set them off, and a hero always has a basic attack and Guard.
 */
const GIFTS: Readonly<Record<EffectType, Gifts>> = {
  damage: { when: ["attack"] },
  burn: { when: ["burn"], boosts: ["burning"] },
  // "Tripled if frozen" would need the ice of yet another skill, so a thaw has to do.
  freeze: { when: ["thaw"] },
  shield: { when: ["block"], boosts: ["spend"] },
  heal: { when: ["heal"] },
  weaken: { when: ["hit"] },
  empower: { when: ["attack"] },
  summon: { when: ["ally"], boosts: ["pack"] },
  detonate: { when: ["burn"], boosts: ["burning"] },
  echo: { when: ["skill"] },
  energy: { when: ["skill"], boosts: ["chain"] },
  drain: { when: ["attack", "heal"] },
  momentum: { when: ["attack"] },
  curse: { when: ["hit"] },
  keep: { when: ["block"], boosts: ["spend"] },
  strip: { when: ["attack"] },
  stoke: { when: ["burn"], boosts: ["burning"] },
  refresh: { when: ["skill"], boosts: ["chain"] },
};

function giftsOf({ effects, drawback }: Skill): {
  readonly when: ReadonlySet<Trigger>;
  readonly boosts: ReadonlySet<Boost>;
} {
  const gifts = effects.map(({ type, when }): Gifts => {
    const gift = GIFTS[type];
    // Damage that waits is no attack, so it never sets anything off as one.
    const isNoAttack = when && (type === "damage" || type === "drain");
    return isNoAttack
      ? { ...gift, when: gift.when.filter((time) => time !== "attack") }
      : gift;
  });
  // What a skill waits for itself can set off the other one too. A delay can't.
  const own = effects.flatMap(({ when }) =>
    when && when !== "bloom" ? [when] : [],
  );
  const pain: Boost[] = drawback === "health" ? ["missing", "wounded"] : [];
  return {
    when: new Set([...gifts.flatMap(({ when }) => when), ...own]),
    boosts: new Set([...gifts.flatMap(({ boosts = [] }) => boosts), ...pain]),
  };
}

/** Stealing life is damage and healing at once, so each can become the other. */
function kinOf({ effects }: Skill): ReadonlySet<EffectType> {
  const types = new Set(effects.map(({ type }) => type));
  if (types.has("drain")) return new Set([...types, "damage", "heal"]);
  if (types.has("damage") || types.has("heal")) types.add("drain");
  return types;
}

/** Whether an effect of one skill happens, or gets stronger, because of the other. */
export function isLink(
  { type, when, boost }: EffectPlan,
  [one, other]: FusionRequest["parts"],
): boolean {
  const before = [...one.effects, ...other.effects].filter(
    (effect) => effect.type === type,
  );
  const joins = (from: Skill, to: Skill): boolean => {
    if (!kinOf(to).has(type)) return false;
    const gifts = giftsOf(from);
    const isSetOff =
      when !== undefined &&
      gifts.when.has(when) &&
      !before.some((effect) => effect.when === when);
    const isStronger =
      boost !== undefined &&
      gifts.boosts.has(boost) &&
      !before.some((effect) => effect.boost === boost);
    return isSetOff || isStronger;
  };
  return joins(one, other) || joins(other, one);
}

/** Everything comes from the two skills, and nothing strays in. */
function ingredients(parts: FusionRequest["parts"]): Allows {
  const effects = parts.flatMap((part) => part.effects);
  const gifts = parts.map(giftsOf);
  const types = new Set<EffectType>([
    ...parts.flatMap((part) => [...kinOf(part)]),
    // What a skill waits for belongs to it, even if another skill brought it so far.
    ...effects.flatMap((effect) => setupFor(effect) ?? []),
  ]);
  const times = new Set([
    undefined,
    ...gifts.flatMap(({ when }) => [...when]),
    ...effects.map(({ when }) => when),
  ]);
  const boosts = new Set([
    undefined,
    ...gifts.flatMap(({ boosts: given }) => [...given]),
    ...effects.map(({ boost }) => boost),
  ]);
  return ({ type, when, boost }) =>
    types.has(type) && times.has(when) && boosts.has(boost);
}

/** The links of the version that is there already. */
function oldLinks({
  parts,
  differentFrom,
}: Pick<FusionRequest, "parts" | "differentFrom">): readonly Effect[] {
  return differentFrom?.effects.filter((effect) => isLink(effect, parts)) ?? [];
}

/** The links that the model can pick. The second time, they do something else. */
function linksFor(request: Pick<FusionRequest, "parts" | "differentFrom">) {
  const { parts } = request;
  const allows = ingredients(parts);
  const old = oldLinks(request);
  const linksWithout = (isOld: (link: EffectPlan, old: Effect) => boolean) =>
    effectSchemas(
      (link) =>
        allows(link) &&
        isLink(link, parts) &&
        !old.some((effect) => isOld(link, effect)),
    );
  const others = linksWithout((link, { type }) => link.type === type);
  if (others.length > 0) return others;
  // The same effect at another time is still another skill.
  return linksWithout((link, { when }) => link.when === when);
}

/** A few skills have nothing that could set off or strengthen the other. */
export function canJoin(request: Parameters<typeof linksFor>[0]): boolean {
  return linksFor(request).length > 0;
}

function typesOf(parts: FusionRequest["parts"]): SpellClass[] {
  return [...new Set(parts.flatMap(({ types }) => types))];
}

/** The extra effect that fills up the power should suit the two skills as well. */
function extrasFor({ parts }: FusionRequest): string[] {
  const kin = new Set(parts.flatMap((part) => [...kinOf(part)]));
  const all = Object.entries(EXTRA_WORDS);
  const fitting = all.filter(([, [type]]) => kin.has(type));
  return (fitting.length > 0 ? fitting : all).map(([word]) => word);
}

/** A price that neither skill has would be a surprise. */
function drawbacksFor({ parts }: FusionRequest) {
  const allowed = DRAWBACKS.filter((price) =>
    parts.some(({ drawback }) => drawback === price),
  );
  return ["none", ...allowed] as const;
}

/** The model can only answer with links that work. The order is the one it thinks in. */
export function fusionSchema(request: FusionRequest) {
  const { parts } = request;
  const { plan, cost, shape, name, flavour } = WISH_SCHEMA.properties;
  const properties = {
    plan,
    types: {
      type: "array",
      minItems: 1,
      maxItems: MAX_TYPES,
      items: { enum: typesOf(parts) },
    },
    cost,
    drawback: { enum: drawbacksFor(request) },
    link: { anyOf: linksFor(request) },
    others: {
      type: "array",
      minItems: 0,
      maxItems: MAX_EFFECTS - 1,
      items: { anyOf: effectSchemas(ingredients(parts)) },
    },
    extra: { enum: extrasFor(request) },
    shape,
    name,
    flavour,
  };
  return { type: "object", properties, required: Object.keys(properties) };
}

function wordFor<T extends string>(words: Words<T>, value: T): string {
  return Object.keys(words).find((word) => words[word]?.[0] === value) ?? "";
}

/** In the words that the model answers with, so it can build on them. */
function describePart({ name, types, effects, drawback }: Skill): string {
  const does = effects.map(({ type, when, boost }) => {
    const effect = `${wordFor<EffectType>(EFFECT_WORDS, type)} ${wordFor<Trigger | "now">(WHEN_WORDS, when ?? "now")}`;
    // Only basic attacks have a boost without a word, and it isn't worth one.
    const stronger = boost && wordFor<Boost | "none">(BOOST_WORDS, boost);
    return stronger ? `${effect}, ${stronger}` : effect;
  });
  const price = {
    health: ["costs health"],
    once: ["once per fight"],
    none: [],
  };
  return `- ${name} (${types.join(", ")}): ${[...does, ...price[drawback ?? "none"]].join("; ")}`;
}

interface ExampleEffect {
  readonly effect: keyof typeof EFFECT_WORDS;
  readonly when: keyof typeof WHEN_WORDS;
}

function example(
  parts: readonly [string, string],
  plan: string,
  types: readonly SpellClass[],
  link: ExampleEffect,
  other: ExampleEffect,
  look: { readonly shape: string; readonly name: string; flavour: string },
): string[] {
  const complete = (effect: ExampleEffect) => ({
    ...effect,
    boost: "none",
    lasts: "few_turns",
    weight: 2,
  });
  const answer = {
    plan,
    types,
    cost: 2,
    drawback: "none",
    link: complete(link),
    others: [complete(other)],
    extra: "hurt_enemy",
    ...look,
  };
  return ["Fuse:", ...parts, JSON.stringify(answer), ""];
}

const EXAMPLES = [
  ...example(
    [
      "- Venom Spit (nature): burn_enemy at_once",
      "- Bone Whistle (shadow): summon_ally at_once",
    ],
    "Summon a creature. Each time it bites, its venom burns the enemy.",
    ["nature", "shadow"],
    { effect: "burn_enemy", when: "each_time_ally_attacks" },
    { effect: "summon_ally", when: "at_once" },
    {
      shape: "summon",
      name: "Brood of the Green Fang",
      flavour: "Small wet shapes crawl out of the reeds, dripping green.",
    },
  ),
  ...example(
    [
      "- Stone Skin (physical): shield_hero at_once",
      "- Blood Oath (shadow): steal_life at_once",
    ],
    "Raise a shield. Each time the shield stops a hit, it steals life from the enemy.",
    ["shadow", "physical"],
    { effect: "steal_life", when: "each_time_shield_blocks" },
    { effect: "shield_hero", when: "at_once" },
    {
      shape: "shield",
      name: "The Thirsty Wall",
      flavour: "Red veins open in grey stone and start to drink.",
    },
  ),
  ...example(
    [
      "- Spark Step (storm): give_energy at_once",
      "- Slow Poison (nature): burn_enemy at_once",
    ],
    "Poison the enemy. Each time the poison hurts it, the hero gets energy.",
    ["storm", "nature"],
    { effect: "give_energy", when: "each_time_enemy_burns" },
    { effect: "burn_enemy", when: "at_once" },
    {
      shape: "rain",
      name: "Fever Lightning",
      flavour: "Green rain hisses on skin, and every drop throws a spark.",
    },
  ),
];

/** The rules come first and never change, so Ollama can reuse its work on them. */
export function fusionPrompt({ parts, differentFrom }: FusionRequest): string {
  return [
    "You fuse two skills of a hero into one new skill for a turn-based RPG on a dark fantasy frontier. A fusion is never both skills one after the other. It is a new trick: something from one skill sets off, or makes stronger, something from the other skill.",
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
    "- plan: one or two short sentences. Say what the hero does and what that sets off. Every effect must come from the plan.",
    "- types: from the two skills, the most important one first.",
    `- cost: 1 for a small skill, 2 for a medium one, ${MAX_COST} for a huge one.`,
    "- drawback: none, unless one of the two skills has it and it matters for the trick.",
    "- link: the effect that joins the two skills. It happens because of the other skill's part.",
    "- others: none, one or two more effects, only those that the link needs or that keep an important part of a skill.",
    "- lasts is whole_fight only for something slow and lasting. weight is 1 to 3 for its importance.",
    "- extra: one more simple effect that suits the skill. The game adds it only if the skill would be too weak for its cost.",
    "- shape: bolt, beam, burst, rain, slash, shield or summon. summon is only for creatures.",
    `- name: an evocative name of 2 to 4 words, at most ${MAX_NAME_LENGTH} characters. A new name, not the two old names joined.`,
    "- flavour: one short sentence, at most 15 words, on what the player sees. No numbers and no rules.",
    "",
    ...EXAMPLES,
    "Fuse:",
    ...parts.map(describePart),
    ...(differentFrom
      ? [
          "The player has this fusion of the two already. Make a clearly different one:",
          describePart(differentFrom),
        ]
      : []),
  ].join("\n");
}

/** Whether something of this skill is still there, as an effect, a time or a boost. */
function isKept(part: Skill, effects: readonly Effect[]): boolean {
  const kin = kinOf(part);
  return effects.some(
    ({ type, when, boost }) =>
      kin.has(type) ||
      part.effects.some(
        (effect) =>
          (effect.when && effect.when === when) ||
          (effect.boost && effect.boost === boost),
      ),
  );
}

/** Turns the model's idea into a balanced skill, or throws if it only adds two up. */
export function buildFusion(proposal: unknown, request: FusionRequest): Skill {
  const { parts, others, differentFrom } = request;
  if (!isRecord(proposal) || !Array.isArray(proposal.others)) {
    throw new InvalidSkillError("The proposal is not a fusion");
  }
  const { link, others: more, ...rest } = proposal;
  const [read] = readEffects([link]);
  const isOld = oldLinks(request).some(
    ({ type, when }) => type === read?.type && when === read.when,
  );
  if (!read || !isLink(read, parts) || isOld) {
    throw new InvalidSkillError("Nothing joins the two skills");
  }
  const allows = ingredients(parts);
  const rests = more.length > 0 ? readEffects(more) : [];
  // A shield for the whole fight comes back every turn, but it is still that shield.
  const isOwn = ({ type, when, boost, lasts }: EffectPlan) =>
    allows({
      type,
      ...(when && !(lasts && when === "turn") ? { when } : {}),
      ...(boost ? { boost } : {}),
    });
  if (![read, ...rests].every(isOwn)) {
    throw new InvalidSkillError("Something comes from neither skill");
  }
  const { skill } = buildDesign(
    {
      ...rest,
      // The skill is about the link, so it is the last thing to go if all is too much.
      effects: [{ ...(link as object), weight: 3 }, ...more],
      drawback: pick(rest.drawback, drawbacksFor(request), "drawback"),
    },
    {
      skills: others,
      power: powerFor(request),
      plainFlavour: "Two old tricks become a new one.",
    },
  );
  // Too much for its cost makes a skill work only once, whatever the model wanted.
  if (
    skill.drawback &&
    !parts.some((part) => part.drawback === skill.drawback)
  ) {
    throw new InvalidSkillError("It has a price that neither skill had");
  }
  const possible = withoutDeadBoosts(skill.effects, skill, others);
  if (possible.some((effect, index) => effect !== skill.effects[index])) {
    throw new InvalidSkillError("It promises something that can't happen");
  }
  // A boost from pain is only a link if the new skill still costs health.
  const [one, other] = parts.map((part): Skill => {
    const { drawback, ...free } = part;
    return drawback === "health" && skill.drawback !== "health" ? free : part;
  });
  const hasLink =
    one &&
    other &&
    skill.effects.some((effect) => isLink(effect, [one, other]));
  if (!hasLink) {
    throw new InvalidSkillError("The link got lost");
  }
  if (!parts.every((part) => isKept(part, skill.effects))) {
    throw new InvalidSkillError("One of the skills got lost");
  }
  const isTaken = [...parts, ...(differentFrom ? [differentFrom] : [])].some(
    ({ name }) => name.toLowerCase() === skill.name.toLowerCase(),
  );
  if (isTaken) throw new InvalidSkillError("It has the name of an old skill");
  return { ...skill, ...marksOf(parts) };
}

export interface Fused {
  readonly skill: Skill;
  readonly timing: SkillTiming;
}

/** An answer that is no real fusion is asked for again, and the player only waits. */
export async function fuseSkills(
  request: FusionRequest,
  model: FusionModel,
  onFailure: (failure: FailedAnswer<"fusion">) => void,
): Promise<Fused | FailedWish> {
  const start = performance.now();
  try {
    const { made, timing } = await askUntilGood(
      "fusion",
      () => model.fuse(request),
      (answer) => buildFusion(answer, request),
      {
        onFailure,
        // The run doesn't depend on a fusion, so the player hears about it instead.
        waitForPlayer: (problem) => Promise.reject(new Error(problem)),
      },
    );
    return { skill: made, timing };
  } catch (error) {
    return {
      problem: error instanceof Error ? error.message : String(error),
      timing: { ms: performance.now() - start },
    };
  }
}

/** How many of the options for two skills the model makes. */
const MODEL_VERSIONS = 2;
/** All options for two skills: both added up, and what the model makes of them. */
export const FUSION_OPTIONS = 1 + MODEL_VERSIONS;

interface FusionWork {
  /** The options that are there already, if this goes on after a problem. */
  readonly made: readonly Skill[];
  readonly onMade: (skill: Skill, timing?: SkillTiming) => void;
  readonly onFailure: (failure: FailedAnswer<"fusion">) => void;
  /** The player can take the first option while the model still thinks. */
  readonly isWanted: () => boolean;
}

/** Makes the missing options one by one. Returns a problem if some are still missing. */
export async function fuseAllWays(
  request: Omit<FusionRequest, "differentFrom">,
  model: FusionModel,
  { made, onMade, onFailure, isWanted }: FusionWork,
): Promise<string | undefined> {
  if (made.every(({ byAi }) => byAi)) onMade(combineSkills(request));
  let last = made.findLast(({ byAi }) => byAi);
  let missing = MODEL_VERSIONS - made.filter(({ byAi }) => byAi).length;
  for (; missing > 0 && isWanted(); missing--) {
    const asked = { ...request, ...(last ? { differentFrom: last } : {}) };
    // Some skills go together in only one way, or in none.
    if (!canJoin(asked)) return undefined;
    const result = await fuseSkills(asked, model, onFailure);
    if ("problem" in result) return result.problem;
    last = result.skill;
    if (isWanted()) onMade(result.skill, result.timing);
  }
  return undefined;
}

import { askUntilGood, type FailedAnswer, type Proposal } from "./askModel";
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
  buildDesign,
  DRAWBACK_MEANINGS,
  EFFECT_WORDS,
  EXTRA_WORDS,
  effectSchemas,
  type FailedWish,
  meanings,
  readEffects,
  SKILL_BOOST_WORDS,
  SKILL_WHEN_WORDS,
  setupFor,
  TYPE_MEANINGS,
  WHEN_WORDS,
  WISH_SCHEMA,
  type Words,
} from "./wish";

/**
 * Two skills become one. The new skill keeps something from both, and has a link that
 * neither had: a part of one skill sets off, or makes stronger, a part of the other.
 * The model picks the link, and code makes sure that it is one.
 */
export interface FusionRequest {
  readonly parts: readonly [Skill, Skill];
  /** What the hero knows beside the two. */
  readonly others: readonly Skill[];
  /** What the player wants from it, in their own words. */
  readonly wish?: string;
}

/** The only way a fusion reaches an AI model. */
export interface FusionModel {
  fuse(request: FusionRequest): Promise<Proposal>;
}

/** How much stronger a fused skill is than others with its cost, by its rank. */
export const FUSION_POWER = { 1: 1.5, 2: 2 } as const;
type Rank = keyof typeof FUSION_POWER;

interface Gifts {
  readonly when: readonly Trigger[];
  readonly boosts?: readonly Boost[];
}

/** What an effect of one skill can set off in the other, or make stronger. */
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

/** Without a wish, everything comes from the two skills, and nothing strays in. */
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

function allowedIn({ parts, wish }: Omit<FusionRequest, "others">): Allows {
  return wish ? () => true : ingredients(parts);
}

function linkSchemas(request: Omit<FusionRequest, "others">) {
  const allows = allowedIn(request);
  return effectSchemas(
    (effect) => allows(effect) && isLink(effect, request.parts),
  );
}

/** A few skills have nothing that could set off or strengthen the other. */
export function canJoin(one: Skill, other: Skill): boolean {
  return linkSchemas({ parts: [one, other] }).length > 0;
}

function typesOf(parts: FusionRequest["parts"]): SpellClass[] {
  return [...new Set(parts.flatMap(({ types }) => types))];
}

/** The extra effect that fills up the power should suit the two skills as well. */
function extrasFor({ parts, wish }: FusionRequest): string[] {
  const kin = new Set(parts.flatMap((part) => [...kinOf(part)]));
  const all = Object.entries(EXTRA_WORDS);
  const fitting = all.filter(([, [type]]) => wish || kin.has(type));
  return (fitting.length > 0 ? fitting : all).map(([word]) => word);
}

/** A price that neither skill has would be a surprise. */
function drawbacksFor({ parts, wish }: FusionRequest) {
  const allowed = DRAWBACKS.filter(
    (price) => wish || parts.some(({ drawback }) => drawback === price),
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
      maxItems: WISH_SCHEMA.properties.types.maxItems,
      items: { enum: typesOf(parts) },
    },
    cost,
    drawback: { enum: drawbacksFor(request) },
    link: { anyOf: linkSchemas(request) },
    others: {
      type: "array",
      minItems: 0,
      maxItems: MAX_EFFECTS - 1,
      items: { anyOf: effectSchemas(allowedIn(request)) },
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
export function fusionPrompt({ parts, wish }: FusionRequest): string {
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
    ...(wish ? [`The player wishes: ${JSON.stringify(wish)}`] : []),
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
  const { parts, others, wish } = request;
  if (!isRecord(proposal) || !Array.isArray(proposal.others)) {
    throw new InvalidSkillError("The proposal is not a fusion");
  }
  const { link, others: more, ...rest } = proposal;
  const [read] = readEffects([link]);
  if (!read || !isLink(read, parts)) {
    throw new InvalidSkillError("Nothing joins the two skills");
  }
  const allows = allowedIn(request);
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
  const most = Math.max(...parts.map(({ fused = 0 }) => fused));
  const rank: Rank = most > 0 ? 2 : 1;
  const { skill } = buildDesign(
    {
      ...rest,
      // The skill is about the link, so it is the last thing to go if all is too much.
      effects: [{ ...(link as object), weight: 3 }, ...more],
      drawback: pick(rest.drawback, drawbacksFor(request), "drawback"),
    },
    {
      skills: others,
      power: FUSION_POWER[rank],
      plainFlavour: "Two old tricks become a new one.",
    },
  );
  if (!skill.effects.some((effect) => isLink(effect, parts))) {
    throw new InvalidSkillError("The link got lost");
  }
  if (!parts.every((part) => isKept(part, skill.effects))) {
    throw new InvalidSkillError("One of the skills got lost");
  }
  const isTaken = parts.some(
    ({ name }) => name.toLowerCase() === skill.name.toLowerCase(),
  );
  if (isTaken) throw new InvalidSkillError("It has the name of an old skill");
  return {
    ...skill,
    ...(wish ? { wish } : {}),
    // Practice isn't lost, or nobody would fuse a skill they trained.
    ...(parts.some(({ trained }) => trained) ? { trained: true } : {}),
    fused: rank,
  };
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

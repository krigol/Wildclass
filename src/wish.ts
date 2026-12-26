import {
  balance,
  budgetFor,
  cooldownFor,
  type WeightedEffect,
} from "./balance";
import { describeSkill } from "./describe";
import {
  BOOSTS,
  type Boost,
  DRAWBACKS,
  type Drawback,
  EFFECTS,
  type Effect,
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
  type Skill,
  SPELL_CLASSES,
  type SpellClass,
  TRIGGERS,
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
  readonly level: number;
  /** How the last fight went, in one line. */
  readonly lastFight?: string;
}

export const MAX_WISH_LENGTH = 200;
const MAX_TYPES = 3;
const MAX_PLAN_LENGTH = 200;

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
      items: {
        type: "object",
        properties: {
          when: { enum: ["now", ...TRIGGERS] },
          lasts: { enum: ["short", "fight"] },
          type: { enum: EFFECTS },
          boost: { enum: ["none", ...BOOSTS] },
          weight: { type: "integer", minimum: 1, maximum: MAX_WEIGHT },
        },
        required: ["when", "lasts", "type", "boost", "weight"],
      },
    },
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
    "shape",
    "name",
    "flavour",
  ],
} as const;

const TYPE_MEANINGS: Readonly<Record<SpellClass, string>> = {
  physical: "weapons, steel, strength",
  fire: "flames, heat",
  frost: "ice, cold",
  storm: "lightning, wind, speed",
  nature: "plants, beasts, growth",
  shadow: "darkness, blood, curses",
  holy: "light, blessings, protection",
};

const EFFECT_MEANINGS: Readonly<Record<EffectType, string>> = {
  damage: "hits the enemy",
  burn: "sets the enemy on fire, which hurts it every turn",
  freeze: "the enemy skips its next move",
  shield: "blocks damage until the hero's next turn",
  heal: "gives the hero health",
  weaken: "the enemy hits less hard",
  empower: "the hero's next attack hits harder",
  summon: "an ally fights for some turns: a wolf, a ghost, a tree, anything",
  detonate: "all burn on the enemy explodes at once",
  echo: "repeats the last skill the hero used this turn",
  energy: "gives energy to use more skills",
  drain: "hits the enemy and heals the hero by as much",
  momentum: "all attacks hit harder while the hero keeps attacking",
  curse: "the enemy's next attack also hurts the enemy",
  keep: "the hero's shield stays one more turn",
  strip: "destroys the enemy's shield",
  stoke: "doubles the burn on the enemy",
  refresh: "the hero's other skills are ready again",
};

const TRIGGER_MEANINGS: Readonly<Record<Trigger, string>> = {
  thaw: "when the frozen enemy thaws, or its ice breaks",
  hit: "each time the enemy hits the hero",
  skill: "each time the hero uses another skill of the same types",
  block: "each time the hero's shield blocks a hit",
  bloom: "once, two turns later",
  attack: "each time the hero attacks with another skill",
  ally: "each time an ally attacks",
  burn: "each time burning hurts the enemy",
  turn: "at the end of every turn",
};

const BOOST_MEANINGS: Readonly<Record<Boost, string>> = {
  burning: "double if the enemy is burning",
  frozen: "triple if the enemy is frozen",
  chain: "once for each skill used this turn",
  combo: "a little more for each skill used this turn",
  finish: "double if the enemy is below half health",
  wounded: "double if the hero is below half health",
  pack: "once more for each ally",
  spend: "damage only: uses up the hero's shield to hit harder",
  grow: "summon only: the ally grows stronger every turn",
  overflow: "heal only: extra healing becomes shield",
  ramp: "stronger each time the skill is used in this fight",
  missing: "stronger the less health the hero has",
};

const DRAWBACK_MEANINGS: Readonly<Record<Drawback, string>> = {
  health: "the hero pays health for more power",
  once: "works once per fight, but much stronger",
};

function meanings<T extends string>(
  title: string,
  text: Readonly<Record<T, string>>,
): string[] {
  const entries = Object.entries<string>(text);
  return [title, ...entries.map(([word, meaning]) => `- ${word}: ${meaning}`)];
}

/** The rules come first and never change, so Ollama can reuse its work on them. */
export function wishPrompt({
  wish,
  skills,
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
    ...meanings("Types, one to three:", TYPE_MEANINGS),
    "",
    ...meanings("Effects, one to three:", EFFECT_MEANINGS),
    "",
    "When each effect happens:",
    "- now: at once, when the skill is used",
    ...meanings("", TRIGGER_MEANINGS).slice(1),
    "",
    ...meanings("Boost of each effect, or none:", BOOST_MEANINGS),
    "",
    ...meanings("Drawback, or none:", DRAWBACK_MEANINGS),
    "",
    "Answer with JSON:",
    "- plan: one short sentence that says how the skill fulfils the wish with these rules.",
    "- types: the types that fit the wish, the most important one first.",
    "- cost: 1 for a small skill, 2 for a medium one, 3 for a huge one.",
    "- drawback: none, unless the wish asks for a price, a sacrifice or a one-time skill.",
    "- effects: each has when, lasts, type, boost and weight. lasts is fight if the wish is about the whole fight, otherwise short. weight is 1 to 3 for its importance.",
    "- shape: how it looks.",
    `- name: an evocative name of 2 to 4 words, at most ${MAX_NAME_LENGTH} characters.`,
    "- flavour: one short sentence, at most 15 words, on what the player sees. No numbers and no rules.",
    "",
    'Example wish: "my ghosts should steal life for me"',
    '{"plan":"Each time an ally attacks, the hero drains life.","types":["shadow"],"cost":2,"drawback":"none","effects":[{"when":"now","lasts":"short","type":"summon","boost":"none","weight":2},{"when":"ally","lasts":"short","type":"drain","boost":"none","weight":3}],"shape":"summon","name":"Choir of the Hungry","flavour":"Pale hands reach out of the mist and come back glowing."}',
    "",
    "The hero's skills:",
    ...known,
    ...(lastFight ? ["", `The last fight: ${lastFight}`] : []),
    "",
    `The wish: ${JSON.stringify(wish)}`,
  ].join("\n");
}

/** Effects that belong to certain types. A wish for one brings the type with it. */
const OWNERS: Readonly<Partial<Record<EffectType, readonly SpellClass[]>>> = {
  burn: ["fire"],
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

function allowedTrigger(
  type: EffectType,
  when: Trigger | undefined,
): Trigger | undefined {
  if (!when || ONLY_NOW.has(type)) return undefined;
  if (ONLY_ONCE.has(type) && !ONCE.has(when)) return undefined;
  if (NEVER_CHAINED.has(type) && (when === "skill" || when === "attack")) {
    return undefined;
  }
  if (type === "freeze" && when === "thaw") return undefined;
  // A shield gained after the enemy's hit would be gone before the next one.
  if (type === "shield" && ["hit", "block", "thaw", "burn"].includes(when)) {
    return "turn";
  }
  return when;
}

function allowedBoost(type: EffectType, boost: Boost): boolean {
  if (NO_BOOST.has(type)) return false;
  if (type === "summon") return boost === "grow";
  if (boost === "grow") return false;
  if (boost === "overflow") return type === "heal";
  if (boost === "spend" || boost === "combo") return type === "damage";
  return true;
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
    const type = pick(effect.type, EFFECTS, "effect");
    const wanted =
      effect.when === "now"
        ? undefined
        : pick(effect.when, TRIGGERS, "trigger");
    const when = allowedTrigger(type, wanted);
    const boost =
      effect.boost === "none" ? undefined : pick(effect.boost, BOOSTS, "boost");
    const lasts =
      effect.lasts === "fight" && when && !ONCE.has(when) && type !== "freeze";
    return {
      type,
      weight: wholeNumber(effect.weight, MAX_WEIGHT, "Effect weight"),
      core: true,
      ...(when ? { when } : {}),
      ...(boost && allowedBoost(type, boost) ? { boost } : {}),
      ...(lasts ? { lasts: "fight" as const } : {}),
    };
  });
  const keys = effects.map(({ type, when }) => `${type} ${when}`);
  return effects.filter(
    (_, index) => keys.indexOf(keys[index] ?? "") === index,
  );
}

interface Priced {
  readonly cost: number;
  readonly drawback: Drawback | undefined;
  readonly effects: readonly Effect[];
}

/**
 * Finds the price of the wish. If it is too big for its cost, it gets a higher
 * cost, then works only once per fight, then lasts a few turns instead of the whole
 * fight, and only then loses its least important effect. The player should get what they asked for, and pay for it.
 */
function price(
  wanted: readonly WeightedEffect[],
  cost: number,
  drawback: Drawback | undefined,
): Priced {
  for (const bargain of new Set<Drawback | undefined>([drawback, "once"])) {
    for (let energy = cost; energy <= MAX_COST; energy++) {
      const budget = budgetFor(energy, bargain);
      try {
        const effects = balance(wanted, budget, false);
        return { cost: energy, drawback: bargain, effects };
      } catch (error) {
        if (!(error instanceof InvalidSkillError)) throw error;
      }
    }
  }
  if (wanted.some(({ lasts }) => lasts)) {
    const shorter = wanted.map(({ lasts: _, ...effect }) => effect);
    return price(shorter, cost, drawback);
  }
  const least = Math.min(...wanted.map(({ weight }) => weight));
  const index = wanted.findLastIndex(({ weight }) => weight === least);
  const rest = wanted.filter((_, other) => other !== index);
  if (rest.length === 0) throw new InvalidSkillError("The wish is too big");
  return price(rest, cost, drawback);
}

/** Turns the model's reading of a wish into a balanced skill. */
export function buildWish(
  proposal: unknown,
  { wish, skills }: WishRequest,
): Skill {
  if (!isRecord(proposal)) {
    throw new InvalidSkillError("The proposal is not an object");
  }
  const wanted = readEffects(proposal.effects);
  const asked =
    proposal.drawback === "none"
      ? undefined
      : pick(proposal.drawback, DRAWBACKS, "drawback");
  const { cost, drawback, effects } = price(
    wanted,
    wholeNumber(proposal.cost, MAX_COST, "Cost"),
    asked,
  );
  const name = text(proposal.name, MAX_NAME_LENGTH, "Name");
  if (skills.some((skill) => skill.name.toLowerCase() === name.toLowerCase())) {
    throw new InvalidSkillError("The name is already taken");
  }
  const flavour = readFlavour(proposal.flavour);
  const now = effects.some(({ type, when }) => type === "summon" && !when);
  return {
    name,
    // A sentence that promises too much would confuse, and the wish is on the card.
    flavour: isHonest(flavour, effects) ? flavour : "Your words took shape.",
    types: readTypes(proposal.types, effects),
    shape: now ? "summon" : pick(proposal.shape, SHAPES, "shape"),
    cost,
    cooldown: cooldownFor(cost),
    ...(drawback ? { drawback } : {}),
    wish,
    byAi: true,
    effects,
  };
}

/** The only way a wish reaches an AI model. */
export interface WishModel {
  grant(request: WishRequest): Promise<Proposal>;
}

export interface GrantedWish {
  readonly skill: Skill;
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
    const skill = buildWish(answer, request);
    const plan =
      isRecord(answer) && typeof answer.plan === "string" ? answer.plan : "";
    return { skill, plan: plan.trim(), timing: timing() };
  } catch (error) {
    return {
      problem: error instanceof Error ? error.message : String(error),
      timing: timing(),
    };
  }
}

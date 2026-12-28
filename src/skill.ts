import {
  balance,
  budgetFor,
  cooldownFor,
  SMALLEST_EFFECT,
  SMALLEST_REPEATED_EFFECT,
  type WeightedEffect,
} from "./balance";
import type { Direction } from "./direction";
import type { Idea } from "./ideas";

/** Everything a skill may contain. AI picks from these lists, and code sets the class and the numbers. */
export const SPELL_CLASSES = [
  "physical",
  "fire",
  "frost",
  "storm",
  "nature",
  "shadow",
  "holy",
] as const;
export const SHAPES = [
  "bolt",
  "beam",
  "burst",
  "rain",
  "slash",
  "shield",
  "summon",
] as const;
export const EFFECTS = [
  "damage",
  "burn",
  "freeze",
  "shield",
  "heal",
  "weaken",
  "empower",
  "summon",
  "detonate",
  "echo",
  "energy",
  "drain",
  "momentum",
  "curse",
  "keep",
  "strip",
  "stoke",
  "refresh",
] as const;
/** When an effect happens, if not at once. */
export const TRIGGERS = [
  "thaw",
  "hit",
  "skill",
  "block",
  "bloom",
  "attack",
  "ally",
  "burn",
  "turn",
  "heal",
  "start",
] as const;
/** What can make an effect stronger. Ideas, base skills and wishes use these. */
export const BOOSTS = [
  "burning",
  "frozen",
  "chain",
  "combo",
  "finish",
  "wounded",
  "pack",
  "spend",
  "grow",
  "overflow",
  "ramp",
  "missing",
] as const;
/** What a skill can ask for in return for more power. */
export const DRAWBACKS = ["health", "once"] as const;
export const MAX_COST = 3;
export const MAX_EFFECTS = 3;
export const MAX_WEIGHT = 3;
export const MAX_NAME_LENGTH = 32;
/** Far above the one short sentence we ask for, because a limit cuts it off. */
export const MAX_FLAVOUR_LENGTH = 240;

export type SpellClass = (typeof SPELL_CLASSES)[number];
export type Shape = (typeof SHAPES)[number];
export type EffectType = (typeof EFFECTS)[number];
export type Trigger = (typeof TRIGGERS)[number];
export type Boost = (typeof BOOSTS)[number];
export type Drawback = (typeof DRAWBACKS)[number];

/** What an effect does, before code decides how strong it is. */
export interface EffectPlan {
  readonly type: EffectType;
  readonly when?: Trigger;
  readonly boost?: Boost;
  /** Waits for the rest of the fight, instead of a few turns. */
  readonly lasts?: "fight";
}

export interface Effect extends EffectPlan {
  readonly amount: number;
}

export interface Skill {
  readonly name: string;
  readonly flavour: string;
  /** Up to three, strongest first. Guard has none. */
  readonly types: readonly SpellClass[];
  readonly shape: Shape;
  readonly cost: number;
  /**
   * The turns from one use to the next: 0 is again in the same turn, 1 is once per
   * turn, 2 is every other turn.
   */
  readonly cooldown: number;
  readonly drawback?: Drawback;
  /** The id of the idea it is built on, if any. */
  readonly idea?: string;
  /** What the player asked for, if the skill was wished for. */
  readonly wish?: string;
  /** Set if the AI designed it. */
  readonly byAi?: boolean;
  /** Set if it was made from two others. At 2, one of them was a fusion already. */
  readonly fused?: 1 | 2;
  /** Set once the player has trained it. effectsAt adds the extra strength. */
  readonly trained?: boolean;
  /** The strength at level 1. effectsAt gives the strength at other levels. */
  readonly effects: readonly Effect[];
}

export class InvalidSkillError extends Error {
  override name = "InvalidSkillError";
}

/** Whether it is a type's basic attack. Designed skills can also have no cooldown. */
export function isBasic({ cooldown, wish, byAi }: Skill): boolean {
  return cooldown === 0 && wish === undefined && !byAi;
}

/**
 * Whether using it sets off "each time you use another Attack skill". Damage that
 * waits doesn't count, or it could set itself off forever.
 */
export function isAttack({
  effects,
}: {
  readonly effects: readonly EffectPlan[];
}): boolean {
  return effects.some(
    ({ type, when }) =>
      when === undefined && (type === "damage" || type === "drain"),
  );
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function pick<T extends string>(
  value: unknown,
  allowed: readonly T[],
  field: string,
): T {
  const match = allowed.find((option) => option === value);
  if (match === undefined)
    throw new InvalidSkillError(`This ${field} isn't allowed here`);
  return match;
}

export function wholeNumber(
  value: unknown,
  max: number,
  field: string,
): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > max
  ) {
    throw new InvalidSkillError(`${field} must be from 1 to ${max}`);
  }
  return value;
}

export function text(value: unknown, maxLength: number, field: string): string {
  if (typeof value !== "string") {
    throw new InvalidSkillError(`${field} must be text`);
  }
  const clean = value.replace(/\s+/g, " ").trim();
  if (clean.length === 0 || clean.length > maxLength) {
    throw new InvalidSkillError(`${field} is empty or too long`);
  }
  return clean;
}

const NOT_LATIN = /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u;
const COMPLETE = /[.!?…]["'”’)]*$/;

/**
 * Reads the flavour and makes it end as a whole sentence. A model that reaches the
 * length limit stops in the middle, sometimes with a letter from another language.
 */
export function readFlavour(
  value: unknown,
  maxLength = MAX_FLAVOUR_LENGTH,
): string {
  const flavour = text(value, maxLength, "Flavour");
  const foreign = flavour.search(NOT_LATIN);
  const clean = (foreign < 0 ? flavour : flavour.slice(0, foreign)).trim();
  if (clean === "") throw new InvalidSkillError("Flavour isn't in English");
  if (COMPLETE.test(clean)) return clean;
  // text() may have shortened it by tidying spaces, so this looks at the original.
  const isCut = foreign >= 0 || String(value).length >= maxLength;
  if (!isCut) return `${clean}.`;
  const [whole] = clean.match(/^.*[.!?;,]/) ?? [];
  return whole ? whole.replace(/[;,]$/, ".") : `${clean}…`;
}

/** Words that promise something, and the effects that keep the promise. */
const PROMISES: readonly {
  readonly words: RegExp;
  readonly keptBy: readonly EffectType[];
}[] = [
  {
    words: /\b(heal(?!th)|mend|restor|regenerat)/i,
    keptBy: ["heal", "drain"],
  },
  // "Frozen" and "freezing" are fine, because they often only describe the cold.
  { words: /\b(stun(?!t)|paraly[sz]|freezes?\b)/i, keptBy: ["freeze"] },
];

/**
 * Words that explain rules. The card already lists those correctly, and a small
 * model mixes up who gets stronger, even if the skill has the right effect.
 */
const RULES =
  /\b(empower|strengthen|weaken|damage|stronger|weaker|harder|(next|following) (\S+ ){0,2}(attack|strike|blow|hit|turn)s?\b)/i;

/** Small models sometimes promise something that the skill doesn't do. */
export function isHonest(flavour: string, effects: readonly Effect[]): boolean {
  return (
    !RULES.test(flavour) &&
    PROMISES.every(
      ({ words, keptBy }) =>
        !words.test(flavour) ||
        effects.some(({ type }) => keptBy.includes(type)),
    )
  );
}

function honestFlavour(
  flavour: string,
  effects: readonly Effect[],
  idea?: Idea,
): string {
  if (isHonest(flavour, effects)) return flavour;
  if (!idea) {
    throw new InvalidSkillError("Flavour isn't true to the skill");
  }
  return `${idea.pitch.charAt(0).toUpperCase()}${idea.pitch.slice(1)}.`;
}

/** How many effects the model may add to the ones the idea brings. */
export function effectsToAdd({ idea }: Direction): number {
  return MAX_EFFECTS - (idea?.effects.length ?? 0);
}

/** Triggers that would do nothing with an effect. */
function isUseful(
  { type, when }: EffectPlan,
  others: readonly EffectPlan[],
): boolean {
  switch (when) {
    case undefined:
      return true;
    case "hit":
    case "block":
      return type !== "shield"; // It would end before the next attack.
    case "skill":
      return type !== "freeze" && type !== "summon"; // Far too strong each time.
    case "thaw":
      return (
        type !== "shield" &&
        type !== "freeze" &&
        others.some((other) => other.type === "freeze")
      );
    default:
      return true;
  }
}

/** Reads the model's own effects. */
function readEffects(value: unknown, direction: Direction): WeightedEffect[] {
  const most = effectsToAdd(direction);
  if (!Array.isArray(value) || value.length === 0 || value.length > most) {
    throw new InvalidSkillError(`The effects must be 1 to ${most}`);
  }
  const wanted = value.map((effect: unknown): WeightedEffect => {
    if (!isRecord(effect)) throw new InvalidSkillError("Invalid effect");
    const { when = "now" } = effect;
    return {
      type: pick(effect.type, direction.effects, "effect"),
      weight: wholeNumber(effect.weight, MAX_WEIGHT, "Effect weight"),
      ...(when === "now"
        ? {}
        : { when: pick(when, direction.triggers, "trigger") }),
    };
  });
  return withoutUselessTriggers(wanted, direction);
}

/** The effect then works at once, unless the skill already does that. */
function withoutUselessTriggers(
  wanted: readonly WeightedEffect[],
  { idea }: Direction,
): WeightedEffect[] {
  const all = [...(idea?.effects ?? []), ...wanted];
  return wanted.flatMap((effect) => {
    if (isUseful(effect, all)) return [effect];
    const { type, weight } = effect;
    const isTwin = (other: EffectPlan) => other.type === type && !other.when;
    return wanted.some(isTwin) ? [] : [{ type, weight }];
  });
}

/** Enough for the idea to stay the strongest part of the skill. */
const CORE_WEIGHT = 4;
/** Lower, or a repeatable skill would have no power left for anything else. */
const REPEATABLE_CORE_WEIGHT = 2;

/** Puts the idea first, and leaves out an added effect that only repeats it. */
function withIdea(
  { idea, repeatable }: Direction,
  added: readonly WeightedEffect[],
): WeightedEffect[] {
  const core = idea?.effects ?? [];
  const weight = repeatable ? REPEATABLE_CORE_WEIGHT : CORE_WEIGHT;
  const isNew = ({ type, when }: EffectPlan) =>
    !core.some((effect) => effect.type === type && effect.when === when);
  return [
    ...core.map((effect) => ({ ...effect, weight, core: true })),
    ...added.filter(isNew),
  ];
}

function balanced(
  direction: Direction,
  added: readonly WeightedEffect[],
  budget: number,
): Effect[] {
  const effects = balance(
    withIdea(direction, added),
    budget,
    true,
    direction.repeatable ? SMALLEST_REPEATED_EFFECT : SMALLEST_EFFECT,
  );
  const freezes = ({ type }: EffectPlan) => type === "freeze";
  if (effects.some(freezes) || !effects.some(({ when }) => when === "thaw")) {
    return effects;
  }
  // The freeze was too expensive, so nothing would thaw.
  const others = added.filter((effect) => !freezes(effect));
  return balanced(direction, withoutUselessTriggers(others, direction), budget);
}

/**
 * Turns an untrusted proposal into a balanced skill that follows the direction,
 * or throws InvalidSkillError.
 */
export function buildSkill(proposal: unknown, direction: Direction): Skill {
  if (!isRecord(proposal)) {
    throw new InvalidSkillError("The proposal is not an object");
  }
  const added = readEffects(proposal.effects, direction);
  const kinds = added.map(({ type, when }) => `${type} ${when}`);
  if (new Set(kinds).size !== kinds.length) {
    throw new InvalidSkillError("Effects must not repeat");
  }
  const { cost, idea, repeatable } = direction;
  const cooldown = repeatable ? 0 : cooldownFor(cost);
  const { drawback: price = "none" } = proposal;
  const drawback =
    idea?.drawback ??
    (price === "none"
      ? undefined
      : pick(price, direction.drawbacks, "drawback"));
  const shape = pick(proposal.shape, direction.shapes, "shape");
  const effects = balanced(
    direction,
    added,
    budgetFor(cost, drawback, cooldown),
  );
  const summons = effects.some((effect) => effect.type === "summon");
  return {
    name: text(proposal.name, MAX_NAME_LENGTH, "Name"),
    flavour: honestFlavour(readFlavour(proposal.flavour), effects, idea),
    types: direction.types,
    // Code sets this shape, so "summon" always means that something is summoned.
    shape: summons ? "summon" : shape,
    cost,
    cooldown,
    ...(drawback ? { drawback } : {}),
    ...(idea ? { idea: idea.id } : {}),
    effects,
  };
}

const BOOSTING: ReadonlySet<EffectType> = new Set([
  "shield",
  "heal",
  // It heals the hero as much as it hurts the enemy.
  "drain",
  "empower",
  "momentum",
  "keep",
  "energy",
  "refresh",
  "summon",
]);

/** Whether it makes the hero stronger, and not only the enemy weaker. */
export function isBoost({ type }: EffectPlan): boolean {
  return BOOSTING.has(type);
}

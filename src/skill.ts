import type { Direction } from "./direction";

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
] as const;
export const MAX_COST = 3;
export const MAX_EFFECTS = 3;
export const MAX_WEIGHT = 3;
export const MAX_NAME_LENGTH = 32;
export const MAX_FLAVOUR_LENGTH = 140;

export type SpellClass = (typeof SPELL_CLASSES)[number];
export type Shape = (typeof SHAPES)[number];
export type EffectType = (typeof EFFECTS)[number];

export interface Effect {
  readonly type: EffectType;
  readonly amount: number;
}

export interface Skill {
  readonly name: string;
  readonly flavour: string;
  readonly spellClass: SpellClass;
  readonly accent: SpellClass;
  readonly shape: Shape;
  readonly cost: number;
  readonly effects: readonly Effect[];
}

interface WeightedEffect {
  readonly type: EffectType;
  readonly weight: number;
}

/** Power points a skill may spend, by energy cost. */
const BUDGET: Readonly<Record<number, number>> = { 1: 6, 2: 13, 3: 21 };

/** Power points for one unit of an effect, and the most units one skill may have. */
const PRICES: Readonly<Record<EffectType, { price: number; max: number }>> = {
  damage: { price: 1, max: 21 },
  burn: { price: 2, max: 8 },
  freeze: { price: 6, max: 2 },
  shield: { price: 1, max: 18 },
  heal: { price: 1.5, max: 10 },
  weaken: { price: 2, max: 5 },
  empower: { price: 2, max: 5 },
  summon: { price: 5, max: 3 },
};

export class InvalidSkillError extends Error {
  override name = "InvalidSkillError";
}

export function budgetFor(cost: number): number {
  const budget = BUDGET[cost];
  if (budget === undefined) {
    throw new InvalidSkillError(`Unsupported cost: ${cost}`);
  }
  return budget;
}

export function powerOf(effects: readonly Effect[]): number {
  return effects.reduce(
    (sum, effect) => sum + effect.amount * PRICES[effect.type].price,
    0,
  );
}

/**
 * Splits the power budget between effects by weight. An effect whose share is
 * too small to buy one unit is dropped, and its share goes to the others.
 */
function balance(wanted: readonly WeightedEffect[], cost: number): Effect[] {
  const budget = budgetFor(cost);
  const totalWeight = wanted.reduce((sum, effect) => sum + effect.weight, 0);
  const effects = wanted.map(({ type, weight }) => {
    const { price, max } = PRICES[type];
    const share = (budget * weight) / totalWeight;
    return { type, amount: Math.min(max, Math.floor(share / price)) };
  });
  const unaffordable = effects.map((effect) => effect.amount).lastIndexOf(0);
  if (unaffordable === -1) return effects;
  return balance(
    wanted.filter((_, index) => index !== unaffordable),
    cost,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pick<T extends string>(
  value: unknown,
  allowed: readonly T[],
  field: string,
): T {
  const match = allowed.find((option) => option === value);
  if (match === undefined)
    throw new InvalidSkillError(`This ${field} isn't allowed here`);
  return match;
}

function wholeNumber(value: unknown, max: number, field: string): number {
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

function text(value: unknown, maxLength: number, field: string): string {
  if (typeof value !== "string") {
    throw new InvalidSkillError(`${field} must be text`);
  }
  const clean = value.replace(/\s+/g, " ").trim();
  if (clean.length === 0 || clean.length > maxLength) {
    throw new InvalidSkillError(`${field} is empty or too long`);
  }
  return clean;
}

/**
 * Turns an untrusted proposal into a balanced skill that follows the direction,
 * or throws InvalidSkillError.
 */
export function buildSkill(proposal: unknown, direction: Direction): Skill {
  if (!isRecord(proposal)) {
    throw new InvalidSkillError("The proposal is not an object");
  }
  const { effects } = proposal;
  if (
    !Array.isArray(effects) ||
    effects.length === 0 ||
    effects.length > MAX_EFFECTS
  ) {
    throw new InvalidSkillError(`A skill needs 1 to ${MAX_EFFECTS} effects`);
  }
  const wanted = effects.map((effect: unknown): WeightedEffect => {
    if (!isRecord(effect)) throw new InvalidSkillError("Invalid effect");
    return {
      type: pick(effect.type, direction.effects, "effect"),
      weight: wholeNumber(effect.weight, MAX_WEIGHT, "Effect weight"),
    };
  });
  if (new Set(wanted.map((effect) => effect.type)).size !== wanted.length) {
    throw new InvalidSkillError("Effects must not repeat");
  }
  const cost = wholeNumber(proposal.cost, MAX_COST, "Cost");
  return {
    name: text(proposal.name, MAX_NAME_LENGTH, "Name"),
    flavour: text(proposal.flavour, MAX_FLAVOUR_LENGTH, "Flavour"),
    spellClass: direction.spellClass,
    accent: direction.accent,
    shape: pick(proposal.shape, direction.shapes, "shape"),
    cost,
    effects: balance(wanted, cost),
  };
}

export function describeEffect({ type, amount }: Effect): string {
  const turns = amount === 1 ? "turn" : "turns";
  switch (type) {
    case "damage":
      return `Deal ${amount} damage`;
    case "burn":
      return `Burn for ${amount} damage over time`;
    case "freeze":
      return `Freeze the enemy for ${amount} ${turns}`;
    case "shield":
      return `Gain ${amount} shield`;
    case "heal":
      return `Heal ${amount} health`;
    case "weaken":
      return `Reduce enemy damage by ${amount}`;
    case "empower":
      return `Add ${amount} damage to your next attack`;
    case "summon":
      return `Summon an ally for ${amount} ${turns}`;
  }
}

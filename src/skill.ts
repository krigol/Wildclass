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
  /** Up to three, strongest first. Guard has none. */
  readonly types: readonly SpellClass[];
  readonly shape: Shape;
  readonly cost: number;
  /** Turns to wait before using it again. */
  readonly cooldown: number;
  /** The strength at level 1. effectsAt gives the strength at other levels. */
  readonly effects: readonly Effect[];
}

interface WeightedEffect {
  readonly type: EffectType;
  readonly weight: number;
}

/** What one energy buys in a base skill, in points of damage. */
export const BASE_POWER = 6;
/** Designed skills get more for the same energy, but base skills have no cooldown. */
const DESIGNED_BONUS = 1.3;
/** Extra strength for each level after the first. */
const GROWTH_PER_LEVEL = 0.15;

export const BURN_TURNS = 3;
export const WEAKEN_TURNS = 2;

/** Turns to wait after a designed skill, by energy cost. */
const COOLDOWNS: Readonly<Record<number, number>> = { 1: 1, 2: 1, 3: 2 };

/**
 * Power points for one unit of an effect, where one point is worth one damage,
 * and the most units one skill may have.
 */
const PRICES: Readonly<Record<EffectType, { price: number; max: number }>> = {
  damage: { price: 1, max: 30 },
  burn: { price: 2.5, max: 9 },
  freeze: { price: 8, max: 1 },
  shield: { price: 1, max: 30 },
  heal: { price: 1.2, max: 20 },
  weaken: { price: 1.5, max: 10 },
  empower: { price: 1, max: 20 },
  summon: { price: 5, max: 4 },
};

/** These count turns, so they stay the same at every level. */
const FIXED_EFFECTS: readonly EffectType[] = ["freeze", "summon"];

export class InvalidSkillError extends Error {
  override name = "InvalidSkillError";
}

export function budgetFor(cost: number): number {
  return Math.round(BASE_POWER * cost * DESIGNED_BONUS);
}

function cooldownFor(cost: number): number {
  const cooldown = COOLDOWNS[cost];
  if (cooldown === undefined) {
    throw new InvalidSkillError(`Unsupported cost: ${cost}`);
  }
  return cooldown;
}

/** Strength grows with the hero's level, so an early skill stays useful. */
export function scaled(amount: number, level: number): number {
  return Math.round(amount * (1 + GROWTH_PER_LEVEL * (level - 1)));
}

export function effectsAt(skill: Skill, level: number): readonly Effect[] {
  return skill.effects.map((effect) =>
    FIXED_EFFECTS.includes(effect.type)
      ? effect
      : { ...effect, amount: scaled(effect.amount, level) },
  );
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
  if (unaffordable !== -1) {
    return balance(
      wanted.filter((_, index) => index !== unaffordable),
      cost,
    );
  }
  return spendLeftover(effects, budget);
}

/**
 * Spends what rounding and the limits left over, so every skill is worth its
 * cost. If its own effects are full, such as a lone freeze, it also deals damage.
 */
function spendLeftover(effects: readonly Effect[], budget: number): Effect[] {
  let left = budget - powerOf(effects);
  const filled = effects.map(({ type, amount }) => {
    const { price, max } = PRICES[type];
    const extra = Math.min(max - amount, Math.floor(left / price));
    left -= extra * price;
    return { type, amount: amount + extra };
  });
  const damage = Math.floor(left);
  if (damage > 0 && filled.length < MAX_EFFECTS) {
    filled.push({ type: "damage", amount: damage });
  }
  return filled;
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
  const shape = pick(proposal.shape, direction.shapes, "shape");
  const balanced = balance(wanted, cost);
  const summons = balanced.some((effect) => effect.type === "summon");
  return {
    name: text(proposal.name, MAX_NAME_LENGTH, "Name"),
    flavour: text(proposal.flavour, MAX_FLAVOUR_LENGTH, "Flavour"),
    types: direction.types,
    // Code sets this shape, so "summon" always means that something is summoned.
    shape: summons ? "summon" : shape,
    cost,
    cooldown: cooldownFor(cost),
    effects: balanced,
  };
}

export function describeEffect({ type, amount }: Effect): string {
  const turns = amount === 1 ? "turn" : "turns";
  switch (type) {
    case "damage":
      return `Deal ${amount} damage`;
    case "burn":
      return `Burn for ${amount} damage a turn, for ${BURN_TURNS} turns`;
    case "freeze":
      return `Freeze the enemy, so it misses ${amount} ${turns}`;
    case "shield":
      return `Gain ${amount} shield until your next turn`;
    case "heal":
      return `Heal ${amount} health`;
    case "weaken":
      return `Reduce enemy damage by ${amount} for ${WEAKEN_TURNS} turns`;
    case "empower":
      return `Add ${amount} damage to your next attack`;
    case "summon":
      return `Summon an ally that attacks for ${amount} ${turns}`;
  }
}

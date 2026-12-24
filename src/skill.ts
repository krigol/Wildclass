import {
  balance,
  budgetFor,
  cooldownFor,
  type WeightedEffect,
} from "./balance";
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
  "detonate",
  "echo",
  "energy",
] as const;
/** When an effect happens, if not at once. */
export const TRIGGERS = ["thaw", "hit", "skill"] as const;
/** What can make damage stronger. */
export const BOOSTS = ["burning", "frozen", "chain"] as const;
/** What a skill can ask for in return for more power. */
export const DRAWBACKS = ["health", "once"] as const;
export const MAX_COST = 3;
export const MAX_EFFECTS = 3;
export const MAX_WEIGHT = 3;
export const MAX_NAME_LENGTH = 32;
export const MAX_FLAVOUR_LENGTH = 140;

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
  /** Turns to wait before using it again. */
  readonly cooldown: number;
  readonly drawback?: Drawback;
  /** The strength at level 1. effectsAt gives the strength at other levels. */
  readonly effects: readonly Effect[];
}

export class InvalidSkillError extends Error {
  override name = "InvalidSkillError";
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
  const balanced = balance(wanted, budgetFor(cost));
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

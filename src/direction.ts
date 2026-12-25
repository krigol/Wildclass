import type { Idea } from "./ideas";
import type { TypeMix } from "./levelUp";
import {
  type Drawback,
  type EffectType,
  MAX_COST,
  SHAPES,
  type Shape,
  type Skill,
  type SpellClass,
  type Trigger,
} from "./skill";

/** What the next skill may be. Code decides this, and AI designs within it. */
export interface Direction {
  readonly types: TypeMix;
  readonly shapes: readonly Shape[];
  readonly effects: readonly EffectType[];
  readonly triggers: readonly Trigger[];
  readonly drawbacks: readonly Drawback[];
  /** Energy to use the skill. */
  readonly cost: number;
  /** What the skill is about. */
  readonly idea?: Idea;
}

interface TypeRules {
  readonly shapes: readonly Shape[];
  readonly effects: readonly EffectType[];
  readonly triggers: readonly Trigger[];
  readonly drawbacks: readonly Drawback[];
}

const TYPE_RULES: Readonly<Record<SpellClass, TypeRules>> = {
  physical: {
    shapes: ["slash", "burst", "shield"],
    effects: ["damage", "shield", "weaken", "empower"],
    triggers: ["hit", "block"],
    drawbacks: ["once"],
  },
  fire: {
    shapes: ["bolt", "beam", "burst", "rain", "slash"],
    effects: ["damage", "burn", "empower"],
    triggers: ["hit", "skill"],
    drawbacks: ["health", "once"],
  },
  frost: {
    shapes: ["bolt", "beam", "burst", "rain", "slash", "shield"],
    effects: ["damage", "freeze", "shield", "weaken"],
    triggers: ["hit", "thaw"],
    drawbacks: ["once"],
  },
  storm: {
    shapes: ["bolt", "beam", "burst", "rain"],
    effects: ["damage", "empower", "weaken"],
    triggers: ["skill"],
    drawbacks: ["health", "once"],
  },
  nature: {
    shapes: ["bolt", "burst", "rain", "shield"],
    effects: ["damage", "heal", "shield", "summon"],
    triggers: ["bloom", "skill"],
    drawbacks: ["once"],
  },
  shadow: {
    shapes: ["bolt", "beam", "burst", "rain"],
    effects: ["damage", "weaken", "drain"],
    triggers: ["hit", "skill"],
    drawbacks: ["health", "once"],
  },
  holy: {
    shapes: ["bolt", "beam", "burst", "rain", "shield"],
    effects: ["damage", "heal", "shield", "empower"],
    triggers: ["hit", "skill"],
    drawbacks: ["once"],
  },
};

/**
 * A hero who can't heal gets only one skill that costs health, because the prices
 * add up faster than they seem to. Shadow is about that trade, so it is exempt.
 */
export function mayCostHealth(
  types: TypeMix,
  skills: readonly Skill[],
): boolean {
  return (
    types.includes("shadow") ||
    !skills.some(({ drawback }) => drawback === "health") ||
    skills.some(({ effects }) =>
      effects.some(({ type }) => type === "heal" || type === "drain"),
    )
  );
}

interface DirectionOptions {
  /** The hero's skills. */
  readonly known?: readonly Skill[];
  /** Without one, the skill is as cheap as its idea allows. */
  readonly cost?: number;
  readonly idea?: Idea | undefined;
  /** That skill's shape and special effects are left out. */
  readonly differentFrom?: Skill | undefined;
}

/** Allows what any of the types can do. The strongest type sets the shapes. */
export function directionFor(
  types: TypeMix,
  {
    known = [],
    idea,
    cost = idea?.minCost ?? 1,
    differentFrom,
  }: DirectionOptions = {},
): Direction {
  const { minCost = 1, maxCost = MAX_COST } = idea ?? {};
  if (!Number.isInteger(cost) || cost < minCost || cost > maxCost) {
    throw new RangeError(`The skill can't cost ${cost} energy`);
  }
  const rules = types.map((type) => TYPE_RULES[type]);
  const effects = new Set(rules.flatMap((rule) => rule.effects));
  for (const { type } of differentFrom?.effects ?? []) {
    // Damage and one special effect must stay, or there is nothing to design.
    if (type !== "damage" && effects.size > 2) effects.delete(type);
  }
  return {
    types,
    shapes: SHAPES.filter(
      (shape) =>
        TYPE_RULES[types[0]].shapes.includes(shape) &&
        shape !== differentFrom?.shape,
    ),
    effects: [...effects],
    triggers: [...new Set(rules.flatMap((rule) => rule.triggers))],
    drawbacks: [...new Set(rules.flatMap((rule) => rule.drawbacks))].filter(
      (drawback) => drawback !== "health" || mayCostHealth(types, known),
    ),
    cost,
    ...(idea ? { idea } : {}),
  };
}

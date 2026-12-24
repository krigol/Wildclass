import type { TypeMix } from "./levelUp";
import {
  type EffectType,
  SHAPES,
  type Shape,
  type Skill,
  type SpellClass,
} from "./skill";

/** What the next skill may be. Code decides this, and AI designs within it. */
export interface Direction {
  readonly types: TypeMix;
  readonly shapes: readonly Shape[];
  readonly effects: readonly EffectType[];
}

const TYPE_RULES: Readonly<
  Record<
    SpellClass,
    { shapes: readonly Shape[]; effects: readonly EffectType[] }
  >
> = {
  physical: {
    shapes: ["slash", "burst", "shield"],
    effects: ["damage", "shield", "weaken", "empower"],
  },
  fire: {
    shapes: ["bolt", "beam", "burst", "rain", "slash"],
    effects: ["damage", "burn", "empower"],
  },
  frost: {
    shapes: ["bolt", "beam", "burst", "rain", "slash", "shield"],
    effects: ["damage", "freeze", "shield", "weaken"],
  },
  storm: {
    shapes: ["bolt", "beam", "burst", "rain"],
    effects: ["damage", "empower", "weaken"],
  },
  nature: {
    shapes: ["bolt", "burst", "rain", "shield"],
    effects: ["damage", "heal", "shield", "summon"],
  },
  shadow: {
    shapes: ["bolt", "beam", "burst", "rain"],
    effects: ["damage", "weaken", "heal", "summon"],
  },
  holy: {
    shapes: ["bolt", "beam", "burst", "rain", "shield"],
    effects: ["damage", "heal", "shield", "empower"],
  },
};

/**
 * Allows what any of the types can do. The strongest type sets the shapes. With
 * `differentFrom`, that skill's shape and special effects are left out.
 */
export function directionFor(types: TypeMix, differentFrom?: Skill): Direction {
  const allowed = new Set(types.flatMap((type) => TYPE_RULES[type].effects));
  for (const { type } of differentFrom?.effects ?? []) {
    // Damage and one special effect must stay, or there is nothing to design.
    if (type !== "damage" && allowed.size > 2) allowed.delete(type);
  }
  return {
    types,
    shapes: SHAPES.filter(
      (shape) =>
        TYPE_RULES[types[0]].shapes.includes(shape) &&
        shape !== differentFrom?.shape,
    ),
    effects: [...allowed],
  };
}

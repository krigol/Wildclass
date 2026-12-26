/** A move the player can see coming. */
export interface EnemyMove {
  readonly name: string;
  /** For each hit. */
  readonly damage: number;
  /** How often the attack hits. Once, if left out. */
  readonly hits?: number;
  readonly shield: number;
}

export interface EnemyKind {
  readonly name: string;
  readonly health: number;
  /** Used in order, then from the start again. */
  readonly moves: readonly [EnemyMove, ...EnemyMove[]];
}

/** Every enemy as strong as it is in the first step of the path. */
export const ENEMIES = {
  /** Steady attacks. */
  wolf: {
    name: "Thornhide Wolf",
    health: 66,
    moves: [
      { name: "Bite", damage: 8, shield: 0 },
      { name: "Bite", damage: 8, shield: 0 },
      { name: "Lunge", damage: 16, shield: 0 },
    ],
  },
  /** Heavy armour, and a big hit that can be seen coming. */
  sentinel: {
    name: "Grave Sentinel",
    health: 54,
    moves: [
      { name: "Shield bash", damage: 7, shield: 6 },
      { name: "Raise shield", damage: 0, shield: 12 },
      { name: "Crushing blow", damage: 20, shield: 0 },
    ],
  },
  /** Many small hits. */
  witch: {
    name: "Mire Witch",
    health: 66,
    moves: [
      { name: "Hex", damage: 9, shield: 0 },
      { name: "Bog lash", damage: 4, hits: 3, shield: 0 },
      { name: "Mist veil", damage: 6, shield: 8 },
    ],
  },
  /** An elite. Its Demolish has to be stopped, blocked or outrun. */
  ogre: {
    name: "Ironbound Ogre",
    health: 76,
    moves: [
      { name: "Stomp", damage: 11, shield: 0 },
      { name: "Wind up", damage: 0, shield: 12 },
      { name: "Demolish", damage: 27, shield: 0 },
    ],
  },
  /**
   * The boss. Gear makes heroes very strong on the way, so it is far above the
   * other enemies: a Final verdict on low health has to be stopped or blocked.
   */
  reeve: {
    name: "The Hollow Reeve",
    health: 141,
    moves: [
      { name: "Reaping cut", damage: 23, shield: 0 },
      { name: "Bone ward", damage: 15, shield: 14 },
      { name: "Final verdict", damage: 48, shield: 0 },
    ],
  },
} as const satisfies Readonly<Record<string, EnemyKind>>;

export type EnemyId = keyof typeof ENEMIES;

/** How much stronger enemies get with each step after the first. */
const HEALTH_PER_STEP = 0.27;
const DAMAGE_PER_STEP = 0.08;

/** The enemy as it is in this step of the path. The first step is 1. */
export function enemyAt(id: EnemyId, step: number): EnemyKind {
  const kind: EnemyKind = ENEMIES[id];
  const tougher = 1 + HEALTH_PER_STEP * (step - 1);
  const stronger = 1 + DAMAGE_PER_STEP * (step - 1);
  const [first, ...others] = kind.moves;
  const grow = (move: EnemyMove): EnemyMove => ({
    ...move,
    damage: Math.round(move.damage * stronger),
    // A shield has to keep up with the hero's damage, like health.
    shield: Math.round(move.shield * tougher),
  });
  return {
    ...kind,
    health: Math.round(kind.health * tougher),
    moves: [grow(first), ...others.map(grow)],
  };
}

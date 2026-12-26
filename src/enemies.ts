import { CASTLE_ENEMIES } from "./enemies/castle";
import { FOREST_ENEMIES } from "./enemies/forest";
import { MINE_ENEMIES } from "./enemies/mines";

/** What an attack can leave behind in the hero. */
export type AilmentName = "poison" | "fire";

/** A move the player can see coming. */
export interface EnemyMove {
  readonly name: string;
  /** For each hit. */
  readonly damage: number;
  /** How often the attack hits. Once, if left out. */
  readonly hits?: number;
  readonly shield: number;
  /** Health it gives back to the enemy. */
  readonly heals?: number;
  /** Whether the enemy gains the health that the hero loses. */
  readonly drains?: boolean;
  /** Hurts the hero every turn for a while, if the attack gets through the shield. */
  readonly ailment?: { readonly name: AilmentName; readonly amount: number };
  /** Whether it makes the hero's attacks weaker for a while. */
  readonly saps?: boolean;
  /** Whether the hero's shield doesn't help against it. */
  readonly pierces?: boolean;
  /** Added to the enemy's attacks for the rest of the fight. */
  readonly grows?: number;
  /** Energy that the hero misses next turn, if the attack gets through the shield. */
  readonly tires?: number;
  /** Whether it blocks the last used skill for a turn, if it gets through the shield. */
  readonly seals?: boolean;
}

export interface EnemyKind {
  readonly name: string;
  readonly health: number;
  /** Used in order, then from the start again. */
  readonly moves: Moves;
  /** Whether its shield stays until something breaks it. */
  readonly hardShell?: boolean;
  /** The share of its health that it stands up with after its first fall. */
  readonly rises?: number;
  /** What it does instead once it is below half health. */
  readonly secondPhase?: {
    /** Says what happens when it begins. */
    readonly text: string;
    readonly moves: Moves;
  };
  /** Added to each attack for every turn of a long fight. */
  readonly rage?: number;
}

type Moves = readonly [EnemyMove, ...EnemyMove[]];

/** How much stronger the enemies of an act get with each step after the first. */
export interface Growth {
  readonly health: number;
  readonly damage: number;
  /** Added to each attack for every turn of a long fight. */
  readonly rage?: number;
}

/** Every enemy as strong as it is in the first step of its act. */
export const ENEMIES = {
  ...FOREST_ENEMIES,
  ...MINE_ENEMIES,
  ...CASTLE_ENEMIES,
} as const satisfies Readonly<Record<string, EnemyKind>>;

export type EnemyId = keyof typeof ENEMIES;

/** The enemy as it is in this step of its act. The first step is 1. */
export function enemyAt(id: EnemyId, step: number, growth: Growth): EnemyKind {
  const kind: EnemyKind = ENEMIES[id];
  const tougher = 1 + growth.health * (step - 1);
  const stronger = 1 + growth.damage * (step - 1);
  const grow = (move: EnemyMove): EnemyMove => ({
    ...move,
    damage: Math.round(move.damage * stronger),
    // Shield and healing have to keep up with the hero's damage, like health.
    shield: Math.round(move.shield * tougher),
    ...(move.heals ? { heals: Math.round(move.heals * tougher) } : {}),
    ...(move.grows ? { grows: Math.round(move.grows * stronger) } : {}),
    ...(move.ailment
      ? {
          ailment: {
            ...move.ailment,
            amount: Math.round(move.ailment.amount * stronger),
          },
        }
      : {}),
  });
  const growAll = ([first, ...others]: Moves): Moves => [
    grow(first),
    ...others.map(grow),
  ];
  const { secondPhase } = kind;
  return {
    ...kind,
    health: Math.round(kind.health * tougher),
    moves: growAll(kind.moves),
    ...(growth.rage ? { rage: growth.rage } : {}),
    ...(secondPhase
      ? { secondPhase: { ...secondPhase, moves: growAll(secondPhase.moves) } }
      : {}),
  };
}

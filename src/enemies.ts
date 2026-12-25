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

/** The fights of one run, in order. */
export const ENEMIES: readonly EnemyKind[] = [
  {
    name: "Thornhide Wolf",
    health: 60,
    moves: [
      { name: "Bite", damage: 8, shield: 0 },
      { name: "Bite", damage: 8, shield: 0 },
      { name: "Lunge", damage: 16, shield: 0 },
    ],
  },
  {
    name: "Grave Sentinel",
    health: 90,
    moves: [
      { name: "Shield bash", damage: 8, shield: 8 },
      { name: "Raise shield", damage: 0, shield: 16 },
      { name: "Crushing blow", damage: 24, shield: 0 },
    ],
  },
  {
    name: "Mire Witch",
    health: 115,
    moves: [
      { name: "Hex", damage: 12, shield: 0 },
      { name: "Bog lash", damage: 6, hits: 3, shield: 0 },
      { name: "Mist veil", damage: 6, shield: 14 },
    ],
  },
  {
    name: "Ironbound Ogre",
    health: 155,
    moves: [
      { name: "Stomp", damage: 14, shield: 0 },
      { name: "Wind up", damage: 0, shield: 18 },
      { name: "Demolish", damage: 34, shield: 0 },
    ],
  },
  {
    name: "The Hollow Reeve",
    health: 205,
    moves: [
      { name: "Reaping cut", damage: 18, shield: 0 },
      { name: "Bone ward", damage: 10, shield: 16 },
      { name: "Final verdict", damage: 38, shield: 0 },
    ],
  },
];

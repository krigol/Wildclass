/** A move the player can see coming. */
export interface EnemyMove {
  readonly name: string;
  readonly damage: number;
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
    name: "The Hollow Reeve",
    health: 140,
    moves: [
      { name: "Reaping cut", damage: 14, shield: 0 },
      { name: "Bone ward", damage: 8, shield: 12 },
      { name: "Final verdict", damage: 30, shield: 0 },
    ],
  },
];

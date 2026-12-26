import type { EnemyKind } from "../enemies";

/** Act 1. */
export const FOREST_ENEMIES = {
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
  /** Its poison has to be blocked, or the fight must end soon. */
  toad: {
    name: "Blight Toad",
    health: 70,
    moves: [
      { name: "Tongue lash", damage: 9, shield: 0 },
      {
        name: "Toxic belch",
        damage: 6,
        shield: 0,
        ailment: { name: "poison", amount: 4 },
      },
      { name: "Belly flop", damage: 13, shield: 0 },
    ],
  },
  /** Heals itself with every bite that isn't blocked. */
  bat: {
    name: "Gravewing Bat",
    health: 56,
    moves: [
      { name: "Swoop", damage: 5, hits: 2, shield: 0 },
      { name: "Screech", damage: 5, shield: 0, saps: true },
      { name: "Blood drink", damage: 16, shield: 0, drains: true },
    ],
  },
  /** Hits harder the longer the fight takes. */
  boar: {
    name: "Bramble Boar",
    health: 64,
    moves: [
      { name: "Gore", damage: 8, shield: 0 },
      { name: "Paw the ground", damage: 0, shield: 8, grows: 3 },
      { name: "Charge", damage: 13, shield: 0 },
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
  /** An elite. It grows its health back, so weak attacks alone never fell it. */
  tree: {
    name: "Hangman Tree",
    health: 72,
    moves: [
      { name: "Noose", damage: 10, shield: 0, saps: true },
      { name: "Drink deep", damage: 0, shield: 6, heals: 7 },
      { name: "Falling bough", damage: 23, shield: 0 },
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

import type { EnemyKind } from "../enemies";

/** Act 3. Even the ordinary ones are meant to beat a strong hero. */
export const CASTLE_ENEMIES = {
  /** Its thrust can't be blocked, so it has to be stopped or outrun. */
  guard: {
    name: "Hollow Guard",
    health: 1240,
    moves: [
      { name: "Halberd sweep", damage: 156, shield: 29 },
      { name: "Take aim", damage: 0, shield: 72 },
      { name: "Piercing thrust", damage: 224, shield: 0, pierces: true },
    ],
  },
  /** Stone that never crumbles by itself. */
  gargoyle: {
    name: "Frost Gargoyle",
    health: 1100,
    hardShell: true,
    moves: [
      { name: "Turn to stone", damage: 0, shield: 102 },
      { name: "Claws", damage: 82, hits: 2, shield: 29 },
      { name: "Dive", damage: 266, shield: 0, tires: 1 },
    ],
  },
  /** Takes the hero's strength before it strikes. */
  banshee: {
    name: "Wailing Lady",
    health: 1160,
    moves: [
      { name: "Wail", damage: 116, shield: 0, saps: true, tires: 1 },
      { name: "Cold embrace", damage: 164, shield: 0, drains: true },
      { name: "Last scream", damage: 68, hits: 4, shield: 0 },
    ],
  },
  /** Several poisons at once, and a cure for itself. */
  doctor: {
    name: "Court Doctor",
    health: 1180,
    moves: [
      {
        name: "Injection",
        damage: 122,
        shield: 0,
        ailment: { name: "poison", amount: 68 },
      },
      { name: "Bitter medicine", damage: 102, shield: 35, heals: 58 },
      {
        name: "Broken bottle",
        damage: 136,
        shield: 0,
        saps: true,
        ailment: { name: "poison", amount: 54 },
      },
    ],
  },
  /** Many knives, and a joke at the cost of the hero's best skill. */
  jester: {
    name: "Grim Jester",
    health: 1140,
    moves: [
      { name: "Three knives", damage: 58, hits: 3, shield: 0, seals: true },
      { name: "Bow to the crowd", damage: 0, shield: 58, grows: 32 },
      { name: "Punchline", damage: 244, shield: 0 },
    ],
  },
  /** An elite. Everybody knows what comes after the whetstone. */
  headsman: {
    name: "The Headsman",
    health: 1520,
    moves: [
      { name: "Chop", damage: 174, shield: 0 },
      { name: "Sharpen the axe", damage: 0, shield: 81, grows: 28 },
      { name: "Behead", damage: 330, shield: 0 },
    ],
  },
  /** An elite. Its bones put themselves together again, once. */
  colossus: {
    name: "Bone Colossus",
    health: 1080,
    rises: 0.5,
    moves: [
      { name: "Bone club", damage: 168, shield: 0 },
      { name: "Rib cage", damage: 90, shield: 68, seals: true },
      { name: "Avalanche of skulls", damage: 48, hits: 5, shield: 0 },
    ],
  },
  /** The last boss. Without his crown he has nothing left to lose. */
  king: {
    name: "The Hollow King",
    health: 3340,
    moves: [
      { name: "Royal decree", damage: 122, shield: 58, seals: true },
      { name: "Kneel!", damage: 101, shield: 0, saps: true, tires: 1 },
      { name: "Sword of winter", damage: 203, shield: 0 },
    ],
    secondPhase: {
      text: "The crown cracks, and the cold behind it looks straight at you!",
      moves: [
        {
          name: "Winter without end",
          damage: 53,
          hits: 4,
          shield: 0,
          tires: 1,
        },
        { name: "Drink the light", damage: 143, shield: 58, drains: true },
        { name: "Hollow blade", damage: 213, shield: 0, pierces: true },
        { name: "Gather the dead", damage: 0, shield: 130, grows: 28 },
      ],
    },
  },
} as const satisfies Readonly<Record<string, EnemyKind>>;

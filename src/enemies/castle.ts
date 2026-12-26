import type { EnemyKind } from "../enemies";

/** Act 3. Even the ordinary ones are meant to beat a strong hero. */
export const CASTLE_ENEMIES = {
  /** Its thrust can't be blocked, so it has to be stopped or outrun. */
  guard: {
    name: "Hollow Guard",
    health: 620,
    moves: [
      { name: "Halberd sweep", damage: 78, shield: 29 },
      { name: "Take aim", damage: 0, shield: 72 },
      { name: "Piercing thrust", damage: 112, shield: 0, pierces: true },
    ],
  },
  /** Stone that never crumbles by itself. */
  gargoyle: {
    name: "Frost Gargoyle",
    health: 550,
    hardShell: true,
    moves: [
      { name: "Turn to stone", damage: 0, shield: 102 },
      { name: "Claws", damage: 41, hits: 2, shield: 29 },
      { name: "Dive", damage: 133, shield: 0, tires: 1 },
    ],
  },
  /** Takes the hero's strength before it strikes. */
  banshee: {
    name: "Wailing Lady",
    health: 580,
    moves: [
      { name: "Wail", damage: 58, shield: 0, saps: true, tires: 1 },
      { name: "Cold embrace", damage: 82, shield: 0, drains: true },
      { name: "Last scream", damage: 34, hits: 4, shield: 0 },
    ],
  },
  /** Several poisons at once, and a cure for itself. */
  doctor: {
    name: "Court Doctor",
    health: 590,
    moves: [
      {
        name: "Injection",
        damage: 61,
        shield: 0,
        ailment: { name: "poison", amount: 34 },
      },
      { name: "Bitter medicine", damage: 51, shield: 35, heals: 58 },
      {
        name: "Broken bottle",
        damage: 68,
        shield: 0,
        saps: true,
        ailment: { name: "poison", amount: 27 },
      },
    ],
  },
  /** Many knives, and a joke at the cost of the hero's best skill. */
  jester: {
    name: "Grim Jester",
    health: 570,
    moves: [
      { name: "Three knives", damage: 29, hits: 3, shield: 0, seals: true },
      { name: "Bow to the crowd", damage: 0, shield: 58, grows: 16 },
      { name: "Punchline", damage: 122, shield: 0 },
    ],
  },
  /** An elite. Everybody knows what comes after the whetstone. */
  headsman: {
    name: "The Headsman",
    health: 760,
    moves: [
      { name: "Chop", damage: 87, shield: 0 },
      { name: "Sharpen the axe", damage: 0, shield: 81, grows: 14 },
      { name: "Behead", damage: 165, shield: 0 },
    ],
  },
  /** An elite. Its bones put themselves together again, once. */
  colossus: {
    name: "Bone Colossus",
    health: 540,
    rises: 0.5,
    moves: [
      { name: "Bone club", damage: 84, shield: 0 },
      { name: "Rib cage", damage: 45, shield: 68, seals: true },
      { name: "Avalanche of skulls", damage: 24, hits: 5, shield: 0 },
    ],
  },
  /** The last boss. Without his crown he has nothing left to lose. */
  king: {
    name: "The Hollow King",
    health: 1670,
    moves: [
      { name: "Royal decree", damage: 87, shield: 58, seals: true },
      { name: "Kneel!", damage: 72, shield: 0, saps: true, tires: 1 },
      { name: "Sword of winter", damage: 145, shield: 0 },
    ],
    secondPhase: {
      text: "The crown cracks, and the cold behind it looks straight at you!",
      moves: [
        {
          name: "Winter without end",
          damage: 38,
          hits: 4,
          shield: 0,
          tires: 1,
        },
        { name: "Drink the light", damage: 102, shield: 58, drains: true },
        { name: "Hollow blade", damage: 152, shield: 0, pierces: true },
        { name: "Gather the dead", damage: 0, shield: 130, grows: 20 },
      ],
    },
  },
} as const satisfies Readonly<Record<string, EnemyKind>>;

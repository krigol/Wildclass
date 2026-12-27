import type { EnemyKind } from "../enemies";

/** Act 2. They change what the hero can do, so a single plan no longer works. */
export const MINE_ENEMIES = {
  /** Big boom always follows Light the fuse, so it can be prepared for. */
  kobold: {
    name: "Candle Kobold",
    health: 200,
    moves: [
      { name: "Pickaxe", damage: 26, shield: 0 },
      { name: "Light the fuse", damage: 0, shield: 24 },
      { name: "Big boom", damage: 68, shield: 0 },
    ],
  },
  /** Its shield never fades, so waiting makes it worse. */
  crawler: {
    name: "Shard Crawler",
    health: 178,
    hardShell: true,
    moves: [
      { name: "Grow crystals", damage: 0, shield: 34 },
      { name: "Pincer", damage: 31, shield: 0 },
      { name: "Shard spray", damage: 12, hits: 3, shield: 10 },
    ],
  },
  /** Fire that has to be blocked. */
  hound: {
    name: "Cinder Hound",
    health: 210,
    moves: [
      {
        name: "Burning bite",
        damage: 23,
        shield: 0,
        ailment: { name: "fire", amount: 9 },
      },
      { name: "Pounce", damage: 18, hits: 2, shield: 0 },
      { name: "Howl", damage: 0, shield: 16, grows: 7 },
    ],
  },
  /** Takes away the skill that the hero relies on. */
  miner: {
    name: "Lost Miner",
    health: 200,
    moves: [
      { name: "Cold grip", damage: 26, shield: 0, seals: true },
      { name: "Lantern glare", damage: 21, shield: 14, saps: true },
      { name: "Cave-in", damage: 49, shield: 0 },
    ],
  },
  /** Slows the hero down while it heals. */
  shaman: {
    name: "Glowcap Shaman",
    health: 189,
    moves: [
      { name: "Sleepy spores", damage: 23, shield: 0, tires: 1 },
      {
        name: "Rot cloud",
        damage: 18,
        shield: 0,
        ailment: { name: "poison", amount: 8 },
      },
      { name: "Mend", damage: 0, shield: 14, heals: 18 },
    ],
  },
  /** An elite. It gets hotter with every round. */
  golem: {
    name: "Slag Golem",
    health: 273,
    hardShell: true,
    moves: [
      { name: "Iron fist", damage: 36, shield: 0 },
      { name: "Stoke the furnace", damage: 0, shield: 30, grows: 9 },
      {
        name: "Molten slam",
        damage: 52,
        shield: 0,
        ailment: { name: "fire", amount: 8 },
      },
    ],
  },
  /** An elite. Webs cost energy, and then come the fangs. */
  spider: {
    name: "Brood Queen",
    health: 262,
    moves: [
      { name: "Web", damage: 26, shield: 0, tires: 1 },
      {
        name: "Venom fangs",
        damage: 36,
        shield: 0,
        drains: true,
        ailment: { name: "poison", amount: 10 },
      },
      { name: "Swarm of young", damage: 12, hits: 5, shield: 20 },
    ],
  },
  /** The boss. Below half health its shell breaks, and fire pours out of it. */
  wyrm: {
    name: "The Cindermaw",
    health: 1248,
    moves: [
      { name: "Tail sweep", damage: 98, shield: 0, tires: 1 },
      { name: "Coil", damage: 62, shield: 45 },
      {
        name: "Fire breath",
        damage: 146,
        shield: 0,
        ailment: { name: "fire", amount: 24 },
      },
    ],
    secondPhase: {
      text: "The Cindermaw's shell cracks open, and the fire inside pours out!",
      moves: [
        {
          name: "Magma spit",
          damage: 46,
          hits: 3,
          shield: 0,
          ailment: { name: "fire", amount: 28 },
        },
        { name: "Deep breath", damage: 0, shield: 40, grows: 20 },
        { name: "Swallow whole", damage: 218, shield: 0, drains: true },
      ],
    },
  },
} as const satisfies Readonly<Record<string, EnemyKind>>;

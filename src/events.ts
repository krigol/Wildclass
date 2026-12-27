/** What a choice does. Shares are of the hero's full health. */
export interface Result {
  /** Health gained, or lost if it is below zero. */
  readonly health?: number;
  readonly experience?: number;
  /** The hero may train one skill. */
  readonly training?: boolean;
}

export interface EventChoice {
  readonly label: string;
  /** One of these happens, and each is equally likely. */
  readonly results: readonly [Result, ...Result[]];
}

export interface GameEvent {
  readonly title: string;
  readonly text: string;
  readonly choices: readonly [EventChoice, EventChoice, ...EventChoice[]];
}

/** Hand-made scenes. The code decides what each choice does. */
export const EVENTS = {
  shrine: {
    title: "The Thorn Shrine",
    text: "A stone face looks out from the brambles, and its mouth is a bowl. Something in there is still thirsty.",
    choices: [
      {
        label: "Feed the bowl",
        results: [{ health: -0.2, training: true }],
      },
      { label: "Pray in silence", results: [{ health: 0.15 }] },
    ],
  },
  camp: {
    title: "A Camp Left in a Hurry",
    text: "The fire still glows, and a pot of stew hangs over it. Large tracks lead into the dark, and they are fresh.",
    choices: [
      {
        label: "Follow the tracks",
        results: [{ health: -0.15, experience: 1 }],
      },
      { label: "Eat the stew", results: [{ health: 0.25 }] },
    ],
  },
  mushrooms: {
    title: "The Singing Ring",
    text: "A ring of mushrooms hums a tune you almost know. One of them leans towards you, as if it wants to be picked.",
    choices: [
      { label: "Take a bite", results: [{ health: 0.4 }, { health: -0.15 }] },
      { label: "Hum along", results: [{ health: 0.1 }] },
    ],
  },
  lantern: {
    title: "The Lantern Keeper",
    text: "An old keeper guards the last light on this road. The moths around the lantern are as big as cats, and hungry.",
    choices: [
      {
        label: "Fight off the moths",
        results: [
          { health: -0.1, experience: 1 },
          { health: -0.2, experience: 1 },
        ],
      },
      {
        label: "Learn while the keeper works",
        results: [{ health: -0.15, training: true }],
      },
      { label: "Rest in the light", results: [{ health: 0.15 }] },
    ],
  },
  cart: {
    title: "The Runaway Cart",
    text: "A mine cart waits at the top of a steep track. The brake is gone, but the rails lead exactly where you are going.",
    choices: [
      {
        label: "Jump in",
        results: [
          { health: 0.1, experience: 1 },
          { health: -0.25, experience: 1 },
        ],
      },
      { label: "Walk beside the rails", results: [{ health: 0.15 }] },
    ],
  },
  forge: {
    title: "The Forge That Remembers",
    text: "An anvil glows although no fire burns under it. It hums when you come close, and it seems to know what you are good at.",
    choices: [
      {
        label: "Lie down on the anvil",
        results: [{ health: -0.2, training: true }],
      },
      { label: "Warm yourself", results: [{ health: 0.2 }] },
    ],
  },
  pool: {
    title: "The Glowing Pool",
    text: "Blue light rises from still water. Something at the bottom looks like you, and it waves first.",
    choices: [
      { label: "Dive in", results: [{ health: 0.5 }, { health: -0.2 }] },
      { label: "Wave back", results: [{ health: 0.15 }] },
    ],
  },
  canary: {
    title: "The Last Canary",
    text: "A small yellow bird still sings in its cage, next to a row of empty helmets. It stops when the air is bad, and it just stopped.",
    choices: [
      {
        label: "Carry it out through the gas",
        results: [{ health: -0.15, experience: 1 }],
      },
      {
        label: "Practise until it sings again",
        results: [{ health: -0.15, training: true }],
      },
      { label: "Rest where it is quiet", results: [{ health: 0.15 }] },
    ],
  },
  mirror: {
    title: "The Honest Mirror",
    text: "Every other mirror in this hall is broken. This one shows you as you will be tomorrow, and it looks worried.",
    choices: [
      {
        label: "Step through",
        results: [
          { health: 0.2, experience: 1 },
          { health: -0.3, experience: 1 },
        ],
      },
      { label: "Fix your posture", results: [{ health: 0.15 }] },
    ],
  },
  table: {
    title: "A Table for One",
    text: "A long table is set for a feast, and the food is still warm. There is a single chair, and a card with your name on it.",
    choices: [
      { label: "Eat", results: [{ health: 0.6 }, { health: -0.2 }] },
      { label: "Take only the bread", results: [{ health: 0.2 }] },
    ],
  },
  library: {
    title: "The Frozen Library",
    text: "The books are frozen shut, except one. It describes how you fight, page after page, with corrections in red ink.",
    choices: [
      {
        label: "Read until your eyes hurt",
        results: [{ health: -0.15, training: true }],
      },
      { label: "Burn it for warmth", results: [{ health: 0.2 }] },
    ],
  },
  prisoner: {
    title: "The Last Prisoner",
    text: "Behind the bars sits an old man in half a crown. He offers to tell you how the king moves, but his cell is guarded.",
    choices: [
      {
        label: "Fight for his secret",
        results: [{ health: -0.2, experience: 1 }],
      },
      {
        label: "Let him teach you through the bars",
        results: [{ health: -0.15, training: true }],
      },
      { label: "Share his blanket", results: [{ health: 0.15 }] },
    ],
  },
} as const satisfies Readonly<Record<string, GameEvent>>;

export type EventId = keyof typeof EVENTS;

function describeResult(
  { health = 0, experience = 0, training }: Result,
  current: number,
  full: number,
): string {
  // An event stops at full health, and it never kills the hero.
  const limit = health > 0 ? full - current : current - 1;
  const amount = Math.min(limit, shareOf(full, Math.abs(health)));
  const parts = [
    ...(health < 0 ? [`lose ${amount} health`] : []),
    ...(health > 0 ? [`recover ${amount} health`] : []),
    ...(experience > 0 ? [`gain ${experience} experience`] : []),
    ...(training ? ["train a skill"] : []),
  ];
  return parts.join(" and ");
}

/** A share of full health, in whole points. */
export function shareOf(fullHealth: number, share: number): number {
  return Math.round(fullHealth * share);
}

/**
 * Says what a choice can do to a hero with this much health, so that no result
 * is a hidden trap.
 */
export function describeChoice(
  { results }: EventChoice,
  current: number,
  full: number,
): string {
  const lines = results.map((result) => describeResult(result, current, full));
  const text = lines.join(", or ");
  const odds = results.length > 1 ? ". Each is equally likely" : "";
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}${odds}.`;
}

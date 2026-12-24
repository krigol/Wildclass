import type { SpellClass } from "./skill";

export interface Concept {
  readonly title: string;
  readonly text: string;
}

/**
 * How each type plays once you learn its skills, so the first pick is a choice
 * between concepts. Only promise what the type can do in direction.ts and ideas.ts.
 */
export const CONCEPTS: Readonly<Record<SpellClass, Concept>> = {
  physical: {
    title: "Guard, then hit hard",
    text: "Block and weaken attacks while you build up one heavy blow.",
  },
  fire: {
    title: "Pile it on, set it off",
    text: "Stack burn on the enemy, then blow it all up at once.",
  },
  frost: {
    title: "Freeze and shatter",
    text: "Stop the enemy from acting, then punish it while it's frozen or as it thaws.",
  },
  storm: {
    title: "Chain your turn",
    text: "Gain energy, repeat skills and hit harder the more you use in one turn.",
  },
  nature: {
    title: "Outlast with allies",
    text: "Summon allies to fight for you while you heal and shield yourself.",
  },
  shadow: {
    title: "Wither and feed",
    text: "Weaken the enemy's attacks, heal yourself and summon help.",
  },
  holy: {
    title: "Protect and empower",
    text: "Heal and shield yourself, then add power to your next attack.",
  },
};

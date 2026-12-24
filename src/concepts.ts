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
    title: "Build momentum",
    text: "Hit harder for as long as you keep attacking, and turn blocked attacks into counterattacks.",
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
    title: "Plant and grow",
    text: "Plant seeds that bloom turns later, and raise allies that grow stronger while they live.",
  },
  shadow: {
    title: "Bargain in blood",
    text: "Pay health for big hits, drain it back, and curse the enemy so its own attacks hurt it.",
  },
  holy: {
    title: "Turn shield into strikes",
    text: "Heal past full health to gain shield, keep it between turns, then spend it as damage.",
  },
};

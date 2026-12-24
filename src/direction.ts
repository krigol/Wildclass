import type { EffectType, Shape, SpellClass } from "./skill";
import { ACTIONS, type Action, favouriteAction, type Style } from "./style";

/** What the next skill may be. Code decides this, and AI designs within it. */
export interface Direction {
  readonly spellClass: SpellClass;
  /** The same as spellClass unless the player mixes two kinds of action. */
  readonly accent: SpellClass;
  readonly shapes: readonly Shape[];
  readonly effects: readonly EffectType[];
}

type PlayableClass = "physical" | "frost";

const ACTION_CLASS: Readonly<Record<Action, PlayableClass>> = {
  strike: "physical",
  frost: "frost",
  guard: "physical",
};

const CLASS_RULES: Readonly<
  Record<
    PlayableClass,
    { shapes: readonly Shape[]; effects: readonly EffectType[] }
  >
> = {
  physical: {
    shapes: ["slash", "burst", "shield"],
    effects: ["damage", "shield", "weaken", "empower"],
  },
  frost: {
    shapes: ["bolt", "beam", "burst", "rain", "slash", "shield"],
    effects: ["damage", "freeze", "shield", "weaken"],
  },
};

/** Follows the most used action. A second class joins only if the player used it. */
export function directionFor(style: Style): Direction {
  const main = ACTION_CLASS[favouriteAction(style)];
  const accent =
    ACTIONS.filter((action) => style[action] > 0)
      .map((action) => ACTION_CLASS[action])
      .find((spellClass) => spellClass !== main) ?? main;
  return {
    spellClass: main,
    accent,
    shapes: CLASS_RULES[main].shapes,
    effects: [
      ...new Set([
        ...CLASS_RULES[main].effects,
        ...CLASS_RULES[accent].effects,
      ]),
    ],
  };
}

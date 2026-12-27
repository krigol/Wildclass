import type { SlimeLook } from "./art/slime/slime";
import { SPELL_CLASSES, type SpellClass } from "./skill";
import { scoreOf, type Usage } from "./usage";

/**
 * The levels at which the slime evolves. Each comes with the second fight of an act,
 * which every route has: it gets its colours, then legs, then its final form.
 */
const COLOUR_LEVEL = 3;
const RANK_2_LEVEL = 8;
const RANK_3_LEVEL = 12;
const SHOWN_TYPES = 3;

/**
 * How the hero looks: its rank comes from the level, and its types are the ones
 * the player used most. A new hero is a plain slime, whatever it uses.
 */
export function slimeLook(level: number, usage: Usage): SlimeLook {
  const score = (type: SpellClass) => scoreOf(usage, type);
  const used = SPELL_CLASSES.filter((type) => usage[type].used > 0);
  return {
    rank: level >= RANK_3_LEVEL ? 3 : level >= RANK_2_LEVEL ? 2 : 1,
    types:
      level < COLOUR_LEVEL
        ? []
        : used.sort((a, b) => score(b) - score(a)).slice(0, SHOWN_TYPES),
  };
}

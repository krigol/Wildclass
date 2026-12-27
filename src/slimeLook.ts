import type { SlimeLook } from "./art/slime/slime";
import { SPELL_CLASSES, type SpellClass } from "./skill";
import { scoreOf, type Usage } from "./usage";

/**
 * The levels at which the slime grows into rank 2 and rank 3, spread over the run:
 * the last level-up before the first boss, and the first one of the last act.
 */
const RANK_2_LEVEL = 6;
const RANK_3_LEVEL = 12;
const SHOWN_TYPES = 3;

/**
 * How the hero looks: its rank comes from the level, and its types are the ones
 * the player used most. A new hero has used none, so it is a plain slime.
 */
export function slimeLook(level: number, usage: Usage): SlimeLook {
  const score = (type: SpellClass) => scoreOf(usage, type);
  return {
    rank: level >= RANK_3_LEVEL ? 3 : level >= RANK_2_LEVEL ? 2 : 1,
    types: SPELL_CLASSES.filter((type) => usage[type].used > 0)
      .sort((a, b) => score(b) - score(a))
      .slice(0, SHOWN_TYPES),
  };
}

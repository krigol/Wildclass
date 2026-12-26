import type { SlimeLook } from "./art/slime/slime";
import type { Hero } from "./fight";
import type { SpellClass } from "./skill";
import { scoreOf, type Usage } from "./usage";

/** The levels at which the slime grows into rank 2 and rank 3. */
const RANK_2_LEVEL = 3;
const RANK_3_LEVEL = 5;

/**
 * How the hero looks: its rank comes from the level, and its types are the ones
 * it knows, with the most used one first.
 */
export function slimeLook(
  { level, skills }: Pick<Hero, "level" | "skills">,
  usage: Usage,
): SlimeLook {
  const known = [...new Set(skills.flatMap(({ types }) => types))];
  const score = (type: SpellClass) => scoreOf(usage, type);
  // Before the first fight nothing is used, and the order of the skills stays.
  const [first, second, third] = known.sort((a, b) => score(b) - score(a));
  if (!first) throw new RangeError("A hero needs at least one skill");
  return {
    rank: level >= RANK_3_LEVEL ? 3 : level >= RANK_2_LEVEL ? 2 : 1,
    types: [first, second, third],
  };
}

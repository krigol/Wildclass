import type { Idea } from "./ideas";
import type { Random } from "./levelUp";
import { isBasic, MAX_COST, type Skill } from "./skill";

interface CostRequest {
  readonly idea?: Idea | undefined;
  /** What the hero knows, and any skill offered next to this one. */
  readonly skills: readonly Skill[];
}

/**
 * Picks the energy cost the hero has fewest of, within what the idea allows.
 * Base skills don't count. Every hero starts with cheap ones, so counting them
 * would keep cheap designed skills away.
 */
export function pickCost(
  { idea, skills }: CostRequest,
  random: Random,
): number {
  const designed = skills.filter((skill) => !isBasic(skill));
  const owned = (cost: number) =>
    designed.filter((skill) => skill.cost === cost).length;
  const costs: number[] = [];
  for (
    let cost = idea?.minCost ?? 1;
    cost <= (idea?.maxCost ?? MAX_COST);
    cost++
  ) {
    costs.push(cost);
  }
  const fewest = Math.min(...costs.map(owned));
  const rarest = costs.filter((cost) => owned(cost) === fewest);
  const cost = rarest[Math.floor(random() * rarest.length)];
  if (cost === undefined) {
    throw new RangeError("The idea allows no cost");
  }
  return cost;
}

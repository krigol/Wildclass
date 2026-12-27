import { askUntilGood, type Proposal, type Rescue } from "./askModel";
import type { Direction } from "./direction";
import { buildSkill, InvalidSkillError, type Skill } from "./skill";
import type { SkillTiming } from "./timing";

export type Goal = "strengthen" | "twist" | "new";

export interface SkillRequest {
  readonly goal: Goal;
  readonly direction: Direction;
  /** Names already taken, so the model tries something else. */
  readonly avoidNames: readonly string[];
}

/** The only way the game reaches an AI model. */
export interface SkillModel {
  propose(request: SkillRequest): Promise<Proposal>;
}

export interface MadeSkill {
  readonly skill: Skill;
  /** How long it took. Runs saved by an older version may not have it. */
  readonly timing?: SkillTiming;
}

function buildNew(proposal: unknown, request: SkillRequest): Skill {
  const skill = buildSkill(proposal, request.direction);
  const name = skill.name.toLowerCase();
  if (request.avoidNames.some((taken) => taken.toLowerCase() === name)) {
    throw new InvalidSkillError("The name is already taken");
  }
  return { ...skill, byAi: true };
}

/** Asks the model until it designs a playable skill. */
export async function makeSkill(
  request: SkillRequest,
  model: SkillModel,
  rescue: Rescue<Goal>,
): Promise<MadeSkill> {
  const { made, timing } = await askUntilGood(
    request.goal,
    () => model.propose(request),
    (answer) => buildNew(answer, request),
    rescue,
  );
  return { skill: made, timing };
}

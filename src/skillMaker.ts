import type { Direction } from "./direction";
import { handmadeSkill } from "./handmade";
import { buildSkill, InvalidSkillError, type Skill } from "./skill";

export type Goal = "strengthen" | "twist";

export interface SkillRequest {
  readonly goal: Goal;
  readonly direction: Direction;
  /** Names already taken, so the model tries something else. */
  readonly avoidNames: readonly string[];
}

/** The only way the game reaches an AI model. The answer is untrusted. */
export interface SkillModel {
  propose(request: SkillRequest): Promise<unknown>;
}

export interface MadeSkill {
  readonly skill: Skill;
  readonly source: "ai" | "handmade";
  /** Why the hand-made skill was used, when a model was asked. */
  readonly problem?: string;
}

function buildNew(proposal: unknown, request: SkillRequest): Skill {
  const skill = buildSkill(proposal, request.direction);
  const name = skill.name.toLowerCase();
  if (request.avoidNames.some((taken) => taken.toLowerCase() === name)) {
    throw new InvalidSkillError("The name is already taken");
  }
  return skill;
}

/** Always returns a playable skill, even with no model or a bad answer. */
export async function makeSkill(
  request: SkillRequest,
  model: SkillModel | null,
): Promise<MadeSkill> {
  const handmade = {
    skill: handmadeSkill(request.direction, request.avoidNames),
    source: "handmade",
  } as const;
  if (!model) return handmade;
  try {
    const proposal = await model.propose(request);
    return { skill: buildNew(proposal, request), source: "ai" };
  } catch (error) {
    const problem =
      error instanceof InvalidSkillError
        ? `The AI's skill broke a rule: ${error.message}.`
        : `The AI didn't answer properly: ${error instanceof Error ? error.message : String(error)}`;
    return { ...handmade, problem };
  }
}

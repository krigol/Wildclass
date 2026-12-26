import type { Direction } from "./direction";
import { handmadeSkill } from "./handmade";
import { buildSkill, InvalidSkillError, type Skill } from "./skill";
import type { ModelWork, SkillTiming } from "./timing";

export type Goal = "strengthen" | "twist" | "new";

export interface SkillRequest {
  readonly goal: Goal;
  readonly direction: Direction;
  /** Names already taken, so the model tries something else. */
  readonly avoidNames: readonly string[];
}

export interface Proposal {
  /** Untrusted, until buildSkill has checked it. */
  readonly answer: unknown;
  readonly work?: ModelWork;
}

/** The only way the game reaches an AI model. */
export interface SkillModel {
  propose(request: SkillRequest): Promise<Proposal>;
}

export interface MadeSkill {
  readonly skill: Skill;
  readonly source: "ai" | "handmade";
  /** Why the hand-made skill was used, when a model was asked. */
  readonly problem?: string;
  /** Set when a model was asked, even if its answer was no good. */
  readonly timing?: SkillTiming;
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
  const start = performance.now();
  let work: ModelWork | undefined;
  const timing = (): SkillTiming => ({
    ms: performance.now() - start,
    ...(work ? { work } : {}),
  });
  try {
    const proposal = await model.propose(request);
    work = proposal.work;
    const skill = buildNew(proposal.answer, request);
    return {
      skill: { ...skill, byAi: true },
      source: "ai",
      timing: timing(),
    };
  } catch (error) {
    const problem =
      error instanceof InvalidSkillError
        ? `The AI's skill broke a rule: ${error.message}.`
        : `The AI didn't answer properly: ${error instanceof Error ? error.message : String(error)}`;
    return { ...handmade, problem, timing: timing() };
  }
}

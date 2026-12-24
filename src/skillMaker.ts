import { directionFor } from "./direction";
import { buildSkill, InvalidSkillError, type Skill } from "./skill";
import { type Action, favouriteAction, NEW_STYLE, type Style } from "./style";

export interface SkillRequest {
  readonly style: Style;
  /** Names already offered, so the model tries something else. */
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

function handmade(action: Action, proposal: unknown): Skill {
  return buildSkill(proposal, directionFor({ ...NEW_STYLE, [action]: 1 }));
}

const HANDMADE: Readonly<Record<Action, Skill>> = {
  strike: handmade("strike", {
    name: "Iron Reprisal",
    flavour: "You turn the weight of the last blow into the next one.",
    shape: "slash",
    cost: 2,
    effects: [
      { type: "damage", weight: 2 },
      { type: "empower", weight: 1 },
    ],
  }),
  frost: handmade("frost", {
    name: "Winter's Grip",
    flavour: "Pale shards close around the enemy like a fist.",
    shape: "burst",
    cost: 2,
    effects: [
      { type: "freeze", weight: 1 },
      { type: "damage", weight: 1 },
    ],
  }),
  guard: handmade("guard", {
    name: "Shieldwall Stance",
    flavour: "You plant your feet and dare the enemy to come closer.",
    shape: "shield",
    cost: 2,
    effects: [
      { type: "shield", weight: 2 },
      { type: "weaken", weight: 1 },
    ],
  }),
};

/** Always returns a playable skill, even with no model or a bad answer. */
export async function makeSkill(
  request: SkillRequest,
  model: SkillModel | null,
): Promise<MadeSkill> {
  const skill = HANDMADE[favouriteAction(request.style)];
  if (!model) return { skill, source: "handmade" };
  try {
    const proposal = await model.propose(request);
    return {
      skill: buildSkill(proposal, directionFor(request.style)),
      source: "ai",
    };
  } catch (error) {
    const problem =
      error instanceof InvalidSkillError
        ? `The AI's skill broke a rule: ${error.message}.`
        : `The AI didn't answer properly: ${error instanceof Error ? error.message : String(error)}`;
    return { skill, source: "handmade", problem };
  }
}

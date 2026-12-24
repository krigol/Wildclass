import { buildSkill, InvalidSkillError, type Skill } from "./skill";
import { type Action, favouriteAction, type Style } from "./style";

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

const HANDMADE: Readonly<Record<Action, Skill>> = {
  strike: buildSkill({
    name: "Ember Cleave",
    flavour: "Your blade leaves a bright wound that keeps burning.",
    spellClass: "fire",
    accent: "holy",
    shape: "slash",
    cost: 2,
    effects: [
      { type: "damage", weight: 2 },
      { type: "burn", weight: 1 },
    ],
  }),
  frost: buildSkill({
    name: "Winter's Grip",
    flavour: "Pale shards close around the enemy like a fist.",
    spellClass: "frost",
    accent: "storm",
    shape: "burst",
    cost: 2,
    effects: [
      { type: "freeze", weight: 1 },
      { type: "damage", weight: 1 },
    ],
  }),
  guard: buildSkill({
    name: "Dawnward",
    flavour: "Warm light settles over you before the blow lands.",
    spellClass: "holy",
    accent: "nature",
    shape: "shield",
    cost: 2,
    effects: [
      { type: "shield", weight: 2 },
      { type: "heal", weight: 1 },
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
    return { skill: buildSkill(await model.propose(request)), source: "ai" };
  } catch (error) {
    const problem =
      error instanceof InvalidSkillError
        ? `The AI's skill broke a rule: ${error.message}.`
        : `The AI didn't answer properly: ${error instanceof Error ? error.message : String(error)}`;
    return { skill, source: "handmade", problem };
  }
}

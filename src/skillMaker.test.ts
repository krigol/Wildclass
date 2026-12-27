import { describe, expect, it } from "vitest";
import { directionFor } from "./direction";
import { fakeModel, NO_RESCUE } from "./fakeModel";
import type { TypeMix } from "./levelUp";
import { SPELL_CLASSES } from "./skill";
import { makeSkill, type SkillModel, type SkillRequest } from "./skillMaker";

const request: SkillRequest = {
  goal: "strengthen",
  direction: directionFor(["physical"]),
  avoidNames: ["Strike"],
};
const proposal = {
  name: "Braced Bulwark",
  flavour: "Your shield meets the blow halfway.",
  shape: "shield",
  effects: [{ type: "shield", weight: 1 }],
};
const fake = fakeModel(() => 0);
/** Gives each of these answers in turn. */
const answering = (...answers: unknown[]): SkillModel => ({
  propose: async () => ({ answer: answers.shift() }),
});

describe("makeSkill", () => {
  it("uses a valid AI skill", async () => {
    const made = await makeSkill(request, answering(proposal), NO_RESCUE);
    expect(made.skill).toMatchObject({ name: "Braced Bulwark", byAi: true });
    expect(made.timing?.ms).toBeGreaterThanOrEqual(0);
  });

  it.each([
    ["breaks a rule", { name: "Broken" }],
    ["reuses a taken name", { ...proposal, name: "strike" }],
  ])("asks again when the AI's skill %s", async (_, answer) => {
    const failed: string[] = [];
    const made = await makeSkill(request, answering(answer, proposal), {
      ...NO_RESCUE,
      onFailure: ({ goal }) => failed.push(goal),
    });
    expect(failed).toEqual(["strengthen"]);
    expect(made.skill.name).toBe("Braced Bulwark");
  });

  it("works at every cost without an idea", async () => {
    for (const type of SPELL_CLASSES) {
      for (const cost of [1, 2, 3]) {
        const direction = directionFor([type], { cost });
        const { skill } = await makeSkill(
          { ...request, direction },
          fake,
          NO_RESCUE,
        );
        expect(skill.cost).toBe(cost);
        expect(skill.effects.length).toBeGreaterThan(0);
      }
    }
  });

  it("works with a different skill for every mix of types", async () => {
    const mixes = SPELL_CLASSES.flatMap((one) =>
      SPELL_CLASSES.flatMap((two) =>
        SPELL_CLASSES.map((three) => [...new Set([one, two, three])]),
      ),
    ) as unknown as TypeMix[];
    for (const types of mixes) {
      const direction = directionFor(types, { cost: 2 });
      const { skill } = await makeSkill(
        { ...request, direction },
        fake,
        NO_RESCUE,
      );
      const { skill: next } = await makeSkill(
        {
          goal: "twist",
          direction: directionFor(types, { cost: 2, differentFrom: skill }),
          avoidNames: [skill.name],
        },
        fake,
        NO_RESCUE,
      );
      expect(skill.effects.length).toBeGreaterThan(1);
      expect(next.name).not.toBe(skill.name);
      expect(next.shape).not.toBe(skill.shape);
    }
  });
});

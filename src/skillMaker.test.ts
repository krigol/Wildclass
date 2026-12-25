import { describe, expect, it } from "vitest";
import { directionFor } from "./direction";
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
const answering = (answer: unknown): SkillModel => ({
  propose: async () => ({ answer }),
});

describe("makeSkill", () => {
  it("uses a valid AI skill", async () => {
    const made = await makeSkill(request, answering(proposal));
    expect(made.source).toBe("ai");
    expect(made.skill.name).toBe("Braced Bulwark");
    expect(made.timing?.ms).toBeGreaterThanOrEqual(0);
  });

  it("uses a hand-made skill without a model", async () => {
    const made = await makeSkill(request, null);
    expect(made).toMatchObject({
      source: "handmade",
      skill: { types: ["physical"] },
    });
    expect(made.problem).toBeUndefined();
    expect(made.timing).toBeUndefined();
  });

  it.each([
    ["breaks a rule", { name: "Broken" }],
    ["reuses a taken name", { ...proposal, name: "strike" }],
  ])("falls back when the AI's skill %s", async (_, answer) => {
    const made = await makeSkill(request, answering(answer));
    expect(made.source).toBe("handmade");
    expect(made.problem).toContain("broke a rule");
  });

  it("falls back when the AI fails", async () => {
    const made = await makeSkill(request, {
      propose: () => Promise.reject(new Error("no answer")),
    });
    expect(made.source).toBe("handmade");
    expect(made.problem).toContain("no answer");
    expect(made.timing).toBeDefined();
  });

  it("has a working hand-made skill at every cost without an idea", async () => {
    for (const type of SPELL_CLASSES) {
      for (const cost of [1, 2, 3]) {
        const direction = directionFor([type], { cost });
        const { skill } = await makeSkill({ ...request, direction }, null);
        expect(skill.cost).toBe(cost);
        expect(skill.effects.length).toBeGreaterThan(0);
      }
    }
  });

  it("has different hand-made skills for every mix of types", async () => {
    const mixes = SPELL_CLASSES.flatMap((one) =>
      SPELL_CLASSES.flatMap((two) =>
        SPELL_CLASSES.map((three) => [...new Set([one, two, three])]),
      ),
    ) as unknown as TypeMix[];
    for (const types of mixes) {
      const direction = directionFor(types, { cost: 2 });
      const { skill } = await makeSkill({ ...request, direction }, null);
      const { skill: next } = await makeSkill(
        {
          goal: "twist",
          direction: directionFor(types, { cost: 2, differentFrom: skill }),
          avoidNames: [skill.name],
        },
        null,
      );
      expect(skill.effects.length).toBeGreaterThan(1);
      expect(next.name).not.toBe(skill.name);
      expect(next.shape).not.toBe(skill.shape);
    }
  });
});

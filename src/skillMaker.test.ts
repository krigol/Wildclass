import { describe, expect, it } from "vitest";
import { makeSkill, type SkillModel } from "./skillMaker";
import { NEW_STYLE, recordAction } from "./style";

const request = { style: recordAction(NEW_STYLE, "guard"), avoidNames: [] };
const answering = (answer: unknown): SkillModel => ({
  propose: async () => answer,
});

describe("makeSkill", () => {
  it("uses a valid AI skill", async () => {
    const made = await makeSkill(
      request,
      answering({
        name: "Braced Bulwark",
        flavour: "Your shield meets the blow halfway.",
        shape: "shield",
        cost: 1,
        effects: [{ type: "shield", weight: 1 }],
      }),
    );
    expect(made.source).toBe("ai");
    expect(made.skill.name).toBe("Braced Bulwark");
  });

  it("uses a hand-made skill that fits the style without a model", async () => {
    const made = await makeSkill(request, null);
    expect(made).toMatchObject({
      source: "handmade",
      skill: { shape: "shield" },
    });
    expect(made.problem).toBeUndefined();
  });

  it("falls back when the AI's skill breaks a rule", async () => {
    const made = await makeSkill(request, answering({ name: "Broken" }));
    expect(made.source).toBe("handmade");
    expect(made.problem).toContain("broke a rule");
  });

  it("falls back when the AI fails", async () => {
    const made = await makeSkill(request, {
      propose: () => Promise.reject(new Error("no answer")),
    });
    expect(made.source).toBe("handmade");
    expect(made.problem).toContain("no answer");
  });
});

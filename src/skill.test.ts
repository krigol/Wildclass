import { describe, expect, it } from "vitest";
import {
  budgetFor,
  buildSkill,
  EFFECTS,
  InvalidSkillError,
  powerOf,
} from "./skill";

const proposal = {
  name: "Glacier Step",
  flavour: "Ice blooms where you stand.",
  spellClass: "frost",
  accent: "storm",
  shape: "burst",
  cost: 2,
  effects: [
    { type: "freeze", weight: 1 },
    { type: "damage", weight: 1 },
  ],
};

describe("buildSkill", () => {
  it("sets the numbers from the power budget", () => {
    expect(buildSkill(proposal).effects).toEqual([
      { type: "freeze", amount: 1 },
      { type: "damage", amount: 6 },
    ]);
  });

  it("ignores numbers the model tries to set itself", () => {
    const effects = [{ type: "damage", weight: 1, amount: 9999 }];
    expect(buildSkill({ ...proposal, cost: 1, effects }).effects).toEqual([
      { type: "damage", amount: 6 },
    ]);
  });

  it("keeps every combination of effects within budget and usable", () => {
    for (const cost of [1, 2, 3]) {
      for (const first of EFFECTS) {
        for (const second of EFFECTS) {
          for (const weight of [1, 2, 3]) {
            if (first === second) continue;
            const { effects } = buildSkill({
              ...proposal,
              cost,
              effects: [
                { type: first, weight },
                { type: second, weight: 1 },
              ],
            });
            expect(powerOf(effects)).toBeLessThanOrEqual(budgetFor(cost));
            expect(effects.length).toBeGreaterThan(0);
            expect(effects.every((effect) => effect.amount >= 1)).toBe(true);
          }
        }
      }
    }
  });

  it("drops an effect the skill can't afford", () => {
    const effects = [
      { type: "damage", weight: 3 },
      { type: "freeze", weight: 1 },
    ];
    expect(buildSkill({ ...proposal, cost: 1, effects }).effects).toEqual([
      { type: "damage", amount: 6 },
    ]);
  });

  it.each([
    ["no object", null],
    ["an unknown class", { ...proposal, spellClass: "void" }],
    [
      "an unknown effect",
      { ...proposal, effects: [{ type: "win", weight: 1 }] },
    ],
    ["no effects", { ...proposal, effects: [] }],
    [
      "a repeated effect",
      { ...proposal, effects: [proposal.effects[0], proposal.effects[0]] },
    ],
    ["a cost out of range", { ...proposal, cost: 99 }],
    ["an empty name", { ...proposal, name: "  " }],
    ["a very long name", { ...proposal, name: "x".repeat(500) }],
  ])("rejects %s", (_, bad) => {
    expect(() => buildSkill(bad)).toThrow(InvalidSkillError);
  });
});

import { describe, expect, it } from "vitest";
import { budgetFor, effectsAt, powerOf } from "./balance";
import { type Direction, directionFor } from "./direction";
import { buildSkill, EFFECTS, InvalidSkillError, SHAPES } from "./skill";

const anything: Direction = {
  types: ["frost", "storm"],
  shapes: SHAPES,
  effects: EFFECTS,
};
const proposal = {
  name: "Glacier Step",
  flavour: "Ice blooms where you stand.",
  shape: "burst",
  cost: 2,
  effects: [
    { type: "freeze", weight: 1 },
    { type: "damage", weight: 1 },
  ],
};

describe("buildSkill", () => {
  it("sets the numbers from the power budget", () => {
    expect(buildSkill(proposal, anything).effects).toEqual([
      { type: "freeze", amount: 1 },
      { type: "damage", amount: 8 },
    ]);
  });

  it("ignores numbers the model tries to set itself", () => {
    const effects = [{ type: "damage", weight: 1, amount: 9999 }];
    expect(
      buildSkill({ ...proposal, cost: 1, effects }, anything).effects,
    ).toEqual([{ type: "damage", amount: 8 }]);
  });

  it("keeps every combination of effects within budget and usable", () => {
    for (const cost of [1, 2, 3]) {
      for (const first of EFFECTS) {
        for (const second of EFFECTS) {
          for (const weight of [1, 2, 3]) {
            if (first === second) continue;
            const { effects } = buildSkill(
              {
                ...proposal,
                cost,
                effects: [
                  { type: first, weight },
                  { type: second, weight: 1 },
                ],
              },
              anything,
            );
            expect(powerOf(effects)).toBeLessThanOrEqual(budgetFor(cost));
            expect(powerOf(effects)).toBeGreaterThan(budgetFor(cost) - 3);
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
    expect(
      buildSkill({ ...proposal, cost: 1, effects }, anything).effects,
    ).toEqual([{ type: "damage", amount: 8 }]);
  });

  it("adds damage to a lone freeze, so an expensive one is worth its cost", () => {
    const effects = [{ type: "freeze", weight: 1 }];
    expect(
      buildSkill({ ...proposal, cost: 3, effects }, anything).effects,
    ).toEqual([
      { type: "freeze", amount: 1 },
      { type: "damage", amount: 15 },
    ]);
  });

  it("takes the types from the direction, not from the model", () => {
    const skill = buildSkill({ ...proposal, types: ["fire"] }, anything);
    expect(skill.types).toEqual(["frost", "storm"]);
  });

  it.each([
    [1, 1],
    [2, 1],
    [3, 2],
  ])("gives a %i-energy skill a cooldown of %i", (cost, cooldown) => {
    expect(buildSkill({ ...proposal, cost }, anything).cooldown).toBe(cooldown);
  });

  it("sets the summon shape itself when something is summoned", () => {
    const effects = [{ type: "summon", weight: 1 }];
    expect(buildSkill({ ...proposal, effects }, anything).shape).toBe("summon");
  });

  it("keeps the chosen shape when the summon is too expensive", () => {
    const effects = [
      { type: "damage", weight: 3 },
      { type: "summon", weight: 1 },
    ];
    const skill = buildSkill({ ...proposal, cost: 1, effects }, anything);
    expect(skill.effects.map((effect) => effect.type)).toEqual(["damage"]);
    expect(skill.shape).toBe("burst");
  });

  it("rejects an effect that doesn't fit how the player fights", () => {
    const strikes = directionFor(["physical"]);
    expect(() => buildSkill({ ...proposal, shape: "slash" }, strikes)).toThrow(
      InvalidSkillError,
    );
  });

  it.each([
    ["no object", null],
    ["an unknown shape", { ...proposal, shape: "void" }],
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
    expect(() => buildSkill(bad, anything)).toThrow(InvalidSkillError);
  });
});

it("makes damage grow with level, but not the length of a freeze", () => {
  const skill = buildSkill(proposal, anything);
  expect(effectsAt(skill, 1)).toEqual(skill.effects);
  expect(effectsAt(skill, 3)).toEqual([
    { type: "freeze", amount: 1 },
    { type: "damage", amount: 10 },
  ]);
});

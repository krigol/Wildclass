import { expect, it } from "vitest";
import { directionFor } from "./direction";
import { IDEAS } from "./ideas";
import { type Skill, SPELL_CLASSES } from "./skill";

it("keeps a physical fighter free of magic effects", () => {
  const { effects } = directionFor(["physical"]);
  expect(effects).not.toContain("freeze");
  expect(effects).not.toContain("burn");
});

it("allows the effects of every type in the mix", () => {
  const { types, effects } = directionFor(["physical", "frost", "fire"]);
  expect(types).toEqual(["physical", "frost", "fire"]);
  expect(effects).toEqual(
    expect.arrayContaining(["empower", "freeze", "burn"]),
  );
});

it("leaves out the shape and special effects of a skill to differ from", () => {
  const other: Skill = {
    name: "Iron Reprisal",
    flavour: "",
    types: ["physical"],
    shape: "slash",
    cost: 2,
    cooldown: 1,
    effects: [
      { type: "damage", amount: 8 },
      { type: "empower", amount: 8 },
    ],
  };
  const { shapes, effects } = directionFor(["physical"], {
    differentFrom: other,
  });
  expect(shapes).not.toContain("slash");
  expect(effects).toEqual(["damage", "shield", "weaken"]);
});

it("refuses a cost that no skill or the idea can't have", () => {
  const shatter = IDEAS.find(({ id }) => id === "shatter");
  for (const cost of [0, 1.5, 4]) {
    expect(() => directionFor(["frost"], { cost })).toThrow(RangeError);
  }
  expect(() => directionFor(["frost"], { idea: shatter, cost: 2 })).toThrow(
    RangeError,
  );
});

it("always leaves something to design", () => {
  for (const type of SPELL_CLASSES) {
    const everything: Skill = {
      name: "",
      flavour: "",
      types: [type],
      shape: "bolt",
      cost: 1,
      cooldown: 1,
      effects: directionFor([type]).effects.map((effect) => ({
        type: effect,
        amount: 1,
      })),
    };
    const { shapes, effects } = directionFor([type], {
      differentFrom: everything,
    });
    expect(shapes.length).toBeGreaterThan(0);
    expect(effects).toContain("damage");
    expect(effects).toHaveLength(2);
  }
});

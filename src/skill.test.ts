import { describe, expect, it } from "vitest";
import { budgetFor, effectsAt, powerOf } from "./balance";
import { BASE_SKILLS } from "./baseSkills";
import { type Direction, directionFor } from "./direction";
import { IDEAS, type Idea, pickIdea } from "./ideas";
import {
  buildSkill,
  DRAWBACKS,
  EFFECTS,
  InvalidSkillError,
  MAX_FLAVOUR_LENGTH,
  readFlavour,
  SHAPES,
  type Skill,
  SPELL_CLASSES,
  TRIGGERS,
} from "./skill";

const anything: Direction = {
  cost: 2,
  types: ["frost", "storm"],
  shapes: SHAPES,
  effects: EFFECTS,
  triggers: TRIGGERS,
  drawbacks: DRAWBACKS,
};
const proposal = {
  name: "Glacier Step",
  flavour: "Ice blooms where you stand.",
  shape: "burst",
  effects: [
    { type: "freeze", weight: 1 },
    { type: "damage", weight: 1 },
  ],
};

const { frost, nature } = BASE_SKILLS;
const freezing: Skill = { ...frost, effects: [{ type: "freeze", amount: 1 }] };
const summoning: Skill = {
  ...nature,
  effects: [{ type: "summon", amount: 1 }],
};

describe("buildSkill", () => {
  it("sets the numbers from the power budget", () => {
    expect(buildSkill(proposal, anything).effects).toEqual([
      { type: "freeze", amount: 1 },
      { type: "damage", amount: 8 },
    ]);
  });

  it("gives a repeatable skill no cooldown and less power", () => {
    const idea = pickIdea(
      { mix: ["fire"], known: [], repeatable: true },
      () => 0.99,
    );
    const effects = [{ type: "burn", weight: 2 }];
    const [skill, usual] = [true, false].map((repeatable) =>
      buildSkill(
        { ...proposal, effects },
        directionFor(["fire"], { idea, repeatable }),
      ),
    );
    expect(skill?.cooldown).toBe(0);
    expect(skill?.effects).toEqual([
      { type: "damage", amount: 4 },
      { type: "burn", amount: 1 },
    ]);
    expect(usual?.cooldown).toBe(2);
    expect(powerOf(skill?.effects ?? [])).toBe(6);
    expect(powerOf(usual?.effects ?? [])).toBe(8);
  });

  it("spends the small power of every repeatable skill", () => {
    for (const type of SPELL_CLASSES) {
      for (let roll = 0; roll < 1; roll += 0.05) {
        const known = [freezing, summoning];
        const idea = pickIdea(
          { mix: [type], known, repeatable: true },
          () => roll,
        );
        const direction = directionFor([type], { idea, repeatable: true });
        for (const effect of direction.effects) {
          for (const weight of [1, 2, 3]) {
            const { effects, drawback } = buildSkill(
              {
                ...proposal,
                shape: direction.shapes[0],
                effects: [{ type: effect, weight }],
              },
              direction,
            );
            const left = budgetFor(1, drawback, 0) - powerOf(effects);
            expect(left).toBeGreaterThanOrEqual(0);
            expect(left).toBeLessThan(1);
          }
        }
      }
    }
  });

  it("ignores a cost the model tries to set itself", () => {
    expect(buildSkill({ ...proposal, cost: 3 }, anything).cost).toBe(2);
  });

  it("ignores numbers the model tries to set itself", () => {
    const effects = [{ type: "damage", weight: 1, amount: 9999 }];
    expect(
      buildSkill({ ...proposal, effects }, { ...anything, cost: 1 }).effects,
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
                effects: [
                  { type: first, weight },
                  { type: second, weight: 1 },
                ],
              },
              { ...anything, cost },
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
      buildSkill({ ...proposal, effects }, { ...anything, cost: 1 }).effects,
    ).toEqual([{ type: "damage", amount: 8 }]);
  });

  it("adds damage to a lone freeze, so an expensive one is worth its cost", () => {
    const effects = [{ type: "freeze", weight: 1 }];
    expect(
      buildSkill({ ...proposal, effects }, { ...anything, cost: 3 }).effects,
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
    [1, 2],
    [2, 2],
    [3, 3],
  ])("gives a %i-energy skill a cooldown of %i", (cost, cooldown) => {
    expect(buildSkill(proposal, { ...anything, cost }).cooldown).toBe(cooldown);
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
    const skill = buildSkill(
      { ...proposal, effects },
      { ...anything, cost: 1 },
    );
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

describe("skills built on an idea", () => {
  const idea: Idea = {
    id: "trap",
    types: ["frost"],
    pitch: "",
    effects: [{ type: "freeze" }, { type: "damage", when: "thaw" }],
    minCost: 2,
    maxCost: 2,
  };
  const direction: Direction = { ...anything, idea };
  const build = (effects: object[], rest: object = {}) =>
    buildSkill({ ...proposal, effects, ...rest }, direction);

  it("always contains the idea and remembers it", () => {
    const skill = build([{ type: "weaken", weight: 3 }]);
    expect(skill.idea).toBe("trap");
    expect(skill.effects).toMatchObject([
      { type: "freeze" },
      { type: "damage", when: "thaw" },
      { type: "weaken" },
    ]);
  });

  it("leaves out an added effect that repeats the idea", () => {
    const { effects } = build([{ type: "freeze", weight: 1 }]);
    expect(effects.filter(({ type }) => type === "freeze")).toHaveLength(1);
  });

  it("has less room for the model's own effects", () => {
    const effects = [
      { type: "weaken", weight: 1 },
      { type: "burn", weight: 1 },
    ];
    expect(() => build(effects)).toThrow(InvalidSkillError);
  });
});

describe("triggers and drawbacks", () => {
  const withEffect = (effect: object) =>
    buildSkill({ ...proposal, effects: [{ weight: 1, ...effect }] }, anything)
      .effects[0];

  it("replaces a flavour that promises healing the skill doesn't do", () => {
    const flavour = "Each blow shatters the enemy, then lightning heals.";
    const idea = IDEAS.find(({ id }) => id === "riposte");
    const build = (type: string, direction: Direction) =>
      buildSkill(
        { ...proposal, flavour, effects: [{ type, weight: 3 }] },
        direction,
      ).flavour;
    expect(build("weaken", { ...anything, idea })).toBe(
      "For a short time, strikes back each time the enemy attacks.",
    );
    expect(build("heal", { ...anything, idea })).toBe(flavour);
    expect(build("drain", { ...anything, idea })).toBe(flavour);
    expect(() => build("weaken", anything)).toThrow(InvalidSkillError);
  });

  it("replaces a flavour that promises a stun the skill doesn't do", () => {
    const flavour = "Steel meets lightning to stun foes.";
    const idea = IDEAS.find(({ id }) => id === "riposte");
    const effects = [{ type: "weaken", weight: 3 }];
    const build = (text: string) =>
      buildSkill({ ...proposal, flavour: text, effects }, { ...anything, idea })
        .flavour;
    expect(build(flavour)).toMatch(/^For a short time, strikes back/);
    expect(build("The cold freezes them.")).toMatch(/^For a short time/);
    expect(build("A frozen wind howls.")).toBe("A frozen wind howls.");
    expect(build("Stunted roots claw.")).toBe("Stunted roots claw.");
    // The usual proposal freezes the enemy.
    expect(buildSkill({ ...proposal, flavour }, anything).flavour).toBe(
      flavour,
    );
  });

  it("replaces a flavour that explains rules, even if the effect is there", () => {
    const idea = IDEAS.find(({ id }) => id === "riposte");
    const effects = [{ type: "empower", weight: 3 }];
    const build = (flavour: string) =>
      buildSkill({ ...proposal, flavour, effects }, { ...anything, idea })
        .flavour;
    const wrong =
      "The hero shatters their shield with blazing fire to empower the enemy's next attack.";
    expect(build(wrong)).toMatch(/^For a short time, strikes back/);
    for (const rule of [
      "Your next strike burns.",
      "Fire empowers the hero.",
      "Light strengthens the blade.",
      "Ash weakens the foe.",
      "Embers damage the foe.",
      "Blazing fire makes the enemy's attacks stronger.",
      "Cold steel makes the hero's attacks weaker.",
      "The enemy hits harder.",
      "The enemy's next heavy attack burns.",
      "The following blow burns.",
    ]) {
      expect(build(rule)).toMatch(/^For a short time/);
    }
    const scene = "The hero's shield bursts into blazing splinters.";
    expect(build(scene)).toBe(scene);
  });

  it("keeps a flavour that mentions health but promises no healing", () => {
    const flavour = "Trade your health for lightning.";
    expect(buildSkill({ ...proposal, flavour }, anything).flavour).toBe(
      flavour,
    );
  });

  it("keeps a trigger that makes sense", () => {
    expect(withEffect({ type: "burn", when: "hit" })?.when).toBe("hit");
    expect(withEffect({ type: "burn", when: "now" })?.when).toBeUndefined();
  });

  it("leaves out a trigger that would do nothing or far too much", () => {
    expect(withEffect({ type: "shield", when: "hit" })?.when).toBeUndefined();
    expect(withEffect({ type: "damage", when: "thaw" })?.when).toBeUndefined();
    expect(withEffect({ type: "freeze", when: "skill" })?.when).toBeUndefined();
  });

  it("doesn't count an effect twice when its trigger is left out", () => {
    const effects = [
      { type: "damage", weight: 1 },
      { type: "damage", weight: 1, when: "thaw" },
    ];
    expect(buildSkill({ ...proposal, effects }, anything).effects).toEqual([
      { type: "damage", amount: 16 },
    ]);
  });

  it("never waits for a thaw when the skill can't afford to freeze", () => {
    const effects = [
      { type: "freeze", weight: 1 },
      { type: "damage", weight: 3, when: "thaw" },
    ];
    const direction = { ...anything, cost: 3 };
    expect(buildSkill({ ...proposal, effects }, direction).effects).toEqual([
      { type: "damage", amount: 23 },
    ]);
  });

  it("rejects a trigger or drawback the types don't have", () => {
    const physical = directionFor(["physical"]);
    const effects = [{ type: "damage", weight: 1, when: "thaw" }];
    const swing = { ...proposal, shape: "slash" };
    expect(() => buildSkill({ ...swing, effects }, physical)).toThrow(
      InvalidSkillError,
    );
    expect(() =>
      buildSkill(
        {
          ...swing,
          effects: [{ type: "damage", weight: 1 }],
          drawback: "health",
        },
        physical,
      ),
    ).toThrow(InvalidSkillError);
  });

  it("always charges the price that belongs to an idea", () => {
    const idea = IDEAS.find(({ id }) => id === "blood-pact");
    const shadow = directionFor(["shadow"], { idea });
    const effects = [{ type: "weaken", weight: 1 }];
    const skill = buildSkill(
      { ...proposal, shape: "bolt", effects, drawback: "none" },
      shadow,
    );
    expect(skill.drawback).toBe("health");
  });

  it("makes a skill with a drawback stronger", () => {
    const effects = [{ type: "damage", weight: 1 }];
    const plain = buildSkill({ ...proposal, effects }, anything);
    const pact = buildSkill(
      { ...proposal, effects, drawback: "health" },
      anything,
    );
    expect(pact.drawback).toBe("health");
    expect(powerOf(pact.effects)).toBeGreaterThan(powerOf(plain.effects));
  });
});

describe("flavour", () => {
  it("keeps a finished sentence and completes one without its period", () => {
    expect(readFlavour("Roots drink deep.")).toBe("Roots drink deep.");
    expect(readFlavour("Roots drink deep")).toBe("Roots drink deep.");
  });

  it("drops an unfinished part that ends in another script", () => {
    expect(
      readFlavour("Tears pierce the enemy, while attacks cast by the刃"),
    ).toBe("Tears pierce the enemy.");
    expect(readFlavour("Roots turn their own傷")).toBe("Roots turn their own…");
  });

  it("drops the part that the length limit cut off", () => {
    const start = "A seed waits in the earth";
    const cut = `${start}, ${"and grows ".repeat(30)}`;
    expect(readFlavour(cut.slice(0, MAX_FLAVOUR_LENGTH))).toBe(`${start}.`);
  });

  it("finds the cut even if tidying spaces made the text shorter", () => {
    const cut = `A seed waits, ${"and  grows ".repeat(30)}`;
    expect(readFlavour(cut.slice(0, MAX_FLAVOUR_LENGTH))).toBe("A seed waits.");
  });

  it("keeps the mark of the last whole sentence", () => {
    expect(readFlavour("Freeze! The enemy turns to刃")).toBe("Freeze!");
  });

  it("is cleaned in a finished skill, and refused in another script", () => {
    const withFlavour = (flavour: string) =>
      buildSkill({ ...proposal, flavour }, anything);
    expect(withFlavour("Roots drink deep").flavour).toBe("Roots drink deep.");
    expect(() => withFlavour("炎の矢で敵を焼く。")).toThrow(InvalidSkillError);
  });

  it("keeps accents", () => {
    expect(readFlavour("The fiancé's café burns.")).toBe(
      "The fiancé's café burns.",
    );
  });
});

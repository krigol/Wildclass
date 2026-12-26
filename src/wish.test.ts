import { describe, expect, it } from "vitest";
import { budgetFor, powerOf } from "./balance";
import { BASE_SKILLS } from "./baseSkills";
import { describeSkill } from "./describe";
import { endTurn, type Fight, startFight, useSkill } from "./fight";
import {
  BOOSTS,
  DRAWBACKS,
  EFFECTS,
  SHAPES,
  type Skill,
  SPELL_CLASSES,
  TRIGGERS,
} from "./skill";
import { buildWish, grantWish, type WishRequest, wishPrompt } from "./wish";

const request: WishRequest = {
  wish: "wolves jump out when my ice breaks",
  skills: [BASE_SKILLS.frost],
  level: 2,
  lastFight: "2 Fight: Mire Witch, won in turn 5.",
};
const effect = (type: string, more: object = {}) => ({
  type,
  when: "now",
  lasts: "short",
  boost: "none",
  weight: 2,
  ...more,
});
const proposal = (effects: object[], more: object = {}) => ({
  plan: "Wolves leave the ice.",
  types: ["frost", "nature"],
  cost: 2,
  drawback: "none",
  effects,
  shape: "burst",
  name: "Winter's Pack",
  flavour: "Grey shapes leap from the shards.",
  ...more,
});
const build = (effects: object[], more?: object) =>
  buildWish(proposal(effects, more), request);

/** A fight against an enemy that hits for 5 and has plenty of health. */
function fightWith(...skills: Skill[]): Fight {
  return startFight(
    { level: 1, health: 60, skills },
    {
      name: "Dummy",
      health: 500,
      moves: [{ name: "Tap", damage: 5, shield: 0 }],
    },
  );
}

describe("wishPrompt", () => {
  it("tells the model the wish, the skills and the last fight", () => {
    const prompt = wishPrompt(request);
    expect(prompt).toContain(request.wish);
    expect(prompt).toContain("Ice Spike");
    expect(prompt).toContain("Mire Witch");
  });
});

describe("buildWish", () => {
  it("keeps every effect the wish needs", () => {
    const skill = build([
      effect("freeze"),
      effect("summon", { when: "thaw", weight: 3 }),
    ]);
    expect(skill.effects).toMatchObject([
      { type: "freeze" },
      { type: "summon", when: "thaw" },
    ]);
    expect(skill).toMatchObject({ wish: request.wish, byAi: true });
  });

  it("raises the cost of a wish that is too big for it", () => {
    const skill = build([effect("freeze", { when: "turn" })], { cost: 1 });
    expect(skill.cost).toBe(2);
  });

  it("brings the type that an effect belongs to", () => {
    expect(build([effect("burn")]).types).toEqual(["frost", "nature", "fire"]);
    expect(build([effect("heal")]).types).toEqual(["frost", "nature"]);
  });

  it.each([
    ["an unknown effect", proposal([effect("win")])],
    ["no effects", proposal([])],
    ["an unknown type", proposal([effect("damage")], { types: ["time"] })],
    ["a taken name", proposal([effect("damage")], { name: "ice spike" })],
    ["no object", "a skill"],
  ])("refuses %s", (_, answer) => {
    expect(() => buildWish(answer, request)).toThrow();
  });

  it("prices every single effect within its budget", () => {
    for (const type of EFFECTS) {
      for (const when of ["now", ...TRIGGERS]) {
        for (const boost of ["none", ...BOOSTS]) {
          for (const lasts of ["short", "fight"]) {
            const skill = build([effect(type, { when, boost, lasts })]);
            const { cost, drawback, effects } = skill;
            expect(powerOf(effects)).toBeLessThanOrEqual(
              budgetFor(cost, drawback) + 0.001,
            );
            expect(describeSkill(skill, 1)[0]).not.toContain("undefined");
          }
        }
      }
    }
  });

  it("never makes a skill that breaks a fight", () => {
    const pickFrom = <T>(list: readonly T[], seed: number): T =>
      list[seed % list.length] as T;
    for (let seed = 0; seed < 600; seed++) {
      const effects = [7, 31, 101].map((step) =>
        effect(pickFrom(EFFECTS, seed * step), {
          when: pickFrom(["now", ...TRIGGERS], seed + step),
          boost: pickFrom(["none", ...BOOSTS], seed * 3 + step),
          lasts: pickFrom(["short", "fight"], seed),
        }),
      );
      const skill = build(effects, {
        types: [pickFrom(SPELL_CLASSES, seed)],
        drawback: pickFrom(["none", ...DRAWBACKS], seed),
        shape: pickFrom(SHAPES, seed),
        cost: 1 + (seed % 3),
      });
      let fight = fightWith(skill, BASE_SKILLS.frost, BASE_SKILLS.fire);
      for (let turn = 0; turn < 8 && fight.outcome === "fighting"; turn++) {
        let uses = 0;
        for (const index of [1, 0, 2, 1, 0, 2, 1, 0, 2]) {
          if (fight.outcome !== "fighting") break;
          try {
            fight = useSkill(fight, index);
            uses++;
          } catch {
            // Not enough energy, or still waiting.
          }
        }
        expect(uses).toBeLessThan(9);
        if (fight.outcome === "fighting") fight = endTurn(fight);
        expect(Number.isFinite(fight.health)).toBe(true);
        expect(Number.isFinite(fight.enemy.health)).toBe(true);
      }
    }
  });
});

describe("wished rules in a fight", () => {
  it("calls an ally when the ice breaks", () => {
    const skill = build([
      effect("freeze"),
      effect("summon", { when: "thaw", weight: 3 }),
    ]);
    const fight = endTurn(useSkill(fightWith(skill), 0));
    expect(fight.allies).toHaveLength(1);
  });

  it("answers every attack for the rest of the fight", () => {
    const skill = build(
      [effect("shield", { when: "attack", lasts: "fight" })],
      { cost: 3 },
    );
    let fight = useSkill(fightWith(skill, BASE_SKILLS.physical), 0);
    for (let turn = 0; turn < 5; turn++) fight = endTurn(fight);
    fight = useSkill(fight, 1);
    expect(fight.shield).toBeGreaterThan(0);
  });

  it("gives energy gained at the end of a turn to the next turn", () => {
    const skill = build([effect("energy", { when: "turn" })]);
    const fight = endTurn(useSkill(fightWith(skill), 0));
    expect(fight.energy).toBe(4);
  });

  it("grows with each use", () => {
    const skill = build([effect("damage", { boost: "ramp" })], { cost: 1 });
    const first = useSkill(fightWith(skill), 0);
    const second = useSkill(endTurn(endTurn(first)), 0);
    const dealt = 500 - first.enemy.health;
    expect(first.enemy.health - second.enemy.health).toBeGreaterThan(dealt);
  });

  it("heals when the enemy burns", () => {
    const skill = build([
      effect("burn"),
      effect("heal", { when: "burn", lasts: "fight" }),
    ]);
    const fight = endTurn(useSkill({ ...fightWith(skill), health: 20 }, 0));
    expect(fight.health).toBeGreaterThan(15);
  });
});

describe("grantWish", () => {
  it("returns the skill with the model's plan", async () => {
    const result = await grantWish(request, {
      grant: async () => ({ answer: proposal([effect("damage")]) }),
    });
    expect(result).toMatchObject({
      plan: "Wolves leave the ice.",
      skill: { name: "Winter's Pack" },
    });
  });

  it("reports a bad answer", async () => {
    const result = await grantWish(request, {
      grant: async () => ({ answer: {} }),
    });
    expect(result).toHaveProperty("problem");
  });
});

import { describe, expect, it } from "vitest";
import { budgetFor, powerOf } from "./balance";
import { BASE_SKILLS } from "./baseSkills";
import { describeSkill } from "./describe";
import { endTurn, type Fight, startFight, useSkill } from "./fight";
import { DRAWBACKS, SHAPES, type Skill, SPELL_CLASSES } from "./skill";
import {
  buildWish,
  grantWish,
  WISH_SCHEMA,
  type WishRequest,
  wishPrompt,
} from "./wish";

const WORDS = WISH_SCHEMA.properties.effects.items.properties;
const EFFECT_WORDS = WORDS.effect.enum;
const WHEN_WORDS = WORDS.when.enum;
const BOOST_WORDS = WORDS.boost.enum;

const request: WishRequest = {
  wish: "wolves jump out when my ice breaks",
  skills: [BASE_SKILLS.frost],
  level: 2,
  lastFight: "2 Fight: Mire Witch, won in turn 5.",
};
const effect = (word: string, more: object = {}) => ({
  effect: word,
  when: "at_once",
  lasts: "few_turns",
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
      effect("freeze_enemy"),
      effect("summon_ally", { when: "when_ice_breaks", weight: 3 }),
    ]);
    expect(skill.effects).toMatchObject([
      { type: "freeze" },
      { type: "summon", when: "thaw" },
    ]);
    expect(skill).toMatchObject({ wish: request.wish, byAi: true });
  });

  it("raises the cost of a wish that is too big for it", () => {
    const skill = build([effect("freeze_enemy", { when: "every_turn" })], {
      cost: 1,
    });
    expect(skill.cost).toBe(2);
  });

  it("adds the ice that has to break, unless the hero can freeze", () => {
    const wolves = [effect("summon_ally", { when: "when_ice_breaks" })];
    const types = (skill: Skill) => skill.effects.map(({ type }) => type);
    expect(types(build(wolves))).toEqual(["freeze", "summon"]);
    const freezing = { ...request, skills: [build([effect("freeze_enemy")])] };
    const answer = proposal(wolves, { name: "Second Pack" });
    expect(types(buildWish(answer, freezing))).toEqual(["summon"]);
  });

  it("makes room for the setup by dropping the least important effect", () => {
    const skill = build([
      effect("hurt_enemy"),
      effect("shield_hero"),
      effect("summon_ally", { when: "when_ice_breaks", weight: 3 }),
    ]);
    expect(skill.effects).toMatchObject([
      { type: "freeze" },
      { type: "damage" },
      { type: "summon", when: "thaw" },
    ]);
  });

  it("never leaves an effect that waits for something that can't happen", () => {
    const needs = [
      ["when_ice_breaks", "thaw", ["freeze"]],
      ["each_time_ally_attacks", "ally", ["summon"]],
      ["each_time_enemy_burns", "burn", ["burn"]],
      ["each_time_hero_heals", "heal", ["heal", "drain"]],
    ] as const;
    for (const [first] of needs) {
      for (const [second] of needs) {
        for (const type of ["heal_hero", "burn_enemy", "hurt_enemy"]) {
          const { effects } = build([
            effect("hurt_enemy", { when: first }),
            effect(type, { when: second }),
          ]);
          for (const [, when, setups] of needs) {
            if (!effects.some((other) => other.when === when)) continue;
            expect(effects.map((other) => other.type)).toEqual(
              expect.arrayContaining([
                expect.toSatisfy((other) => setups.includes(other as never)),
              ]),
            );
          }
        }
      }
    }
  });

  it("counts stealing life as healing", () => {
    const { effects } = build([
      effect("steal_life"),
      effect("hurt_enemy", { when: "each_time_hero_heals" }),
    ]);
    expect(effects.map(({ type }) => type)).toEqual(["drain", "damage"]);
  });

  it("promises triple damage only where the enemy can be frozen", () => {
    const boost = "triple_if_enemy_frozen";
    const alone = build([effect("hurt_enemy", { boost })]);
    expect(alone.effects.map(({ type }) => type)).toEqual(["freeze", "damage"]);
    expect(alone.effects.some((other) => other.boost)).toBe(false);
    const answer = proposal([effect("hurt_enemy", { boost })], {
      name: "Shatter",
    });
    const freezing = {
      ...request,
      skills: [build([effect("freeze_enemy")], { name: "Deep Ice" })],
    };
    expect(buildWish(answer, freezing).effects).toMatchObject([
      { type: "damage", boost: "frozen" },
    ]);
    const late = build([
      effect("hurt_enemy", { when: "when_ice_breaks", boost }),
    ]);
    expect(late.effects.some((other) => other.boost)).toBe(false);
  });

  it("lets a skill that grows be used more than once", () => {
    const boost = "more_each_time_it_is_used";
    const big = build([
      effect("strengthen_all_attacks", {
        when: "each_time_hero_attacks",
        lasts: "whole_fight",
        boost,
      }),
    ]);
    expect(big.drawback).toBeUndefined();
    expect(big.effects[0]?.boost).toBe("ramp");
    const once = build([effect("hurt_enemy", { boost })], { drawback: "once" });
    expect(once.effects[0]?.boost).toBeUndefined();
  });

  it("brings the type that an effect belongs to", () => {
    expect(build([effect("freeze_enemy")], { types: ["fire"] }).types).toEqual([
      "fire",
      "frost",
    ]);
    expect(build([effect("heal_hero")]).types).toEqual(["frost", "nature"]);
  });

  it.each([
    ["an unknown effect", proposal([effect("win")])],
    ["no effects", proposal([])],
    ["an unknown type", proposal([effect("hurt_enemy")], { types: ["time"] })],
    ["a taken name", proposal([effect("hurt_enemy")], { name: "ice spike" })],
    ["no object", "a skill"],
  ])("refuses %s", (_, answer) => {
    expect(() => buildWish(answer, request)).toThrow();
  });

  it("prices every single effect within its budget", () => {
    for (const type of EFFECT_WORDS) {
      for (const when of WHEN_WORDS) {
        for (const boost of BOOST_WORDS) {
          for (const lasts of ["few_turns", "whole_fight"]) {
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
        effect(pickFrom(EFFECT_WORDS, seed * step), {
          when: pickFrom(WHEN_WORDS, seed + step),
          boost: pickFrom(BOOST_WORDS, seed * 3 + step),
          lasts: pickFrom(["few_turns", "whole_fight"], seed),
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
  it("never lets an echo make itself ready again", () => {
    const refresh = build([effect("ready_all_skills"), effect("give_energy")], {
      name: "Second Wind",
    });
    const again = build([effect("repeat_last_skill"), effect("hurt_enemy")], {
      name: "Again",
      cost: 1,
    });
    let fight = useSkill(fightWith(refresh, again), 0);
    fight = useSkill(fight, 1);
    expect(() => useSkill(fight, 1)).toThrow();
  });

  it("calls an ally when the ice breaks", () => {
    const skill = build([
      effect("freeze_enemy"),
      effect("summon_ally", { when: "when_ice_breaks", weight: 3 }),
    ]);
    const fight = endTurn(useSkill(fightWith(skill), 0));
    expect(fight.allies).toHaveLength(1);
  });

  it("answers every attack for the rest of the fight", () => {
    const skill = build(
      [
        effect("shield_hero", {
          when: "each_time_hero_attacks",
          lasts: "whole_fight",
        }),
      ],
      { cost: 3 },
    );
    let fight = useSkill(fightWith(skill, BASE_SKILLS.physical), 0);
    for (let turn = 0; turn < 5; turn++) fight = endTurn(fight);
    fight = useSkill(fight, 1);
    expect(fight.shield).toBeGreaterThan(0);
  });

  it("gives energy gained at the end of a turn to the next turn", () => {
    const skill = build([effect("give_energy", { when: "every_turn" })]);
    const fight = endTurn(useSkill(fightWith(skill), 0));
    expect(fight.energy).toBe(4);
  });

  it("grows with each use", () => {
    const skill = build(
      [effect("hurt_enemy", { boost: "more_each_time_it_is_used" })],
      { cost: 1 },
    );
    const first = useSkill(fightWith(skill), 0);
    const second = useSkill(endTurn(endTurn(first)), 0);
    const dealt = 500 - first.enemy.health;
    expect(first.enemy.health - second.enemy.health).toBeGreaterThan(dealt);
  });

  it("renews a shield that should last the whole fight", () => {
    const skill = build([effect("shield_hero", { lasts: "whole_fight" })]);
    let fight = useSkill(fightWith(skill), 0);
    for (let turn = 0; turn < 4; turn++) fight = endTurn(fight);
    expect(fight.health).toBe(60);
  });

  it("hurts the enemy when the hero heals", () => {
    const skill = build([
      effect("heal_hero"),
      effect("hurt_enemy", { when: "each_time_hero_heals" }),
    ]);
    const fight = useSkill({ ...fightWith(skill), health: 20 }, 0);
    expect(fight.enemy.health).toBeLessThan(500);
  });

  it("heals when the enemy burns", () => {
    const skill = build([
      effect("burn_enemy"),
      effect("heal_hero", {
        when: "each_time_enemy_burns",
        lasts: "whole_fight",
      }),
    ]);
    const fight = endTurn(useSkill({ ...fightWith(skill), health: 20 }, 0));
    expect(fight.health).toBeGreaterThan(15);
  });
});

describe("grantWish", () => {
  it("returns the skill with the model's plan", async () => {
    const result = await grantWish(request, {
      grant: async () => ({ answer: proposal([effect("hurt_enemy")]) }),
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

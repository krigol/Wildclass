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
  how_many: 2,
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
      { type: "horde", when: "thaw" },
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
    expect(types(build(wolves))).toEqual(["freeze", "horde"]);
    const freezing = { ...request, skills: [build([effect("freeze_enemy")])] };
    const answer = proposal(wolves, { name: "Second Pack" });
    expect(types(buildWish(answer, freezing))).toEqual(["horde"]);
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
  it("calls an ally when the ice breaks", () => {
    const skill = build([
      effect("freeze_enemy"),
      effect("summon_ally", { when: "when_ice_breaks", weight: 3 }),
    ]);
    const fight = endTurn(useSkill(fightWith(skill), 0));
    expect(fight.allies).toHaveLength(2);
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

  it("grants three permanent demons, with another one every second turn", () => {
    const demon = { boost: "ally_grows_each_turn" };
    const skill = build(
      [
        effect("summon_permanent_ally", { ...demon, how_many: 3 }),
        effect("summon_permanent_ally", {
          ...demon,
          how_many: 1,
          when: "every_second_turn",
          lasts: "whole_fight",
        }),
      ],
      { cost: 3 },
    );
    let fight = useSkill(fightWith(skill), 0);
    const allies = [fight.allies.length];
    for (let turn = 0; turn < 5; turn++) {
      fight = endTurn(fight);
      allies.push(fight.allies.length);
    }
    expect(allies).toEqual([3, 3, 4, 4, 5, 5]);
  });

  it("makes every ally stronger", () => {
    const wolves = build([effect("summon_ally")]);
    const horn = {
      ...build([effect("make_allies_stronger")], { cost: 1 }),
      name: "Horn",
    };
    const plain = endTurn(useSkill(fightWith(wolves, horn), 0));
    const wild = endTurn(useSkill(useSkill(fightWith(wolves, horn), 0), 1));
    expect(wild.enemy.health).toBeLessThan(plain.enemy.health - 1);
  });

  it("takes from the enemy what the hero loses", () => {
    const skill = build([effect("enemy_loses_what_hero_loses")]);
    const fight = endTurn(useSkill(fightWith(skill), 0));
    expect(fight.health).toBe(55);
    expect(fight.enemy.health).toBe(495);
  });

  it("heals by all the damage of an attack", () => {
    const skill = build([effect("all_attacks_heal_hero")], { cost: 1 });
    let fight = useSkill(
      { ...fightWith(skill, BASE_SKILLS.frost), health: 20, energy: 9 },
      0,
    );
    fight = useSkill(fight, 1);
    expect(fight.health - 20).toBe(500 - fight.enemy.health);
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

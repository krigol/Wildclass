import { describe, expect, it } from "vitest";
import { powerOf } from "./balance";
import { BASE_SKILLS } from "./baseSkills";
import { ENEMIES } from "./enemies";
import { fakeModel, NO_RESCUE } from "./fakeModel";
import { endTurn, startFight, useSkill } from "./fight";
import {
  buildGear,
  forgeGear,
  type GearModel,
  type GearRequest,
  gearPrompt,
  gearRequest,
  gearSchema,
  type Trophy,
} from "./forge";
import { type Gear, LAWS } from "./gear";
import { EFFECTS, type Skill, SPELL_CLASSES, TRIGGERS } from "./skill";

const freezing: Skill = {
  ...BASE_SKILLS.frost,
  name: "Deep Cold",
  cooldown: 2,
  effects: [{ type: "freeze", amount: 1 }],
};
const trophy: Trophy = {
  enemy: "ogre",
  enemyName: ENEMIES.ogre.name,
  skills: [BASE_SKILLS.fire, BASE_SKILLS.frost],
  gear: [],
  level: 3,
  lastFight: "4 Elite: Ironbound Ogre, won in turn 6.",
};
const first = () => 0;
/** Allows everything, to test what the code does with it. */
const open: GearRequest = {
  ...gearRequest(trophy, "fits", first),
  triggers: TRIGGERS.filter((when) => when !== "bloom"),
  effects: EFFECTS,
};
const wild: GearRequest = { ...open, goal: "wild", laws: LAWS };

const power = (effect: string, when: string, more: object = {}) => ({
  effect,
  when,
  boost: "none",
  weight: 1,
  ...more,
});
const proposal = (powers: object[], more: object = {}) => ({
  plan: "It bites back.",
  types: ["fire"],
  powers,
  name: "Iron Tooth",
  flavour: "A black tooth turns in the jelly.",
  ...more,
});

describe("gearRequest", () => {
  const everything = (hero: Trophy) =>
    Array.from({ length: 40 }, (_, seed) =>
      gearRequest(hero, "fits", () => (seed % 10) / 10),
    ).flatMap(({ triggers }) => triggers);

  it("only waits for what the hero can do", () => {
    expect(everything(trophy)).not.toContain("thaw");
    expect(everything(trophy)).not.toContain("ally");
  });

  it("offers different effects each time, with some of the hero's own", () => {
    const offers = [0, 0.5, 0.9].map(
      (roll) => gearRequest(trophy, "fits", () => roll).effects,
    );
    for (const effects of offers) {
      expect(new Set(effects).size).toBe(6);
      expect(effects).toEqual(expect.arrayContaining(["damage", "burn"]));
    }
    expect(new Set(offers.map((effects) => effects.join())).size).toBe(3);
  });

  it("always offers something from the hero's own tricks", () => {
    const { triggers } = gearRequest(
      { ...trophy, skills: [freezing] },
      "fits",
      () => 0.99,
    );
    expect(triggers).toHaveLength(new Set(triggers).size);
    expect(triggers.some((when) => ["thaw", "block"].includes(when))).toBe(
      true,
    );
  });

  it("never offers a rule twice, or one the hero can't use", () => {
    const own: Gear = {
      name: "Old Bell",
      flavour: "",
      types: ["holy"],
      health: 0,
      law: "encore",
      effects: [],
    };
    const { laws } = gearRequest({ ...trophy, gear: [own] }, "wild", first);
    expect(laws).toEqual(["spark", "bulwark", "wildfire"]);
  });

  it("falls back to a fitting piece when no rule is left", () => {
    const gear = LAWS.map((law) => ({
      name: law,
      flavour: "",
      types: [],
      health: 0,
      law,
      effects: [],
    }));
    expect(gearRequest({ ...trophy, gear }, "wild", first).goal).toBe("fits");
  });
});

describe("the question for the model", () => {
  it("tells it about the enemy, the fight and the skills", () => {
    const prompt = gearPrompt(wild);
    for (const part of [
      "Ironbound Ogre",
      trophy.lastFight,
      "Ignite",
      "rule:",
    ]) {
      expect(prompt).toContain(part);
    }
    expect(gearPrompt(open)).not.toContain("rule:");
  });

  it("only allows the hero's types", () => {
    expect(gearSchema(open).properties.types.items.enum).toEqual([
      "fire",
      "frost",
    ]);
  });
});

describe("buildGear", () => {
  it("makes powers that last, with numbers from the code", () => {
    const gear = buildGear(
      proposal([power("hurt_enemy", "each_time_enemy_hits_hero")]),
      open,
    );
    const [effect] = gear.effects;
    expect(effect).toMatchObject({
      type: "damage",
      when: "hit",
      lasts: "fight",
    });
    expect(effect?.amount).toBeGreaterThan(3);
    expect(gear.health).toBeGreaterThan(0);
  });

  it("gives all pieces about the same worth", () => {
    const worth = ({ effects, health }: Gear) => powerOf(effects) + health;
    const weak = buildGear(
      proposal([power("freeze_enemy", "when_fight_starts")]),
      open,
    );
    const strong = buildGear(
      proposal([power("hurt_enemy", "every_turn")]),
      open,
    );
    expect(Math.abs(worth(weak) - worth(strong))).toBeLessThan(1);
  });

  it("gives an attack its full worth when a healing power had to go", () => {
    const { effects, health } = buildGear(
      proposal([
        power("burn_enemy", "each_time_hero_attacks"),
        power("heal_hero", "each_time_hero_attacks"),
      ]),
      open,
    );
    expect(effects.map(({ type }) => type)).toEqual(["burn"]);
    expect(powerOf(effects) + health).toBeGreaterThan(31);
  });

  it("mixes up to three types, but waits for skills of at most two", () => {
    const hero = {
      ...open,
      types: ["fire", "frost", "holy"],
    } as const satisfies GearRequest;
    const types = (when: string) =>
      buildGear(
        proposal([power("hurt_enemy", when)], { types: hero.types }),
        hero,
      ).types;
    expect(types("every_turn")).toEqual(["fire", "frost", "holy"]);
    const same = "each_time_hero_uses_same_type";
    expect(types(same)).toEqual(["fire", "frost"]);
    // This rule leaves nothing for the power, so no effect waits for the types.
    const answer = proposal([power("hurt_enemy", same)], {
      types: hero.types,
      rule: "more_energy",
    });
    expect(
      buildGear(answer, { ...hero, goal: "wild", laws: LAWS }).types,
    ).toHaveLength(3);
  });

  it("drops a boost that can't help when the fight begins", () => {
    const boost = { boost: "double_if_enemy_nearly_dead" };
    const build = (request: GearRequest, when: string, effect: string) =>
      buildGear(
        proposal([power(effect, when, boost)], { rule: "cheat_death" }),
        { ...request, boosts: ["none", "finish"] },
      ).effects[0];
    expect(build(open, "every_turn", "hurt_enemy")?.boost).toBe("finish");
    const early = build(open, "when_fight_starts", "hurt_enemy");
    expect(early?.boost).toBeUndefined();
    // Too much for every attack next to this rule, so it moves to the start.
    const attack = "each_time_hero_attacks";
    const moved = build(wild, attack, "strengthen_all_attacks");
    expect(moved?.when).toBe("start");
    expect(moved?.boost).toBeUndefined();
  });

  it("never offers to break a shield that is hardly ever there", () => {
    const { effect } = gearSchema(open).properties.powers.items.properties;
    expect(effect.enum).not.toContain("break_enemy_armour");
  });

  it("turns a power that would be too weak into health", () => {
    const answer = proposal([power("shield_hero", "every_turn")], {
      rule: "more_energy",
    });
    const { effects, health } = buildGear(answer, wild);
    expect(effects).toEqual([]);
    expect(health).toBe(10);
  });

  it("moves a power that would be too much to a time that is fair", () => {
    const [freeze, curse, ally] = [
      ["freeze_enemy", "each_time_enemy_hits_hero"],
      ["curse_enemy", "each_time_hero_attacks"],
      ["summon_ally", "each_time_hero_attacks"],
    ].map(
      ([effect = "", when = ""]) =>
        buildGear(proposal([power(effect, when)]), open).effects[0],
    );
    expect(freeze?.when).toBe("start");
    expect(curse?.when).toBe("start");
    expect(ally?.when).toBe("turn");
  });

  it("bends a rule, with or without a power", () => {
    const rule = { rule: "shield_never_fades" };
    expect(buildGear(proposal([], rule), wild)).toMatchObject({
      law: "bulwark",
      effects: [],
    });
    const both = buildGear(
      proposal([power("shield_hero", "every_turn")], rule),
      wild,
    );
    expect(both.effects).toHaveLength(1);
  });

  it.each([
    ["no power", proposal([])],
    ["a type the hero lacks", proposal([], { types: ["holy"] })],
    ["too many powers", proposal([1, 2, 3].map(() => power("a", "b")))],
    ["an unknown effect", proposal([power("win", "every_turn")])],
    [
      "a taken name",
      proposal([power("heal_hero", "every_turn")], { name: "ignite" }),
    ],
    ["no object", "Iron Tooth"],
  ])("refuses %s", (_, answer) => {
    expect(() => buildGear(answer, open)).toThrow();
  });

  it("keeps only the first sentence, because a model may repeat the question", () => {
    const flavour =
      "A spike glows. The name must be clearly different from: Ign";
    const answer = proposal([power("hurt_enemy", "every_turn")], { flavour });
    expect(buildGear(answer, open).flavour).toBe("A spike glows.");
  });

  it("drops a sentence that promises something else", () => {
    const flavour = "It heals you with a stronger next attack.";
    const answer = proposal([power("hurt_enemy", "every_turn")], { flavour });
    expect(buildGear(answer, open).flavour).not.toBe(flavour);
  });
});

/** Every answer the model may give has to end in gear that works in a fight. */
it("turns every allowed power into gear that never breaks a fight", () => {
  const { effect, when } = gearSchema(open).properties.powers.items.properties;
  const enemy = { ...ENEMIES.ogre, health: 400 };
  for (const does of effect.enum) {
    for (const time of when.enum) {
      const gear = buildGear(proposal([power(does, time)]), open);
      expect(gear.effects, `${does} ${time}`).toHaveLength(1);
      expect(gear.effects[0]?.amount).toBeGreaterThan(0);
      const skills = [BASE_SKILLS.fire, freezing];
      const hero = { level: 1, health: 60, skills, gear: [gear, gear] };
      let fight = startFight(hero, enemy);
      for (let turn = 0; turn < 4 && fight.outcome === "fighting"; turn++) {
        for (let use = 0; use < 2 && fight.outcome === "fighting"; use++) {
          fight = useSkill(fight, 0);
        }
        if (fight.outcome === "fighting") fight = endTurn(fight);
      }
      expect(fight.turn).toBeGreaterThan(1);
    }
  }
});

describe("forgeGear", () => {
  it("makes two different pieces for every mix", async () => {
    for (const one of SPELL_CLASSES) {
      const skills = [BASE_SKILLS[one]];
      const [fits, odd] = await forgeGear(
        { ...trophy, skills },
        fakeModel(first),
        first,
        NO_RESCUE,
      );
      expect(fits.gear.effects.length).toBeGreaterThan(0);
      expect(fits.gear.byAi).toBe(true);
      expect(odd.gear.law).toBeDefined();
      expect(odd.gear.name).not.toBe(fits.gear.name);
    }
  });

  it("asks again for a piece that is no good, and keeps the other", async () => {
    const asked: string[] = [];
    const failed: string[] = [];
    const good = fakeModel(first);
    const model: GearModel = {
      forge: async (request) => {
        asked.push(request.goal);
        return asked.length === 2
          ? { answer: { nonsense: true } }
          : good.forge(request);
      },
    };
    const [, odd] = await forgeGear(trophy, model, first, {
      ...NO_RESCUE,
      onFailure: ({ goal }) => failed.push(goal),
    });
    expect(asked).toEqual(["fits", "wild", "wild"]);
    expect(failed).toEqual(["wild"]);
    expect(odd.gear.law).toBeDefined();
  });
});

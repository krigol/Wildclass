import { describe, expect, it } from "vitest";
import {
  budgetFor,
  cooldownFor,
  MAX_COOLDOWN,
  maxOf,
  powerOf,
} from "./balance";
import { BASE_SKILLS } from "./baseSkills";
import { endTurn, type Fight, startFight, useSkill } from "./fight";
import { DRAWBACKS, SHAPES, type Skill, SPELL_CLASSES } from "./skill";
import type { Terms } from "./terms";
import {
  buildWish,
  EFFECT_WORDS,
  grantWish,
  WHEN_WORDS,
  WISH_SCHEMA,
  type WishModel,
  type WishRequest,
  wishPrompt,
} from "./wish";

/** Every effect that the model can answer with. */
const EVERY_EFFECT = WISH_SCHEMA.properties.effects.items.anyOf.flatMap(
  ({ properties }) =>
    properties.effect.enum.flatMap((word) =>
      properties.when.enum.flatMap((when) =>
        properties.boost.enum.flatMap((boost) =>
          properties.lasts.enum.map((lasts) => ({
            effect: word,
            when,
            boost,
            lasts,
            weight: 2,
          })),
        ),
      ),
    ),
);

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
  extra: "hurt_enemy",
  shape: "burst",
  name: "Winter's Pack",
  flavour: "Grey shapes leap from the shards.",
  ...more,
});
const build = (effects: object[], more?: object) =>
  buildWish(proposal(effects, more), request).skill;

/** A fight against an enemy that hits for 5 and has plenty of health. */
function fightWith(...skills: Skill[]): Fight {
  return startFight(
    { level: 1, health: 60, skills, gear: [] },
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
    expect(types(buildWish(answer, freezing).skill)).toEqual([
      "summon",
      "damage", // The extra effect, and no ice.
    ]);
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
          const isOffered = EVERY_EFFECT.some(
            (other) => other.effect === type && other.when === second,
          );
          if (!isOffered) continue;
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

  it("joins two effects that do the same at the same time", () => {
    const { effects } = build([
      effect("shield_hero", { when: "every_turn", weight: 1 }),
      effect("shield_hero", { when: "every_turn", lasts: "whole_fight" }),
    ]);
    expect(effects).toMatchObject([
      { type: "shield", when: "turn", lasts: "fight" },
    ]);
  });

  it("looks like a summon only if it summons", () => {
    const shape = "summon";
    expect(build([effect("hurt_enemy")], { shape }).shape).toBe("burst");
    const wolves = [effect("summon_ally", { when: "when_ice_breaks" })];
    expect(build(wolves).shape).toBe("summon");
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
    expect(buildWish(answer, freezing).skill.effects).toMatchObject([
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

  it("shares the hero's types if it waits for the hero's other skills", () => {
    const waiting = effect("weaken_enemy", {
      when: "each_time_hero_uses_same_type",
    });
    const types = { types: ["holy", "nature", "shadow"] };
    expect(build([waiting], types).types).toEqual(["holy", "nature", "frost"]);
    expect(build([effect("weaken_enemy")], types).types).toEqual(types.types);
    const roomy = build([waiting], { types: ["frost", "shadow"] });
    expect(roomy.types).toEqual(["frost", "shadow"]);
    const drain = effect("steal_life", {
      when: "each_time_hero_uses_same_type",
    });
    const stolen = build([drain], { types: ["storm", "holy", "shadow"] });
    expect(stolen.types).toEqual(["storm", "shadow", "frost"]);
    const full = build(
      [
        effect("steal_life", { when: "each_time_hero_uses_same_type" }),
        effect("give_energy"),
      ],
      { types: ["holy"] },
    );
    expect(full.types).toHaveLength(3);
    expect(full.types).toContain("frost");
  });

  it.each([
    ["an unknown effect", proposal([effect("win")])],
    ["no effects", proposal([])],
    ["an unknown type", proposal([effect("hurt_enemy")], { types: ["time"] })],
    ["a taken name", proposal([effect("hurt_enemy")], { name: "ice spike" })],
    ["the name of Guard", proposal([effect("hurt_enemy")], { name: "guard" })],
    ["no object", "a skill"],
  ])("refuses %s", (_, answer) => {
    expect(() => buildWish(answer, request)).toThrow();
  });

  it.each(["none", ...DRAWBACKS])(
    "makes every effect worth its cost and on time, with drawback %s",
    (price) => {
      const everyTerms: Terms[] = [
        {},
        { cost: 1 },
        { cost: 2 },
        { cost: 3 },
        { cooldown: 1 },
        { cooldown: 2 },
        { once: true },
        { cost: 2, cooldown: 4 },
      ];
      const isRight = (
        wished: (typeof EVERY_EFFECT)[number],
        { cost, cooldown, drawback, effects }: Skill,
      ): boolean => {
        const [type] = EFFECT_WORDS[wished.effect as keyof typeof EFFECT_WORDS];
        const [time] = WHEN_WORDS[wished.when as keyof typeof WHEN_WORDS];
        const isRenewed = time === "now" && wished.lasts === "whole_fight";
        const when = isRenewed ? "turn" : time;
        // The extra effect comes last. It doesn't change whether waiting longer is a
        // price, which it isn't for a wish that lasts the whole fight.
        const own = effects.length > 1 ? effects.slice(0, -1) : effects;
        const lasts = own.every((other) => other.lasts);
        const paid = lasts ? Math.min(cooldown, cooldownFor(cost)) : cooldown;
        const left = budgetFor(cost, drawback, paid) - powerOf(effects);
        return (
          effects.some(
            (other) => other.type === type && (other.when ?? "now") === when,
          ) &&
          // Energy that comes back at once only makes the skill cheaper.
          powerOf(
            effects.filter((other) => other.type !== "energy" || other.when),
          ) >= 3 &&
          effects.every((other) => other.amount <= maxOf(other)) &&
          left > -0.001 &&
          left < 3
        );
      };
      // One "expect" for each of the many skills would be slow.
      const problems: unknown[] = [];
      for (const wished of EVERY_EFFECT) {
        for (const terms of everyTerms) {
          for (const extra of WISH_SCHEMA.properties.extra.enum) {
            // Small skills are the hardest to make worth their cost.
            const more = { extra, drawback: price, cost: 1 };
            const answer = proposal([wished], more);
            const { skill } = buildWish(answer, request, terms);
            if (!isRight(wished, skill)) {
              problems.push({ wished, terms, extra, effects: skill.effects });
            }
          }
        }
      }
      expect(problems.slice(0, 5)).toEqual([]);
    },
  );

  it("refuses an effect that can't happen then, instead of changing it", () => {
    const when = "each_time_hero_uses_same_type";
    expect(() => build([effect("give_energy", { when })])).toThrow();
    const isOffered = EVERY_EFFECT.some(
      (other) => other.effect === "give_energy" && other.when === when,
    );
    expect(isOffered).toBe(false);
  });

  it("adds the extra effect only if the wish can't use the power", () => {
    const energy = buildWish(
      proposal([effect("give_energy")], { extra: "shield_hero" }),
      request,
      { cost: 2 },
    );
    expect(energy.skill.effects).toMatchObject([
      { type: "energy", amount: 1 },
      { type: "shield" },
    ]);
    expect(energy.note).toContain("can't use all of its power");
    const hit = buildWish(proposal([effect("hurt_enemy")]), request, {
      cost: 2,
    });
    expect(hit.skill.effects).toHaveLength(1);
    expect(hit.note).toBe("");
  });

  it("keeps three full effects and still uses the power", () => {
    const wished = ["give_energy", "keep_shield", "break_enemy_armour"];
    const { skill } = buildWish(
      proposal(wished.map((word) => effect(word))),
      request,
      { cost: 3 },
    );
    expect(skill.effects.map(({ type }) => type)).toEqual([
      "energy",
      "keep",
      "strip",
      "damage",
    ]);
  });

  it("adds the extra effect for the lowest cost if no cost was asked for", () => {
    const keep = build([effect("keep_shield")], { cost: 3 });
    expect(keep.cost).toBe(1);
    expect(keep.effects).toHaveLength(2);
    // For 1 energy it would give little more than its own energy back.
    expect(build([effect("give_energy")], { cost: 3 }).cost).toBe(2);
  });

  it("never makes a wish weaker to lower its cost", () => {
    const weaker = EVERY_EFFECT.filter((wished) => {
      const answer = proposal([wished], { cost: 3 });
      const [lower, asked] = [{}, { cost: 3 }].map(
        (terms) => buildWish(answer, request, terms).skill,
      );
      const [type] = EFFECT_WORDS[wished.effect as keyof typeof EFFECT_WORDS];
      const amountOf = (skill?: Skill) =>
        skill?.effects.find((other) => other.type === type)?.amount ?? 0;
      return (
        lower?.drawback === asked?.drawback && amountOf(lower) < amountOf(asked)
      );
    });
    expect(weaker).toEqual([]);
    const summon = build([effect("summon_ally")], { cost: 3 });
    expect(summon).toMatchObject({ cost: 2, effects: [{ amount: 4 }] });
  });

  it("lowers the cost of a small wish if no cost was asked for", () => {
    const skill = build([effect("freeze_enemy")], { cost: 3 });
    expect(skill.cost).toBe(1);
    expect(skill.effects).toHaveLength(1);
  });

  it("never makes a skill that breaks a fight", () => {
    const pickFrom = <T>(list: readonly T[], seed: number): T =>
      list[seed % list.length] as T;
    for (let seed = 0; seed < 600; seed++) {
      const effects = [7, 31, 101].map((step) =>
        pickFrom(EVERY_EFFECT, seed * step),
      );
      const answer = proposal(effects, {
        types: [pickFrom(SPELL_CLASSES, seed)],
        drawback: pickFrom(["none", ...DRAWBACKS], seed),
        shape: pickFrom(SHAPES, seed),
        cost: 1 + (seed % 3),
      });
      const { skill } = buildWish(answer, request, {
        ...(seed % 4 > 0 ? { cost: seed % 4 } : {}),
        ...(seed % 6 > 0 ? { cooldown: (seed % 6) - 1 } : {}),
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

describe("a cost or a cooldown that the wish asks for", () => {
  const ask = (effects: object[], terms: Terms, more?: object) =>
    buildWish(proposal(effects, more), request, terms);

  it("is kept for every effect that can be as weak as needed", () => {
    for (const word of ["hurt_enemy", "burn_enemy", "heal_hero"]) {
      for (const cost of [1, 2, 3]) {
        for (let cooldown = 0; cooldown <= MAX_COOLDOWN; cooldown++) {
          const { skill, note } = ask([effect(word)], { cost, cooldown });
          expect(skill).toMatchObject({ cost, cooldown });
          expect(skill.drawback).toBeUndefined();
          expect(note).not.toContain("asked");
        }
      }
    }
  });

  it("makes the skill weaker or stronger instead", () => {
    const damage = (cost: number, cooldown: number) =>
      ask([effect("hurt_enemy")], { cost, cooldown }).skill.effects[0]
        ?.amount ?? 0;
    expect(damage(1, 1)).toBeLessThan(damage(3, 1));
    expect(damage(2, 0)).toBeLessThan(damage(2, 1));
    expect(damage(2, 1)).toBeLessThan(damage(2, 2));
    expect(damage(2, 2)).toBeLessThan(damage(2, MAX_COOLDOWN));
  });

  it("gives a cheap skill a longer cooldown if it needs more power", () => {
    const { skill, note } = ask(
      [effect("freeze_enemy"), effect("hurt_enemy")],
      { cost: 1 },
    );
    expect(skill.effects).toHaveLength(2);
    expect(skill).toMatchObject({ cost: 1, cooldown: 3 });
    expect(skill.drawback).toBeUndefined();
    expect(note).toBe("");
    const wolves = effect("summon_ally", { when: "when_ice_breaks" });
    const bigger = ask([effect("freeze_enemy"), wolves], { cost: 1 }).skill;
    expect(bigger.effects).toHaveLength(2);
    expect(bigger).toMatchObject({ cost: 1, drawback: "once" });
  });

  it("raises only the cost if only the cooldown was asked for", () => {
    const lasting = [effect("freeze_enemy", { when: "every_turn" })];
    const { skill } = ask(lasting, { cooldown: 2 }, { cost: 1 });
    expect(skill).toMatchObject({ cost: 2, cooldown: 2 });
    expect(skill.drawback).toBeUndefined();
  });

  it("never makes a skill with an asked cooldown work only once", () => {
    const once = { drawback: "once" };
    const { skill } = ask([effect("hurt_enemy")], { cooldown: 4 }, once);
    expect(skill.cooldown).toBe(4);
    expect(skill.drawback).toBeUndefined();
  });

  it("works once per fight if the wish says so, whatever the model proposes", () => {
    for (const drawback of ["none", ...DRAWBACKS]) {
      const wished = effect("hurt_enemy", {
        boost: "more_each_time_it_is_used",
      });
      const { skill, note } = ask([wished], { once: true }, { drawback });
      expect(skill.drawback).toBe("once");
      expect(skill.effects[0]?.boost).toBeUndefined();
      expect(note).not.toContain("asked");
    }
  });

  it("never brings the longest cooldown without being asked for it", () => {
    for (const wished of EVERY_EFFECT) {
      for (const terms of [{}, { cost: 1 }, { cooldown: 0 }, { cooldown: 2 }]) {
        const { skill } = ask([wished], terms);
        expect(skill.cooldown).toBeLessThan(MAX_COOLDOWN);
      }
    }
  });

  it("tells the player when it is impossible", () => {
    const freeze = ask([effect("freeze_enemy")], { cooldown: 0 });
    expect(freeze.skill.cooldown).toBe(2);
    expect(ask([effect("freeze_enemy")], { cooldown: 1 }).skill.cooldown).toBe(
      2,
    );
    expect(freeze.note).toContain("cooldown");
    const lasting = [effect("freeze_enemy", { when: "every_turn" })];
    expect(ask(lasting, { cost: 1, cooldown: 2 }).note).not.toBe("");
  });

  const askWith = (wish: string, effects: object[], cooldown: number) =>
    buildWish(proposal(effects), { ...request, wish }, { cooldown });
  const growing = { boost: "more_each_time_it_is_used" };

  it("drops growth that only the model wanted, and says so", () => {
    for (const [wish, cooldown] of [
      ["a no cooldown hit", 0],
      ["a hit I can use every turn", 1],
      ["a hit I can use over and over", 0],
      ["a medium cost hit with no cooldown", 0],
      ["a strike, once per turn", 1],
    ] as const) {
      const hit = [effect("hurt_enemy", growing)];
      const { skill, note } = askWith(wish, hit, cooldown);
      expect(skill.cooldown, wish).toBe(cooldown);
      expect(skill.effects[0]?.boost).toBeUndefined();
      expect(note).toBe(
        "It doesn't grow with each use, because that needs a longer cooldown.",
      );
    }
  });

  it("keeps growth that the wish asks for, and says what it costs", () => {
    for (const wish of [
      "a no cooldown hit that grows",
      "no cooldown, hits harder every time I use it",
      "a no cooldown punch that gets stronger",
      "a no cooldown punch, stronger each time",
      "a no cooldown punch whose damage increases with each use",
      "no cooldown, the more I use it the stronger it gets",
      "a no cooldown punch that gains power with every use",
      "a no cooldown punch that doubles every time I use it",
      "a no cooldown punch that hits harder and harder",
      "a no cooldown punch that hits harder with every hit",
      "a no cooldown punch that is stronger with each punch",
      "a no cooldown punch, each one stronger than the last",
      "no cooldown punch, stronger after every strike",
      "a no cooldown punch that deals +5 every time it is played",
      "a no cooldown punch that powers up each turn",
      "a no cooldown punch that improves with use",
      "a no cooldown punch that levels up as I use it",
      "a no cooldown punch that becomes more deadly over time",
      "a no cooldown combo punch that does extra damage each time",
      "a no cooldown punch that permanently gains damage",
      "a no cooldown punch that scales",
      "a no cooldown punch, +1 damage whenever I use it",
      "a no cooldown punch that intensifies during the fight",
      "a no cooldown punch that accumulates damage",
      "a growing punch without cooldown",
      "a no cooldown skill that grows",
      "no cooldown, it grows",
      "no cooldown, get stronger",
      "no cooldown growth",
    ]) {
      const { skill, note } = askWith(wish, [effect("hurt_enemy", growing)], 0);
      expect(skill.cooldown, wish).toBe(2);
      expect(skill.effects[0]?.boost).toBe("ramp");
      expect(note).toContain("cooldown you asked for");
    }
    const slow = askWith("a hit", [effect("hurt_enemy", growing)], 2);
    expect(slow.skill.effects[0]?.boost).toBe("ramp");
  });

  it("keeps growth if the skill needs a cooldown anyway", () => {
    const late = effect("hurt_enemy", { ...growing, when: "when_ice_breaks" });
    for (const effects of [
      [effect("freeze_enemy"), effect("hurt_enemy", growing)],
      [late], // The game adds the ice.
    ]) {
      const { skill, note } = askWith("a no cooldown blast", effects, 0);
      expect(skill.cooldown).toBe(2);
      expect(skill.effects.some(({ boost }) => boost === "ramp")).toBe(true);
      expect(note).not.toContain("grow");
    }
  });

  it("always gives a plain attack that deals damage at once", () => {
    const energy = effect("give_energy");
    const strip = effect("break_enemy_armour", {
      when: "each_time_shield_blocks",
    });
    for (const [wish, effects, types] of [
      ["a no cooldown one energy attack", [energy], ["damage"]],
      ["a one energy no cooldown attack", [energy], ["damage"]],
      ["a one energy strong attack, no cooldown", [energy], ["damage"]],
      ["a one energy attack without a cooldown", [energy], ["damage"]],
      ["a one energy, no cooldown attack", [energy], ["damage"]],
      ["an attack with low cooldown", [energy], ["damage"]],
      ["an attack with a normal cooldown", [energy], ["damage"]],
      ["an attack with a cooldown", [energy], ["damage"]],
      ["an attack with a short 1 turn cooldown", [energy], ["damage"]],
      ["hit with a big shield", [energy], ["damage", "shield"]],
      ["an attack with low cost and cooldown", [energy], ["damage"]],
      [
        "a no cooldown attack",
        [effect("hurt_enemy", { when: "two_turns_later" })],
        ["damage"],
      ],
      [
        "a no cooldown attack",
        [effect("hurt_enemy", { boost: "triple_if_enemy_frozen" })],
        ["damage"],
      ],
      ["give me a one energy attack, no cooldown", [energy], ["damage"]],
      ["I'd like a one energy attack, no cooldown", [energy], ["damage"]],
      ["a no-cooldown one-energy attack", [energy], ["damage"]],
      [
        "an attack with no cooldown and a strong shield",
        [effect("shield_hero")],
        ["damage", "shield"],
      ],
      [
        "a no cooldown 1-energy hit",
        [energy, effect("hurt_enemy")],
        ["damage"],
      ],
      [
        "a no cooldown attack with a shield",
        [effect("shield_hero"), strip],
        ["damage", "shield"],
      ],
    ] as const) {
      const { skill, note } = askWith(wish, [...effects], 0);
      expect(skill.cooldown, wish).toBe(0);
      expect(skill.effects.map(({ type }) => type)).toEqual(types);
      expect(skill.effects.every(({ when }) => !when)).toBe(true);
      expect(note).toBe("");
    }
    const plain = buildWish(proposal([energy]), { ...request, wish: "a hit" });
    expect(plain.skill.effects[0]?.type).toBe("damage");
  });

  it("gives an attack and a shield with remarks on cost or cooldown anywhere", () => {
    for (const wish of [
      "a cheap attack with a shield",
      "a low cost attack with a shield",
      "attack with a shield, no cooldown",
      "please attack with a shield",
      "an attack, no cooldown, and a shield",
      "an attack with low cost and no cooldown and a shield",
      "I want a cheap punch with a small shield",
      "no cooldown attack with a shield",
      "a shield and a short cooldown attack",
      "a shield with a low cooldown attack",
      "a shield with no cooldown with an attack",
      "an attack with a low cooldown and a shield",
      "an attack without a cooldown and a shield",
      "an attack for one energy and a shield, no cooldown",
      "a one energy attack and a one energy shield",
      "give me an attack, 1 energy, and a shield",
    ]) {
      for (const word of [
        "hurt_enemy",
        "shield_hero",
        "give_energy",
      ] as const) {
        const { skill } = askWith(wish, [effect(word)], 1);
        expect(
          skill.effects.map(({ type }) => type),
          wish,
        ).toEqual(["damage", "shield"]);
      }
    }
  });

  it("adds no attack or shield that the wish only mentions", () => {
    for (const [wish, word, type] of [
      ["a shield that blocks a big hit", "shield_hero", "shield"],
      ["block a strong attack", "shield_hero", "shield"],
      ["a shield without an attack", "shield_hero", "shield"],
      ["an attack without a shield", "hurt_enemy", "damage"],
      ["a strong attack with no shield", "hurt_enemy", "damage"],
      ["a shield attack", "hurt_enemy", "damage"],
      ["a shield attack with no cooldown", "hurt_enemy", "damage"],
      ["a shield attack, no cooldown", "hurt_enemy", "damage"],
      ["attack with my shield", "hurt_enemy", "damage"],
      ["hit with a big shield", "hurt_enemy", "damage"],
      ["no cooldown, hit with a big shield", "hurt_enemy", "damage"],
    ] as const) {
      const answer = proposal([effect(word)]);
      const { skill } = buildWish(answer, { ...request, wish });
      expect(skill.effects, wish).toMatchObject([{ type }]);
    }
  });

  it("leaves a wish that changes or repeats an attack to the model", () => {
    for (const [wish, word, type] of [
      ["raise my attack", "strengthen_all_attacks", "momentum"],
      ["raise my attack", "strengthen_next_attack", "empower"],
      ["use my attack again", "repeat_last_skill", "echo"],
      ["I want a short attack cooldown", "ready_all_skills", "refresh"],
      ["give me low attack cooldown", "ready_all_skills", "refresh"],
      ["a guard with a strong attack", "summon_ally", "summon"],
      [
        "a skill that can give me strong attack",
        "strengthen_all_attacks",
        "momentum",
      ],
    ] as const) {
      const answer = proposal([effect(word)]);
      const { skill } = buildWish(answer, { ...request, wish });
      expect(
        skill.effects.some((made) => made.type === type),
        wish,
      ).toBe(true);
    }
    const lasting = proposal([effect("hurt_enemy", { when: "every_turn" })]);
    const wish = "attack repeatedly";
    const { skill } = buildWish(lasting, { ...request, wish });
    expect(skill.effects[0]?.when).toBeDefined();
  });

  it("keeps energy that an attack should give", () => {
    const effects = [effect("hurt_enemy"), effect("give_energy")];
    const wish = "a no cooldown attack that gives 1 energy";
    expect(askWith(wish, effects, 0).skill.effects).toMatchObject([
      { type: "damage" },
      { type: "energy" },
    ]);
  });

  it("keeps energy that a shield should give", () => {
    const effects = [effect("shield_hero"), effect("give_energy")];
    for (const [wish, cooldown] of [
      ["a no cooldown shield that gives me energy", 0],
      ["a no cooldown shield that gives me 1 energy", 0],
      ["a no cooldown shield, gain energy", 0],
      ["a shield, more energy, no cooldown", 0],
      ["a shield I can use every turn that gives me energy", 1],
    ] as const) {
      const { skill, note } = askWith(wish, effects, cooldown);
      expect(skill.effects, wish).toMatchObject([
        { type: "shield" },
        { type: "energy" },
      ]);
      expect(note).toContain("cooldown you asked for");
    }
  });

  it("gives a plain shield at once if it can be used all the time", () => {
    for (const effects of [
      [effect("shield_hero", { ...growing, lasts: "whole_fight" })],
      [effect("shield_hero", { when: "every_turn", lasts: "whole_fight" })],
      [effect("shield_hero", { ...growing, when: "each_time_hero_attacks" })],
      [
        effect("shield_hero", {
          when: "each_time_hero_attacks",
          boost: "triple_if_enemy_frozen",
        }),
      ],
      [
        effect("shield_hero", { boost: "more_the_less_health_hero_has" }),
        effect("heal_hero", { when: "each_time_shield_blocks" }),
      ],
    ]) {
      for (const [wish, cooldown] of [
        ["a no cooldown shield", 0],
        ["a shield with no cooldown", 0],
        ["A no-cooldown shield spell!", 0],
        ["a shield I can always use", 0],
        ["a 1 energy shield with no cooldown", 0],
        ["a low cost shield with no cooldown", 0],
        ["a shield, 1 energy, no cooldown", 0],
        ["a shield with 0 cooldown", 0],
        ["a shield with a cooldown of 0", 0],
        ["a shield I can use several times a turn", 0],
        ["a shield I can use whenever I want", 0],
        ["a shield that's always ready", 0],
        ["I'd like a shield with no cooldown", 0],
        ["a short cooldown shield", 1],
        ["a no cooldown shield that blocks one hit", 0],
        ["a no cooldown shield against attacks", 0],
        ["a no cooldown spell that blocks attacks", 0],
        ["a very short cooldown shield", 1],
        ["a shield I can use every turn", 1],
        ["a shield I can raise every round", 1],
        ["a shield I can always use every turn", 1],
        ["a shield, once per turn", 1],
        ["a shield with a cooldown of 1 turn", 1],
      ] as const) {
        const { skill, note } = askWith(wish, effects, cooldown);
        expect(skill.cooldown, wish).toBe(cooldown);
        expect(skill.effects, wish).toEqual([
          { type: "shield", amount: expect.any(Number) },
        ]);
        expect(note).toBe("");
      }
    }
  });

  it("keeps other skills ready if a shield should do that", () => {
    const effects = [effect("shield_hero"), effect("ready_all_skills")];
    for (const wish of [
      "a no cooldown shield that gets my skill ready again",
      "a shield, use my skill again, no cooldown",
    ]) {
      expect(askWith(wish, effects, 0).skill.effects).toMatchObject([
        { type: "shield" },
        { type: "refresh" },
      ]);
    }
  });

  it("keeps an attack that a shield should come with", () => {
    const effects = [effect("shield_hero"), effect("hurt_enemy")];
    for (const [wish, cooldown] of [
      ["a no cooldown skill that blocks and hits", 0],
      ["a no cooldown spell", 0],
      ["no cooldown, block and attack", 0],
      ["a no cooldown shield that blocks then attacks", 0],
      ["a shield I can use every turn that blocks and attacks", 1],
    ] as const) {
      const { skill } = askWith(wish, effects, cooldown);
      expect(skill.effects, wish).toMatchObject([
        { type: "shield" },
        { type: "damage" },
      ]);
    }
  });

  it("keeps a shield that lasts or waits if the wish says more", () => {
    const lasting = effect("shield_hero", { lasts: "whole_fight" });
    const waiting = effect("shield_hero", { when: "each_time_hero_attacks" });
    const forever = { when: "turn", lasts: "fight" };
    for (const [wish, shield, kept, cooldown] of [
      ["no cooldown shield for the whole fight", lasting, forever, 0],
      ["a no cooldown shield every turn", lasting, forever, 0],
      ["a no cooldown passive shield", lasting, forever, 0],
      ["no cooldown, always shielding me", lasting, forever, 0],
      [
        "a shield with a short cooldown that gives me armour every turn",
        lasting,
        forever,
        1,
      ],
      ["a 1 turn cooldown shield, armour every turn", lasting, forever, 1],
      [
        "a no cooldown shield that gives me armour once per turn",
        lasting,
        forever,
        0,
      ],
      ["a no cooldown shield that never fades", lasting, forever, 0],
      [
        "no cooldown, a shield whenever I attack",
        waiting,
        { when: "attack" },
        0,
      ],
      ["no cooldown, my attacks shield me", waiting, { when: "attack" }, 0],
      [
        "a shield I can use when attacking every turn",
        waiting,
        { when: "attack" },
        1,
      ],
    ] as const) {
      const { skill } = askWith(wish, [shield], cooldown);
      expect(skill, wish).toMatchObject({
        cooldown,
        effects: [{ type: "shield", ...kept }],
      });
    }
  });

  it("stays close to what was asked for when it is impossible", () => {
    const wolves = [effect("summon_ally", { when: "when_ice_breaks" })];
    const { skill } = ask(wolves, { cost: 1, cooldown: 0 });
    expect(skill).toMatchObject({ cost: 2, cooldown: 2 });
  });

  it("never keeps only what prepares the point of the wish", () => {
    const freeze = effect("freeze_enemy");
    const wolves = effect("summon_ally", {
      when: "when_ice_breaks",
      weight: 3,
    });
    const crack = effect("hurt_enemy", { when: "when_ice_breaks" });
    for (const effects of [
      [freeze, wolves],
      [freeze, crack, effect("shield_hero")],
    ]) {
      const { skill, note } = ask(effects, { cost: 1, cooldown: 2 });
      expect(skill.effects.some(({ when }) => when === "thaw")).toBe(true);
      expect(note).not.toBe("");
    }
  });

  it("gives a skill without a cooldown as much for health as a basic attack", () => {
    const { shadow } = BASE_SKILLS;
    const pact = ask(
      [effect("hurt_enemy")],
      { cost: 1, cooldown: 0 },
      { drawback: "health" },
    ).skill;
    expect(powerOf(pact.effects)).toBe(powerOf(shadow.effects));
  });

  it("explains what doesn't fit without contradicting itself", () => {
    const curse = effect("curse_enemy", {
      when: "each_time_hero_uses_same_type",
    });
    const { skill, note } = buildWish(proposal([curse]), request, { cost: 1 });
    expect(skill.effects).toHaveLength(2);
    expect(note).toBe(
      "The wish alone can't use all of its power, so it does a bit more. This is too strong for 1 energy, so it costs 3.",
    );
    const freeze = buildWish(proposal([effect("freeze_enemy")]), request, {
      cost: 2,
      cooldown: 0,
    });
    const lost = buildWish(
      proposal([effect("give_energy"), effect("summon_ally")]),
      request,
      { cost: 1, cooldown: 2 },
    );
    expect(lost.note).toBe(
      "Not everything you wished for fits into this skill. What fits can't use all of its power, so it does a bit more.",
    );
    expect(freeze.note).toContain("can't use all of its power");
    expect(freeze.note).not.toContain("too strong");
  });

  it("says when an effect didn't fit", () => {
    const { skill, note } = ask(
      [effect("freeze_enemy", { weight: 3 }), effect("heal_hero")],
      { cost: 1, cooldown: 2 },
    );
    expect(skill.effects).toMatchObject([{ type: "freeze" }]);
    expect(note).toContain("Not everything");
  });

  it("gives no power for waiting if the skill lasts the whole fight", () => {
    const thorns = [
      effect("hurt_enemy", {
        when: "each_time_enemy_hits_hero",
        lasts: "whole_fight",
      }),
    ];
    const short = ask(thorns, { cost: 2, cooldown: 2 }).skill.effects;
    expect(ask(thorns, { cost: 2, cooldown: 4 }).skill.effects).toEqual(short);
  });

  it("never lets a skill for every turn lock the enemy or grow", () => {
    const risky = [
      "momentum",
      "freeze",
      "curse",
      "energy",
      "echo",
      "refresh",
      "stoke",
    ];
    for (const wished of EVERY_EFFECT) {
      for (const cooldown of [0, 1]) {
        const { skill } = ask([wished], { cooldown });
        if (skill.cooldown > 1) continue;
        for (const { type, boost: kept } of skill.effects) {
          expect(risky).not.toContain(type);
          expect(kept).not.toBe("ramp");
        }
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

  it("keeps the growth of a skill that is echoed", () => {
    const boost = "more_each_time_it_is_used";
    const growing = build([effect("hurt_enemy", { boost })], { cost: 1 });
    const again = build([effect("repeat_last_skill")], { name: "Again" });
    let fight = useSkill(fightWith(growing, again), 0);
    fight = endTurn(endTurn(fight));
    const before = fight.enemy.health;
    fight = useSkill(fight, 0);
    const dealt = before - fight.enemy.health;
    // The log shows the echo alone, without the bonus for mixing types.
    expect(useSkill(fight, 1).log).toContain(
      `Again repeats ${growing.name}: ${dealt} damage.`,
    );
  });

  it("heals for what the stolen life really took", () => {
    const drain = build([effect("steal_life")], { name: "Leech" });
    const answer = build(
      [effect("hurt_enemy", { when: "each_time_hero_heals" })],
      { name: "Answer" },
    );
    const start = { ...fightWith(drain, answer), health: 20, energy: 9 };
    const ready = { ...useSkill(start, 1), health: 20, empower: 5 };
    const [stolen] = drain.effects;
    const after = useSkill(ready, 0);
    const amount = (stolen?.amount ?? 0) + 5;
    expect(after.health).toBe(20 + amount);
    expect(after.log.some((line) => line.includes(`${amount} damage`))).toBe(
      true,
    );
  });

  it("destroys the enemy's shield", () => {
    const start = fightWith(build([effect("break_enemy_armour")]));
    const shielded = { ...start, enemy: { ...start.enemy, shield: 9 } };
    expect(useSkill(shielded, 0).enemy.shield).toBe(0);
  });

  it("doubles the burn", () => {
    const skill = build([effect("burn_enemy"), effect("double_the_burn")]);
    const { enemy } = useSkill(fightWith(skill), 0);
    expect(enemy.burns[0]?.amount).toBe((skill.effects[0]?.amount ?? 0) * 2);
  });

  it("makes other skills ready, except those that work once", () => {
    const hit = [effect("hurt_enemy")];
    const start = fightWith(
      build([effect("ready_all_skills")]),
      build(hit, { name: "Hit", cost: 1 }),
      build(hit, { name: "Last Hit", cost: 1, drawback: "once" }),
    );
    let fight: Fight = { ...start, energy: 9 };
    for (const index of [1, 2, 0]) fight = useSkill(fight, index);
    expect(fight.cooldowns[0]).toBeGreaterThan(0);
    expect(fight.cooldowns[1]).toBe(0);
    expect(fight.cooldowns[2]).toBe(Number.POSITIVE_INFINITY);
  });

  it("hits harder the less health the hero has", () => {
    const skill = build([
      effect("hurt_enemy", { boost: "more_the_less_health_hero_has" }),
    ]);
    const start = fightWith(skill);
    const healthy = useSkill(start, 0);
    const hurt = useSkill({ ...start, health: 10 }, 0);
    expect(hurt.enemy.health).toBeLessThan(healthy.enemy.health);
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
  const noTerms = {
    cost_words: "",
    asked_cost: "not_mentioned",
    cooldown_words: "",
    asked_cooldown: "not_mentioned",
  };
  const modelWith = (answer: unknown, terms: object = noTerms): WishModel => ({
    findTerms: async () => ({ answer: terms }),
    grant: async () => ({ answer }),
  });

  it("returns the skill with the model's plan", async () => {
    const model = modelWith(proposal([effect("hurt_enemy")]));
    expect(await grantWish(request, model)).toMatchObject({
      plan: "Wolves leave the ice.",
      skill: { name: "Winter's Pack", cost: 2 },
    });
  });

  it("balances the skill around the cost in the wish", async () => {
    const cheap = {
      ...noTerms,
      cost_words: "Low cost",
      asked_cost: "1_energy",
    };
    const model = modelWith(proposal([effect("hurt_enemy")]), cheap);
    const wish = { ...request, wish: "a low cost hit" };
    expect(await grantWish(wish, model)).toMatchObject({ skill: { cost: 1 } });
    // Words that aren't in the wish are made up.
    expect(await grantWish(request, model)).toMatchObject({
      skill: { cost: 2 },
    });
  });

  it("asks for the design without the words about the cooldown", async () => {
    const slow = {
      ...noTerms,
      cooldown_words: "big cooldown",
      asked_cooldown: "4_turns",
    };
    const asked: string[] = [];
    const model: WishModel = {
      findTerms: async () => ({ answer: slow }),
      grant: async ({ wish }) => {
        asked.push(wish);
        return { answer: proposal([effect("shield_hero")]) };
      },
    };
    const wish = "big cooldown big shield";
    expect(await grantWish({ ...request, wish }, model)).toMatchObject({
      skill: { wish, cooldown: 4 },
    });
    expect(asked).toEqual(["big shield"]);
  });

  it("reports a bad answer", async () => {
    const good = proposal([effect("hurt_enemy")]);
    for (const model of [modelWith({}), modelWith(good, {})]) {
      expect(await grantWish(request, model)).toHaveProperty("problem");
    }
  });
});

import { describe, expect, it } from "vitest";
import type { FailedAnswer } from "./askModel";
import { powerOf } from "./balance";
import { BASE_SKILLS } from "./baseSkills";
import { endTurn, type Fight, startFight, useSkill } from "./fight";
import {
  buildFusion,
  canJoin,
  combineSkills,
  type FusionRequest,
  fuseAllWays,
  fuseSkills,
  fusionPrompt,
  fusionSchema,
  isLink,
} from "./fusion";
import type { Effect, Skill } from "./skill";

const made = (
  name: string,
  effects: readonly Effect[],
  more: Partial<Skill> = {},
): Skill => ({
  name,
  flavour: "",
  types: ["shadow"],
  shape: "bolt",
  cost: 1,
  cooldown: 2,
  effects,
  ...more,
});
const hex = made("Withering Hex", [{ type: "weaken", amount: 4 }]);
const wall = made("Stone Wall", [{ type: "shield", amount: 9 }], {
  types: ["physical"],
});
const bite = made("Bite", [{ type: "damage", amount: 8 }], {
  types: ["nature"],
});
const wolves = made("Wolves", [{ type: "summon", amount: 2 }], {
  types: ["nature"],
});
const request: FusionRequest = {
  parts: [wall, bite],
  others: [BASE_SKILLS.fire],
};

const effect = (word: string, when = "at_once", boost = "none") => ({
  effect: word,
  when,
  boost,
  lasts: "few_turns",
  weight: 2,
});
const biteBack = effect("hurt_enemy", "each_time_shield_blocks");
const shield = effect("shield_hero");
const proposal = (link: object, others: object[], more: object = {}) => ({
  plan: "Each time the shield stops a hit, it bites.",
  types: ["physical", "nature"],
  cost: 2,
  drawback: "none",
  link,
  others,
  extra: "hurt_enemy",
  shape: "shield",
  name: "The Biting Wall",
  flavour: "Stone lips part in the grey wall.",
  ...more,
});
const answer = proposal(biteBack, [shield]);

describe("a link", () => {
  const parts = [wall, bite] as const;

  it("is a part of one skill that the other sets off", () => {
    expect(isLink({ type: "damage", when: "block" }, parts)).toBe(true);
    expect(isLink({ type: "shield", when: "attack" }, parts)).toBe(true);
    // Damage and healing at once is still the damage of the bite.
    expect(isLink({ type: "drain", when: "block" }, parts)).toBe(true);
  });

  it("can also be a part that the other makes stronger", () => {
    expect(isLink({ type: "damage", boost: "spend" }, parts)).toBe(true);
    expect(isLink({ type: "damage", boost: "burning" }, parts)).toBe(false);
  });

  it("is never what one of the skills does alone", () => {
    expect(isLink({ type: "damage" }, parts)).toBe(false);
    expect(isLink({ type: "shield" }, parts)).toBe(false);
    // The bite's own attack is no reason for more damage from the bite.
    expect(isLink({ type: "damage", when: "attack" }, parts)).toBe(false);
    const thorns = made("Thorns", [
      { type: "damage", amount: 6, when: "block" },
    ]);
    const link = { type: "damage", when: "block" } as const;
    expect(isLink(link, [wall, thorns])).toBe(false);
  });

  it("doesn't count damage that waits as an attack", () => {
    const link = { type: "shield", when: "attack" } as const;
    const trap = made("Trap", [{ type: "damage", amount: 9, when: "bloom" }]);
    expect(isLink(link, [wall, trap])).toBe(false);
    expect(isLink(link, [wall, bite])).toBe(true);
  });

  it("needs something that can work together", () => {
    const echo = made("Echo", [{ type: "echo", amount: 1 }]);
    const refresh = made("Breath", [{ type: "refresh", amount: 1 }]);
    expect(canJoin({ parts: [echo, refresh] })).toBe(false);
    expect(canJoin({ parts: [echo, bite] })).toBe(true);
    const basics = Object.values(BASE_SKILLS);
    for (const one of basics) {
      for (const other of basics) {
        if (one === other) continue;
        expect(canJoin({ parts: [one, other] })).toBe(true);
      }
    }
  });
});

describe("a fused skill", () => {
  it("keeps something from both skills and joins them", () => {
    const skill = buildFusion(answer, request);
    expect(skill).toMatchObject({
      name: "The Biting Wall",
      types: ["physical", "nature"],
      byAi: true,
      fused: 1,
    });
    const does = skill.effects.map(({ type, when }) => [type, when]);
    expect(does).toContainEqual(["damage", "block"]);
    expect(does).toContainEqual(["shield", undefined]);
    expect(skill).not.toHaveProperty("wish");
    expect(skill).not.toHaveProperty("trained");
  });

  it("works in a fight, with the hero's own attack or Guard", () => {
    const brace = { effect: "shield_hero", when: "each_time_hero_attacks" };
    const onAttack = buildFusion(
      proposal(effect(brace.effect, brace.when), [effect("hurt_enemy")]),
      request,
    );
    const fightWith = (skill: Skill) =>
      startFight(
        { level: 1, health: 60, skills: [skill, BASE_SKILLS.fire], gear: [] },
        {
          name: "Dummy",
          health: 500,
          moves: [{ name: "Tap", damage: 5, shield: 0 }],
        },
      );
    const braced = endTurn(useSkill(fightWith(onAttack), 0));
    expect(useSkill(braced, 1).shield).toBeGreaterThan(braced.shield);

    const bash = effect("hurt_enemy", "at_once", "more_from_hero_shield");
    const slam = buildFusion(proposal(bash, [shield]), request);
    const plain = fightWith(slam);
    const lost = (fight: Fight) =>
      fight.enemy.health - useSkill(fight, 0).enemy.health;
    expect(lost({ ...plain, shield: 6 })).toBeGreaterThan(lost(plain));
  });

  it("is refused if it only adds the two skills up", () => {
    const sum = proposal(shield, [effect("hurt_enemy")]);
    expect(() => buildFusion(sum, request)).toThrow("Nothing joins");
  });

  it("is refused if a skill or the link gets lost, or something strays in", () => {
    const strays = [effect("burn_enemy"), effect("summon_ally")];
    for (const stray of strays) {
      const odd = proposal(biteBack, [shield, stray]);
      expect(() => buildFusion(odd, request)).toThrow("neither skill");
    }
    const price = { ...answer, drawback: "once" };
    expect(() => buildFusion(price, request)).toThrow("drawback");
    // Only the bite's own attack is left of it, and that isn't something it does.
    const lonely = proposal(
      effect("weaken_enemy", "each_time_hero_attacks"),
      [],
      {
        types: ["shadow"],
        extra: "weaken_enemy",
      },
    );
    const hexed = { ...request, parts: [hex, bite] } as const;
    expect(() => buildFusion(lonely, hexed)).toThrow("skills got lost");
    const copy = { ...answer, name: "stone wall" };
    expect(() => buildFusion(copy, request)).toThrow("name of an old skill");
  });

  it("is refused if it works only once and neither skill did", () => {
    const energy = made("Tinder", [
      { type: "energy", amount: 1, when: "burn" },
      { type: "burn", amount: 3 },
    ]);
    const jab = made("Jab", [
      { type: "damage", amount: 4 },
      { type: "weaken", amount: 1 },
    ]);
    const energyFor = (when: string) => ({
      ...effect("give_energy", when),
      lasts: "whole_fight",
    });
    const huge = proposal(
      energyFor("each_time_enemy_hits_hero"),
      [energyFor("each_time_enemy_burns")],
      { types: ["shadow"] },
    );
    const asked = { ...request, parts: [jab, energy] } as const;
    expect(() => buildFusion(huge, asked)).toThrow("neither skill had");
  });

  it("has a boost from pain as its link only if it costs health", () => {
    const pact = { ...bite, name: "Shadow Pact", drawback: "health" } as const;
    const asked = { ...request, parts: [wall, pact] } as const;
    const brace = effect(
      "shield_hero",
      "at_once",
      "double_if_hero_nearly_dead",
    );
    const free = proposal(brace, [effect("hurt_enemy")]);
    expect(() => buildFusion(free, asked)).toThrow("link got lost");
    const paid = buildFusion({ ...free, drawback: "health" }, asked);
    expect(paid.drawback).toBe("health");
  });

  it("is refused if its own allies or fire are gone too early", () => {
    const flame = made("Flame", [{ type: "burn", amount: 3 }]);
    const others = [BASE_SKILLS.frost];
    const asked = { others, parts: [bite, flame] } as const;
    const doubled = effect("hurt_enemy", "at_once", "double_if_enemy_burns");
    const at = (cost: number) =>
      proposal(doubled, [effect("burn_enemy")], { types: ["nature"], cost });
    const strike = buildFusion(at(2), asked);
    expect(strike.effects[0]?.boost).toBe("burning");
    // With 3 energy it has to wait for three turns, and then the fire is out.
    expect(() => buildFusion(at(3), asked)).toThrow("can't happen");
    const burning = { ...asked, others: [...others, BASE_SKILLS.fire] };
    expect(buildFusion(at(3), burning).effects[0]?.boost).toBe("burning");
  });

  it("has another link than the version before it", () => {
    const again = { ...request, differentFrom: buildFusion(answer, request) };
    const renamed = { ...answer, name: "The Gnawing Wall" };
    expect(() => buildFusion(renamed, again)).toThrow("Nothing joins");
    const brace = effect("shield_hero", "each_time_hero_attacks");
    const other = proposal(brace, [effect("hurt_enemy")], { name: "Iron Jaw" });
    expect(buildFusion(other, again).name).toBe("Iron Jaw");
  });

  it("is stronger than others with its cost, and stronger still with a fused one", () => {
    const once = buildFusion(answer, request);
    const fused = { ...wall, fused: 1 as const };
    const twice = buildFusion(answer, { ...request, parts: [fused, bite] });
    const thrice = buildFusion(answer, {
      ...request,
      parts: [{ ...wall, fused: 2 }, bite],
    });
    // 6 points for each energy, and 1.3 times as many for a cooldown.
    const usual = 6 * 1.3 * once.cost;
    expect(twice.cost).toBe(once.cost);
    expect(powerOf(once.effects) / usual).toBeCloseTo(1.5, 0);
    expect(powerOf(twice.effects) / usual).toBeCloseTo(2, 0);
    expect(twice.fused).toBe(2);
    expect(thrice.effects).toEqual(twice.effects);
  });

  it("stays trained if one of the two was", () => {
    const parts = [wall, { ...bite, trained: true }] as const;
    expect(buildFusion(answer, { ...request, parts }).trained).toBe(true);
  });
});

describe("two skills added up", () => {
  it("do everything that both did, with higher numbers", () => {
    const sum = combineSkills({ parts: [wall, bite], others: [] });
    expect(sum).toMatchObject({ types: ["physical", "nature"], cost: 2 });
    expect(sum.effects.map(({ type }) => type)).toEqual(["shield", "damage"]);
    expect(sum.effects[0]?.amount).toBeGreaterThan(9);
    expect(sum.effects[1]?.amount).toBeGreaterThan(8);
    expect(sum.fused).toBe(1);
    expect(sum).not.toHaveProperty("byAi");
  });

  it("put the same effect together, and keep the price and the practice", () => {
    const oath = { ...bite, drawback: "once", trained: true } as const;
    const sum = combineSkills({
      parts: [oath, made("Claw", bite.effects)],
      others: [],
    });
    expect(sum.effects).toHaveLength(1);
    expect(sum.effects[0]?.amount).toBeGreaterThan(16);
    expect(sum).toMatchObject({ drawback: "once", trained: true });
  });

  it("wait as long as the slower one, but no longer than any new skill", () => {
    const slow = { ...bite, cooldown: 4 };
    expect(combineSkills({ parts: [wall, slow], others: [] }).cooldown).toBe(4);
    expect(
      combineSkills({ parts: [wall, { ...bite, cooldown: 6 }], others: [] })
        .cooldown,
    ).toBe(4);
  });

  it("don't promise growth to a skill that works once", () => {
    const blade = made("Rising Blade", [
      { type: "damage", amount: 5, boost: "ramp" },
    ]);
    const oath = made("Last Oath", [{ type: "heal", amount: 14 }], {
      drawback: "once",
    });
    const sum = combineSkills({ parts: [blade, oath], others: [] });
    expect(sum.effects.map(({ boost }) => boost)).toEqual([
      undefined,
      undefined,
    ]);
  });

  it("only promise a boost that can happen", () => {
    const ice = made("Ice", [{ type: "freeze", amount: 1 }]);
    const shatter = made("Shatter", [
      { type: "damage", amount: 6, boost: "frozen" },
    ]);
    const plansOf = (parts: FusionRequest["parts"], others: Skill[] = []) =>
      combineSkills({ parts, others }).effects.map(
        ({ amount: _, ...plan }) => plan,
      );
    // The skill's own ice comes too late, but it breaks later.
    expect(plansOf([ice, shatter])).toEqual([
      { type: "freeze" },
      { type: "damage", when: "thaw" },
    ]);
    const triples = { type: "damage", boost: "frozen" };
    expect(plansOf([ice, shatter], [ice])).toContainEqual(triples);

    const flame = made("Flame", [{ type: "burn", amount: 3 }]);
    const pyre = made("Pyre", [
      { type: "damage", amount: 6, boost: "burning" },
    ]);
    const doubles = { type: "damage", boost: "burning" };
    // The next use comes while the enemy still burns.
    expect(plansOf([flame, pyre])).toContainEqual(doubles);
    const once = { ...pyre, drawback: "once" } as const;
    expect(plansOf([flame, once])).toContainEqual({ type: "damage" });
    const slow = { ...pyre, cooldown: 3 };
    expect(plansOf([flame, slow])).toContainEqual({ type: "damage" });
    expect(plansOf([flame, slow], [flame])).toContainEqual(doubles);
    // A burn for the whole fight is still there.
    const blaze = made("Blaze", [{ type: "burn", amount: 1, lasts: "fight" }]);
    expect(plansOf([blaze, slow])).toContainEqual(doubles);
    expect(plansOf([blaze, once])).toContainEqual({ type: "damage" });
  });

  it("keep a boost from allies only if they stay long enough", () => {
    const call = (amount: number) => made("Call", [{ type: "summon", amount }]);
    const swarm = (cooldown: number) =>
      made("Swarm", [{ type: "damage", amount: 6, boost: "pack" }], {
        cooldown,
      });
    const boostWith = (turns: number, cooldown: number) =>
      combineSkills({
        parts: [call(turns), swarm(cooldown)],
        others: [],
      }).effects.find(({ type }) => type === "damage")?.boost;
    expect(boostWith(2, 2)).toBeUndefined();
    expect(boostWith(3, 2)).toBe("pack");
    expect(boostWith(4, 3)).toBe("pack");
  });

  it("have a name that no other skill of the hero has", () => {
    const named = (name: string) => made(name, bite.effects);
    const parts = [named("Frost Trap"), named("Shatter Lance")] as const;
    const nameWith = (...others: string[]) =>
      combineSkills({ parts, others: others.map(named) }).name;
    expect(nameWith()).toBe("Frost Lance");
    expect(nameWith("Frost Lance")).toBe("Shatter Trap");
    expect(nameWith("Frost Lance", "shatter trap")).toBe("Greater Frost Lance");
  });

  it("keep a type that another skill of the hero can set off", () => {
    const gale = made("Cold Gale", bite.effects, { types: ["frost", "storm"] });
    const echoes = made(
      "Dark Echoes",
      [{ type: "damage", amount: 3, when: "skill" }],
      { types: ["shadow", "fire"] },
    );
    const others = [BASE_SKILLS.fire];
    const sum = combineSkills({ parts: [gale, echoes], others });
    expect(sum.types).toContain("fire");
    expect(sum.types).toHaveLength(3);
    // If they share none, one of the hero's joins them.
    const dark = { ...echoes, types: ["shadow"] } as const;
    expect(combineSkills({ parts: [hex, dark], others }).types).toEqual([
      "shadow",
      "fire",
    ]);
    expect(combineSkills({ parts: [hex, wall], others }).types).toEqual([
      "shadow",
      "physical",
    ]);
  });

  it("get cheaper if there is no number to raise", () => {
    const call = combineSkills({
      parts: [wolves, made("Echo", [{ type: "echo", amount: 1 }])],
      others: [],
    });
    expect(call).toMatchObject({ cost: 1, shape: "summon" });
  });
});

describe("the three options", () => {
  const brace = proposal(
    effect("shield_hero", "each_time_hero_attacks"),
    [effect("hurt_enemy")],
    { name: "Iron Jaw" },
  );
  const run = async (
    answers: unknown[],
    earlier: readonly Skill[] = [],
    isWanted = () => true,
  ) => {
    const options: Skill[] = [];
    const problem = await fuseAllWays(
      request,
      {
        fuse: async () => {
          if (answers.length === 0) throw new Error("Failed to fetch");
          return { answer: answers.shift() };
        },
      },
      {
        made: earlier,
        onMade: (skill) => options.push(skill),
        onFailure: () => {},
        isWanted,
      },
    );
    return { problem, options, names: options.map(({ name }) => name) };
  };
  const sum = combineSkills(request).name;

  it("are both added up, and two different versions by the model", async () => {
    // The second answer repeats the first link, so the model is asked again.
    const { problem, names } = await run([answer, answer, brace]);
    expect(problem).toBeUndefined();
    expect(names).toEqual([sum, "The Biting Wall", "Iron Jaw"]);
  });

  it("start with the one that needs no model, and go on later", async () => {
    const gone = await run([]);
    expect(gone.names).toEqual([sum]);
    expect(gone.problem).toContain("Failed to fetch");
    const rest = await run([answer, brace], gone.options);
    expect(rest.names).toEqual(["The Biting Wall", "Iron Jaw"]);
  });

  it("stop when the player took one", async () => {
    expect((await run([answer], [], () => false)).names).toEqual([sum]);
  });
});

/** Every answer that the schema allows for the link. */
function linksOf(asked: FusionRequest) {
  return fusionSchema(asked).properties.link.anyOf.flatMap(({ properties }) =>
    properties.effect.enum.flatMap((word) =>
      properties.when.enum.flatMap((when) =>
        properties.boost.enum.map((boost) => effect(word, when, boost)),
      ),
    ),
  );
}

describe("the model", () => {
  it("can only pick links that the game accepts", () => {
    const pairs = [
      [wall, bite],
      [hex, wolves],
      [wolves, bite],
      [BASE_SKILLS.storm, BASE_SKILLS.nature],
    ] as const;
    for (const parts of pairs) {
      const asked = { ...request, parts };
      const links = linksOf(asked);
      expect(links.length).toBeGreaterThan(0);
      for (const link of links) {
        const read = proposal(link, [], { types: [...parts[0].types] });
        try {
          expect(buildFusion(read, asked).fused).toBe(1);
        } catch (error) {
          // It can still leave one of the two out, or come too late for its own
          // allies, and is asked again.
          expect(String(error)).toMatch(/got lost|can't happen/);
        }
      }
    }
  });

  it("reads both skills in the words it answers with, and the version before", () => {
    const prompt = fusionPrompt({
      ...request,
      differentFrom: { ...bite, name: "First Try" },
    });
    expect(prompt).toContain("- Stone Wall (physical): shield_hero at_once");
    expect(prompt).toContain("- Bite (nature): hurt_enemy at_once");
    expect(prompt).toMatch(/clearly different one:\n- First Try .*$/);
    // The basic storm attack has a boost that the model has no word for.
    const storm = fusionPrompt({ ...request, parts: [BASE_SKILLS.storm, hex] });
    expect(storm).not.toContain("undefined");
  });

  it("is asked again when its answer only adds the skills up", async () => {
    const answers = [proposal(shield, [effect("hurt_enemy")]), answer];
    const failures: FailedAnswer<"fusion">[] = [];
    const result = await fuseSkills(
      request,
      { fuse: async () => ({ answer: answers.shift() }) },
      (failure) => failures.push(failure),
    );
    expect(result).toHaveProperty("skill.name", "The Biting Wall");
    expect(failures).toHaveLength(1);
  });

  it("costs the player nothing when it is gone or keeps failing", async () => {
    const gone = await fuseSkills(
      request,
      { fuse: () => Promise.reject(new Error("Failed to fetch")) },
      () => {},
    );
    expect(gone).toHaveProperty(
      "problem",
      expect.stringContaining("Failed to fetch"),
    );
    let asked = 0;
    const bad = async () => {
      asked++;
      return { answer: {} };
    };
    expect(await fuseSkills(request, { fuse: bad }, () => {})).toHaveProperty(
      "problem",
    );
    expect(asked).toBe(3);
  });
});

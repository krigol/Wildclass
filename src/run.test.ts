import { describe, expect, it } from "vitest";
import { actPlan, LAST_ACT } from "./acts";
import { effectsAt } from "./balance";
import { BASE_SKILLS } from "./baseSkills";
import { EVENTS, type EventChoice } from "./events";
import { fakeModel, NO_RESCUE } from "./fakeModel";
import { maxHealth } from "./fight";
import type { Gear } from "./gear";
import { IDEAS } from "./ideas";
import type { TypeMix } from "./levelUp";
import type { Path, Stop } from "./path";
import {
  applyResult,
  type Choice,
  canLevelUp,
  canReplace,
  canTrain,
  currentStop,
  dropsGear,
  experienceLeft,
  experienceLimit,
  finishFight,
  fuse,
  fusionProblem,
  fusionRequest,
  hasFusion,
  hasQuietFights,
  isActDone,
  levelUp,
  levelUpChoices,
  MAX_LEVEL,
  MAX_SKILLS,
  nextAct,
  nextStops,
  type Run,
  repeatableOffer,
  rest,
  rollResult,
  startRun,
  startStopFight,
  swallow,
  train,
  travel,
} from "./run";
import {
  isAttack,
  isBasic,
  type Skill,
  type SpellClass,
  type Trigger,
} from "./skill";
import type { SkillModel, SkillRequest } from "./skillMaker";

const fake = fakeModel(() => 0);
const start = startRun(["physical", "frost"], () => 0);
const { physical: strike, frost: iceSpike, holy } = BASE_SKILLS;

/** The run after a fight in which each turn used these skills. */
function afterTurns(...turns: Skill[][]): Run {
  const run = travel(start, 0);
  const fight = startStopFight(run);
  return finishFight(run, {
    ...fight,
    health: 20,
    turns: turns.map((used) => ({ ready: fight.skills, used })),
  });
}

const onlyStrikes = afterTurns([strike], [strike], [strike], [strike]);
const mostlyStrikes = afterTurns(
  [strike],
  [strike, iceSpike],
  [strike],
  [strike],
);

const withHealth = (health: number): Run => ({
  ...start,
  hero: { ...start.hero, health },
});

describe("a run", () => {
  it("needs two different starting types", () => {
    const random = () => 0;
    expect(() => startRun(["fire"], random)).toThrow(RangeError);
    expect(() => startRun(["fire", "fire"], random)).toThrow(RangeError);
    expect(() => startRun(["fire", "fire", "frost"], random)).toThrow(
      RangeError,
    );
  });

  it("can start with skills from earlier runs", () => {
    const quick: Skill = { ...strike, name: "Quick", cooldown: 2 };
    const slow: Skill = { ...iceSpike, name: "Slow", cooldown: 3 };
    const random = () => 0;
    expect(startRun([quick, "holy"], random).hero.skills).toEqual([
      quick,
      holy,
    ]);
    // Two skills with a cooldown bring the first one's basic attack.
    expect(startRun([slow, quick], random).hero.skills).toEqual([
      iceSpike,
      slow,
      quick,
    ]);
    expect(() => startRun([slow, slow], random)).toThrow(RangeError);
  });

  it("recovers a little health and gains experience after a fight", () => {
    expect(onlyStrikes.hero.health).toBe(
      20 + maxHealth({ level: 1, gear: [] }) / 10,
    );
    expect(onlyStrikes.experience).toBe(1);
  });

  it("gives more experience for an elite", () => {
    const path: Path = [[{ place: "elite", enemy: "ogre", next: [] }]];
    const run = travel({ ...start, path }, 0);
    expect(finishFight(run, startStopFight(run)).experience).toBe(2);
  });
});

describe("travelling", () => {
  const path: Path = [
    [
      { place: "fight", enemy: "wolf", next: [1] },
      { place: "fight", enemy: "witch", next: [0, 1] },
    ],
    [
      { place: "rest", next: [] },
      { place: "fight", enemy: "wolf", next: [] },
    ],
  ];
  const run = { ...start, path };

  it("starts anywhere in the first step, then follows the roads", () => {
    expect(nextStops(run).map(({ index }) => index)).toEqual([0, 1]);
    const first = travel(run, 0);
    expect(nextStops(first)).toEqual([{ step: 1, index: 1 }]);
    expect(() => travel(first, 0)).toThrow(RangeError);
  });

  it("meets stronger enemies in later steps", () => {
    const early = travel(run, 0);
    const late = travel(early, 1);
    expect(startStopFight(late).enemy.health).toBeGreaterThan(
      startStopFight(early).enemy.health,
    );
    expect(() => startStopFight(travel(travel(run, 1), 0))).toThrow(RangeError);
  });
});

describe("rests, training and events", () => {
  it("recovers 40% of full health, but never more than full", () => {
    expect(rest(withHealth(10)).hero.health).toBe(
      10 + maxHealth({ level: 1, gear: [] }) * 0.4,
    );
    expect(rest(withHealth(59)).hero.health).toBe(
      maxHealth({ level: 1, gear: [] }),
    );
  });

  it("makes a trained skill 25% stronger, once", () => {
    const run = train(start, 0);
    const [trained] = run.hero.skills;
    expect(trained && effectsAt(trained, 1)[0]?.amount).toBe(5);
    expect(effectsAt(strike, 1)[0]?.amount).toBe(4);
    expect(() => train(run, 0)).toThrow(RangeError);
    expect(() => train(run, 9)).toThrow(RangeError);
  });

  it("always makes a trained skill stronger, even with small amounts", () => {
    const small: Skill = {
      ...holy,
      effects: [{ type: "heal", amount: 2 }],
    };
    for (let level = 1; level <= MAX_LEVEL; level++) {
      const amountOf = (skill: Skill) => effectsAt(skill, level)[0]?.amount;
      expect(amountOf({ ...small, trained: true })).toBeGreaterThan(
        amountOf(small) ?? 0,
      );
    }
  });

  it("can't train a skill with nothing to make stronger", () => {
    const freeze: Skill = {
      ...iceSpike,
      effects: [{ type: "freeze", amount: 1 }],
    };
    expect(canTrain(freeze)).toBe(false);
  });

  it("never kills the hero with an event", () => {
    expect(applyResult(withHealth(3), { health: -0.5 }).hero.health).toBe(1);
  });

  it("gives an event's experience", () => {
    expect(applyResult(start, { experience: 1 }).experience).toBe(1);
  });

  it("can roll every result of a gamble", () => {
    const [good, bad] = [{ health: 0.4 }, { health: -0.15 }];
    const choice = { label: "Try", results: [good, bad] } as const;
    expect(rollResult(choice, () => 0)).toBe(good);
    expect(rollResult(choice, () => 0.99)).toBe(bad);
  });
});

describe("levelling up", () => {
  it("needs 1, 2, 3, 5 and 7 experience in the first act", () => {
    const levels = [0, 1, 2, 3, 4, 5, 6, 7, 20].map((experience) => {
      let run: Run = { ...start, experience };
      while (canLevelUp(run)) run = levelUp(run);
      return run.hero.level;
    });
    expect(levels).toEqual([1, 2, 3, 4, 4, 5, 5, 6, 6]);
  });

  it("says how much experience is missing", () => {
    const hero = { ...start.hero, level: 4 };
    expect(experienceLeft({ ...start, hero, experience: 3 })).toBe(2);
    const best = { ...hero, level: 6 };
    expect(experienceLeft({ ...start, hero: best })).toBeUndefined();
  });

  it("learns the skill and gains the new level's health", () => {
    const { hero } = levelUp(onlyStrikes, holy);
    expect(hero.level).toBe(2);
    expect(hero.health - onlyStrikes.hero.health).toBe(
      maxHealth({ level: 2, gear: [] }) - maxHealth({ level: 1, gear: [] }),
    );
    expect(hero.skills).toEqual([strike, iceSpike, holy]);
  });

  it("replaces a skill when all slots are full", () => {
    const slow: Skill = { ...holy, cooldown: 2 };
    const skills = [strike, ...Array(MAX_SKILLS - 1).fill(slow)];
    const full: Run = { ...start, hero: { ...start.hero, skills } };
    expect(() => levelUp(full, iceSpike)).toThrow(RangeError);
    expect(levelUp(full, iceSpike, 2).hero.skills).toEqual(
      skills.with(2, iceSpike),
    );
    // Strike is the only basic attack.
    expect(canReplace(full, 0, slow)).toBe(false);
    // Another attack that is always ready does as well.
    const quick: Skill = { ...holy, name: "Quick Vow", byAi: true };
    expect(canReplace(full, 0, quick)).toBe(true);
    const calm: Skill = { ...quick, effects: [{ type: "heal", amount: 6 }] };
    for (const other of [
      calm,
      { ...quick, cost: 2 },
      { ...quick, drawback: "once" as const },
    ]) {
      expect(canReplace(full, 0, other)).toBe(false);
    }
    expect(canReplace(full, 0, iceSpike)).toBe(true);
    expect(() => levelUp(full, slow, 0)).toThrow(RangeError);
    // The new skill can also be left behind.
    expect(levelUp(full).hero.skills).toEqual(skills);
  });

  it("fuses two skills once every place was taken", () => {
    const slow = ["Ice", "Oath", "Root", "Hex", "Pyre"].map(
      (name): Skill => ({ ...holy, name, cooldown: 1 }),
    );
    const skills = [strike, ...slow];
    const full: Run = { ...start, hero: { ...start.hero, skills } };
    const fused: Skill = { ...holy, name: "New", cooldown: 1, fused: 1 };
    expect(hasFusion(onlyStrikes)).toBe(false);
    expect(() => fuse(onlyStrikes, [0, 1], fused)).toThrow(RangeError);

    const after = fuse(full, [2, 4], fused);
    expect(after.hero.level).toBe(full.hero.level + 1);
    expect(after.hero.health).toBe(levelUp(full).hero.health);
    expect(after.hero.skills.map(({ name }) => name)).toEqual([
      strike.name,
      "Ice",
      "New",
      "Root",
      "Pyre",
    ]);
    // With a place free, the next level can bring another fusion or a new skill.
    expect(hasFusion(after)).toBe(true);
    expect(fuse(after, [1, 2], fused).hero.skills).toHaveLength(4);
    expect(levelUp(after, iceSpike).hero.skills).toHaveLength(MAX_SKILLS);

    // Strike is the only basic attack, and nothing goes with itself.
    expect(fusionProblem(full, [0, 1])).toBe("Only basic attack");
    expect(() => fuse(full, [1, 0], fused)).toThrow(RangeError);
    expect(() => fuse(full, [1, 1], fused)).toThrow(RangeError);
    expect(fusionRequest(full, [2, 4])).toEqual({
      parts: [slow[1], slow[3]],
      others: [strike, slow[0], slow[2], slow[4]],
    });
  });
});

describe("level-up choices", () => {
  it("offers three playable skills", async () => {
    const choices = await levelUpChoices(
      mostlyStrikes,
      fake,
      () => 0,
      NO_RESCUE,
    );
    expect(choices.map((choice) => choice.kind)).toEqual([
      "strengthen",
      "twist",
      "new",
    ]);
    const [strengthen, twist, fresh] = choices.map(({ made }) => made.skill);
    expect(strengthen?.types).toEqual(["physical"]);
    expect(twist?.types).toEqual(["physical", "frost"]);
    expect(fresh?.types).toEqual(["fire", "physical"]);
  });

  it("makes Twist a different skill when it keeps the same types", async () => {
    const choices = await levelUpChoices(onlyStrikes, fake, () => 0, NO_RESCUE);
    const [strengthen, twist] = choices.map(({ made }) => made.skill);
    expect(twist?.types).toEqual(strengthen?.types);
    expect(twist?.name).not.toBe(strengthen?.name);
    expect(twist?.shape).not.toBe(strengthen?.shape);
  });

  it("gives Strengthen and Twist different ideas, Twist's from the rare type", async () => {
    const [strengthen, twist] = await levelUpChoices(
      mostlyStrikes,
      fake,
      () => 0,
      NO_RESCUE,
    );
    const typesOf = (choice?: Choice) =>
      IDEAS.find(({ id }) => id === choice?.made.skill.idea)?.types;
    expect(typesOf(strengthen)).toEqual(["physical"]);
    expect(typesOf(twist)).toEqual(["frost"]);
  });

  it("gives each choice an idea from another type when both have the same types", async () => {
    const both = afterTurns([strike, iceSpike], [strike, iceSpike]);
    for (let roll = 0; roll < 1; roll += 0.05) {
      const choices = await levelUpChoices(both, fake, () => roll, NO_RESCUE);
      const skills = choices.slice(0, 2).map(({ made }) => made.skill);
      const ideas = skills.map(
        ({ idea }) => IDEAS.find(({ id }) => id === idea)?.types,
      );
      expect(ideas).toEqual(skills.map(({ types }) => [types[0]]));
      expect(skills[0]?.types[0]).not.toBe(skills[1]?.types[0]);
    }
  });

  it("takes the third idea from the new type", async () => {
    for (let roll = 0; roll < 1; roll += 0.05) {
      // The same roll for every pick would match the type and the idea by chance.
      let calls = 0;
      const random = () => (calls++ % 2 === 0 ? roll : 0.99 - roll);
      const choices = await levelUpChoices(
        onlyStrikes,
        fake,
        random,
        NO_RESCUE,
      );
      const { types, idea } = choices[2]?.made.skill ?? {};
      expect(types?.[1]).toBe("physical");
      expect(IDEAS.find(({ id }) => id === idea)?.types).toContain(types?.[0]);
    }
  });

  it("offers a hero with expensive skills cheap ones", async () => {
    const heavy: Skill = { ...strike, cost: 3, cooldown: 3 };
    const { hero, usage } = onlyStrikes;
    const run = {
      hero: { ...hero, skills: [...hero.skills, heavy, { ...heavy, cost: 2 }] },
      usage,
    };
    const [strengthen] = await levelUpChoices(run, fake, () => 0.99, NO_RESCUE);
    expect(strengthen?.made.skill.cost).toBe(1);
  });

  it("gives Strengthen and Twist different costs when the idea allows it", async () => {
    let sameStart = 0;
    for (let roll = 0; roll < 1; roll += 0.05) {
      const choices = await levelUpChoices(
        mostlyStrikes,
        fake,
        () => roll,
        NO_RESCUE,
      );
      const [strengthen, twist] = choices.map(({ made }) => made.skill);
      const idea = IDEAS.find(({ id }) => id === twist?.idea);
      if (!idea || idea.minCost === idea.maxCost) continue;
      expect(twist?.cost).not.toBe(strengthen?.cost);
      if (idea.minCost === strengthen?.cost) sameStart++;
    }
    // Otherwise the costs could differ by chance.
    expect(sameStart).toBeGreaterThan(0);
  });

  it("doesn't offer another health price to a hero who can't heal", async () => {
    const requests: SkillRequest[] = [];
    const model: SkillModel = {
      propose: async (request) => {
        requests.push(request);
        return fake.propose(request);
      },
    };
    const bolt: Skill = { ...BASE_SKILLS.storm, drawback: "health" };
    const run = travel(
      startRun(["physical", "storm"], () => 0),
      0,
    );
    const fight = startStopFight(run);
    const { hero, usage } = finishFight(run, {
      ...fight,
      turns: [{ ready: fight.skills, used: [strike, bolt] }],
    });
    const costly = { ...hero, skills: [strike, bolt] };
    await levelUpChoices({ hero: costly, usage }, model, () => 0, NO_RESCUE);
    expect(requests.map(({ direction }) => direction.drawbacks)).toEqual([
      ["once"],
      ["once"],
      ["once"],
    ]);
  });

  describe("without a cooldown", () => {
    const waiting = (when: Trigger, type: SpellClass = "storm"): Skill => ({
      ...BASE_SKILLS[type],
      cooldown: 2,
      effects: [{ type: "damage", amount: 3, when }],
    });
    const mixes: TypeMix[] = [["fire"], ["fire", "storm"], ["frost", "fire"]];
    const offerFor = (level: number, skills: Skill[], roll = 0) =>
      repeatableOffer({ ...start.hero, level, skills }, mixes, () => roll);

    it("comes at every second level", () => {
      expect(offerFor(3, [strike])).toBeUndefined();
      expect(offerFor(4, [strike])).toBe(mixes[0]);
      expect(offerFor(4, [strike], 0.99)).toBe(mixes[2]);
    });

    it("comes at every level that has one to set off a waiting effect", () => {
      for (const roll of [0, 0.99]) {
        expect(offerFor(3, [waiting("skill")], roll)).toBe(mixes[1]);
        expect(offerFor(4, [waiting("skill")], roll)).toBe(mixes[1]);
      }
      expect(offerFor(3, [waiting("attack")], 0.99)).toBe(mixes[2]);
      // Nothing here has the type, and hits by the enemy need no skill.
      expect(offerFor(3, [waiting("skill", "holy")])).toBeUndefined();
      expect(offerFor(3, [waiting("hit")])).toBeUndefined();
    });

    it("counts what waits in a core", () => {
      const { effects, types } = waiting("skill");
      const core: Gear = { name: "", flavour: "", types, health: 0, effects };
      const hero = { ...start.hero, level: 3, gear: [core] };
      expect(repeatableOffer(hero, mixes, () => 0)).toBe(mixes[1]);
    });

    it("is one attack for 1 energy, beside two other offers", async () => {
      for (let roll = 0; roll < 1; roll += 0.05) {
        const hero = { ...mostlyStrikes.hero, level: 2 };
        const choices = await levelUpChoices(
          { ...mostlyStrikes, hero },
          fake,
          () => roll,
          NO_RESCUE,
        );
        const skills = choices.map(({ made }) => made.skill);
        const ready = skills.filter(({ cooldown }) => cooldown === 0);
        expect(skills).toHaveLength(3);
        expect(ready).toHaveLength(1);
        expect(ready[0]?.cost).toBe(1);
        expect(ready.every(isAttack)).toBe(true);
        expect(ready.some(isBasic)).toBe(false);
      }
    });
  });

  it("asks the model for every choice", async () => {
    const requests: SkillRequest[] = [];
    const model: SkillModel = {
      propose: async (request) => {
        requests.push(request);
        return fake.propose(request);
      },
    };
    await levelUpChoices(onlyStrikes, model, () => 0, NO_RESCUE);
    expect(requests.map((request) => request.goal)).toEqual([
      "strengthen",
      "twist",
      "new",
    ]);
    // Frost was never used, so its name must not reach the model.
    expect(requests[0]?.avoidNames).toEqual(["Strike"]);
    expect(requests[1]?.avoidNames).toHaveLength(2);
    expect(requests[2]?.avoidNames).toHaveLength(3);
  });
});

describe("gear", () => {
  const piece: Gear = {
    name: "Iron Tooth",
    flavour: "It turns.",
    types: ["frost"],
    health: 12,
    effects: [],
  };

  /** The steps that bring gear, when the hero wins and levels up on this route. */
  const dropsOn = (act: number, places: ("fight" | "elite" | "rest")[]) => {
    const path: Path = places.map((place) => [
      place === "rest"
        ? { place, next: [0] }
        : { place, enemy: "wolf", next: [0] },
    ]);
    let run: Run = {
      ...start,
      act,
      path,
      experience: experienceLimit(act - 1),
    };
    while (canLevelUp(run)) run = levelUp(run);
    const drops: number[] = [];
    places.forEach((place, index) => {
      run = travel(run, 0);
      if (place === "rest") return;
      run = finishFight(run, startStopFight(run));
      if (dropsGear(run)) {
        drops.push(index + 1);
        run = swallow(run, piece);
      }
      while (canLevelUp(run)) run = levelUp(run);
    });
    return drops;
  };

  it("first drops from a fight without a level-up", () => {
    const fights = Array.from({ length: 8 }, () => "fight" as const);
    expect(dropsOn(1, fights)).toEqual([4]);
    expect(dropsOn(1, ["fight", "fight", "rest", "fight", "fight"])).toEqual([
      5,
    ]);
  });

  it("drops once from a normal fight on random routes, never with a level", () => {
    let state = 1;
    const random = () => {
      state = (state * 16807) % 2147483647;
      return state / 2147483647;
    };
    const pick = <T>(list: readonly T[]) =>
      list[Math.floor(random() * list.length)];
    for (let count = 0; count < 1000; count++) {
      let run = startRun(["physical", "frost"], random);
      let drops = 0;
      while (currentStop(run)?.place !== "boss") {
        run = travel(run, pick(nextStops(run))?.index ?? 0);
        const stop = currentStop(run);
        if (stop?.place === "event") {
          const choice = pick<EventChoice>(EVENTS[stop.event].choices);
          if (choice) run = applyResult(run, rollResult(choice, random));
        } else if (stop?.place === "fight" || stop?.place === "elite") {
          run = finishFight(run, startStopFight(run));
          if (dropsGear(run)) {
            run = swallow(run, piece);
            if (stop.place === "fight") {
              expect(canLevelUp(run)).toBe(false);
              drops++;
            }
          }
        }
        while (canLevelUp(run)) run = levelUp(run);
      }
      expect(drops).toBe(1);
    }
  });

  it("needs a fight without a level-up on every route of the first act", () => {
    const planOf = (...places: Stop["place"][]) =>
      places.map((place, index) => [
        { place, next: index < places.length - 1 ? [0] : [] },
      ]);
    expect(hasQuietFights(planOf("fight", "fight", "fight", "fight"))).toBe(
      true,
    );
    expect(
      hasQuietFights(planOf("fight", "fight", "fight", "elite", "elite")),
    ).toBe(false);
    // The event can give experience, and then the last fight brings a level.
    expect(
      hasQuietFights(planOf("fight", "fight", "fight", "event", "fight")),
    ).toBe(false);
  });

  it("drops from every elite, beside the one from a normal fight", () => {
    expect(
      dropsOn(1, ["fight", "fight", "rest", "elite", "fight", "fight"]),
    ).toEqual([4, 6]);
    expect(dropsOn(1, ["fight", "fight", "fight", "fight", "elite"])).toEqual([
      4, 5,
    ]);
  });

  it("drops from the fight in step 2 of the later acts", () => {
    for (const act of [2, 3]) {
      expect(dropsOn(act, ["fight", "fight", "fight", "fight"])).toEqual([2]);
      expect(dropsOn(act, ["fight", "rest", "fight", "elite"])).toEqual([4]);
    }
  });

  it("stays through a level-up and brings health", () => {
    const fed = swallow(withHealth(40), piece);
    expect(fed.hero.health).toBe(52);
    const grown = levelUp(fed);
    expect(grown.hero.gear).toEqual([piece]);
    expect(grown.hero.health).toBe(62);
    expect(maxHealth(grown.hero)).toBe(82);
  });

  it("goes into every fight", () => {
    const run = travel(swallow(start, piece), 0);
    expect(startStopFight(run).gear).toEqual([piece]);
  });
});

describe("the next act", () => {
  const bossPath: Path = [[{ place: "boss", enemy: "reeve", next: [] }]];
  const beaten: Run = {
    ...travel({ ...withHealth(7), path: bossPath }, 0),
    experience: 11,
  };

  it("follows an act's boss, with full health and a new path", () => {
    expect(isActDone(beaten)).toBe(true);
    const next = nextAct(beaten, () => 0);
    expect(next).toMatchObject({ act: 2, route: [], experience: 7 });
    expect(next.hero.health).toBe(maxHealth(next.hero));
    const [first] = next.path[0] ?? [];
    expect(first && "enemy" in first && first.enemy).toBeOneOf([
      ...actPlan(2).enemies,
    ]);
    expect(nextStops(next)).toHaveLength(2);
  });

  it("doesn't come early, or after the last act", () => {
    expect(() => nextAct(start, () => 0)).toThrow(RangeError);
    const last = { ...beaten, act: LAST_ACT };
    expect(isActDone(last)).toBe(false);
    expect(() => nextAct(last, () => 0)).toThrow(RangeError);
  });

  it("brings gear from every boss but the last", () => {
    expect(dropsGear(beaten)).toBe(true);
    expect(dropsGear({ ...beaten, act: LAST_ACT })).toBe(false);
  });

  it("has its own levels, which the act before can't reach", () => {
    const levelIn = (act: number, experience: number) => {
      let run: Run = { ...start, act, experience };
      while (canLevelUp(run)) run = levelUp(run);
      return run.hero.level;
    };
    expect(levelIn(1, 20)).toBe(6);
    expect(levelIn(2, 8)).toBe(7);
    expect(levelIn(2, 14)).toBe(11);
    const best = { ...start.hero, level: 6 };
    const full = { ...start, hero: best, experience: 7 };
    expect(experienceLeft(full)).toBeUndefined();
    expect(experienceLeft({ ...full, act: 2 })).toBe(1);
  });
});

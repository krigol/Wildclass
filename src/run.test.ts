import { describe, expect, it } from "vitest";
import { BASE_SKILLS } from "./baseSkills";
import { ENEMIES } from "./enemies";
import { maxHealth } from "./fight";
import { IDEAS } from "./ideas";
import {
  type Choice,
  finishFight,
  isLastFight,
  levelUp,
  levelUpChoices,
  nextFight,
  type Run,
  startRun,
} from "./run";
import type { Skill } from "./skill";
import type { SkillModel, SkillRequest } from "./skillMaker";

const start = startRun(["physical", "frost"]);
const { physical: strike, frost: frostBolt } = BASE_SKILLS;

/** The run after a fight in which each turn used these skills. */
function afterTurns(...turns: Skill[][]): Run {
  const fight = nextFight(start);
  return finishFight(start, {
    ...fight,
    health: 20,
    turns: turns.map((used) => ({ ready: fight.skills, used })),
  });
}

const onlyStrikes = afterTurns([strike], [strike], [strike], [strike]);
const mostlyStrikes = afterTurns(
  [strike],
  [strike, frostBolt],
  [strike],
  [strike],
);

describe("a run", () => {
  it("needs two different starting types", () => {
    expect(() => startRun(["fire"])).toThrow(RangeError);
    expect(() => startRun(["fire", "fire"])).toThrow(RangeError);
    expect(() => startRun(["fire", "fire", "frost"])).toThrow(RangeError);
  });

  it("learns the skill, gains a level and recovers half the missing health", () => {
    const { hero } = levelUp(onlyStrikes, BASE_SKILLS.holy);
    expect(hero.level).toBe(2);
    expect(hero.health).toBe(20 + (maxHealth(2) - 20) / 2);
    expect(hero.skills).toEqual([strike, frostBolt, BASE_SKILLS.holy]);
  });

  it("has one fight against each enemy, and ends after the last", () => {
    const runs = [start];
    for (let level = 2; level <= ENEMIES.length; level++) {
      runs.push(levelUp(runs.at(-1) as Run, BASE_SKILLS.holy));
    }
    expect(runs.map((run) => nextFight(run).enemy.kind)).toEqual(ENEMIES);
    expect(runs.findIndex(isLastFight)).toBe(ENEMIES.length - 1);
  });
});

describe("level-up choices", () => {
  it("offers three playable skills without a model", async () => {
    const choices = await levelUpChoices(mostlyStrikes, null, () => 0);
    expect(choices.map((choice) => choice.kind)).toEqual([
      "strengthen",
      "twist",
      "new",
    ]);
    const [strengthen, twist, fresh] = choices.map(({ made }) => made.skill);
    expect(strengthen?.types).toEqual(["physical"]);
    expect(twist?.types).toEqual(["physical", "frost"]);
    expect(fresh).toBe(BASE_SKILLS.fire);
  });

  it("makes Twist a different skill when it keeps the same types", async () => {
    const choices = await levelUpChoices(onlyStrikes, null, () => 0);
    const [strengthen, twist] = choices.map(({ made }) => made.skill);
    expect(twist?.types).toEqual(strengthen?.types);
    expect(twist?.name).not.toBe(strengthen?.name);
    expect(twist?.shape).not.toBe(strengthen?.shape);
  });

  it("gives Strengthen and Twist different ideas, Twist's from the rare type", async () => {
    const [strengthen, twist] = await levelUpChoices(
      mostlyStrikes,
      null,
      () => 0,
    );
    const typesOf = (choice?: Choice) =>
      IDEAS.find(({ id }) => id === choice?.made.skill.idea)?.types;
    expect(typesOf(strengthen)).toEqual(["physical"]);
    expect(typesOf(twist)).toEqual(["frost"]);
  });

  it("gives each choice an idea from another type when both have the same types", async () => {
    const both = afterTurns([strike, frostBolt], [strike, frostBolt]);
    for (let roll = 0; roll < 1; roll += 0.05) {
      const choices = await levelUpChoices(both, null, () => roll);
      const skills = choices.slice(0, 2).map(({ made }) => made.skill);
      const ideas = skills.map(
        ({ idea }) => IDEAS.find(({ id }) => id === idea)?.types,
      );
      expect(ideas).toEqual(skills.map(({ types }) => [types[0]]));
      expect(skills[0]?.types[0]).not.toBe(skills[1]?.types[0]);
    }
  });

  it("offers a hero with expensive skills cheap ones", async () => {
    const heavy: Skill = { ...strike, cost: 3, cooldown: 2 };
    const { hero, usage } = onlyStrikes;
    const run = {
      hero: { ...hero, skills: [...hero.skills, heavy, { ...heavy, cost: 2 }] },
      usage,
    };
    const [strengthen] = await levelUpChoices(run, null, () => 0.99);
    expect(strengthen?.made.skill.cost).toBe(1);
  });

  it("gives Strengthen and Twist different costs when the idea allows it", async () => {
    let sameStart = 0;
    for (let roll = 0; roll < 1; roll += 0.05) {
      const choices = await levelUpChoices(mostlyStrikes, null, () => roll);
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
        return { answer: null };
      },
    };
    const bolt: Skill = { ...BASE_SKILLS.storm, drawback: "health" };
    const run = startRun(["physical", "storm"]);
    const fight = nextFight(run);
    const { hero, usage } = finishFight(run, {
      ...fight,
      turns: [{ ready: fight.skills, used: [strike, bolt] }],
    });
    const costly = { ...hero, skills: [strike, bolt] };
    await levelUpChoices({ hero: costly, usage }, model, () => 0);
    expect(requests.map(({ direction }) => direction.drawbacks)).toEqual([
      ["once"],
      ["once"],
    ]);
  });

  it("asks the model only for Strengthen and Twist", async () => {
    const requests: SkillRequest[] = [];
    const model: SkillModel = {
      propose: async (request) => {
        requests.push(request);
        return { answer: null };
      },
    };
    await levelUpChoices(onlyStrikes, model, () => 0);
    expect(requests.map((request) => request.goal)).toEqual([
      "strengthen",
      "twist",
    ]);
    // Frost was never used, so its name must not reach the model.
    expect(requests[0]?.avoidNames).toEqual(["Strike"]);
    expect(requests[1]?.avoidNames).toHaveLength(2);
  });
});

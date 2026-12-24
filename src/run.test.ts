import { describe, expect, it } from "vitest";
import { BASE_SKILLS } from "./baseSkills";
import { maxHealth } from "./fight";
import {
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

  it("has three fights against different enemies", () => {
    const second = levelUp(onlyStrikes, BASE_SKILLS.holy);
    const third = levelUp(second, BASE_SKILLS.fire);
    const names = [start, second, third].map(
      (run) => nextFight(run).enemy.kind.name,
    );
    expect(new Set(names).size).toBe(3);
    expect([start, second, third].map(isLastFight)).toEqual([
      false,
      false,
      true,
    ]);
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

  it("asks the model only for Strengthen and Twist", async () => {
    const requests: SkillRequest[] = [];
    const model: SkillModel = {
      propose: async (request) => {
        requests.push(request);
        return null;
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

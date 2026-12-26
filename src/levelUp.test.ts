import { describe, expect, it } from "vitest";
import { BASE_SKILLS } from "./baseSkills";
import { levelUpTypes, type Random } from "./levelUp";
import type { SpellClass } from "./skill";
import { NO_USAGE, type Usage } from "./usage";

/** Turns used out of nine ready ones, so a use of 5 is a score of 0.5. */
function usageOf(used: Partial<Record<SpellClass, number>>): Usage {
  const entries = Object.entries(used).map(([type, turns]) => [
    type,
    { ready: 9, used: turns },
  ]);
  return { ...NO_USAGE, ...Object.fromEntries(entries) };
}

const lowest: Random = () => 0;
const highest: Random = () => 0.999;
const choose = (used: Partial<Record<SpellClass, number>>, random = lowest) =>
  levelUpTypes(usageOf(used), [], random);

it("needs at least one used type, which every won fight has", () => {
  expect(() => levelUpTypes(NO_USAGE, [], lowest)).toThrow(RangeError);
});

describe("Strengthen", () => {
  it("follows the single most used type", () => {
    expect(choose({ frost: 8, fire: 2 }).strengthen).toEqual(["frost"]);
  });

  it("mixes types with similar use, strongest first", () => {
    expect(choose({ fire: 6, frost: 8 }).strengthen).toEqual(["frost", "fire"]);
  });

  it("picks three at random when more are close", () => {
    const close = { physical: 8, fire: 8, frost: 8, storm: 8 };
    const one = choose(close, lowest).strengthen;
    const other = choose(close, highest).strengthen;
    expect(one).toHaveLength(3);
    expect(other).toHaveLength(3);
    expect(one).not.toEqual(other);
  });
});

describe("Twist", () => {
  it("adds one or two rarely used types to the mix", () => {
    const used = { frost: 8, fire: 2, holy: 1 };
    expect(choose(used, lowest).twist).toEqual(["frost", "fire"]);
    expect(choose(used, highest).twist).toEqual(["frost", "fire", "holy"]);
  });

  it("never exceeds three types, so a rare one can replace one", () => {
    const used = { frost: 9, fire: 8, storm: 7, holy: 1 };
    expect(choose(used).strengthen).toEqual(["frost", "fire", "storm"]);
    expect(choose(used).twist).toEqual(["frost", "fire", "holy"]);
  });

  it("leads with another type of the mix when nothing is rarely used", () => {
    const used = { physical: 8, storm: 7 };
    expect(choose(used).strengthen).toEqual(["physical", "storm"]);
    expect(choose(used).twist).toEqual(["storm", "physical"]);
    expect(choose({ ...used, holy: 6 }).twist).toEqual([
      "storm",
      "holy",
      "physical",
    ]);
    expect(choose({ frost: 8 }).twist).toEqual(["frost"]);
  });
});

describe("Something new", () => {
  it("offers a type the hero has no skill for, even if the hero never used one", () => {
    const skills = [BASE_SKILLS.physical, BASE_SKILLS.fire];
    const usage = usageOf({ physical: 5 });
    for (const random of [lowest, highest]) {
      const { somethingNew } = levelUpTypes(usage, skills, random);
      expect(["frost", "storm", "nature", "shadow", "holy"]).toContain(
        somethingNew?.[0],
      );
    }
  });

  it("mixes the new type with the most used one, and leads with it", () => {
    const skills = [BASE_SKILLS.physical, BASE_SKILLS.fire];
    const usage = usageOf({ physical: 3, fire: 8 });
    const { somethingNew } = levelUpTypes(usage, skills, lowest);
    expect(somethingNew).toEqual(["frost", "fire"]);
  });

  it("never mixes a type with itself, even if its skills were all forgotten", () => {
    const { physical, fire: _, ...others } = BASE_SKILLS;
    const skills = [physical, ...Object.values(others)];
    const forgotten = usageOf({ fire: 8, physical: 3 });
    expect(levelUpTypes(forgotten, skills, lowest).somethingNew).toEqual([
      "fire",
      "physical",
    ]);
    const onlyFire = usageOf({ fire: 8 });
    expect(levelUpTypes(onlyFire, skills, lowest).somethingNew).toEqual([
      "fire",
    ]);
  });

  it("is missing once every type is known", () => {
    const all = Object.values(BASE_SKILLS);
    expect(
      levelUpTypes(usageOf({ fire: 5 }), all, lowest).somethingNew,
    ).toBeUndefined();
  });
});

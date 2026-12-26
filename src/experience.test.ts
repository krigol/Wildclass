import { describe, expect, it } from "vitest";
import { describeExperience, experienceSteps } from "./experience";
import { startRun } from "./run";

/** The highest level of the first act. */
const LAST_LEVEL = 6;
const start = startRun(["physical", "frost"], () => 0);
const at = (level: number, experience: number, act = 1) => ({
  act,
  hero: { ...start.hero, level },
  experience,
});

describe("the experience bar", () => {
  it("has a box for each point and marks the ones that bring a level", () => {
    const levels = experienceSteps(at(1, 0)).map(({ level }) => level);
    expect(levels).toEqual([2, 3, 4, undefined, 5, undefined, 6]);
  });

  it("starts over with the levels of the next act", () => {
    const steps = experienceSteps(at(6, 8, 2));
    expect(steps.map(({ level }) => level)).toEqual([
      7,
      8,
      9,
      undefined,
      10,
      undefined,
      11,
    ]);
    expect(steps.filter(({ state }) => state === "earned")).toHaveLength(1);
  });

  it("shows what was just gained and what the fight offers", () => {
    const states = (change: object) =>
      experienceSteps(at(4, 4), change).map(({ state }) => state);
    const rest = ["missing", "missing"];
    const three = ["earned", "earned", "earned"];
    expect(states({})).toEqual([...three, "earned", "missing", ...rest]);
    expect(states({ gained: 1 })).toEqual([
      ...three,
      "new",
      "missing",
      ...rest,
    ]);
    expect(states({ offered: 1 })).toEqual([
      ...three,
      "earned",
      "offered",
      ...rest,
    ]);
  });

  it("stays full when a run gives more than it needs", () => {
    const steps = experienceSteps(at(LAST_LEVEL, 9), { gained: 1 });
    expect(steps.every(({ state }) => state === "earned")).toBe(true);
  });
});

describe("the text next to the experience bar", () => {
  it("says how much is missing", () => {
    expect(describeExperience(at(4, 3))).toBe(
      "2 more experience for a new skill",
    );
  });

  it("explains a win without a new skill", () => {
    expect(describeExperience(at(4, 4), { gained: 1 })).toBe(
      "No new skill this time: 1 more experience for the next one",
    );
  });

  it("says when winning the fight is enough", () => {
    expect(describeExperience(at(4, 4), { offered: 1 })).toContain(
      "Win this fight",
    );
    expect(describeExperience(at(4, 3), { offered: 1 })).toContain("2 more");
    // An elite gives 2.
    expect(describeExperience(at(4, 3), { offered: 2 })).toContain("Win");
  });

  it("says when there are no more levels", () => {
    expect(describeExperience(at(LAST_LEVEL, 8), { gained: 1 })).toContain(
      "no more new skills",
    );
  });
});

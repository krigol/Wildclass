import { expect, it } from "vitest";
import { LAST_ACT } from "./acts";
import { experienceLimit, levelFor, MAX_LEVEL } from "./run";
import { slimeLook } from "./slimeLook";
import { NO_USAGE } from "./usage";

const rankAt = (level: number) => slimeLook(level, NO_USAGE).rank;
/** The highest level that a hero can have at the end of this act. */
const lastLevel = (act: number) => levelFor(experienceLimit(act));

it("grows for the first time with the last level-up of the first act", () => {
  expect(rankAt(lastLevel(1) - 1)).toBe(1);
  expect(rankAt(lastLevel(1))).toBe(2);
});

it("reaches its final form with the first level-up of the last act", () => {
  expect(rankAt(lastLevel(LAST_ACT - 1))).toBe(2);
  expect(rankAt(lastLevel(LAST_ACT - 1) + 1)).toBe(3);
  expect(rankAt(MAX_LEVEL)).toBe(3);
});

it("is a plain slime until the player has used a type", () => {
  expect(slimeLook(1, NO_USAGE).types).toEqual([]);
});

it("shows only used types, with the most used one first", () => {
  const usage = {
    ...NO_USAGE,
    fire: { ready: 5, used: 2 },
    storm: { ready: 5, used: 5 },
    frost: { ready: 5, used: 0 },
  };
  expect(slimeLook(1, usage).types).toEqual(["storm", "fire"]);
});

it("shows at most three types", () => {
  const usage = {
    ...NO_USAGE,
    fire: { ready: 5, used: 1 },
    storm: { ready: 5, used: 2 },
    frost: { ready: 5, used: 3 },
    holy: { ready: 5, used: 4 },
  };
  expect(slimeLook(1, usage).types).toEqual(["holy", "frost", "storm"]);
});

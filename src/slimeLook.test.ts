import { expect, it } from "vitest";
import { LAST_ACT } from "./acts";
import { EXPERIENCE } from "./path";
import { experienceLimit, levelFor, MAX_LEVEL } from "./run";
import { slimeLook } from "./slimeLook";
import { NO_USAGE } from "./usage";

const FIRE = { ...NO_USAGE, fire: { ready: 5, used: 2 } };

/** The look before an act's second fight and after it. Both of its first stops are fights. */
function secondFight(act: number) {
  const before = experienceLimit(act - 1) + EXPERIENCE.fight;
  return [before, before + EXPERIENCE.fight].map((experience) =>
    slimeLook(levelFor(experience), FIRE),
  );
}

it("evolves with the second fight of each act", () => {
  const plain = { rank: 1, types: [] };
  const coloured = { rank: 1, types: ["fire"] };
  const withLegs = { rank: 2, types: ["fire"] };
  const final = { rank: 3, types: ["fire"] };
  expect(LAST_ACT).toBe(3);
  expect(slimeLook(1, FIRE)).toEqual(plain);
  expect(secondFight(1)).toEqual([plain, coloured]);
  expect(secondFight(2)).toEqual([coloured, withLegs]);
  expect(secondFight(3)).toEqual([withLegs, final]);
  expect(slimeLook(MAX_LEVEL, FIRE)).toEqual(final);
});

it("has no colours without a used type", () => {
  expect(slimeLook(MAX_LEVEL, NO_USAGE).types).toEqual([]);
});

it("shows only used types, with the most used one first", () => {
  const usage = {
    ...NO_USAGE,
    fire: { ready: 5, used: 2 },
    storm: { ready: 5, used: 5 },
    frost: { ready: 5, used: 0 },
  };
  expect(slimeLook(MAX_LEVEL, usage).types).toEqual(["storm", "fire"]);
});

it("shows one more of the most used types with each rank", () => {
  const usage = {
    ...NO_USAGE,
    fire: { ready: 5, used: 1 },
    storm: { ready: 5, used: 2 },
    frost: { ready: 5, used: 3 },
    holy: { ready: 5, used: 4 },
  };
  const typesAfter = (act: number) => {
    const experience = experienceLimit(act - 1) + 2 * EXPERIENCE.fight;
    return slimeLook(levelFor(experience), usage).types;
  };
  expect(typesAfter(1)).toEqual(["holy"]);
  expect(typesAfter(2)).toEqual(["holy", "frost"]);
  expect(typesAfter(3)).toEqual(["holy", "frost", "storm"]);
});

import { expect, it } from "vitest";
import { BASE_SKILLS, GUARD } from "./baseSkills";
import type { TurnRecord } from "./fight";
import type { Skill } from "./skill";
import { addFight, NO_USAGE, scoreOf } from "./usage";

const { physical: strike, storm: bolt } = BASE_SKILLS;
const turn = (ready: Skill[], used: Skill[]): TurnRecord => ({ ready, used });

it("scores a slow skill used whenever it is ready above a half-used one", () => {
  const usage = addFight(NO_USAGE, [
    turn([strike, bolt], [bolt]),
    turn([strike], [strike]),
    turn([strike], []),
    turn([strike, bolt], [bolt]),
    turn([strike], [strike]),
    turn([strike], [strike]),
  ]);
  expect(scoreOf(usage, "storm")).toBeCloseTo(2 / 3);
  expect(scoreOf(usage, "physical")).toBeCloseTo(3 / 7);
});

it("counts a type once a turn, however often it was used", () => {
  const usage = addFight(NO_USAGE, [turn([strike], [strike, strike, strike])]);
  expect(usage.physical).toEqual({ ready: 1, used: 1 });
});

it("counts every type of a mixed skill", () => {
  const mixed: Skill = { ...strike, types: ["fire", "holy"] };
  const usage = addFight(NO_USAGE, [turn([mixed], [mixed])]);
  expect(usage.fire).toEqual(usage.holy);
  expect(usage.holy.used).toBe(1);
});

it("ignores Guard, because it has no type", () => {
  expect(addFight(NO_USAGE, [turn([GUARD], [GUARD])])).toEqual(NO_USAGE);
});

it("lets recent fights count more", () => {
  const strikes = Array.from({ length: 4 }, () =>
    turn([strike, bolt], [strike]),
  );
  const bolts = Array.from({ length: 4 }, () => turn([strike, bolt], [bolt]));
  const usage = addFight(addFight(NO_USAGE, strikes), bolts);
  expect(scoreOf(usage, "storm")).toBeGreaterThan(scoreOf(usage, "physical"));
});

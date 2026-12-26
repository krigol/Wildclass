import { expect, it } from "vitest";
import { ACTS, actPlan, LAST_ACT } from "./acts";
import { ENEMIES } from "./enemies";
import { EVENTS } from "./events";

it("uses every enemy and event in exactly one act", () => {
  const enemies = ACTS.flatMap((act) => [
    ...act.enemies,
    ...act.elites,
    act.boss,
  ]);
  expect([...enemies].sort()).toEqual(Object.keys(ENEMIES).sort());
  const events = ACTS.flatMap((act) => act.events);
  expect([...events].sort()).toEqual(Object.keys(EVENTS).sort());
});

it("has short names, because the map has little room", () => {
  for (const { boss, enemies, elites } of ACTS) {
    for (const id of [...enemies, ...elites]) {
      expect(ENEMIES[id].name.length).toBeLessThanOrEqual(14);
    }
    expect(ENEMIES[boss].name.length).toBeLessThanOrEqual(18);
  }
});

it("has no act before the first or after the last", () => {
  expect(() => actPlan(0)).toThrow(RangeError);
  expect(() => actPlan(LAST_ACT + 1)).toThrow(RangeError);
});

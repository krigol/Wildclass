import { expect, it } from "vitest";
import { directionFor } from "./direction";
import { NEW_STYLE } from "./style";

it("keeps a strike-only fighter physical", () => {
  const direction = directionFor({ ...NEW_STYLE, strike: 5 });
  expect(direction).toMatchObject({
    spellClass: "physical",
    accent: "physical",
  });
  expect(direction.effects).not.toContain("freeze");
});

it("mixes in frost only when the player used it", () => {
  const direction = directionFor({ strike: 4, frost: 1, guard: 0 });
  expect(direction).toMatchObject({ spellClass: "physical", accent: "frost" });
  expect(direction.effects).toContain("freeze");
});

it("follows the most used action", () => {
  expect(directionFor({ strike: 1, frost: 4, guard: 0 })).toMatchObject({
    spellClass: "frost",
    accent: "physical",
  });
});

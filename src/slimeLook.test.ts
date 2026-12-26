import { expect, it } from "vitest";
import { slimeLook } from "./slimeLook";
import { NO_USAGE } from "./usage";

it("grows at levels 3 and 5", () => {
  const ranks = [1, 2, 3, 4, 5, 6].map(
    (level) => slimeLook(level, NO_USAGE).rank,
  );
  expect(ranks).toEqual([1, 1, 2, 2, 3, 3]);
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

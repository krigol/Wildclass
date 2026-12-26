import { expect, it } from "vitest";
import { BASE_SKILLS } from "./baseSkills";
import { slimeLook } from "./slimeLook";
import { NO_USAGE } from "./usage";

const { physical, frost, holy, storm } = BASE_SKILLS;

it("grows at levels 3 and 5", () => {
  const ranks = [1, 2, 3, 4, 5, 6].map(
    (level) => slimeLook({ level, skills: [frost] }, NO_USAGE).rank,
  );
  expect(ranks).toEqual([1, 1, 2, 2, 3, 3]);
});

it("starts with the types of the first skills", () => {
  const look = slimeLook({ level: 1, skills: [frost, holy] }, NO_USAGE);
  expect(look.types).toEqual(["frost", "holy", undefined]);
});

it("shows the three most used types that the hero knows", () => {
  const usage = {
    ...NO_USAGE,
    holy: { ready: 5, used: 5 },
    frost: { ready: 5, used: 3 },
    storm: { ready: 5, used: 1 },
    // This one was forgotten.
    fire: { ready: 5, used: 5 },
  };
  const skills = [physical, storm, frost, holy];
  expect(slimeLook({ level: 1, skills }, usage).types).toEqual([
    "holy",
    "frost",
    "storm",
  ]);
});

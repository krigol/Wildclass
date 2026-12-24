import { expect, it } from "vitest";
import { type TimedSkill, timingReport } from "./timing";

const work = {
  loadMs: 100,
  readMs: 400,
  writeMs: 1500,
  tokensRead: 600,
  tokensWritten: 120,
};
const skills: TimedSkill[] = [
  { name: "Blood Root", level: 2, ms: 2000, used: true, work },
  { name: "Night Bloom", level: 2, ms: 3000, used: true },
  { name: "Twist", level: 3, ms: 1000, used: false },
];

it("reports the wait for each skill and for each level-up", () => {
  expect(timingReport(skills)).toEqual([
    "Each skill: 2.0 s on average, 3.0 s at most.",
    "Each level-up: 3.0 s on average, 5.0 s at most.",
    "Level 2, Blood Root: 2.0 s (loading 0.1 s, reading 0.4 s for 600 tokens, writing 1.5 s for 120 tokens)",
    "Level 2, Night Bloom: 3.0 s",
    "Level 3, Twist: 1.0 s, but the answer wasn't usable",
  ]);
});

it("reports nothing without AI skills", () => {
  expect(timingReport([])).toEqual([]);
});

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
  { name: "Twist", level: 3, ms: 1000, used: false, problem: "Too odd." },
];

it("reports the wait for each skill and for each level-up", () => {
  expect(timingReport(skills)).toEqual([
    "AI time per answer: 2.0 s on average, 3.0 s at most.",
    "AI time per level-up: 3.0 s on average, 5.0 s at most.",
    "AI time at level 2, Blood Root: 2.0 s (loading 0.1 s, reading 0.4 s for 600 tokens, writing 1.5 s for 120 tokens)",
    "AI time at level 2, Night Bloom: 3.0 s",
    "AI time at level 3, Twist: 1.0 s, but the answer wasn't usable. Too odd.",
  ]);
});

it("doesn't count gear as part of a level-up", () => {
  const [skill] = skills;
  if (!skill) throw new Error("There is a skill");
  const gear = { ...skill, name: "Iron Tooth", ms: 9000, isGear: true };
  expect(timingReport([skill, gear])[1]).toBe(
    "AI time per level-up: 2.0 s on average, 2.0 s at most.",
  );
  expect(timingReport([gear]).join()).not.toContain("per level-up");
});

it("reports nothing without AI skills", () => {
  expect(timingReport([])).toEqual([]);
});

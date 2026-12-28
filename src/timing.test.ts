import { expect, it } from "vitest";
import { type TimedSkill, timingReport } from "./timing";

const skills: TimedSkill[] = [
  { name: "Blood Root", level: 2, ms: 2000, used: true },
  { name: "Night Bloom", level: 2, ms: 3000, used: true },
  { name: "Twist", level: 3, ms: 1000, used: false, problem: "Too odd." },
];

it("reports the average waits, and only the answers that weren't usable", () => {
  expect(timingReport(skills)).toEqual([
    "AI time per answer: 2.0 s on average, 3.0 s at most.",
    "AI time per level-up: 3.0 s on average, 5.0 s at most.",
    "AI answer not usable at level 3, Twist: Too odd.",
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

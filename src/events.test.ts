import { expect, it } from "vitest";
import { describeChoice } from "./events";

it("says exactly what a choice does", () => {
  const label = "Try";
  expect(
    describeChoice(
      { label, results: [{ health: -0.2, training: true }] },
      50,
      80,
    ),
  ).toBe("Lose 16 health and train a skill.");
  expect(
    describeChoice(
      { label, results: [{ health: -0.15, experience: 1 }] },
      50,
      60,
    ),
  ).toBe("Lose 9 health and gain 1 experience.");
});

it("shows every result of a gamble", () => {
  const results = [{ health: 0.4 }, { health: -0.15 }] as const;
  expect(describeChoice({ label: "Try", results }, 20, 60)).toBe(
    "Recover 24 health, or lose 9 health. Each is equally likely.",
  );
});

it("promises only what the hero's health allows", () => {
  const choice = (health: number) =>
    ({ label: "Try", results: [{ health }] }) as const;
  expect(describeChoice(choice(0.25), 55, 60)).toBe("Recover 5 health.");
  expect(describeChoice(choice(-0.2), 5, 60)).toBe("Lose 4 health.");
});

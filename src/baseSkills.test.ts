import { expect, it } from "vitest";
import { BASE_POWER, drawbackHealth, powerOf } from "./balance";
import { BASE_SKILLS } from "./baseSkills";
import { describeSkill } from "./describe";

it("makes every base skill worth about the same", () => {
  for (const skill of Object.values(BASE_SKILLS)) {
    const price = skill.drawback ? drawbackHealth(skill, 1) : 0;
    const power = powerOf(skill.effects) - price;
    expect(power).toBeGreaterThan(BASE_POWER - 1);
    expect(power).toBeLessThanOrEqual(BASE_POWER);
  }
});

it("gives every base skill its own effects", () => {
  const texts = Object.values(BASE_SKILLS).map((skill) =>
    describeSkill(skill, 1).join(),
  );
  expect(new Set(texts).size).toBe(texts.length);
  expect(texts).toContain(
    "Deal 5 damage, plus 1 for each skill you already used this turn",
  );
});

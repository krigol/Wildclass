import { describe, expect, it } from "vitest";
import { BASE_SKILLS } from "./baseSkills";
import { pickCost } from "./cost";
import { IDEAS, type Idea } from "./ideas";
import type { Skill } from "./skill";

const first = () => 0;
const last = () => 0.99;
const designed = (cost: number): Skill => ({
  ...BASE_SKILLS.shadow,
  cost,
  cooldown: 1,
});

describe("pickCost", () => {
  it("can pick any cost for a hero with only base skills", () => {
    const skills = [BASE_SKILLS.shadow, BASE_SKILLS.nature];
    const costs = [0, 0.5, 0.99].map((roll) =>
      pickCost({ skills }, () => roll),
    );
    expect(costs).toEqual([1, 2, 3]);
  });

  it("gives a hero with expensive skills a cheap one", () => {
    const skills = [designed(3), designed(2), designed(3)];
    expect(pickCost({ skills }, first)).toBe(1);
    expect(pickCost({ skills }, last)).toBe(1);
  });

  it("picks the cost the hero has fewest of when all are known", () => {
    const skills = [1, 1, 2, 3, 3].map(designed);
    expect(pickCost({ skills }, last)).toBe(2);
  });

  it("refuses an idea that allows no cost", () => {
    const idea = { ...(IDEAS[0] as Idea), minCost: 3, maxCost: 2 };
    expect(() => pickCost({ idea, skills: [] }, first)).toThrow(RangeError);
  });

  it("stays where each idea works", () => {
    for (const idea of IDEAS) {
      for (const skills of [[], [1, 2].map(designed), [2, 3].map(designed)]) {
        for (const random of [first, last]) {
          const cost = pickCost({ idea, skills }, random);
          expect(cost).toBeGreaterThanOrEqual(idea.minCost);
          expect(cost).toBeLessThanOrEqual(idea.maxCost);
        }
      }
    }
  });
});

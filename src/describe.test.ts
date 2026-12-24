import { expect, it } from "vitest";
import { describeSkill } from "./describe";
import type { Skill } from "./skill";

const skill: Skill = {
  name: "Kindled Storm",
  flavour: "",
  types: ["fire", "storm"],
  shape: "burst",
  cost: 2,
  cooldown: 1,
  drawback: "health",
  effects: [
    { type: "damage", amount: 10, boost: "burning" },
    { type: "burn", amount: 2, when: "skill" },
  ],
};

it("explains the price, the boost and the trigger in plain words", () => {
  expect(describeSkill(skill, 1)).toEqual([
    "Lose 8 health",
    "Deal 10 damage, doubled if the enemy is already burning",
    "For 2 turns, each time you use another Fire or Storm skill: burn for 2 damage a turn, for 3 turns",
  ]);
});

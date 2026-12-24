import { expect, it } from "vitest";
import { describeSkill } from "./describe";
import type { Effect, Skill } from "./skill";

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

it("explains curses, seeds and spent shields in plain words", () => {
  const effects: Effect[] = [
    { type: "curse", amount: 2 },
    { type: "damage", amount: 9, when: "bloom" },
    { type: "damage", amount: 5, boost: "spend" },
  ];
  const { drawback: _, ...rest } = skill;
  expect(describeSkill({ ...rest, effects }, 1)).toEqual([
    "The enemy's next 2 attacks hurt the enemy just as much",
    "In 2 turns, when your turn ends: deal 9 damage",
    "Deal 5 damage plus 200% of your shield, which is used up",
  ]);
});

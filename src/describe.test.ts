import { expect, it } from "vitest";
import { describeKind, describeSkill, describeTraining } from "./describe";
import type { EnemyKind } from "./enemies";
import { endTurn, startFight, useSkill } from "./fight";
import type { Effect, Skill } from "./skill";

const skill: Skill = {
  name: "Kindled Storm",
  flavour: "",
  types: ["fire", "storm"],
  shape: "burst",
  cost: 2,
  cooldown: 2,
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

it("shows amounts before and after training, and leaves the price alone", () => {
  expect(describeTraining(skill, 1)).toEqual([
    "Lose 8 health",
    "Deal 10 → 13 damage, doubled if the enemy is already burning",
    "For 2 turns, each time you use another Fire or Storm skill: burn for 2 → 3 damage a turn, for 3 turns",
  ]);
});

it("shows one number when training doesn't change it", () => {
  const effects: Effect[] = [
    { type: "damage", amount: 4 },
    { type: "burn", amount: 1 },
    { type: "freeze", amount: 1 },
  ];
  expect(describeTraining({ ...skill, effects }, 1).slice(1)).toEqual([
    "Deal 4 → 5 damage",
    "Burn for 1 damage a turn, for 3 turns",
    "Freeze the enemy, so it skips its next move",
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

it("says how hard an ally hits at the hero's level", () => {
  const effects: Effect[] = [{ type: "summon", amount: 4, boost: "grow" }];
  const { drawback: _, ...rest } = skill;
  const summoner = { ...rest, effects };
  for (const [level, damage] of [
    [1, 6],
    [5, 10],
  ] as const) {
    expect(describeSkill(summoner, level)).toEqual([
      `Summon an ally that deals ${damage} damage a turn, for 4 turns, growing stronger each turn`,
    ]);
    const hero = {
      level,
      health: 1,
      skills: [{ ...summoner, cost: 0 }],
      gear: [],
    };
    const dummy: EnemyKind = {
      name: "Dummy",
      health: 100,
      moves: [{ name: "Wait", damage: 0, shield: 0 }],
    };
    const { enemy } = endTurn(useSkill(startFight(hero, dummy), 0));
    expect(enemy.health).toBe(100 - damage);
  }
});

it("shows the Attack tag only on skills that deal direct damage at once", () => {
  const kindOf = (...effects: Effect[]) =>
    describeKind({ ...skill, types: ["holy", "nature"], effects });
  expect(kindOf({ type: "damage", amount: 1 })).toBe("Holy + Nature · Attack");
  expect(kindOf({ type: "drain", amount: 1 })).toBe("Holy + Nature · Attack");
  expect(kindOf({ type: "burn", amount: 1 })).toBe("Holy + Nature");
  expect(kindOf({ type: "damage", amount: 1, when: "block" })).toBe(
    "Holy + Nature",
  );
});

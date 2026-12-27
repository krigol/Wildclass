import { expect, it } from "vitest";
import type { EnemyKind } from "./enemies";
import { endTurn, startFight } from "./fight";
import { describeMove, describePlan, describeTroubles } from "./moveText";

const toad: EnemyKind = {
  name: "Toad",
  health: 50,
  moves: [
    {
      name: "Belch",
      damage: 4,
      shield: 0,
      ailment: { name: "poison", amount: 3 },
      saps: true,
    },
  ],
};
const fight = startFight({ level: 1, health: 60, skills: [], gear: [] }, toad);

it("names every trick of a move", () => {
  expect(
    describeMove({
      name: "All of it",
      damage: 5,
      hits: 2,
      shield: 6,
      heals: 7,
      drains: true,
      pierces: true,
      grows: 4,
    }),
  ).toBe(
    "5 damage, 2 times, ignores your shield, heals by the health you lose, gains 6 shield, recovers 7 health, hits 4 harder from then on",
  );
  expect(describePlan(fight)).toBe(
    "Next move: Belch (4 damage, poison for 3 a turn over 3 turns if it gets through your shield, your attacks deal 30% less for 2 turns)",
  );
});

it("leaves out what an attack without damage can't do", () => {
  expect(
    describeMove({
      name: "Weak belch",
      damage: 0,
      shield: 0,
      drains: true,
      ailment: { name: "poison", amount: 3 },
      saps: true,
    }),
  ).toBe("no damage, your attacks deal 30% less for 2 turns");
});

it("says together what needs an attack that gets through", () => {
  expect(
    describeMove({
      name: "Web",
      damage: 5,
      shield: 0,
      tires: 1,
      seals: true,
    }),
  ).toBe(
    "5 damage, you have 1 less energy next turn and your last skill is sealed for a turn if it gets through your shield",
  );
});

it("doesn't mention a shield that the attack ignores", () => {
  expect(
    describeMove({
      name: "Thrust",
      damage: 5,
      shield: 0,
      pierces: true,
      tires: 1,
    }),
  ).toBe("5 damage, ignores your shield, you have 1 less energy next turn");
});

it("says when a move does nothing", () => {
  expect(describeMove({ name: "Yawn", damage: 0, shield: 0 })).toBe(
    "no damage",
  );
});

it("lists what still troubles the hero, with stacked poison as one", () => {
  expect(describeTroubles(fight)).toEqual([]);
  expect(describeTroubles(endTurn(fight))).toEqual([
    "Poison takes 3 a turn",
    "Attacks 30% weaker for 2 turns",
  ]);
  expect(describeTroubles(endTurn(endTurn(fight)))[0]).toBe(
    "Poison takes 6 a turn",
  );
});

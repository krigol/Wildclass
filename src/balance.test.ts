import { describe, expect, it } from "vitest";
import { balance, budgetFor, MAX_COOLDOWN, powerOf } from "./balance";

it("charges more for effects that happen often", () => {
  const [now] = balance([{ type: "damage", weight: 1 }], 12);
  const [each] = balance([{ type: "damage", weight: 1, when: "skill" }], 12);
  expect(now?.amount).toBe(12);
  expect(each?.amount).toBe(4);
});

it("never drops a core effect, however small its share", () => {
  const effects = balance(
    [
      { type: "echo", weight: 1, core: true },
      { type: "damage", weight: 3 },
    ],
    budgetFor(1),
  );
  expect(effects).toEqual([
    { type: "echo", amount: 1 },
    { type: "damage", amount: 3 },
  ]);
});

it("refuses a cost that can't pay for the core", () => {
  const wanted = [{ type: "freeze", weight: 1, core: true }] as const;
  expect(() => balance(wanted, 7)).toThrow("cost is too low");
});

it("gives more power in return for a drawback", () => {
  for (const drawback of ["health", "once"] as const) {
    const budget = budgetFor(2, drawback);
    expect(budget).toBeGreaterThan(budgetFor(2));
    const effects = balance([{ type: "damage", weight: 1 }], budget);
    expect(powerOf(effects)).toBe(budget);
  }
});

describe("the power of a cooldown", () => {
  it.each([1, 2, 3])("grows with each turn, for %i energy", (cost) => {
    const budgets = [];
    for (let cooldown = 0; cooldown <= MAX_COOLDOWN; cooldown++) {
      budgets.push(budgetFor(cost, undefined, cooldown));
    }
    expect(budgets).toEqual([...budgets].sort((a, b) => a - b));
    // Once per fight is a bigger price than any cooldown.
    expect(budgets.at(-1)).toBeLessThan(budgetFor(cost, "once"));
  });

  it("is a bit less for once per turn than for every other turn", () => {
    expect([0, 1, 2].map((turns) => budgetFor(2, undefined, turns))).toEqual([
      12, 13, 16,
    ]);
  });
});

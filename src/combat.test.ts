import { describe, expect, it } from "vitest";
import { takeDamage } from "./combat";

const hero = { name: "Hero", health: 10 };

describe("takeDamage", () => {
  it("reduces health", () => {
    expect(takeDamage(hero, 3).health).toBe(7);
  });

  it("stops at zero health", () => {
    expect(takeDamage(hero, 99).health).toBe(0);
  });

  it.each([-1, Number.NaN])("rejects %s damage", (amount) => {
    expect(() => takeDamage(hero, amount)).toThrow(RangeError);
  });
});

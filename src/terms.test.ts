import { expect, it } from "vitest";
import { readTerms, termsPrompt, withoutRemarks } from "./terms";

const answer = {
  cost_words: "cheap",
  asked_cost: "1_energy",
  cooldown_words: "long  cooldown",
  asked_cooldown: "4_turns",
};

it("asks about the wish", () => {
  expect(termsPrompt("a cheap dart")).toContain('"a cheap dart"');
});

it("reads the cost and the cooldown", () => {
  const wish = "a CHEAP dart with a long cooldown";
  expect(readTerms(answer, wish)).toEqual({ cost: 1, cooldown: 4 });
  const often = { ...answer, asked_cooldown: "no_cooldown" };
  expect(readTerms(often, wish)).toEqual({ cost: 1, cooldown: 0 });
});

it("reads that the skill should work once per fight", () => {
  const single = {
    ...answer,
    cooldown_words: "used once",
    asked_cooldown: "once_per_fight",
  };
  expect(readTerms(single, "something that is used once")).toEqual({
    once: true,
  });
  expect(readTerms(single, "something else")).toEqual({});
  // What the real model answered. It left out the middle of the wish.
  const wish = "something that is used once and lasts the whole fight";
  const quote = (cooldown_words: string) =>
    readTerms({ ...single, cooldown_words }, wish);
  expect(quote("once... lasts the whole fight")).toEqual({ once: true });
  expect(quote("once... per turn")).toEqual({});
  expect(quote("...")).toEqual({});
});

it("ignores what the wish doesn't say", () => {
  expect(readTerms(answer, "a dart")).toEqual({});
  const part = { ...answer, cost_words: "e", cooldown_words: "," };
  expect(readTerms(part, "a wave, cheap")).toEqual({});
  const unsure = {
    ...answer,
    cost_words: "",
    asked_cooldown: "not_mentioned",
  };
  expect(readTerms(unsure, "a cheap dart, long cooldown")).toEqual({});
});

it("refuses an answer that breaks the rules", () => {
  expect(() => readTerms("cheap", "a cheap dart")).toThrow();
  for (const field of ["asked_cost", "asked_cooldown"]) {
    expect(() => readTerms({ ...answer, [field]: "free" }, "x")).toThrow();
  }
});

it.each([
  ["Big cooldown big shield", "big shield"],
  ["big cooldown, a wall of ice", "a wall of ice"],
  ["3 turn cooldown, ice wall", "ice wall"],
  ["a big cooldown and a big shield", "a big shield"],
  ["a dart with a very long cooldown.", "a dart"],
  ["a wall of ice, but with a long cooldown", "a wall of ice"],
  ["big cooldown. Next attack hits twice", "Next attack hits twice"],
  ["big cooldown! big shield", "big shield"],
  ["an explosion (long cooldown)", "an explosion"],
  ["a wall that has a low cost and a long cooldown", "a wall"],
  ["low cost, long cooldown, a wall", "a wall"],
  ["great power at a cost, long cooldown", "great power at a cost"],
])("leaves the remarks about cost and cooldown out of %j", (wish, rest) => {
  expect(withoutRemarks(wish, { cost: 1, cooldown: 4 })).toBe(rest);
});

it.each([
  "hit him with a cheap wolf",
  "take everything he has for 1 energy",
  "burn him every turn",
  "give me 2 energy",
  "reset a long cooldown",
  "big cooldown reduction for my skills",
  "a long cooldown is worth a huge shield",
  "a fireball that takes 2 energy",
  "a skill with a low cost that burns",
  "no cooldown on my next skill",
  "no cost next turn",
  "long cooldown",
  "long cooldown!",
  "(long cooldown)",
])("leaves %j whole", (wish) => {
  expect(withoutRemarks(wish, { cost: 1, cooldown: 4 })).toBe(wish);
});

it("leaves a remark in the wish if nothing was settled from it", () => {
  const wish = "big cooldown big shield";
  expect(withoutRemarks(wish, { cost: 1 })).toBe(wish);
});

it("reads the energy right before an attack as its cost", () => {
  const missed = {
    cost_words: "",
    asked_cost: "not_mentioned",
    cooldown_words: "no cooldown",
    asked_cooldown: "no_cooldown",
  };
  for (const [wish, cost, rest] of [
    ["a no cooldown one energy attack", 1, "attack"],
    ["a no-cooldown one-energy attack", 1, "a no-cooldown attack"],
    ["a no cooldown attack for one energy", undefined, undefined],
    ["Two energy fireball, no cooldown", 2, "fireball"],
    ["a strong 3-energy hit with no cooldown", 3, "a strong hit"],
    ["one energy each turn, no cooldown", undefined, undefined],
    ["an attack that gives 1 energy now, no cooldown", undefined, undefined],
    ["a no cooldown hit with a 1 energy refund", undefined, undefined],
    ["a one energy no cooldown attack", 1, "attack"],
    ["no cooldown, 1 energy gained when I block", undefined, undefined],
    ["make my 1 energy skills stronger, no cooldown", undefined, undefined],
    ["I'd like a one energy attack", 1, "I'd like a attack"],
    ["no cooldown, a one energy attack", 1, "a attack"],
    ["a one energy, no cooldown attack", 1, "attack"],
    ["two energy attack skills cost less", undefined, undefined],
    ["one energy, heal and shield me", undefined, undefined],
    ["a sudden 2 energy surge, no cooldown", undefined, undefined],
    ["when I play a one energy attack, burn", undefined, undefined],
    ["repeat a one energy skill, no cooldown", undefined, undefined],
  ] as const) {
    const terms = readTerms(missed, wish);
    expect(terms.cost, wish).toBe(cost);
    if (rest) expect(withoutRemarks(wish, terms)).toBe(rest);
  }
});

it("keeps the cost that the wish states over the cost of another skill", () => {
  const answer = {
    cost_words: "costs 3 energy",
    asked_cost: "3_energy",
    cooldown_words: "",
    asked_cooldown: "not_mentioned",
  };
  const wish =
    "when I play a one energy attack, burn the enemy, costs 3 energy";
  expect(readTerms(answer, wish)).toEqual({ cost: 3 });
  expect(withoutRemarks(wish, { cost: 3 })).toBe(wish);
});

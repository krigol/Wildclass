import { expect, it } from "vitest";
import { readTerms, termsPrompt, withoutTerms } from "./terms";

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
  // [wish, cost words, cooldown words, what is left]
  ["Big cooldown big shield", "", "big cooldown", "big shield"],
  ["big cooldown, a wall of ice", "", "big cooldown", "a wall of ice"],
  ["Stun him for 1 energy.", "1 energy", "", "Stun him."],
  ["cheap shield with no cooldown", "cheap", "no cooldown", "shield"],
  ["a dart with a long cooldown", "", "long cooldown", "a dart"],
  ["deal damage, cooldown of 3 turns", "", "3 turns", "deal damage"],
  ["Stun him, 1 energy.", "1 energy", "", "Stun him."],
  ["It costs 1 energy and burns him", "1 energy", "", "burns him"],
  ["I want a big cooldown and a wall", "", "big cooldown", "a wall"],
  [
    "a wall that has a low cost and a long cooldown",
    "low cost",
    "long cooldown",
    "a wall",
  ],
  // What comes before a comma is about the skill, even if it names a cost or a cooldown.
  [
    "great power at a cost, long cooldown",
    "",
    "long cooldown",
    "great power at a cost",
  ],
  ["reset my cooldown, cheap", "cheap", "", "reset my cooldown"],
  ["big shield big cooldown", "", "big cooldown", "big shield"],
  ["an explosion (long cooldown)", "", "long cooldown", "an explosion"],
  // Only whole words count.
  ["cheapest trick, but cheap", "cheap", "", "cheapest trick"],
])("leaves only the skill itself of %j", (wish, cost, cooldown, rest) => {
  const quotes = { cost_words: cost, cooldown_words: cooldown };
  expect(withoutTerms({ ...answer, ...quotes }, wish)).toBe(rest);
});

it.each([
  // In the middle, the words can belong to something that stays.
  ["hit him with a cheap wolf", "cheap", ""],
  ["call a bear and a cheap wolf", "cheap", ""],
  ["trade my health for a cheap shield", "cheap", ""],
  ["for a cheap shield, hurt me", "cheap", ""],
  ["Stun him for 1 energy and burn him", "1 energy", ""],
  // Without them, the last sentence would be unfinished.
  ["a fireball that is cheap", "cheap", ""],
  ["a wall of ice, make it cheap", "cheap", ""],
  ["a storm I can use often", "", "use often"],
  ["long cooldown for a huge explosion", "", "long cooldown"],
  // The first "every turn" is about the burn.
  ["burn him every turn, and I can use it every turn", "", "every turn"],
  // A quote with a gap could point at the wrong "big".
  ["big sword, big cooldown", "", "big... cooldown"],
  // Words that aren't there change nothing, and something always stays.
  ["a dart", "cheap", ""],
  ["low cost", "low cost", ""],
])("leaves %j whole", (wish, cost, cooldown) => {
  const quotes = { cost_words: cost, cooldown_words: cooldown };
  expect(withoutTerms({ ...answer, ...quotes }, wish)).toBe(wish);
});

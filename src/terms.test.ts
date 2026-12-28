import { expect, it } from "vitest";
import { readTerms, termsPrompt } from "./terms";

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

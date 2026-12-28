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

it("leaves the rest of the wish for the design", () => {
  const rest = (wish: string, cost_words: string, cooldown_words: string) =>
    withoutTerms({ ...answer, cost_words, cooldown_words }, wish);
  expect(rest("Big cooldown big shield", "", "big cooldown")).toBe(
    "big shield",
  );
  expect(rest("Stun him for 1 energy.", "1 energy", "")).toBe("Stun him.");
  expect(rest("cheap shield with no cooldown", "cheap", "no cooldown")).toBe(
    "shield",
  );
  expect(rest("big cooldown, a wall of ice", "", "big cooldown")).toBe(
    "a wall of ice",
  );
  expect(rest("Stun him for 1 energy and burn him", "1 energy", "")).toBe(
    "Stun him and burn him",
  );
  // Only whole words count, and the end of a wish stays if it isn't about the terms.
  expect(rest("cheapest trick, but cheap", "cheap", "")).toBe("cheapest trick");
  expect(rest("a cheap wolf to hunt with", "cheap", "")).toBe(
    "wolf to hunt with",
  );
  expect(rest("a dart with a long cooldown", "", "long cooldown")).toBe(
    "a dart",
  );
  expect(
    rest(
      "a wall that has a low cost and a long cooldown",
      "low cost",
      "long cooldown",
    ),
  ).toBe("a wall");
  const twice = "burn him every turn, and I can use it every turn";
  expect(rest(twice, "", "every turn")).toBe(twice);
  // Words that aren't there change nothing, and something always stays.
  expect(rest("a dart", "cheap", "")).toBe("a dart");
  expect(rest("low cost", "low cost", "")).toBe("low cost");
});

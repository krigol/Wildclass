import { MAX_COOLDOWN } from "./balance";
import { InvalidSkillError, isRecord, pick } from "./skill";

/**
 * The energy cost and the cooldown that a wish asks for. A small model often
 * overlooks them while it designs the skill, so a question of its own finds them
 * first. They are fixed, and the skill is balanced around them.
 */
export interface Terms {
  readonly cost?: number;
  readonly cooldown?: number;
  /** Whether the skill should work only once per fight. */
  readonly once?: true;
}

const COSTS = {
  "1_energy": [1, "low cost, cheap"],
  "2_energy": [2, "medium cost"],
  "3_energy": [3, "high cost, expensive, all energy"],
  not_mentioned: [undefined, ""],
} as const;

const COOLDOWNS = {
  no_cooldown: [0, "usable several times a turn"],
  "1_turn": [1, "usable once every turn, low or short cooldown"],
  "2_turns": [2, "usable every other turn"],
  "3_turns": [3, "medium cooldown"],
  "4_turns": [MAX_COOLDOWN, "high or long cooldown, or any longer one"],
  once_per_fight: ["once", "the skill can be used only once in the fight"],
  not_mentioned: [undefined, ""],
} as const;

type CostWord = keyof typeof COSTS;
type CooldownWord = keyof typeof COOLDOWNS;

const COST_WORDS = Object.keys(COSTS) as CostWord[];
const COOLDOWN_WORDS = Object.keys(COOLDOWNS) as CooldownWord[];
const MAX_QUOTE_LENGTH = 60;

/** Words that only led to the cost or the cooldown, such as "for" in "for 1 energy". */
const LEAD_UP =
  /[\s\p{P}]*(?:\b(?:(?:it |that )?ha(?:s|ve)|for|with|and|but|at|of|an?)\s+)*(?:\b(?:(?:it |that )?cost(?:s|ing)?|cooldown)(?: of)?[\s:]+)?$/iu;

/** A wish can't end like this, so the words that went belonged to its last sentence. */
const UNFINISHED =
  /\b(?:is|it|its|it's|be|are|make|i|you|can|could|should|must|will|to|use|used|usable|cast|only|very|really|quite|so|too|as|that|which|this|the|my|his|or|in|on|no|not)$/i;

/** A wish can't start like this either. */
const HEADLESS = /^(?:is|are|to|for|with|of|in|on|at|so|or|because|if|when)\b/i;

/** What can come before the words at the start of a wish without saying anything. */
const OPENING = /^\s*(?:i want\s+|it (?:has|costs)\s+)?(?:an?\s+|the\s+)?$/i;

/** The model copies the words first, so it can't miss them or make them up. */
export const TERMS_SCHEMA = {
  type: "object",
  properties: {
    cost_words: { type: "string", maxLength: MAX_QUOTE_LENGTH },
    asked_cost: { enum: COST_WORDS },
    cooldown_words: { type: "string", maxLength: MAX_QUOTE_LENGTH },
    asked_cooldown: { enum: COOLDOWN_WORDS },
  },
  required: ["cost_words", "asked_cost", "cooldown_words", "asked_cooldown"],
} as const;

function meanings(
  words: Readonly<Record<string, readonly [unknown, string]>>,
): string[] {
  return Object.entries(words).map(([word, [, meaning]]) =>
    meaning ? `- ${word}: ${meaning}` : `- ${word}`,
  );
}

const NOTHING = ["", "not_mentioned"] as const;

function example(
  wish: string,
  [costWords, cost]: readonly [string, CostWord] = NOTHING,
  [cooldownWords, cooldown]: readonly [string, CooldownWord] = NOTHING,
): string[] {
  const answer = {
    cost_words: costWords,
    asked_cost: cost,
    cooldown_words: cooldownWords,
    asked_cooldown: cooldown,
  };
  return [`Wish: ${JSON.stringify(wish)}`, JSON.stringify(answer), ""];
}

export function termsPrompt(wish: string): string {
  return [
    'A player wishes for a skill in a game. Find what the wish says about its energy cost and its cooldown. Most wishes say nothing about them. What the skill does, and how strong it is, doesn\'t count. Words like "every turn" or "after two turns" often say when the effect happens, and that isn\'t the cooldown.',
    "",
    "asked_cost:",
    ...meanings(COSTS),
    "",
    "asked_cooldown, how many turns from one use to the next:",
    ...meanings(COOLDOWNS),
    "",
    "cost_words and cooldown_words are copied from the wish, or empty.",
    "",
    ...example(
      "a cheap ember I can throw again and again",
      ["cheap", "1_energy"],
      ["again and again", "no_cooldown"],
    ),
    ...example("wolves that bite every turn"),
    ...example("a rain that heals me at the end of each turn"),
    ...example("a curse that strikes three turns later, but only one time"),
    ...example("call a bear, long cooldown is fine", NOTHING, [
      "long cooldown",
      "4_turns",
    ]),
    ...example("a mighty wave that drowns everyone"),
    ...example("a prayer I can say a single time, but it saves me", NOTHING, [
      "a single time",
      "once_per_fight",
    ]),
    ...example(
      "a costly storm I can use often",
      ["costly", "3_energy"],
      ["use often", "1_turn"],
    ),
    `Wish: ${JSON.stringify(wish)}`,
  ].join("\n");
}

/**
 * The quoted words, without what is between them. The model sometimes leaves out the
 * middle, as in "once... the whole fight".
 */
function quotedParts(words: unknown): string[][] {
  if (typeof words !== "string") return [];
  return words
    .split(/\.{2,}|…/)
    .map((part) => part.match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter((part) => part.length > 0);
}

/** Finds these words in a wish, but not as a part of another word. */
function finder(part: readonly string[]): RegExp {
  const letter = "[\\p{L}\\p{N}]";
  const between = "[^\\p{L}\\p{N}]+";
  return new RegExp(`(?<!${letter})${part.join(between)}(?!${letter})`, "iu");
}

/** Whether the words are really in the wish, and not only in an example. */
function isQuoted(words: unknown, wish: string): boolean {
  const parts = quotedParts(words);
  return parts.length > 0 && parts.every((part) => finder(part).test(wish));
}

export function readTerms(answer: unknown, wish: string): Terms {
  if (!isRecord(answer)) {
    throw new InvalidSkillError("The answer about the cost is not an object");
  }
  const [cost] = COSTS[pick(answer.asked_cost, COST_WORDS, "asked cost")];
  const [cooldown] =
    COOLDOWNS[pick(answer.asked_cooldown, COOLDOWN_WORDS, "asked cooldown")];
  return {
    ...(cost !== undefined && isQuoted(answer.cost_words, wish)
      ? { cost }
      : {}),
    ...(cooldown !== undefined && isQuoted(answer.cooldown_words, wish)
      ? cooldown === "once"
        ? { once: true }
        : { cooldown }
      : {}),
  };
}

/**
 * Takes the words out only at the start or the end of a wish. In the middle they can
 * belong to something that stays, as in "hit him with a cheap wolf", so it stays whole.
 */
function withoutPart(wish: string, part: readonly string[]): string {
  const found = finder(part).exec(wish);
  if (!found) return wish;
  const before = wish.slice(0, found.index);
  const after = wish.slice(found.index + found[0].length);
  // Said twice, the words may be about the effect in one of the two places.
  if (finder(part).test(after)) return wish;
  if (!/[\p{L}\p{N}]/u.test(after)) {
    const rest = before.replace(LEAD_UP, "");
    return UNFINISHED.test(rest) ? wish : `${rest}${/[.!?]/.exec(after) ?? ""}`;
  }
  if (!OPENING.test(before)) return wish;
  const rest = after.replace(/^[\s\p{P}]*(?:(?:and|but)\s+)?/iu, "");
  return HEADLESS.test(rest) ? wish : rest;
}

/**
 * What the wish says about the skill itself. The cost and the cooldown are settled
 * before the skill is designed, and "big cooldown" only makes a small model add effects
 * that have to do with waiting.
 */
export function withoutTerms(answer: unknown, wish: string): string {
  const { cost, cooldown } = readTerms(answer, wish);
  if (!isRecord(answer)) return wish;
  const settled = [
    ...(cost === undefined ? [] : [quotedParts(answer.cost_words)]),
    ...(cooldown === undefined ? [] : [quotedParts(answer.cooldown_words)]),
  ];
  // The words of a quote with a gap could each match in the wrong place.
  const whole = settled.filter((parts) => parts.length === 1).flat();
  // Twice, because one of them can stand between the other and the end of the wish.
  const rest = [...whole, ...whole].reduce(withoutPart, wish);
  return /\p{L}/u.test(rest) ? rest : wish;
}

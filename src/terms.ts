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

const SIZE =
  "(?:(?:very|really) )?(?:no|zero|low|small|tiny|short|medium|big|large|huge|high|long|\\d+[- ](?:energy|turns?))";
const NOT_A_REMARK = "reduc|reset|refund|is\\b|for\\b|to\\b|of\\b";

/** The remarks "big cooldown" at the start and "with a big cooldown" at the end of a wish. */
function remarks(noun: "cost" | "cooldown"): RegExp {
  const remark = `(?:an? )?${SIZE} ${noun}`;
  const start = `^\\s*${remark}\\b(?!\\s+(?:on|next)\\b)[\\s,.;:!)]*(?:(?:and|but) )?(?!${NOT_A_REMARK})(?=[^\\s,.;:!)])`;
  const lead =
    "(?:\\s*[,.;:(]\\s*(?:(?:and|but) )?(?:with )?|\\s+(?:(?:(?:and|but) )?with|and|but|that has) )";
  return new RegExp(`${start}|${lead}${remark}[\\s,.;:!)]*$`, "i");
}

const ENERGY: Readonly<Record<string, number>> = { one: 1, two: 2, three: 3 };
/** Words that can stand before what a skill is without changing it. */
export const SIZE_WORDS =
  "simple plain basic normal medium small big large huge strong good great solid tiny holy magic magical iron steel";
const SIZES = SIZE_WORDS.replaceAll(" ", "|");
/** "Energy" where it is a cost, with what can stand between it and what the skill is. */
export const ENERGY_BEFORE_SKILL = `[- ]energy(?:,(?= no[- ]cooldown))? (?=(?:(?:${SIZES}|no[- ]cooldown) )*(?:attack|hit|punch|kick|strike|slash|stab|blow|shot|bolt|blast|fireball|shield|barrier|heal|skill|spell)\\b(?! (?:skills|spells)\\b))`;
/**
 * The cost in "a one energy attack". The model that designs the skill reads it as energy
 * to gain. It counts only where the wish starts by naming its skill. Later on it can be
 * about another skill, as in "when I play a one energy attack".
 */
const ENERGY_COST = new RegExp(
  `^(\\s*(?:i (?:want|need|would like) |i['’]d like |give me )?(?:(?:an?|${SIZES}|no[- ]cooldown),? )*)(one|two|three|[1-3])${ENERGY_BEFORE_SKILL}`,
  "i",
);

function costBefore(wish: string): number | undefined {
  const amount = ENERGY_COST.exec(wish)?.[2]?.toLowerCase();
  return amount === undefined ? undefined : (ENERGY[amount] ?? Number(amount));
}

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
 * Whether the words are really in the wish, and not only in an example. The model
 * sometimes leaves out the middle, as in "once... the whole fight".
 */
function isQuoted(words: unknown, wish: string): boolean {
  if (typeof words !== "string") return false;
  const plain = (text: string) =>
    (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(" ");
  const parts = words
    .split(/\.{2,}|…/)
    .map(plain)
    .filter(Boolean);
  // The spaces keep a part of a word from counting.
  return (
    parts.length > 0 &&
    parts.every((part) => ` ${plain(wish)} `.includes(` ${part} `))
  );
}

export function readTerms(answer: unknown, wish: string): Terms {
  if (!isRecord(answer)) {
    throw new InvalidSkillError("The answer about the cost is not an object");
  }
  const [read] = COSTS[pick(answer.asked_cost, COST_WORDS, "asked cost")];
  const cost =
    (isQuoted(answer.cost_words, wish) ? read : undefined) ?? costBefore(wish);
  const [cooldown] =
    COOLDOWNS[pick(answer.asked_cooldown, COOLDOWN_WORDS, "asked cooldown")];
  return {
    ...(cost !== undefined ? { cost } : {}),
    ...(cooldown !== undefined && isQuoted(answer.cooldown_words, wish)
      ? cooldown === "once"
        ? { once: true }
        : { cooldown }
      : {}),
  };
}

/**
 * The wish without plain remarks such as "big cooldown". The cost and the cooldown are
 * settled before the skill is designed, and such a remark only makes a small model add
 * effects that have to do with waiting. All other wording stays, because code can't tell
 * what it belongs to.
 */
export function withoutRemarks(
  wish: string,
  { cost, cooldown }: Terms,
): string {
  const settled = [
    ...(cost === undefined ? [] : [remarks("cost")]),
    ...(cooldown === undefined ? [] : [remarks("cooldown")]),
  ];
  // Twice, because one remark can stand between the other and the end of the wish.
  const rest = [...settled, ...settled].reduce(
    (left, remark) => left.replace(remark, ""),
    cost !== undefined && cost === costBefore(wish)
      ? wish.replace(ENERGY_COST, "$1")
      : wish,
  );
  return /[\p{L}\p{N}]/u.test(rest) ? rest : wish;
}

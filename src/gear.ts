import { effectsAt } from "./balance";
import { type Changes, describeResult, describeTrigger } from "./describe";
import type { Effect, Skill, SpellClass } from "./skill";

/**
 * A monster core, which is what the player always reads. The code says "gear",
 * because "core" already means an effect that a skill can't do without. The slime
 * consumes cores, so there are no slots, and each one works for the whole run.
 */
export interface Gear {
  readonly name: string;
  readonly flavour: string;
  /** Strongest first. An effect that waits for a skill waits for these types. */
  readonly types: readonly SpellClass[];
  /** Full health that the slime gains for good. */
  readonly health: number;
  readonly law?: Law;
  /** All of them wait for something. The strength is at level 1, as for skills. */
  readonly effects: readonly Effect[];
  /** Set if the AI designed it. */
  readonly byAi?: boolean;
}

/** Rules of the game that a piece can bend. fight.ts makes them true. */
export const LAWS = [
  "encore",
  "spark",
  "bulwark",
  "haste",
  "wildfire",
  "pack",
  "blend",
  "undying",
] as const;
export type Law = (typeof LAWS)[number];

export const SPARK_ENERGY = 1;
/** How many turns longer burn and allies last. */
export const EXTRA_TURNS = 2;
export const BLEND_FACTOR = 3;
/** The share of full health that is left after a deadly hit. */
export const UNDYING_HEALTH = 0.3;

export const LAW_TEXT: Readonly<Record<Law, string>> = {
  encore:
    "The first skill you use each turn happens twice, except effects that wait or make skills ready",
  spark: `You have ${SPARK_ENERGY} more energy every turn`,
  bulwark: "Your shield no longer fades between turns",
  haste:
    "Your skills with a cooldown of 2 turns or more are ready 1 turn sooner",
  wildfire: `Your burn lasts ${EXTRA_TURNS} turns longer`,
  pack: `Your allies stay ${EXTRA_TURNS} turns longer`,
  blend: `The bonus for mixing types is ${BLEND_FACTOR} times as big`,
  undying: `Once per fight, a deadly hit leaves you with ${UNDYING_HEALTH * 100}% health instead`,
};

export function hasLaw(gear: readonly Gear[], law: Law): boolean {
  return gear.some((piece) => piece.law === law);
}

/** The form in which a fight keeps effects that wait. Nobody can use it. */
export function asSkill({ name, flavour, types, effects }: Gear): Skill {
  return {
    name,
    flavour,
    types,
    shape: "burst",
    cost: 0,
    cooldown: 0,
    effects,
  };
}

/** So that a card with a rule and a power shows what the two do together. */
function changedBy(law: Law | undefined): Changes {
  if (law === "wildfire") return { burnTurns: EXTRA_TURNS };
  if (law === "pack") return { allyTurns: EXTRA_TURNS };
  return law === "bulwark" ? { shieldStays: true } : {};
}

/** What all the pieces together change. */
export function changesFrom(gear: readonly Gear[]): Changes {
  return Object.assign({}, ...gear.map(({ law }) => changedBy(law)));
}

/** Everything the piece does at this level, one line each. */
export function describeGear(gear: Gear, level: number): string[] {
  return [
    ...(gear.law ? [LAW_TEXT[gear.law]] : []),
    ...effectsAt(asSkill(gear), level).map((effect) => {
      const result = describeResult(
        effect,
        level,
        `${effect.amount}`,
        changedBy(gear.law),
      );
      return effect.when
        ? `${describeTrigger(effect.when, gear.types, "always")}${result}`
        : result;
    }),
    `${gear.health} more full health`,
  ];
}

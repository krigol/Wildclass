import type { TurnRecord } from "./fight";
import { type Skill, SPELL_CLASSES, type SpellClass } from "./skill";

/** Older fights count half as much after each new one. */
const FADE = 0.5;

interface TypeUsage {
  /** Turns with at least one skill of this type ready. */
  readonly ready: number;
  /** Turns in which the player used one. */
  readonly used: number;
}

/** How the player used each type during the run. */
export type Usage = Readonly<Record<SpellClass, TypeUsage>>;

function forEachType(usageOf: (type: SpellClass) => TypeUsage): Usage {
  return Object.fromEntries(
    SPELL_CLASSES.map((type) => [type, usageOf(type)]),
  ) as Record<SpellClass, TypeUsage>;
}

export const NO_USAGE: Usage = forEachType(() => ({ ready: 0, used: 0 }));

export function addFight(usage: Usage, turns: readonly TurnRecord[]): Usage {
  const count = (
    type: SpellClass,
    skillsIn: (turn: TurnRecord) => readonly Skill[],
  ) =>
    turns.filter((turn) =>
      skillsIn(turn).some((skill) => skill.types.includes(type)),
    ).length;
  return forEachType((type) => ({
    ready: usage[type].ready * FADE + count(type, (turn) => turn.ready),
    used: usage[type].used * FADE + count(type, (turn) => turn.used),
  }));
}

/**
 * How often the player used a type when they could, from 0 to almost 1. A slow
 * skill used whenever it is ready scores high. The extra turn stops a single
 * use from counting as always.
 */
export function scoreOf(usage: Usage, type: SpellClass): number {
  const { ready, used } = usage[type];
  return used / (ready + 1);
}

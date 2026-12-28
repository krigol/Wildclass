import type { Skill } from "./skill";

export type Fighter = "hero" | "enemy";

interface Change {
  readonly who: Fighter;
  /** Health before and after. */
  readonly from: number;
  readonly to: number;
  /** The hero's skill that did it, if any. */
  readonly skill?: Skill;
}

export interface Hit extends Change {
  readonly kind: "hit";
  /** What the shield took. */
  readonly blocked: number;
  /** What hurts, such as "Burning". Left out if the other fighter attacks. */
  readonly cause?: string;
}

export interface Gain extends Change {
  readonly kind: "gain";
  readonly shield: number;
}

/** The hero uses a skill that makes the hero stronger, now or later. */
export interface Boost extends Change {
  readonly kind: "boost";
  readonly skill: Skill;
}

/** One thing that a player should see happen in a fight. */
export type Happening = Hit | Gain | Boost;

/** A happening, and when it lands in seconds. */
export interface Beat {
  readonly happening: Happening;
  readonly at: number;
}

/** Long enough to see who jumps. */
export const LEAP_SECONDS = 0.18;
/** Long enough to see a spell fly. */
export const CAST_SECONDS = 0.34;
/** Between two things that happen to the same fighter. */
const SHORT_GAP = 0.24;
/** The eye has to move to the other fighter. */
const LONG_GAP = 0.42;
/** However much happens, the last thing lands by now. */
export const LONGEST = 1.5;
const DRAIN_SECONDS = 0.22;
/** How long a beaten fighter takes to fall. */
export const FALL_SECONDS = 0.9;
/** For a last look at who fell. */
const REST_SECONDS = 0.25;

/** Spreads out what happened in one moment, so that it can be followed. */
export function beatsOf(happenings: readonly Happening[]): Beat[] {
  const isSpell = happenings.some(
    ({ kind, skill }) => kind === "hit" && skill && skill.types.length > 0,
  );
  const lead = isSpell ? CAST_SECONDS : LEAP_SECONDS;
  let at = lead;
  const beats = happenings.map((happening, index) => {
    const before = happenings[index - 1];
    // The glow of a skill begins together with what the skill does.
    if (before && before.kind !== "boost")
      at += before.who === happening.who ? SHORT_GAP : LONG_GAP;
    return { happening, at };
  });
  if (at <= LONGEST) return beats;
  // The first one keeps its time, or its fighter would start in the middle of a jump.
  const hurry = (LONGEST - lead) / (at - lead);
  return beats.map((beat) => ({
    ...beat,
    at: lead + (beat.at - lead) * hurry,
  }));
}

/** How long the last action of a fight plays, until the loser lies on the ground. */
export function lastBlowSeconds(beats: readonly Beat[]): number {
  return (beats.at(-1)?.at ?? 0) + FALL_SECONDS + REST_SECONDS;
}

/** The health to show at a time, or nothing if this fighter's health is left alone. */
export function healthAt(
  beats: readonly Beat[],
  who: Fighter,
  time: number,
): number | undefined {
  const own = beats.filter(({ happening }) => happening.who === who);
  const last = own.findLast(({ at }) => at <= time);
  if (!last) return own[0]?.happening.from;
  const { from, to } = last.happening;
  const share = Math.min(1, (time - last.at) / DRAIN_SECONDS);
  return Math.round(from + (to - from) * share);
}

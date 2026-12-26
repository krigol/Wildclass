import { ENOUGH_EXPERIENCE } from "./path";
import {
  experienceLeft,
  experienceLimit,
  LEVELS_AT,
  levelFor,
  type Run,
} from "./run";

/** One point of experience on the way to the act's highest level. */
export interface ExperienceStep {
  readonly state: "earned" | "new" | "offered" | "missing";
  /** The level that this point brings, if it brings one. */
  readonly level?: number;
}

/** What the last win or event gave, or what the current fight can give. */
export interface ExperienceChange {
  readonly gained?: number;
  readonly offered?: number;
}

type Progress = Pick<Run, "act" | "hero" | "experience">;

export function experienceSteps(
  { act, experience }: Progress,
  { gained = 0, offered = 0 }: ExperienceChange = {},
): ExperienceStep[] {
  const stateOf = (point: number): ExperienceStep["state"] => {
    if (point <= experience - gained) return "earned";
    if (point <= experience) return "new";
    return point <= experience + offered ? "offered" : "missing";
  };
  const before = experienceLimit(act - 1);
  return Array.from({ length: ENOUGH_EXPERIENCE }, (_, index) => {
    const point = before + index + 1;
    const state = stateOf(point);
    const brings = LEVELS_AT.some((needed) => needed === point);
    return brings ? { state, level: levelFor(point) } : { state };
  });
}

/** Says when the next skill comes, and why there was none after a win. */
export function describeExperience(
  run: Progress,
  { gained = 0, offered = 0 }: ExperienceChange = {},
): string {
  const left = experienceLeft(run);
  if (left === undefined) return "Highest level: no more new skills this act";
  if (offered >= left) return "Win this fight for a new skill";
  return gained > 0
    ? `No new skill this time: ${left} more experience for the next one`
    : `${left} more experience for a new skill`;
}

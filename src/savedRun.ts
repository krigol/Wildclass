import { LAST_ACT } from "./acts";
import { ENEMIES } from "./enemies";
import { EVENTS } from "./events";
import { endTurn, type Fight, type Hero, useSkill } from "./fight";
import type { ForgedGear } from "./forge";
import { type Gear, LAWS } from "./gear";
import type { Stop } from "./path";
import {
  type Choice,
  currentStop,
  type Fusion,
  fusionProblem,
  isActDone,
  type Position,
  type Run,
} from "./run";
import {
  BOOSTS,
  DRAWBACKS,
  EFFECTS,
  type Effect,
  isRecord,
  SHAPES,
  type Skill,
  SPELL_CLASSES,
  TRIGGERS,
} from "./skill";
import type { SkillTiming, TimedSkill } from "./timing";
import type { Usage } from "./usage";

/** What the player did in a fight: the index of the skill they used, or the end of a turn. */
export type Action = number | "end";

/** The skills of a level-up, so that opening the game again brings no new ones. */
export interface Offers {
  readonly choices: readonly Choice[];
  readonly wished: readonly Skill[];
  /** Missing in runs from before there was fusion. */
  readonly fusions?: readonly Fusion[];
}

/** Where in the run the player is, for the parts that the run itself doesn't say. */
export type Stage =
  /** At a stop that isn't finished. Nothing in a fight is random, so its actions are enough. */
  | { readonly at: "stop"; readonly actions: readonly Action[] }
  /** Choosing gear. Without pieces, they still have to be made. */
  | { readonly at: "drop"; readonly forged?: readonly ForgedGear[] }
  /** Choosing a skill to train after an event. */
  | { readonly at: "training" }
  /** Done with the stop. A level-up, the next act or the map comes next. */
  | {
      readonly at: "done";
      readonly offers?: Offers;
      /** Whether the choice of a skill to save is over, after a boss. */
      readonly kept?: true;
    }
  /** The last boss is beaten, and the skill to save isn't chosen yet. */
  | { readonly at: "won"; readonly health: number };

export interface SavedRun {
  readonly run: Run;
  readonly stage: Stage;
  /** What happened so far, for the report at the end. */
  readonly story: readonly string[];
  readonly timedSkills: readonly TimedSkill[];
}

/** Raise it when a save has to be read differently from the ones before. */
const FORMAT = 2;
/** The last format in which cooldowns were one turn lower than what they did. */
const LOW_COOLDOWNS = 1;

/**
 * Counts the cooldowns of an old save as the game does now, so that every skill keeps
 * its timing. Even one that is longer than any new skill's stays as it was.
 */
export function withCountedCooldowns(text: string): unknown {
  return JSON.parse(text, (key, value) =>
    key === "cooldown" && isCount(value) && value > 0 ? value + 1 : value,
  );
}

export function writeRun(saved: SavedRun): string {
  return JSON.stringify({ format: FORMAT, ...saved });
}

/**
 * Reads a saved run, or returns undefined if it can't be continued. The game may
 * have changed since, for example by losing a monster that the path still has.
 */
export function readRun(text: string): SavedRun | undefined {
  let saved: unknown;
  try {
    saved = JSON.parse(text);
    if (isRecord(saved) && saved.format === LOW_COOLDOWNS) {
      saved = withCountedCooldowns(text);
    }
  } catch {
    return undefined;
  }
  if (!isRecord(saved)) return undefined;
  if (saved.format !== FORMAT && saved.format !== LOW_COOLDOWNS) {
    return undefined;
  }
  const { run, stage, story, timedSkills } = saved;
  return isRun(run) &&
    isStage(stage, run) &&
    isListOf(story, isText) &&
    isListOf(timedSkills, isTimedSkill)
    ? { run, stage, story, timedSkills }
    : undefined;
}

/**
 * Plays the actions again. Returns undefined if they don't lead to a running fight,
 * which happens when a new version of the game changed the rules.
 */
export function replay(
  start: Fight,
  actions: readonly Action[],
): Fight | undefined {
  let fight = start;
  try {
    for (const action of actions) {
      fight = action === "end" ? endTurn(fight) : useSkill(fight, action);
    }
  } catch {
    return undefined;
  }
  return fight.outcome === "fighting" ? fight : undefined;
}

type Check<T> = (value: unknown) => value is T;

function isText(value: unknown): value is string {
  return typeof value === "string";
}

/** No amount in a run is ever below zero. */
export function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isIndex(value: unknown): value is number {
  return isCount(value) && Number.isInteger(value);
}

function isListOf<T>(value: unknown, isItem: Check<T>): value is T[] {
  return Array.isArray(value) && value.every(isItem);
}

function isOneOf<T>(value: unknown, allowed: readonly T[]): value is T {
  return allowed.some((option) => option === value);
}

function isMissingOr<T>(
  value: unknown,
  check: Check<T>,
): value is T | undefined {
  return value === undefined || check(value);
}

function isKeyOf<T extends object>(value: unknown, all: T): value is keyof T {
  return isText(value) && Object.hasOwn(all, value);
}

function isEffect(value: unknown): value is Effect {
  return (
    isRecord(value) &&
    isOneOf(value.type, EFFECTS) &&
    isCount(value.amount) &&
    isOneOf(value.when, [undefined, ...TRIGGERS]) &&
    isOneOf(value.boost, [undefined, ...BOOSTS]) &&
    isOneOf(value.lasts, [undefined, "fight"])
  );
}

function hasTypes(value: Record<string, unknown>): boolean {
  return isListOf(value.types, (type) => isOneOf(type, SPELL_CLASSES));
}

export function isSkill(value: unknown): value is Skill {
  return (
    isRecord(value) &&
    isText(value.name) &&
    isText(value.flavour) &&
    hasTypes(value) &&
    isOneOf(value.shape, SHAPES) &&
    isIndex(value.cost) &&
    isIndex(value.cooldown) &&
    isOneOf(value.drawback, [undefined, ...DRAWBACKS]) &&
    isMissingOr(value.idea, isText) &&
    isMissingOr(value.wish, isText) &&
    isOneOf(value.fused, [undefined, 1, 2]) &&
    isListOf(value.effects, isEffect)
  );
}

function isGear(value: unknown): value is Gear {
  return (
    isRecord(value) &&
    isText(value.name) &&
    isText(value.flavour) &&
    hasTypes(value) &&
    isCount(value.health) &&
    isOneOf(value.law, [undefined, ...LAWS]) &&
    isListOf(value.effects, isEffect)
  );
}

function isHero(value: unknown): value is Hero {
  return (
    isRecord(value) &&
    isIndex(value.level) &&
    value.level > 0 &&
    isCount(value.health) &&
    isListOf(value.skills, isSkill) &&
    isListOf(value.gear, isGear)
  );
}

function isUsage(value: unknown): value is Usage {
  return (
    isRecord(value) &&
    SPELL_CLASSES.every((type) => {
      const usage = value[type];
      return isRecord(usage) && isCount(usage.ready) && isCount(usage.used);
    })
  );
}

function isStop(value: unknown): value is Stop {
  if (!isRecord(value) || !isListOf(value.next, isIndex)) return false;
  switch (value.place) {
    case "fight":
    case "elite":
    case "boss":
      return isKeyOf(value.enemy, ENEMIES);
    case "event":
      return isKeyOf(value.event, EVENTS);
    default:
      return value.place === "rest";
  }
}

function isPosition(value: unknown): value is Position {
  return isRecord(value) && isIndex(value.step) && isIndex(value.index);
}

function isRun(value: unknown): value is Run {
  if (!isRecord(value)) return false;
  const { act, hero, usage, experience, path, route, fusing } = value;
  return (
    isIndex(act) &&
    act >= 1 &&
    act <= LAST_ACT &&
    isHero(hero) &&
    isUsage(usage) &&
    isCount(experience) &&
    isOneOf(fusing, [undefined, true]) &&
    isListOf(path, (step) => isListOf(step, isStop)) &&
    path.length > 0 &&
    path.every((step, index) =>
      step.every((stop) =>
        stop.next.every((next) => path[index + 1]?.[next] !== undefined),
      ),
    ) &&
    isListOf(route, isPosition) &&
    route.every(
      ({ step, index }, at) => step === at && path[step]?.[index] !== undefined,
    )
  );
}

function isTiming(value: unknown): value is SkillTiming {
  return isRecord(value) && isCount(value.ms);
}

function isTimedSkill(value: unknown): value is TimedSkill {
  return (
    isRecord(value) &&
    isTiming(value) &&
    isText(value.name) &&
    isIndex(value.level) &&
    isMissingOr(value.problem, isText)
  );
}

function isForged(value: unknown): value is ForgedGear {
  return (
    isRecord(value) &&
    isOneOf(value.goal, ["fits", "wild"]) &&
    isGear(value.gear) &&
    isMissingOr(value.timing, isTiming)
  );
}

function isChoice(value: unknown): value is Choice {
  if (!isRecord(value) || !isRecord(value.made)) return false;
  const { skill, timing } = value.made;
  return (
    isOneOf(value.kind, ["strengthen", "twist", "new"]) &&
    isSkill(skill) &&
    isMissingOr(timing, isTiming)
  );
}

function isFusion(value: unknown, run: Run): value is Fusion {
  if (!isRecord(value) || !isListOf(value.pair, isIndex)) return false;
  const [first, second, ...more] = value.pair;
  return (
    first !== undefined &&
    second !== undefined &&
    more.length === 0 &&
    !fusionProblem(run, [first, second]) &&
    isSkill(value.skill)
  );
}

function isOffers(value: unknown, run: Run): value is Offers {
  return (
    isRecord(value) &&
    isListOf(value.choices, isChoice) &&
    isListOf(value.wished, isSkill) &&
    isMissingOr(value.fusions, (all) =>
      isListOf(all, (one) => isFusion(one, run)),
    )
  );
}

function isAction(value: unknown): value is Action {
  return value === "end" || isIndex(value);
}

function isStage(value: unknown, run: Run): value is Stage {
  if (!isRecord(value)) return false;
  const stop = currentStop(run);
  switch (value.at) {
    case "stop":
      return stop !== undefined && isListOf(value.actions, isAction);
    case "drop":
      return (
        stop !== undefined &&
        "enemy" in stop &&
        isMissingOr(value.forged, (forged) => isListOf(forged, isForged))
      );
    case "training":
      return stop?.place === "event";
    case "won":
      return (
        stop?.place === "boss" && run.act === LAST_ACT && isCount(value.health)
      );
    default:
      return (
        value.at === "done" &&
        isMissingOr(value.offers, (offers) => isOffers(offers, run)) &&
        (value.kept === undefined || (value.kept === true && isActDone(run)))
      );
  }
}

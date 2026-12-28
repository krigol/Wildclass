import { actPlan, LAST_ACT } from "./acts";
import type { Rescue } from "./askModel";
import { growsWithTraining } from "./balance";
import { BASE_SKILLS } from "./baseSkills";
import { pickCost } from "./cost";
import { directionFor } from "./direction";
import { enemyAt } from "./enemies";
import { EVENTS, type EventChoice, type Result, shareOf } from "./events";
import { type Fight, type Hero, maxHealth, startFight } from "./fight";
import type { FusionRequest } from "./fusion";
import type { Gear } from "./gear";
import { pickIdea } from "./ideas";
import { levelUpTypes, type Random, type TypeMix } from "./levelUp";
import {
  ENOUGH_EXPERIENCE,
  EXPERIENCE,
  makePath,
  type Path,
  type Plan,
  type Stop,
} from "./path";
import { isAttack, type Skill, type SpellClass } from "./skill";
import {
  type Goal,
  type MadeSkill,
  makeSkill,
  type SkillModel,
} from "./skillMaker";
import { addFight, NO_USAGE, type Usage } from "./usage";

/** Two different types, so Twist has something to work with from the start. */
export const STARTING_SKILLS = 2;

/** A new skill replaces an old one once the hero knows this many. */
export const MAX_SKILLS = 6;
/**
 * The experience needed for each level after the first. Each act brings as much as
 * every route has, so all of an act's levels can be reached in it.
 */
export const LEVELS_AT = [
  1, 2, 3, 5, 7, 8, 9, 10, 12, 14, 16, 17, 19, 21,
] as const;
export const MAX_LEVEL = LEVELS_AT.length + 1;

/** Shares of full health. */
const RECOVERY_AFTER_FIGHT = 0.1;
export const REST_RECOVERY = 0.4;

export interface Position {
  /** From 0, unlike the steps that players see. */
  readonly step: number;
  readonly index: number;
}

export interface Run {
  /** From 1. */
  readonly act: number;
  readonly hero: Hero;
  readonly usage: Usage;
  readonly experience: number;
  readonly path: Path;
  /** Every stop so far. The last one is where the hero is now. */
  readonly route: readonly Position[];
  /** Set by the first fusion, because it leaves a skill place empty again. */
  readonly fusing?: true;
}

export interface Choice {
  readonly kind: Goal;
  readonly made: MadeSkill;
}

/** A type brings its basic attack. A skill comes from an earlier run. */
export type StartingPick = SpellClass | Skill;

const skillOf = (pick: StartingPick): Skill =>
  typeof pick === "string" ? BASE_SKILLS[pick] : pick;

/**
 * The type whose basic attack comes on top. A hero with only
 * saved skills could often do nothing, or never hurt anyone.
 */
export function needsBasicAttack(
  picks: readonly StartingPick[],
): SpellClass | undefined {
  const skills = picks.map(skillOf);
  return hasBasicAttack(skills) ? undefined : skills[0]?.types[0];
}

export function startRun(picks: readonly StartingPick[], random: Random): Run {
  if (
    picks.length !== STARTING_SKILLS ||
    new Set(picks).size !== STARTING_SKILLS
  ) {
    throw new RangeError(`Pick ${STARTING_SKILLS} different types or skills`);
  }
  const extra = needsBasicAttack(picks);
  return {
    act: 1,
    hero: {
      level: 1,
      health: maxHealth({ level: 1, gear: [] }),
      skills: [...(extra ? [extra] : []), ...picks].map(skillOf),
      gear: [],
    },
    usage: NO_USAGE,
    experience: 0,
    path: makePath(actPlan(1), random, hasQuietFights),
    route: [],
  };
}

/** What an event can give, depending on the choice and on luck. */
const EVENT_EXPERIENCE = [
  ...new Set(
    Object.values(EVENTS).flatMap(({ choices }) =>
      choices.flatMap(({ results }) =>
        results.map(({ experience = 0 }: Result) => experience),
      ),
    ),
  ),
];

/**
 * Whether every route through the first act has a normal fight that brings no
 * level, whatever its events give. That fight brings the first gear.
 */
export function hasQuietFights(plan: Plan): boolean {
  const isSure = (step: number, index: number, before: number): boolean => {
    const stop = plan[step]?.[index];
    if (!stop) return false;
    const gains =
      stop.place === "event" ? EVENT_EXPERIENCE : [EXPERIENCE[stop.place]];
    return gains.every((gain) => {
      const after = before + gain;
      const limit = experienceLimit(1);
      const isQuiet =
        levelFor(Math.min(after, limit)) === levelFor(Math.min(before, limit));
      if (stop.place === "fight" && isQuiet) return true;
      return (
        stop.next.length > 0 &&
        stop.next.every((next) => isSure(step + 1, next, after))
      );
    });
  };
  return (plan[0] ?? []).every((_, index) => isSure(0, index, 0));
}

function stopAt(path: Path, { step, index }: Position): Stop {
  const stop = path[step]?.[index];
  if (!stop) throw new RangeError(`There is no stop ${index} in step ${step}`);
  return stop;
}

/** Where the hero is, or undefined before the first step. */
export function currentStop({ path, route }: Run): Stop | undefined {
  const position = route.at(-1);
  return position && stopAt(path, position);
}

/** The stops the hero can go to next. */
export function nextStops(run: Run): Position[] {
  const step = run.route.length;
  const stop = currentStop(run);
  const indexes = stop ? stop.next : [...(run.path[0] ?? []).keys()];
  return indexes.map((index) => ({ step, index }));
}

export function travel(run: Run, index: number): Run {
  const next = nextStops(run).find((position) => position.index === index);
  if (!next) throw new RangeError(`No road leads to stop ${index}`);
  return { ...run, route: [...run.route, next] };
}

/** The fight at the hero's stop. */
export function startStopFight(run: Run): Fight {
  const stop = currentStop(run);
  if (!stop || !("enemy" in stop)) throw new RangeError("Nobody to fight here");
  const { growth } = actPlan(run.act);
  return startFight(run.hero, enemyAt(stop.enemy, run.route.length, growth));
}

/** Changes health by a share of full health. This alone never kills the hero. */
function changeHealth(hero: Hero, share: number): Hero {
  const full = maxHealth(hero);
  const change = Math.sign(share) * shareOf(full, Math.abs(share));
  const health = Math.max(1, Math.min(full, hero.health + change));
  return { ...hero, health };
}

/** Takes the health left after a won fight, some recovery and the experience. */
export function finishFight(run: Run, fight: Fight): Run {
  const hero = { ...run.hero, health: fight.health };
  const place = currentStop(run)?.place ?? "fight";
  return {
    ...run,
    hero: changeHealth(hero, RECOVERY_AFTER_FIGHT),
    usage: addFight(run.usage, fight.turns),
    experience: run.experience + EXPERIENCE[place],
  };
}

/** The step whose fight drops gear in every act after the first. */
const GEAR_STEP = 2;

/**
 * Whether a normal fight brings gear, once in each act. In the first act, all early
 * fights bring a level, so the gear waits for the first one that doesn't. Every
 * route has one, because of `hasQuietFights`.
 */
function fightDropsGear(run: Run): boolean {
  if (run.act > 1) return run.route.length === GEAR_STEP;
  const elites = run.route.filter(
    (position) => stopAt(run.path, position).place === "elite",
  );
  const hasDropped = run.hero.gear.length > elites.length;
  return !hasDropped && !canLevelUp(run);
}

/**
 * Whether the fight that was just won brings a piece of gear. The run must already
 * have its experience. After the last boss, there is no use for gear.
 */
export function dropsGear(run: Run): boolean {
  const place = currentStop(run)?.place;
  return (
    place === "elite" ||
    (place === "boss" && run.act < LAST_ACT) ||
    (place === "fight" && fightDropsGear(run))
  );
}

/** Takes the gear for good, with the health that it brings. */
export function swallow(run: Run, piece: Gear): Run {
  const { hero } = run;
  return {
    ...run,
    hero: {
      ...hero,
      gear: [...hero.gear, piece],
      health: hero.health + piece.health,
    },
  };
}

export function rest(run: Run): Run {
  return { ...run, hero: changeHealth(run.hero, REST_RECOVERY) };
}

/** Applies the result of an event, except for training, which needs a choice. */
export function applyResult(
  run: Run,
  { health = 0, experience = 0 }: Result,
): Run {
  return {
    ...run,
    hero: changeHealth(run.hero, health),
    experience: run.experience + experience,
  };
}

export function rollResult({ results }: EventChoice, random: Random): Result {
  return results[Math.floor(random() * results.length)] ?? results[0];
}

/** A skill can be trained once, if it has an amount that can grow. */
export function canTrain(skill: Skill): boolean {
  return !skill.trained && skill.effects.some(growsWithTraining);
}

export function train(run: Run, index: number): Run {
  const { skills } = run.hero;
  const skill = skills[index];
  if (!skill || !canTrain(skill)) {
    throw new RangeError(`Skill ${index} can't be trained`);
  }
  return {
    ...run,
    hero: {
      ...run.hero,
      skills: skills.map((other) =>
        other === skill ? { ...skill, trained: true } : other,
      ),
    },
  };
}

/** The level that this much experience is enough for. */
export function levelFor(experience: number): number {
  return 1 + LEVELS_AT.filter((needed) => experience >= needed).length;
}

/** All the experience that counts by the end of this act. */
export function experienceLimit(act: number): number {
  return act * ENOUGH_EXPERIENCE;
}

export function canLevelUp({ act, hero, experience }: Run): boolean {
  return hero.level < levelFor(Math.min(experience, experienceLimit(act)));
}

/** Whether the act's boss is beaten and another act follows. */
export function isActDone(run: Run): boolean {
  return currentStop(run)?.place === "boss" && run.act < LAST_ACT;
}

/**
 * The next act, with full health and a new path. Experience that was too much for
 * the last act is lost, so that every act has the same number of level-ups.
 */
export function nextAct(run: Run, random: Random): Run {
  if (!isActDone(run)) throw new RangeError("This act isn't over yet");
  const act = run.act + 1;
  return {
    ...run,
    act,
    hero: { ...run.hero, health: maxHealth(run.hero) },
    experience: experienceLimit(run.act),
    path: makePath(actPlan(act), random),
    route: [],
  };
}

/** Experience still needed for the next level, or undefined at the act's last one. */
export function experienceLeft({
  act,
  hero,
  experience,
}: Pick<Run, "act" | "hero" | "experience">): number | undefined {
  const needed = LEVELS_AT[hero.level - 1];
  return needed === undefined || needed > experienceLimit(act)
    ? undefined
    : Math.max(0, needed - experience);
}

/**
 * A hero without a cheap attack that is always ready could be left with nothing to
 * do. A designed one is as good as a type's basic attack.
 */
function hasBasicAttack(skills: readonly Skill[]): boolean {
  return skills.some(
    (skill) =>
      skill.cooldown === 0 &&
      skill.cost === 1 &&
      skill.drawback !== "once" &&
      isAttack(skill),
  );
}

/** Whether the hero can forget this skill to make room for the new one. */
export function canReplace({ hero }: Run, index: number, by: Skill): boolean {
  return (
    hero.skills[index] !== undefined &&
    hasBasicAttack(hero.skills.with(index, by))
  );
}

/**
 * Gains a level, and the health that comes with it. The hero learns the skill, if
 * there is one. With all slots full, it takes the place of an old skill.
 */
export function levelUp(run: Run, skill?: Skill, replaced?: number): Run {
  const { hero } = run;
  if (skill && replaced === undefined && hero.skills.length >= MAX_SKILLS) {
    throw new RangeError("Another skill has to make room first");
  }
  if (skill && replaced !== undefined && !canReplace(run, replaced, skill)) {
    throw new RangeError(`Skill ${replaced} can't be replaced`);
  }
  const learned = (known: Skill) =>
    replaced === undefined
      ? [...hero.skills, known]
      : hero.skills.with(replaced, known);
  return gainLevel(run, skill ? learned(skill) : hero.skills);
}

function gainLevel(run: Run, skills: readonly Skill[]): Run {
  const { hero } = run;
  const level = hero.level + 1;
  const health = hero.health + maxHealth({ ...hero, level }) - maxHealth(hero);
  return { ...run, hero: { ...hero, level, health, skills } };
}

/** The places of two skills of the hero. */
export type Pair = readonly [number, number];

/** What the model made of two skills. The player can still say no. */
export interface Fusion {
  readonly pair: Pair;
  readonly skill: Skill;
}

/** Fusion begins once every skill place was taken, and then stays for the run. */
export function hasFusion({ hero, fusing }: Run): boolean {
  return fusing === true || hero.skills.length >= MAX_SKILLS;
}

function withoutPair({ hero }: Run, pair: Pair): Skill[] {
  return hero.skills.filter((_, index) => !pair.includes(index));
}

/** The two skills, and what the hero knows beside them. */
export function fusionRequest(run: Run, pair: Pair): FusionRequest | undefined {
  const [one, other] = pair.map((index) => run.hero.skills[index]);
  if (!one || !other || one === other) return undefined;
  return { parts: [one, other], others: withoutPair(run, pair) };
}

/** Why the hero can't fuse these two, or nothing if they can. */
export function fusionProblem(run: Run, pair: Pair): string | undefined {
  const request = fusionRequest(run, pair);
  if (!request) return "Pick two skills";
  // A fused skill always has a cooldown, so it is never a basic attack.
  return hasBasicAttack(request.others) ? undefined : "Only basic attack";
}

/** Gains a level like a new skill does. The fused skill takes the place of the first. */
export function fuse(run: Run, pair: Pair, skill: Skill): Run {
  if (!hasFusion(run) || fusionProblem(run, pair)) {
    throw new RangeError("These skills can't be fused");
  }
  const [first, second] = pair;
  const skills = run.hero.skills
    .with(first, skill)
    .filter((_, index) => index !== second);
  return { ...gainLevel(run, skills), fusing: true };
}

function isSameMix(one: TypeMix, other: TypeMix): boolean {
  return (
    one.length === other.length && one.every((type) => other.includes(type))
  );
}

/** More would leave no energy to use the skill again. */
const REPEATABLE_COST = 1;
/** Heroes get a repeatable offer at every second level, or more often if it helps them. */
const REPEATABLE_EVERY = 2;

/**
 * Which of the offers has no cooldown, if any. A hero with effects like "each time you
 * use another Fire skill" gets one that sets them off whenever an offer has the types
 * for it, or only the basic attacks could be used again and again.
 */
export function repeatableOffer(
  { level, skills, gear }: Hero,
  mixes: readonly TypeMix[],
  random: Random,
): TypeMix | undefined {
  const engines = [...skills, ...gear].flatMap(({ types, effects }) =>
    effects.map(({ when }) => ({ types, when })),
  );
  const fitting = mixes.filter((mix) =>
    engines.some(
      ({ types, when }) =>
        when === "attack" ||
        (when === "skill" && types.some((type) => mix.includes(type))),
    ),
  );
  if (fitting.length === 0 && level % REPEATABLE_EVERY !== 0) return undefined;
  const pool = fitting.length > 0 ? fitting : mixes;
  return pool[Math.floor(random() * pool.length)];
}

/**
 * All three are designed by the model, one after the other, because each one
 * should differ from the ones before.
 */
export async function levelUpChoices(
  { hero, usage }: Pick<Run, "hero" | "usage">,
  model: SkillModel,
  random: Random,
  rescue: Rescue<Goal>,
  /** The player can leave with a fusion while the model still designs. */
  isWanted: () => boolean = () => true,
): Promise<Choice[]> {
  const { strengthen, twist, somethingNew } = levelUpTypes(
    usage,
    hero.skills,
    random,
  );
  const repeated = repeatableOffer(
    hero,
    [strengthen, twist, ...(somethingNew ? [somethingNew] : [])],
    random,
  );
  const choices: Choice[] = [];
  const design = async (
    goal: Goal,
    mix: TypeMix,
    focus: readonly SpellClass[],
    differentFrom?: Skill,
  ): Promise<Skill> => {
    const offered = choices.map(({ made }) => made.skill);
    const known = [...hero.skills, ...offered];
    const repeatable = mix === repeated;
    const idea = pickIdea(
      { mix, known: hero.skills, offered, focus, repeatable },
      random,
    );
    const made = await makeSkill(
      {
        goal,
        direction: directionFor(mix, {
          known: hero.skills,
          idea,
          cost: repeatable
            ? REPEATABLE_COST
            : pickCost({ idea, skills: known }, random),
          differentFrom,
          repeatable,
        }),
        // Only names from the same types. "Ice Spike" could lead a small model to
        // add frost to a fire skill, even when told to avoid the name.
        avoidNames: known
          .filter((skill) => skill.types.every((type) => mix.includes(type)))
          .map((skill) => skill.name),
      },
      model,
      rescue,
    );
    choices.push({ kind: goal, made });
    return made.skill;
  };

  // Without rare types, each choice takes its idea from the type it leads with.
  // Two ideas from the same type would leave no twist.
  const sameMix = isSameMix(twist, strengthen);
  const first = await design(
    "strengthen",
    strengthen,
    sameMix ? [strengthen[0]] : [],
  );
  if (!isWanted()) return choices;
  if (sameMix) {
    await design("twist", twist, [twist[0]], first);
  } else {
    // The rare types should change how the skill works, not only its colour.
    const rare = twist.filter((type) => !strengthen.includes(type));
    await design("twist", twist, rare);
  }
  // The new type has to show how it plays, so the idea comes from it.
  if (somethingNew && isWanted()) {
    await design("new", somethingNew, [somethingNew[0]]);
  }
  return choices;
}

import { growsWithTraining } from "./balance";
import { BASE_SKILLS } from "./baseSkills";
import { pickCost } from "./cost";
import { directionFor } from "./direction";
import { enemyAt } from "./enemies";
import { type EventChoice, type Result, shareOf } from "./events";
import { type Fight, type Hero, maxHealth, startFight } from "./fight";
import { pickIdea } from "./ideas";
import { levelUpTypes, type Random, type TypeMix } from "./levelUp";
import { EXPERIENCE, makePath, type Path, type Stop } from "./path";
import type { Skill, SpellClass } from "./skill";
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
/** The experience needed for each level after the first. */
const LEVELS_AT = [1, 2, 3, 5, 7] as const;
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
  readonly hero: Hero;
  readonly usage: Usage;
  readonly experience: number;
  readonly path: Path;
  /** Every stop so far. The last one is where the hero is now. */
  readonly route: readonly Position[];
}

export interface Choice {
  readonly kind: Goal | "new";
  readonly made: MadeSkill;
}

export function startRun(types: readonly SpellClass[], random: Random): Run {
  if (
    types.length !== STARTING_SKILLS ||
    new Set(types).size !== STARTING_SKILLS
  ) {
    throw new RangeError(`Pick ${STARTING_SKILLS} different types`);
  }
  return {
    hero: {
      level: 1,
      health: maxHealth(1),
      skills: types.map((type) => BASE_SKILLS[type]),
    },
    usage: NO_USAGE,
    experience: 0,
    path: makePath(random),
    route: [],
  };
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
  return startFight(run.hero, enemyAt(stop.enemy, run.route.length));
}

/** Changes health by a share of full health. This alone never kills the hero. */
function changeHealth(hero: Hero, share: number): Hero {
  const full = maxHealth(hero.level);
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

function levelFor(experience: number): number {
  return 1 + LEVELS_AT.filter((needed) => experience >= needed).length;
}

export function canLevelUp({ hero, experience }: Run): boolean {
  return hero.level < levelFor(experience);
}

/** Experience still needed for the next level, or undefined at the last one. */
export function experienceLeft({ hero, experience }: Run): number | undefined {
  const needed = LEVELS_AT[hero.level - 1];
  return needed === undefined ? undefined : Math.max(0, needed - experience);
}

/** A hero who only had skills with a cooldown could be left with nothing to do. */
function hasReadySkill(skills: readonly Skill[]): boolean {
  return skills.some((skill) => skill.cooldown === 0);
}

/** Whether the hero can forget this skill to make room for the new one. */
export function canReplace({ hero }: Run, index: number, by: Skill): boolean {
  return (
    hero.skills[index] !== undefined &&
    hasReadySkill(hero.skills.with(index, by))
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
  const level = hero.level + 1;
  const learned = (known: Skill) =>
    replaced === undefined
      ? [...hero.skills, known]
      : hero.skills.with(replaced, known);
  return {
    ...run,
    hero: {
      level,
      health: hero.health + maxHealth(level) - maxHealth(hero.level),
      skills: skill ? learned(skill) : hero.skills,
    },
  };
}

function isSameMix(one: TypeMix, other: TypeMix): boolean {
  return (
    one.length === other.length && one.every((type) => other.includes(type))
  );
}

/** Strengthen and Twist are designed by the model. Something new is a base skill. */
export async function levelUpChoices(
  { hero, usage }: Pick<Run, "hero" | "usage">,
  model: SkillModel | null,
  random: Random,
): Promise<Choice[]> {
  const types = levelUpTypes(usage, hero.skills, random);
  // Only names from the same types. "Ice Spike" could lead a small model to
  // add frost to a fire skill, even when told to avoid the name.
  const namesWithin = (mix: TypeMix, skills: readonly Skill[]) =>
    skills
      .filter((skill) => skill.types.every((type) => mix.includes(type)))
      .map((skill) => skill.name);

  // Without rare types, each choice takes its idea from the type it leads with.
  // Two ideas from the same type would leave no twist.
  const sameMix = isSameMix(types.twist, types.strengthen);
  const strengthenIdea = pickIdea(
    {
      mix: types.strengthen,
      known: hero.skills,
      focus: sameMix ? [types.strengthen[0]] : [],
    },
    random,
  );
  const strengthen = await makeSkill(
    {
      goal: "strengthen",
      direction: directionFor(types.strengthen, {
        known: hero.skills,
        idea: strengthenIdea,
        cost: pickCost({ idea: strengthenIdea, skills: hero.skills }, random),
      }),
      avoidNames: namesWithin(types.strengthen, hero.skills),
    },
    model,
  );
  const known = [...hero.skills, strengthen.skill];
  const twistIdea = pickIdea(
    {
      mix: types.twist,
      known: hero.skills,
      offered: strengthen.skill,
      // The rare types should change how the skill works, not only its colour.
      focus: sameMix
        ? [types.twist[0]]
        : types.twist.filter((type) => !types.strengthen.includes(type)),
    },
    random,
  );
  const twist = await makeSkill(
    {
      goal: "twist",
      direction: directionFor(types.twist, {
        known: hero.skills,
        idea: twistIdea,
        cost: pickCost({ idea: twistIdea, skills: known }, random),
        differentFrom: sameMix ? strengthen.skill : undefined,
      }),
      avoidNames: namesWithin(types.twist, known),
    },
    model,
  );
  const choices: Choice[] = [
    { kind: "strengthen", made: strengthen },
    { kind: "twist", made: twist },
  ];
  if (types.somethingNew) {
    const skill = BASE_SKILLS[types.somethingNew];
    choices.push({ kind: "new", made: { skill, source: "handmade" } });
  }
  return choices;
}

import { BASE_SKILLS } from "./baseSkills";
import { pickCost } from "./cost";
import { directionFor } from "./direction";
import { ENEMIES, type EnemyKind } from "./enemies";
import { type Fight, type Hero, maxHealth, startFight } from "./fight";
import { pickIdea } from "./ideas";
import { levelUpTypes, type Random, type TypeMix } from "./levelUp";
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

export interface Run {
  readonly hero: Hero;
  readonly usage: Usage;
}

export interface Choice {
  readonly kind: Goal | "new";
  readonly made: MadeSkill;
}

export function startRun(types: readonly SpellClass[]): Run {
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
  };
}

/** The hero gains a level after each fight, so the level says which one is next. */
function nextEnemy({ hero }: Run): EnemyKind {
  const enemy = ENEMIES[hero.level - 1];
  if (!enemy) throw new RangeError("The run is over");
  return enemy;
}

export function nextFight(run: Run): Fight {
  return startFight(run.hero, nextEnemy(run));
}

export function isLastFight({ hero }: Run): boolean {
  return hero.level === ENEMIES.length;
}

export function finishFight({ hero, usage }: Run, fight: Fight): Run {
  return {
    hero: { ...hero, health: fight.health },
    usage: addFight(usage, fight.turns),
  };
}

/** Learns the skill, gains a level and recovers half of the missing health. */
export function levelUp({ hero, usage }: Run, skill: Skill): Run {
  const level = hero.level + 1;
  const missing = maxHealth(level) - hero.health;
  return {
    hero: {
      level,
      health: hero.health + Math.ceil(missing / 2),
      skills: [...hero.skills, skill],
    },
    usage,
  };
}

function isSameMix(one: TypeMix, other: TypeMix): boolean {
  return (
    one.length === other.length && one.every((type) => other.includes(type))
  );
}

/** Strengthen and Twist are designed by the model. Something new is a base skill. */
export async function levelUpChoices(
  { hero, usage }: Run,
  model: SkillModel | null,
  random: Random,
): Promise<Choice[]> {
  const types = levelUpTypes(usage, hero.skills, random);
  // Only names from the same types. "Frost Bolt" could lead a small model to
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

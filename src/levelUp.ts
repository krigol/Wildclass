import { type Skill, SPELL_CLASSES, type SpellClass } from "./skill";
import { scoreOf, type Usage } from "./usage";

export const MAX_TYPES = 3;
const MAX_RARE_TYPES = 2;
/** Types with at least this share of the top score belong to the mix. */
const SIMILAR_USE = 0.7;

/** Strongest first. */
export type TypeMix = readonly [SpellClass, ...SpellClass[]];

export interface LevelUpTypes {
  /** The most used types. */
  readonly strengthen: TypeMix;
  /**
   * The same mix with rarely used types. If there are none, the mix with its
   * second type first.
   */
  readonly twist: TypeMix;
  /** A type the hero has no skill for, if any is left, then the most used type. */
  readonly somethingNew: TypeMix | undefined;
}

/** Returns a number from 0 up to, but not including, 1, like Math.random. */
export type Random = () => number;

function pickSome<T>(from: readonly T[], count: number, random: Random): T[] {
  const left = [...from];
  const picked: T[] = [];
  while (picked.length < count && left.length > 0) {
    picked.push(...left.splice(Math.floor(random() * left.length), 1));
  }
  return picked;
}

function asMix(types: readonly SpellClass[]): TypeMix {
  const [strongest, ...others] = types;
  if (strongest === undefined) {
    throw new RangeError("The player used no type yet");
  }
  return [strongest, ...others];
}

/**
 * Decides the types of the three choices. Every designed skill stays within them.
 * Call it after a win: only typed skills can hurt an enemy, so one was used.
 */
export function levelUpTypes(
  usage: Usage,
  skills: readonly Skill[],
  random: Random,
): LevelUpTypes {
  const score = (type: SpellClass) => scoreOf(usage, type);
  const strongestFirst = (types: readonly SpellClass[]) =>
    [...types].sort((a, b) => score(b) - score(a));

  const used = asMix(
    strongestFirst(SPELL_CLASSES.filter((type) => usage[type].used > 0)),
  );
  const isSimilar = (type: SpellClass) =>
    score(type) >= score(used[0]) * SIMILAR_USE;

  const mix = strongestFirst(
    pickSome(used.filter(isSimilar), MAX_TYPES, random),
  );
  const rare = strongestFirst(
    pickSome(
      used.filter((type) => !isSimilar(type)),
      1 + Math.floor(random() * MAX_RARE_TYPES),
      random,
    ),
  );
  const twist =
    rare.length > 0
      ? // The limit still applies, so rare types can replace the weakest of the mix.
        [...mix.slice(0, MAX_TYPES - rare.length), ...rare]
      : [...mix.slice(1), ...mix.slice(0, 1)];
  const known = new Set(skills.flatMap((skill) => skill.types));
  const unknown = SPELL_CLASSES.filter((type) => !known.has(type));
  const [fresh] = pickSome(unknown, 1, random);
  return {
    strengthen: asMix(mix),
    twist: asMix(twist),
    // The favourite can be a type whose skills are all forgotten by now.
    somethingNew: fresh && [
      fresh,
      ...used.filter((type) => type !== fresh).slice(0, 1),
    ],
  };
}

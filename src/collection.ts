import { describeCooldown, describeKind, describeSkill } from "./describe";
import { isCount, isSkill, withCountedCooldowns } from "./savedRun";
import { isBasic, isRecord, type Skill } from "./skill";

/** The skills saved from earlier runs. It outlives every run. */
export interface Collection {
  /** How many skills fit. There is no upper limit. */
  readonly places: number;
  /** Newest first. */
  readonly skills: readonly Skill[];
}

/** One won run then fills every place: two bosses, and one more with its own place. */
export const FIRST_PLACES = 2;

export const NO_COLLECTION: Collection = { places: FIRST_PLACES, skills: [] };

/** The skill as it was learned. Training is only for the run it happened in. */
function untrained({ trained: _, ...skill }: Skill): Skill {
  return skill;
}

function isSame(one: Skill, other: Skill): boolean {
  return JSON.stringify(untrained(one)) === JSON.stringify(untrained(other));
}

/** Everyone can start with the basic attacks anyway. */
export function canKeep({ skills }: Collection, skill: Skill): boolean {
  return !isBasic(skill) && !skills.some((known) => isSame(known, skill));
}

export function isFull({ places, skills }: Collection): boolean {
  return skills.length >= places;
}

/** The prize for winning a whole run. */
export function addPlace(collection: Collection): Collection {
  return { ...collection, places: collection.places + 1 };
}

/** Saves the skill. With every place taken, it needs one that makes room. */
export function keep(
  collection: Collection,
  skill: Skill,
  replaced?: Skill,
): Collection {
  if (!canKeep(collection, skill)) {
    throw new RangeError(`${skill.name} can't be saved`);
  }
  const left = replaced
    ? collection.skills.filter((known) => !isSame(known, replaced))
    : collection.skills;
  if (left.length >= collection.places) {
    throw new RangeError("Another skill has to make room first");
  }
  return { ...collection, skills: [untrained(skill), ...left] };
}

/** Keeps a cost together as one word, or "2 energy" would find any card with a 2. */
function searchable(text: string): string {
  return text.toLowerCase().replace(/(\d+) energy/g, "$1-energy");
}

/** Everything on the skill's card, so a search finds what the player remembers. */
function textOf(skill: Skill): string {
  const parts = [
    skill.name,
    describeKind(skill),
    `${skill.cost} energy`,
    describeCooldown(skill),
    ...describeSkill(skill, 1),
    skill.flavour,
    skill.wish ?? "",
  ];
  return searchable(parts.join(" "));
}

/** The skills with every word of the search somewhere on their card. */
export function search(skills: readonly Skill[], query: string): Skill[] {
  const words = searchable(query).split(/\s+/).filter(Boolean);
  return skills.filter((skill) => {
    const text = textOf(skill);
    return words.every((word) => text.includes(word));
  });
}

/** Without a format, the cooldowns are one turn lower than what they did. */
const FORMAT = 2;

export function writeCollection(collection: Collection): string {
  return JSON.stringify({ format: FORMAT, ...collection });
}

/**
 * Reads the collection and leaves out skills that this version of the game doesn't
 * know. `isWhole` says whether anything had to be left out.
 */
export function readCollection(text: string): {
  readonly collection: Collection;
  readonly isWhole: boolean;
} {
  let saved: unknown;
  try {
    saved = JSON.parse(text);
    if (isRecord(saved) && saved.format === undefined) {
      saved = withCountedCooldowns(text);
    }
  } catch {
    saved = undefined;
  }
  if (!isRecord(saved) || !Array.isArray(saved.skills)) {
    return { collection: NO_COLLECTION, isWhole: false };
  }
  const skills = saved.skills.filter(isSkill);
  const { places } = saved;
  const hasPlaces = isCount(places) && Number.isInteger(places);
  return {
    collection: {
      places: Math.max(FIRST_PLACES, skills.length, hasPlaces ? places : 0),
      skills,
    },
    isWhole: hasPlaces && skills.length === saved.skills.length,
  };
}

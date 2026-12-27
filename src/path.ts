import type { EnemyId } from "./enemies";
import { EVENTS, type EventId } from "./events";
import type { Random } from "./levelUp";

type Place =
  | { readonly place: "fight" | "elite" | "boss"; readonly enemy: EnemyId }
  | { readonly place: "event"; readonly event: EventId }
  | { readonly place: "rest" };

export type Stop = Place & {
  /** The stops of the next step that a road leads to. */
  readonly next: readonly number[];
};

/** All stops by step, from the first fights to the boss. */
export type Path = readonly (readonly Stop[])[];

/** What a stop gives to a hero who gets through it. */
export const EXPERIENCE = {
  fight: 1,
  elite: 2,
  boss: 0,
  event: 0,
  rest: 0,
} as const satisfies Readonly<Record<Stop["place"], number>>;

/** Every route gives at least this much before the boss: enough for all level-ups. */
export const ENOUGH_EXPERIENCE = 7;

/** Always fights. After the middle come one last rest and the boss. */
const START_STEPS = 2;
const MIDDLE_STEPS = 6;
const FIRST_ELITE_STEP = 3;

const NORMAL_ENEMIES: readonly EnemyId[] = [
  "wolf",
  "sentinel",
  "witch",
  "toad",
  "bat",
  "boar",
];
const ELITE_ENEMIES: readonly EnemyId[] = ["ogre", "tree"];

/** The most important ones first, because the last ones don't always fit. */
const SPECIAL_PLACES = [
  "rest",
  "event",
  "elite",
  "elite",
  "event",
  "elite",
  "event",
  "rest",
  "event",
] as const;

type Draft = { place: Stop["place"]; next: number[] };

function pickIndex(length: number, random: Random): number {
  return Math.floor(random() * length);
}

function shuffled<T>(list: readonly T[], random: Random): T[] {
  const left = [...list];
  const result: T[] = [];
  while (left.length > 0) {
    result.push(...left.splice(pickIndex(left.length, random), 1));
  }
  return result;
}

/**
 * Deals from a shuffled deck and starts a new one when it runs out, so that
 * everything turns up before anything comes back. It never deals what is beside, and
 * what was just before only if there is nothing else.
 */
function dealer<T>(all: readonly T[], random: Random) {
  let deck: T[] = [];
  return (beside: readonly T[], before: readonly T[]): T => {
    const isFree = (card: T) => !beside.includes(card);
    const isNew = (card: T) => isFree(card) && !before.includes(card);
    if (!deck.some(isNew)) deck = [...deck, ...shuffled(all, random)];
    const index = deck.findIndex(isNew);
    const [card] = deck.splice(index < 0 ? deck.findIndex(isFree) : index, 1);
    if (card === undefined) throw new RangeError("There are too few to deal");
    return card;
  };
}

/** Roads between two steps. They never cross, and every stop has one on each side. */
function roads(from: number, to: number, random: Random): number[][] {
  const next: number[][] = Array.from({ length: from }, () => []);
  let [left, right] = [0, 0];
  next[left]?.push(right);
  while (left < from - 1 || right < to - 1) {
    const canMoveLeft = left < from - 1;
    const canMoveRight = right < to - 1;
    const roll = pickIndex(3, random);
    if (canMoveLeft && (roll !== 1 || !canMoveRight)) left++;
    if (canMoveRight && (roll !== 0 || !canMoveLeft)) right++;
    next[left]?.push(right);
  }
  return next;
}

/** The least experience that any route gives before the boss. */
export function leastExperience(
  path: readonly (readonly Pick<Stop, "place" | "next">[])[],
): number {
  let after: number[] = [];
  for (const stops of [...path].reverse()) {
    after = stops.map(({ place, next }) => {
      const rest = next.map((index) => after[index] ?? 0);
      return EXPERIENCE[place] + (rest.length > 0 ? Math.min(...rest) : 0);
    });
  }
  return Math.min(...after);
}

/**
 * Turns fights into other places, as long as every route keeps enough experience
 * and each step still offers different places where it can.
 */
function addPlaces(steps: Draft[][], random: Random): void {
  const middle = steps.slice(START_STEPS, START_STEPS + MIDDLE_STEPS);
  for (const place of SPECIAL_PLACES) {
    const options = middle.flatMap((stops, step) => {
      const tooEarly =
        place === "elite" && step + START_STEPS < FIRST_ELITE_STEP;
      // The step after the last one is always a rest.
      const restTwice = place === "rest" && step === MIDDLE_STEPS - 1;
      const repeated = stops.some((stop) => stop.place === place);
      return tooEarly || restTwice || repeated
        ? []
        : stops.filter((stop) => stop.place === "fight");
    });
    for (const stop of shuffled(options, random)) {
      stop.place = place;
      if (leastExperience(steps) >= ENOUGH_EXPERIENCE) break;
      stop.place = "fight";
    }
  }
}

/** A new random path. Every route is fair, but no two paths are the same. */
export function makePath(random: Random): Path {
  const sizes = [
    ...Array.from({ length: START_STEPS }, () => 2),
    ...Array.from({ length: MIDDLE_STEPS }, () => 2 + pickIndex(2, random)),
    1,
    1,
  ];
  const last = sizes.length - 1;
  const steps = sizes.map((size, step): Draft[] => {
    const next = step < last ? roads(size, sizes[step + 1] ?? 1, random) : [];
    const place = step === last ? "boss" : step === last - 1 ? "rest" : "fight";
    return Array.from({ length: size }, (_, index) => ({
      place,
      next: next[index] ?? [],
    }));
  });
  addPlaces(steps, random);

  const events = shuffled(Object.keys(EVENTS) as EventId[], random);
  const dealEnemy = dealer(NORMAL_ENEMIES, random);
  const dealElite = dealer(ELITE_ENEMIES, random);
  let before: readonly EnemyId[] = [];
  return steps.map((stops) => {
    // Different enemies side by side, so the choice between two fights matters.
    const beside: EnemyId[] = [];
    const meet = (deal: typeof dealEnemy): EnemyId => {
      const enemy = deal(beside, before);
      beside.push(enemy);
      return enemy;
    };
    const filled = stops.map(({ place, next }) => ({
      ...fill(place, {
        enemy: () => meet(dealEnemy),
        elite: () => meet(dealElite),
        events,
      }),
      next,
    }));
    before = beside;
    return filled;
  });
}

interface Supply {
  readonly enemy: () => EnemyId;
  readonly elite: () => EnemyId;
  readonly events: EventId[];
}

/** Decides who or what waits at this place. */
function fill(place: Stop["place"], { enemy, elite, events }: Supply): Place {
  switch (place) {
    case "fight":
      return { place, enemy: enemy() };
    case "elite":
      return { place, enemy: elite() };
    case "boss":
      return { place, enemy: "reeve" };
    case "event": {
      const event = events.pop();
      if (!event) throw new RangeError("There are more stops than events");
      return { place, event };
    }
    case "rest":
      return { place };
  }
}

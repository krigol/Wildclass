import type { Act } from "./acts";
import type { EnemyId } from "./enemies";
import type { EventId } from "./events";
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
    const card = deck.find(isNew) ?? deck.find(isFree);
    if (card === undefined) throw new RangeError("There are too few to deal");
    deck.splice(deck.indexOf(card), 1);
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
export function leastExperience(path: Plan): number {
  let after: number[] = [];
  for (const stops of [...path].reverse()) {
    after = stops.map(({ place, next }) => {
      const rest = next.map((index) => after[index] ?? 0);
      return EXPERIENCE[place] + (rest.length > 0 ? Math.min(...rest) : 0);
    });
  }
  return Math.min(...after);
}

/** Places by step, before it is decided who or what waits there. */
export type Plan = readonly (readonly Pick<Stop, "place" | "next">[])[];

/**
 * Turns fights into other places, as long as every route keeps enough experience,
 * the plan stays fair, and each step still offers different places where it can.
 */
function addPlaces(
  steps: Draft[][],
  isFair: (plan: Plan) => boolean,
  random: Random,
): void {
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
      if (leastExperience(steps) >= ENOUGH_EXPERIENCE && isFair(steps)) break;
      stop.place = "fight";
    }
  }
}

/**
 * A new random path through an act. Every route is fair, but no two are the same.
 * An act can have its own rule for what is fair, which a plan of only fights must pass.
 */
export function makePath(
  act: Act,
  random: Random,
  isFair: (plan: Plan) => boolean = () => true,
): Path {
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
  addPlaces(steps, isFair, random);

  const events = shuffled(act.events, random);
  const dealEnemy = dealer(act.enemies, random);
  const dealElite = dealer(act.elites, random);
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
        boss: act.boss,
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
  readonly boss: EnemyId;
  readonly events: EventId[];
}

/** Decides who or what waits at this place. */
function fill(
  place: Stop["place"],
  { enemy, elite, boss, events }: Supply,
): Place {
  switch (place) {
    case "fight":
      return { place, enemy: enemy() };
    case "elite":
      return { place, enemy: elite() };
    case "boss":
      return { place, enemy: boss };
    case "event": {
      const event = events.pop();
      if (!event) throw new RangeError("There are more stops than events");
      return { place, event };
    }
    case "rest":
      return { place };
  }
}

import { type Point, scatter } from "./art/draw";
import type { Path } from "./path";
import type { Position, Run } from "./run";

/** The size of the map's paper. Everything on it is placed in these units. */
export const MAP_WIDTH = 1216;
export const MAP_HEIGHT = 640;
/** Where the hero enters the forest. */
export const MAP_START: Point = [84, 322];

const MIDDLE = 322;
const BOSS: Point = [1106, 318];
const FIRST_STEP = 188;
const STEP_WIDTH = 101;
/** Below this, a stop's name would hang over the torn edge. */
const LOWEST = 490;

/** What a road looks like: the hero took it, can take it now, later or never. */
export type RoadState = "walked" | "open" | "ahead" | "missed";

export interface Road {
  readonly points: readonly Point[];
  readonly state: RoadState;
}

export const keyOf = ({ step, index }: Position) => `${step}-${index}`;

/** A number for a path, so that its map looks the same each time it is drawn. */
export function seedOf(path: Path): number {
  const text = JSON.stringify(path);
  let seed = 0;
  for (let index = 0; index < text.length; index++) {
    seed = (seed * 31 + text.charCodeAt(index)) % 9973;
  }
  return seed;
}

/**
 * The middle of a stop. A bit uneven, as if a hand had placed it. Only the height
 * varies, because long names fill the whole width of a step.
 */
export function middleOf(
  path: Path,
  { step, index }: Position,
  seed: number,
): Point {
  if (step === path.length - 1) return BOSS;
  const count = path[step]?.length ?? 1;
  const nudge = scatter(seed + step * 7.3 + index * 31.7) - 0.5;
  const gap = count === 3 ? 172 : 216;
  // Neighbours sit higher and lower in turn, which leaves room for the roads.
  const side = step % 2 === 0 ? -1 : 1;
  const wave = { 1: 0, 2: 34, 3: 14 }[count] ?? 0;
  const y = MIDDLE + (index - (count - 1) / 2) * gap + side * wave;
  return [FIRST_STEP + step * STEP_WIDTH, Math.min(LOWEST, y + nudge * 26)];
}

/** The space that a road leaves free around its ends. */
interface Room {
  readonly side: number;
  readonly above: number;
  readonly below: number;
}

/** The names are under the stops, so there is more room below. */
const STOP_ROOM: Room = { side: 38, above: 45, below: 70 };
const START_ROOM: Room = { side: 34, above: 44, below: 40 };
const BOSS_ROOM: Room = { side: 52, above: 90, below: 100 };

const SHORTEST_ROAD = 34;
const LEAST_ROOM = 0.6;

/** A bent road between two points, which ends before it reaches them. */
function bend(
  from: Point,
  to: Point,
  rooms: readonly [Room, Room],
  seed: number,
): Point[] {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const length = Math.hypot(dx, dy);
  const lean = (scatter(seed) - 0.5) * Math.min(46, length * 0.34);
  const wiggle = (scatter(seed + 3) - 0.5) * 16;
  const line = Array.from({ length: 121 }, (_, index): Point => {
    const share = index / 120;
    const off =
      Math.sin(share * Math.PI) * lean + Math.sin(share * Math.PI * 2) * wiggle;
    return [
      from[0] + dx * share - (dy / length) * off,
      from[1] + dy * share + (dx / length) * off,
    ];
  });
  const isIn = (
    [x, y]: Point,
    [middleX, middleY]: Point,
    { side, above, below }: Room,
    size: number,
  ) =>
    Math.hypot(
      (x - middleX) / side,
      (y - middleY) / (y < middleY ? above : below),
    ) < size;
  // Stops that are close together still need a road that can be seen.
  for (let size = 1; ; size -= 0.1) {
    const points = line.filter(
      (point) =>
        !isIn(point, from, rooms[0], size) && !isIn(point, to, rooms[1], size),
    );
    const [first, last] = [points[0], points.at(-1)];
    const isLong =
      first &&
      last &&
      Math.hypot(last[0] - first[0], last[1] - first[1]) >= SHORTEST_ROAD;
    if (isLong || size <= LEAST_ROOM) return points;
  }
}

/** The keys of all stops that the hero can still get to. */
export function stillPossible({ path, route }: Run): Set<string> {
  const here = route.at(-1);
  let open = here
    ? (path[here.step]?.[here.index]?.next ?? [])
    : [...(path[0] ?? []).keys()];
  const found = new Set<string>();
  path.slice(route.length).forEach((stops, later) => {
    for (const index of open) {
      found.add(keyOf({ step: route.length + later, index }));
    }
    open = [...new Set(open.flatMap((index) => stops[index]?.next ?? []))];
  });
  return found;
}

/** Every road on the map, with the ones from the start first. */
export function roadsOf(run: Run, seed: number): Road[] {
  const { path, route } = run;
  const possible = stillPossible(run);
  const isOn = (step: number, index: number) => route[step]?.index === index;

  const first = (path[0] ?? []).map((_, index): Road => {
    const to = middleOf(path, { step: 0, index }, seed);
    const missed = route.length > 0;
    return {
      points: bend(MAP_START, to, [START_ROOM, STOP_ROOM], seed + index),
      state: isOn(0, index) ? "walked" : missed ? "missed" : "open",
    };
  });

  const others = path.flatMap((stops, step) =>
    stops.flatMap(({ next }, index) =>
      next.map((target): Road => {
        const from = middleOf(path, { step, index }, seed);
        const to = middleOf(path, { step: step + 1, index: target }, seed);
        const toBoss = step + 1 === path.length - 1;
        const isHere = step === route.length - 1 && isOn(step, index);
        const isAhead = possible.has(keyOf({ step, index }));
        return {
          points: bend(
            from,
            to,
            [STOP_ROOM, toBoss ? BOSS_ROOM : STOP_ROOM],
            seed + step * 13 + index * 5 + target * 2.3,
          ),
          state:
            isOn(step, index) && isOn(step + 1, target)
              ? "walked"
              : isHere
                ? "open"
                : isAhead
                  ? "ahead"
                  : "missed",
        };
      }),
    ),
  );
  return [...first, ...others];
}

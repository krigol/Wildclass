import { describe, expect, it } from "vitest";
import {
  ENOUGH_EXPERIENCE,
  leastExperience,
  makePath,
  type Path,
} from "./path";

/** Random numbers that are the same in every test run. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

const paths: readonly Path[] = Array.from({ length: 500 }, (_, index) =>
  makePath(seeded(index + 1)),
);
const placesIn = (path: Path) => path.flat().map(({ place }) => place);

describe("a path", () => {
  it("starts with two fights, and ends with a rest and the boss", () => {
    for (const path of paths) {
      expect(path).toHaveLength(10);
      const [first, second, ...others] = path;
      const start = [...(first ?? []), ...(second ?? [])];
      expect(new Set(start.map(({ place }) => place))).toEqual(
        new Set(["fight"]),
      );
      const end = others.slice(-2).map((stops) => placesIn([stops]));
      expect(end).toEqual([["rest"], ["boss"]]);
    }
  });

  it("gives enough experience for every level-up on every route", () => {
    for (const path of paths) {
      expect(leastExperience(path)).toBeGreaterThanOrEqual(ENOUGH_EXPERIENCE);
    }
  });

  it("counts the route that gives the least experience", () => {
    const fork = [
      [{ place: "fight", next: [0, 1] }],
      [
        { place: "elite", next: [0] },
        { place: "event", next: [0] },
      ],
      [{ place: "boss", next: [] }],
    ] as const;
    // A fight and an event give 1. A fight and an elite would give 3.
    expect(leastExperience(fork)).toBe(1);
  });

  it("always has elites, a rest and events to choose from", () => {
    for (const path of paths) {
      const middle = placesIn(path.slice(2, -2));
      const count = (place: string) =>
        middle.filter((other) => other === place).length;
      expect(count("elite")).toBeGreaterThanOrEqual(2);
      expect(count("rest")).toBeGreaterThanOrEqual(1);
      expect(count("event")).toBeGreaterThanOrEqual(1);
    }
  });

  it("connects every stop, and no roads cross", () => {
    for (const path of paths) {
      path.slice(0, -1).forEach((stops, step) => {
        const roads = stops.flatMap(({ next }) => next);
        const targets = path[step + 1] ?? [];
        expect(stops.every(({ next }) => next.length > 0)).toBe(true);
        expect(new Set(roads)).toEqual(new Set(targets.keys()));
        // Read from top to bottom, the roads never go back up.
        expect(roads).toEqual([...roads].sort((a, b) => a - b));
      });
    }
  });

  it("offers different enemies side by side, and no event twice", () => {
    for (const path of paths) {
      for (const stops of path) {
        const enemies = stops.flatMap((stop) =>
          "enemy" in stop ? [stop.enemy] : [],
        );
        expect(new Set(enemies).size).toBe(enemies.length);
      }
      const events = path
        .flat()
        .flatMap((stop) => (stop.place === "event" ? [stop.event] : []));
      expect(new Set(events).size).toBe(events.length);
    }
  });

  it("is different from run to run", () => {
    expect(new Set(paths.map((path) => JSON.stringify(path))).size).toBe(
      paths.length,
    );
  });
});

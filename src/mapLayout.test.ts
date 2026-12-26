import { describe, expect, it } from "vitest";
import {
  MAP_HEIGHT,
  MAP_WIDTH,
  middleOf,
  roadsOf,
  seedOf,
  stillPossible,
} from "./mapLayout";
import { nextStops, type Run, startRun, travel } from "./run";

/** The width of "Thornhide Wolf" on the map, in the font size of the style sheet. */
const LONGEST_NAME = 100;

/** Random numbers that are the same in every test run. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

const runs: readonly Run[] = Array.from({ length: 300 }, (_, index) =>
  startRun(["fire", "frost"], seeded(index + 1)),
);
const statesOf = (run: Run) =>
  roadsOf(run, seedOf(run.path)).map(({ state }) => state);
const count = (list: readonly string[], wanted: string) =>
  list.filter((other) => other === wanted).length;

describe("the map", () => {
  it("keeps every stop on the paper, and no two on top of each other", () => {
    for (const { path } of runs) {
      const seed = seedOf(path);
      const stops = path.flatMap((list, step) =>
        list.map((_, index) => middleOf(path, { step, index }, seed)),
      );
      stops.forEach(([x, y], at) => {
        expect(x).toBeGreaterThan(130);
        expect(x).toBeLessThan(MAP_WIDTH - 100);
        expect(y).toBeGreaterThan(100);
        expect(y).toBeLessThan(MAP_HEIGHT - 140);
        for (const [otherX, otherY] of stops.slice(at + 1)) {
          const isBeside = Math.abs(otherX - x) >= LONGEST_NAME;
          expect(isBeside || Math.abs(otherY - y) >= 120).toBe(true);
        }
      });
    }
  });

  it("draws the same path in the same way each time", () => {
    const [run] = runs;
    if (!run) throw new Error("There is no run");
    const copy = structuredClone(run);
    expect(roadsOf(copy, seedOf(copy.path))).toEqual(
      roadsOf(run, seedOf(run.path)),
    );
  });

  it("has a road that can be seen for every connection", () => {
    for (const run of runs) {
      const roads = roadsOf(run, seedOf(run.path));
      const connections = run.path.flat().flatMap(({ next }) => next).length;
      expect(roads).toHaveLength(connections + (run.path[0]?.length ?? 0));
      for (const { points } of roads) {
        const [first, last] = [points[0], points.at(-1)];
        if (!first || !last) throw new Error("A road is missing");
        const length = Math.hypot(last[0] - first[0], last[1] - first[1]);
        expect(length).toBeGreaterThan(20);
      }
    }
  });

  it("opens the first roads, and leads everywhere at the start", () => {
    for (const run of runs) {
      const states = statesOf(run);
      expect(count(states, "open")).toBe(run.path[0]?.length);
      expect(count(states, "missed")).toBe(0);
      expect(stillPossible(run).size).toBe(run.path.flat().length);
    }
  });

  it("marks one walked road for each stop on the way to the boss", () => {
    for (const start of runs) {
      let run = start;
      while (run.route.length < run.path.length) {
        const [next] = nextStops(run);
        if (!next) throw new Error("There is no road ahead");
        run = travel(run, next.index);
        const states = statesOf(run);
        expect(count(states, "walked")).toBe(run.route.length);
        expect(count(states, "open")).toBe(nextStops(run).length);
      }
      expect(stillPossible(run).size).toBe(0);
    }
  });
});

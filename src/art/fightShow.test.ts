import { describe, expect, it } from "vitest";
import type { Hit } from "../happenings";
import { AT_REST, linesFor, motionAt } from "./fightShow";

const bite: Hit = { kind: "hit", who: "hero", from: 60, to: 50, blocked: 3 };
const texts = (...args: Parameters<typeof linesFor>) =>
  linesFor(...args).map(({ text }) => text);

describe("motionAt", () => {
  const beats = [{ happening: bite, at: 1 }];

  it("sends the attacker to the other side, and pushes the target away", () => {
    expect(motionAt(beats, "enemy", 1).shift).toBeLessThan(-0.3);
    const hero = motionAt(beats, "hero", 1);
    expect(hero.shift).toBeLessThan(0);
    expect(hero.flash).toBeGreaterThan(0);
  });

  it("lets both rest before and after", () => {
    for (const time of [0, 3]) {
      expect(motionAt(beats, "enemy", time)).toEqual(AT_REST);
      expect(motionAt(beats, "hero", time)).toEqual(AT_REST);
    }
  });

  it("doesn't let the enemy attack when poison hurts", () => {
    const poison = [{ happening: { ...bite, cause: "Poison" }, at: 1 }];
    expect(motionAt(poison, "enemy", 1)).toEqual(AT_REST);
    expect(motionAt(poison, "hero", 1).flash).toBeGreaterThan(0);
  });
});

describe("linesFor", () => {
  it("says what was lost, what was blocked and why", () => {
    expect(texts(bite)).toEqual(["−10", "3 blocked"]);
    expect(texts({ ...bite, to: 60 })).toEqual(["3 blocked"]);
    expect(texts({ ...bite, blocked: 0, cause: "Poison" })).toEqual([
      "−10",
      "Poison",
    ]);
    expect(texts({ ...bite, to: 60, blocked: 0 })).toEqual(["0"]);
  });

  it("says what was gained", () => {
    const gain = { kind: "gain", who: "hero", from: 50, to: 55 } as const;
    expect(texts({ ...gain, shield: 0 })).toEqual(["+5"]);
    expect(texts({ ...gain, to: 50, shield: 6 })).toEqual(["+6 shield"]);
  });
});

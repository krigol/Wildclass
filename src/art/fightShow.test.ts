import { describe, expect, it } from "vitest";
import { FALL_SECONDS, type Happening, type Hit } from "../happenings";
import {
  AT_REST,
  linesFor,
  motionAt,
  withBeats,
  withNumbers,
} from "./fightShow";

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

describe("a last blow", () => {
  const deadly: Happening = { ...bite, to: 0 };

  it("melts the slime, and the puddle stays", () => {
    const beats = [{ happening: deadly, at: 1 }];
    expect(motionAt(beats, "hero", 0.9)).toEqual(AT_REST);
    const fallen = motionAt(beats, "hero", 1 + FALL_SECONDS);
    expect(fallen.stretch).toBeLessThan(0.5);
    expect(fallen.opacity).toBe(1);
  });

  it("tips the enemy over until it is gone", () => {
    const beats = [{ happening: { ...deadly, who: "enemy" as const }, at: 1 }];
    const fallen = motionAt(beats, "enemy", 1 + FALL_SECONDS);
    expect(fallen.tilt).toBeGreaterThan(20);
    expect(fallen.opacity).toBe(0);
  });

  it("lets nobody fall who stands up again", () => {
    const beats = [
      { happening: deadly, at: 1 },
      {
        happening: {
          kind: "gain",
          who: "hero",
          from: 0,
          to: 20,
          shield: 0,
        } as const,
        at: 1.3,
      },
    ];
    expect(motionAt(beats, "hero", 9)).toEqual(AT_REST);
  });
});

describe("withBeats", () => {
  const fall: Happening = { ...bite, who: "enemy", to: 0 };
  const rise: Happening = {
    kind: "gain",
    who: "enemy",
    from: 0,
    to: 40,
    shield: 0,
  };
  const guard: Happening = {
    kind: "gain",
    who: "hero",
    from: 60,
    to: 60,
    shield: 5,
  };

  it.each([0.1, 0.2, 0.3, 0.4, 0.5])(
    "lets an enemy stand up again if the next skill comes after %f s",
    (now) => {
      const first = [
        { happening: fall, at: 0.18 },
        { happening: rise, at: 0.42 },
      ];
      const next = [{ happening: guard, at: now + 0.18 }];
      const beats = withBeats(first, next, now);
      expect(motionAt(beats, "enemy", 5)).toEqual(AT_REST);
    },
  );
});

describe("withNumbers", () => {
  it("never puts a number on one that can still be seen", () => {
    let popups = withNumbers([], [{ happening: bite, at: 0 }], 0);
    popups = withNumbers(popups, [{ happening: bite, at: 0.9 }], 0.9);
    popups = withNumbers(popups, [{ happening: bite, at: 1.8 }], 1.8);
    expect(popups.map(({ slot }) => slot)).toEqual([1, 0]);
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

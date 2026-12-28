import { describe, expect, it } from "vitest";
import {
  type Beat,
  beatsOf,
  type Happening,
  healthAt,
  LONGEST,
  lastBlowSeconds,
} from "./happenings";

const onEnemy: Happening = {
  kind: "hit",
  who: "enemy",
  from: 20,
  to: 12,
  blocked: 0,
};
const onHero: Happening = {
  kind: "hit",
  who: "hero",
  from: 60,
  to: 50,
  blocked: 3,
};

describe("beatsOf", () => {
  it("keeps the order, and leaves more time when the other fighter is next", () => {
    const [first, second, third] = beatsOf([onEnemy, onEnemy, onHero]) as [
      Beat,
      Beat,
      Beat,
    ];
    expect(first.at).toBeGreaterThan(0);
    expect(second.at).toBeGreaterThan(first.at);
    expect(third.at - second.at).toBeGreaterThan(second.at - first.at);
  });

  it("stays quick, however much happens", () => {
    const beats = beatsOf(Array.from({ length: 30 }, () => onHero));
    expect(beats.at(-1)?.at).toBeCloseTo(LONGEST);
    expect(beats[0]?.at).toBe(beatsOf([onHero])[0]?.at);
  });

  it("has nothing to show when nothing happened", () => {
    expect(beatsOf([])).toEqual([]);
  });
});

describe("lastBlowSeconds", () => {
  it("leaves time to fall after the last hit, but not much", () => {
    const beats = beatsOf(Array.from({ length: 30 }, () => onHero));
    expect(lastBlowSeconds(beats)).toBeGreaterThan(LONGEST + 0.5);
    expect(lastBlowSeconds(beats)).toBeLessThan(3);
  });
});

describe("healthAt", () => {
  const beats = [
    { happening: onEnemy, at: 1 },
    { happening: { ...onEnemy, from: 12, to: 5 }, at: 2 },
  ];

  it("changes only once each hit lands", () => {
    expect(healthAt(beats, "enemy", 0)).toBe(20);
    expect(healthAt(beats, "enemy", 1.9)).toBe(12);
    expect(healthAt(beats, "enemy", 9)).toBe(5);
  });

  it("drains instead of jumping", () => {
    const health = healthAt(beats, "enemy", 1.1);
    expect(health).toBeLessThan(20);
    expect(health).toBeGreaterThan(12);
  });

  it("leaves the other fighter alone", () => {
    expect(healthAt(beats, "hero", 1)).toBeUndefined();
  });
});

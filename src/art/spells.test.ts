import { describe, expect, it } from "vitest";
import { BASE_SKILLS, GUARD } from "../baseSkills";
import type { Hit } from "../happenings";
import type { Skill, SpellClass } from "../skill";
import { auraOf } from "./aura";
import { strikesFor, strikesOf } from "./spells";

function spell(damage: number, ...types: SpellClass[]): Skill {
  const effects = [{ type: "damage", amount: damage } as const];
  return { ...BASE_SKILLS.storm, types, effects };
}
const hitWith = (skill: Skill): Hit => ({
  kind: "hit",
  who: "enemy",
  from: 20,
  to: 10,
  blocked: 0,
  skill,
});
const typesOf = (skill: Skill) => strikesOf(skill, 0).map(({ type }) => type);

describe("strikesOf", () => {
  it("shows every base skill as a single big strike", () => {
    for (const [type, skill] of Object.entries(BASE_SKILLS)) {
      expect(strikesOf(skill, 0)).toMatchObject([{ type, size: 1 }]);
    }
  });

  it("shows more strikes for more power", () => {
    const [weak, strong, storm] = [6, 14, 24].map(
      (damage) => strikesOf(spell(damage, "storm"), 0).length,
    ) as [number, number, number];
    expect(strong).toBeGreaterThan(weak);
    expect(storm).toBeGreaterThan(strong * 2);
  });

  it("shows a weak mix as one smaller strike of each type", () => {
    const strikes = strikesOf(spell(6, "fire", "frost"), 0);
    expect(strikes.map(({ type }) => type)).toEqual(["fire", "frost"]);
    expect(strikes.every(({ size }) => size < 0.7)).toBe(true);
  });

  it("shares out the same number of strikes between the types of a mix", () => {
    const mixed = typesOf(spell(14, "fire", "frost"));
    expect(mixed).toHaveLength(typesOf(spell(14, "fire")).length);
    expect(mixed.filter((type) => type === "fire")).toHaveLength(2);
    expect(new Set(typesOf(spell(24, "fire", "frost", "holy"))).size).toBe(3);
  });
});

describe("strikesFor", () => {
  it("shows the whole spell once, and each later hit as one strike", () => {
    const skill = spell(14, "storm");
    const hit = hitWith(skill);
    const one = strikesFor([{ happening: hit, at: 0 }]).length;
    const three = [0, 1, 2].map((at) => ({ happening: hit, at }));
    expect(strikesFor(three)).toHaveLength(one + 2);
  });

  it("shows no magic for burning or the enemy's attacks", () => {
    const { skill: _, ...plain } = hitWith(GUARD);
    expect(strikesFor([{ happening: plain, at: 0 }])).toEqual([]);
  });
});

describe("auraOf", () => {
  const boost = { kind: "boost", who: "hero", from: 9, to: 9 } as const;

  it("glows in the colours of a skill that makes the hero stronger", () => {
    const skill = BASE_SKILLS.holy;
    const aura = auraOf({ happening: { ...boost, skill }, at: 1 });
    expect(aura).toMatchObject({ types: ["holy"], strength: 1 });
  });

  it("doesn't glow for a hit", () => {
    const happening = hitWith(BASE_SKILLS.holy);
    expect(auraOf({ happening, at: 1 })).toBeUndefined();
  });
});

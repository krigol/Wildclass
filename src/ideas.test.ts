import { describe, expect, it } from "vitest";
import { needsCooldown } from "./balance";
import { BASE_SKILLS } from "./baseSkills";
import { directionFor } from "./direction";
import { fakeSkill } from "./fakeModel";
import { IDEAS, pickIdea } from "./ideas";
import type { TypeMix } from "./levelUp";
import {
  buildSkill,
  isAttack,
  type Skill,
  SPELL_CLASSES,
  type Trigger,
} from "./skill";

const first = () => 0;
const knowing = (...ids: string[]): Skill[] =>
  ids.map((idea) => ({ ...BASE_SKILLS.fire, idea }));
const idsOf = (type: string) =>
  IDEAS.filter(({ types }) => types.join() === type).map(({ id }) => id);

describe("pickIdea", () => {
  it("only offers ideas the types allow", () => {
    const { types } = pickIdea({ mix: ["storm"], known: [] }, first) ?? {};
    expect(types).toEqual(["storm"]);
  });

  it("has several ideas for every type, so choices don't run out", () => {
    for (const type of SPELL_CLASSES) {
      const ready = IDEAS.filter(
        ({ types, needs }) => types.join() === type && !needs,
      );
      expect(ready.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("doesn't repeat an idea while there are others", () => {
    const [last, ...rest] = idsOf("fire");
    const known = knowing(...rest);
    expect(pickIdea({ mix: ["fire"], known }, first)?.id).toBe(last);
    const all = knowing(...idsOf("fire"));
    expect(pickIdea({ mix: ["fire"], known: all }, first)).toBeDefined();
  });

  it("doesn't repeat any idea offered next to it, even if all are known", () => {
    const [id = "", second = "", ...rest] = idsOf("fire");
    const known = knowing(id, second, ...rest);
    const offered = knowing(id, second);
    const idea = pickIdea({ mix: ["fire"], known, offered }, first);
    expect(rest).toContain(idea?.id);
  });

  it("finds an attack that needs no cooldown for every type", () => {
    for (const type of SPELL_CLASSES) {
      for (let roll = 0; roll < 1; roll += 0.05) {
        const { effects = [] } =
          pickIdea({ mix: [type], known: [], repeatable: true }, () => roll) ??
          {};
        expect(isAttack({ effects })).toBe(true);
        expect(effects.some(needsCooldown)).toBe(false);
        expect(effects.some(({ when }) => when)).toBe(false);
      }
    }
  });

  it("never takes a repeatable idea from a type out of focus", () => {
    const mix: TypeMix = ["frost", "fire"];
    for (let roll = 0; roll < 1; roll += 0.05) {
      const idea = pickIdea(
        { mix, known: [], focus: ["frost"], repeatable: true },
        () => roll,
      );
      expect(idea?.id).toBe("quick-attack");
    }
  });

  it("prefers the types in focus", () => {
    const mix: TypeMix = ["fire", "storm"];
    const idea = pickIdea({ mix, known: [], focus: ["storm"] }, first);
    expect(idea?.types).toEqual(["storm"]);
  });

  it("offers a combo only when the hero can set it up", () => {
    const others = knowing(...idsOf("frost").filter((id) => id !== "shatter"));
    const mix: TypeMix = ["frost"];
    expect(pickIdea({ mix, known: others }, first)?.id).not.toBe("shatter");
    const freezing: Skill = {
      ...BASE_SKILLS.frost,
      effects: [{ type: "freeze", amount: 1 }],
    };
    const offer = { mix, known: others, offered: [freezing] };
    expect(pickIdea(offer, first)?.id).not.toBe("shatter");
    const known = [...others, freezing];
    expect(pickIdea({ mix, known }, first)?.id).toBe("shatter");
  });

  it("offers a combo only when there is energy left for it", () => {
    const others = knowing(...idsOf("frost").filter((id) => id !== "shatter"));
    const offered = (cost: number, when?: Trigger) => {
      const freezing: Skill = {
        ...BASE_SKILLS.frost,
        cost,
        effects: [{ type: "freeze", amount: 1, ...(when ? { when } : {}) }],
      };
      const known = [...others, freezing];
      return pickIdea({ mix: ["frost"], known }, first)?.id;
    };
    expect(offered(2)).toBe("shatter");
    expect(offered(3)).not.toBe("shatter");
    // Freezes during the enemy's turn, so the hero's next turn is free.
    expect(offered(3, "hit")).toBe("shatter");
    // Freezes just before the enemy's turn, and that turn ends the freeze.
    expect(offered(1, "bloom")).not.toBe("shatter");
  });
});

it("makes a working skill from every idea, at every cost", () => {
  const versions = IDEAS.flatMap((idea) =>
    [1, 2, 3]
      .filter((cost) => cost >= idea.minCost && cost <= idea.maxCost)
      .map((cost) => ({ idea, cost })),
  );
  for (const { idea, cost } of versions) {
    const types = idea.types as unknown as TypeMix;
    const direction = directionFor(types, { idea, cost });
    const names = new Set<string>();
    for (let version = 0; version < 9; version++) {
      const skill = buildSkill(fakeSkill(direction, [...names]), direction);
      names.add(skill.name);
      expect(skill.effects).toEqual(
        expect.arrayContaining(
          idea.effects.map((effect) => expect.objectContaining(effect)),
        ),
      );
      expect(skill.cost).toBe(cost);
    }
    expect(names.size).toBe(9);
  }
});

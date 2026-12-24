import type { Random, TypeMix } from "./levelUp";
import type { EffectPlan, EffectType, Skill, SpellClass } from "./skill";

/**
 * What a skill is about. Code picks one for each designed skill, so two choices
 * never work the same way. The model designs the rest of the skill around it.
 */
export interface Idea {
  readonly id: string;
  /** The mix must contain all of these. */
  readonly types: readonly SpellClass[];
  /** Tells the model what the idea does. */
  readonly pitch: string;
  /** Always part of the skill. */
  readonly effects: readonly EffectPlan[];
  readonly minCost: number;
  readonly maxCost: number;
  /** An effect the hero must already have, or the idea would do nothing. */
  readonly needs?: EffectType;
}

export const IDEAS: readonly Idea[] = [
  {
    id: "wildfire",
    types: ["fire"],
    pitch:
      "sets off all the burn already on the enemy in one explosion, then sets the enemy on fire again",
    effects: [{ type: "detonate" }, { type: "burn" }],
    minCost: 1,
    maxCost: 2,
  },
  {
    id: "flame-shield",
    types: ["fire"],
    pitch: "for a short time, burns the enemy each time it attacks the hero",
    effects: [{ type: "burn", when: "hit" }],
    minCost: 1,
    maxCost: 2,
  },
  {
    id: "kindling",
    types: ["fire"],
    pitch:
      "for a short time, every other skill the hero uses adds fire to the enemy",
    effects: [{ type: "burn", when: "skill" }],
    minCost: 1,
    maxCost: 2,
  },
  {
    id: "stoke",
    types: ["fire"],
    pitch: "hits twice as hard if the enemy is already on fire",
    effects: [{ type: "damage", boost: "burning" }, { type: "burn" }],
    minCost: 1,
    maxCost: 3,
  },
  {
    id: "ice-trap",
    types: ["frost"],
    pitch: "freezes the enemy, and the ice bursts and hurts it when it thaws",
    effects: [{ type: "freeze" }, { type: "damage", when: "thaw" }],
    minCost: 2,
    maxCost: 3,
  },
  {
    id: "ice-armour",
    types: ["frost"],
    pitch: "for a short time, freezes an enemy that attacks the hero",
    effects: [{ type: "freeze", when: "hit" }],
    minCost: 2,
    maxCost: 3,
  },
  {
    id: "creeping-cold",
    types: ["frost"],
    pitch:
      "for a short time, every other skill the hero uses makes the enemy's attacks weaker",
    effects: [{ type: "weaken", when: "skill" }],
    minCost: 1,
    maxCost: 2,
  },
  {
    id: "shatter",
    types: ["frost"],
    pitch: "shatters an enemy that is already frozen for triple damage",
    effects: [{ type: "damage", boost: "frozen" }],
    minCost: 1,
    maxCost: 1, // Leaves energy to freeze the enemy in the same turn.
    needs: "freeze",
  },
  {
    id: "chain",
    types: ["storm"],
    pitch: "strikes once for every skill the hero used this turn",
    effects: [{ type: "damage", boost: "chain" }],
    minCost: 1,
    maxCost: 2,
  },
  {
    id: "thunderclap",
    types: ["storm"],
    pitch: "echoes the hero's last skill, so that skill happens again",
    effects: [{ type: "echo" }],
    minCost: 1,
    maxCost: 1, // Leaves energy for the skill it repeats.
  },
  {
    id: "surge",
    types: ["storm"],
    pitch: "gives the hero a rush of energy to act again at once",
    effects: [{ type: "energy" }],
    minCost: 1,
    maxCost: 2,
  },
  {
    id: "static",
    types: ["storm"],
    pitch:
      "for a short time, every other skill the hero uses also strikes the enemy",
    effects: [{ type: "damage", when: "skill" }],
    minCost: 1,
    maxCost: 2,
  },
  {
    id: "thermal-shock",
    types: ["fire", "frost"],
    pitch:
      "freezes the enemy, and all the burn on it goes off at once when it thaws",
    effects: [{ type: "freeze" }, { type: "detonate", when: "thaw" }],
    minCost: 2,
    maxCost: 3,
    needs: "burn",
  },
];

interface IdeaRequest {
  readonly mix: TypeMix;
  /** The hero's skills and the other choices, so nothing is offered twice. */
  readonly known: readonly Skill[];
  /** Types that the idea should come from, if possible. */
  readonly focus?: readonly SpellClass[];
}

/** Returns nothing for types that have no ideas yet. */
export function pickIdea(
  { mix, known, focus = [] }: IdeaRequest,
  random: Random,
): Idea | undefined {
  const fitting = IDEAS.filter(
    ({ types, needs }) =>
      types.every((type) => mix.includes(type)) &&
      (!needs ||
        known.some(({ effects }) =>
          effects.some(({ type }) => type === needs),
        )),
  );
  const fresh = fitting.filter(
    ({ id }) => !known.some((skill) => skill.idea === id),
  );
  const focused = fresh.filter(({ types }) =>
    types.some((type) => focus.includes(type)),
  );
  const pool = [focused, fresh, fitting].find((ideas) => ideas.length > 0);
  return pool?.[Math.floor(random() * pool.length)];
}

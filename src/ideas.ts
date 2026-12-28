import { needsCooldown } from "./balance";
import { ENERGY_PER_TURN } from "./fight";
import type { Random, TypeMix } from "./levelUp";
import {
  type Drawback,
  type EffectPlan,
  type EffectType,
  isAttack,
  type Skill,
  type SpellClass,
} from "./skill";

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
  /** A price that is always part of the idea. */
  readonly drawback?: Drawback;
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
    id: "momentum",
    types: ["physical"],
    pitch:
      "makes every later hit stronger, for as long as the hero keeps hitting",
    effects: [{ type: "damage" }, { type: "momentum" }],
    minCost: 1,
    maxCost: 3,
  },
  {
    id: "counterstance",
    types: ["physical"],
    pitch:
      "raises a guard, and each attack it blocks makes the hero's next hit stronger",
    effects: [{ type: "shield" }, { type: "empower", when: "block" }],
    minCost: 1,
    maxCost: 2,
  },
  {
    id: "riposte",
    types: ["physical"],
    pitch: "for a short time, strikes back each time the enemy attacks",
    effects: [{ type: "damage", when: "hit" }],
    minCost: 1,
    maxCost: 2,
  },
  {
    id: "finisher",
    types: ["physical"],
    pitch: "hits twice as hard once the enemy has lost half of its health",
    effects: [{ type: "damage", boost: "finish" }],
    minCost: 1,
    maxCost: 3,
  },
  {
    id: "seed",
    types: ["nature"],
    pitch: "plants a seed that bursts out of the ground two turns later",
    effects: [{ type: "damage", when: "bloom" }],
    minCost: 1,
    maxCost: 3,
  },
  {
    id: "sapling",
    types: ["nature"],
    pitch: "raises an ally that grows stronger every turn it lives",
    effects: [{ type: "summon", boost: "grow" }],
    minCost: 2,
    maxCost: 3,
  },
  {
    id: "pack",
    types: ["nature"],
    pitch: "attacks together with every ally the hero has",
    effects: [{ type: "damage", boost: "pack" }],
    minCost: 1,
    maxCost: 2,
    needs: "summon",
  },
  {
    id: "regrowth",
    types: ["nature"],
    pitch: "for a short time, every other skill the hero uses also heals",
    effects: [{ type: "heal", when: "skill" }],
    minCost: 1,
    maxCost: 2,
  },
  {
    id: "leech",
    types: ["shadow"],
    pitch: "tears life out of the enemy and gives it to the hero",
    effects: [{ type: "drain" }],
    minCost: 1,
    maxCost: 3,
  },
  {
    id: "blood-pact",
    types: ["shadow"],
    pitch:
      "costs the hero blood, and hits twice as hard if the hero is badly hurt",
    effects: [{ type: "damage", boost: "wounded" }],
    minCost: 1,
    maxCost: 3,
    drawback: "health",
  },
  {
    id: "mirror-curse",
    types: ["shadow"],
    pitch: "curses the enemy, so its own attacks hurt it too",
    effects: [{ type: "curse" }],
    minCost: 2,
    maxCost: 3,
  },
  {
    id: "feast",
    types: ["shadow"],
    pitch:
      "for a short time, every other skill the hero uses also drains the enemy's life",
    effects: [{ type: "drain", when: "skill" }],
    minCost: 1,
    maxCost: 2,
  },
  {
    id: "overflow",
    types: ["holy"],
    pitch: "heals the hero, and healing that isn't needed becomes a shield",
    effects: [{ type: "heal", boost: "overflow" }],
    minCost: 1,
    maxCost: 2,
  },
  {
    id: "judgement",
    types: ["holy"],
    pitch: "turns the hero's whole shield into one powerful strike",
    effects: [{ type: "damage", boost: "spend" }],
    minCost: 1,
    maxCost: 2, // Leaves energy to raise a shield in the same turn.
  },
  {
    id: "bastion",
    types: ["holy"],
    pitch: "raises a shield that doesn't fade when the turn ends",
    effects: [{ type: "shield" }, { type: "keep" }],
    minCost: 1,
    maxCost: 2,
  },
  {
    id: "blessing",
    types: ["holy"],
    pitch:
      "for a short time, every other skill the hero uses makes the next hit stronger",
    effects: [{ type: "empower", when: "skill" }],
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

/** For repeatable skills of every type, because some types have no other idea for one. */
const QUICK_ATTACK: Idea = {
  id: "quick-attack",
  types: [],
  pitch: "strikes fast, and is ready to strike again at once",
  effects: [{ type: "damage" }],
  minCost: 1,
  maxCost: 1,
};

/**
 * Whether the idea still works when it is used several times a turn. What waits for
 * something would only start over. It has to attack, because attacks set off the
 * most of what waits for another skill.
 */
function canRepeat({ effects, minCost }: Idea): boolean {
  return (
    minCost === 1 &&
    isAttack({ effects }) &&
    effects.every((effect) => !effect.when && !needsCooldown(effect))
  );
}

interface IdeaRequest {
  readonly mix: TypeMix;
  /** The hero's skills. */
  readonly known: readonly Skill[];
  /** The choices so far. No idea is offered twice, and the hero may not take them. */
  readonly offered?: readonly Skill[];
  /** Types that the idea should come from, if possible. */
  readonly focus?: readonly SpellClass[];
  /** Whether the skill will have no cooldown. */
  readonly repeatable?: boolean;
}

/**
 * Whether a skill sets up an idea that needs this effect. Burns and allies stay for
 * a few turns, but a freeze ends with the enemy's turn. The hero needs energy for
 * both skills in one turn, unless the freeze waits for the enemy's attack.
 */
function setsUp(
  { cost, effects }: Skill,
  needs: EffectType,
  nextCost: number,
): boolean {
  return effects.some(({ type, when }) => {
    if (type !== needs) return false;
    if (type !== "freeze") return true;
    return when === undefined
      ? cost + nextCost <= ENERGY_PER_TURN
      : when === "hit" || when === "block";
  });
}

/** Returns nothing for types that have no ideas yet. */
export function pickIdea(
  { mix, known, offered = [], focus = [], repeatable = false }: IdeaRequest,
  random: Random,
): Idea | undefined {
  const all = repeatable ? [...IDEAS.filter(canRepeat), QUICK_ATTACK] : IDEAS;
  const fitting = all.filter(
    ({ types, needs, minCost }) =>
      types.every((type) => mix.includes(type)) &&
      (!needs || known.some((skill) => setsUp(skill, needs, minCost))),
  );
  const others = fitting.filter(
    ({ id }) => !offered.some((skill) => skill.idea === id),
  );
  const fresh = others.filter(
    ({ id }) => !known.some((skill) => skill.idea === id),
  );
  const focused = fresh.filter(({ types }) =>
    types.some((type) => focus.includes(type)),
  );
  // An idea from another type would hide the one in focus.
  if (repeatable && focus.length > 0 && focused.length === 0) {
    return QUICK_ATTACK;
  }
  // A known idea may come back, but two choices never share one if they can differ.
  const pool = [focused, fresh, others, fitting].find(
    (ideas) => ideas.length > 0,
  );
  return pool?.[Math.floor(random() * pool.length)];
}

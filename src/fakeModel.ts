import type { Rescue } from "./askModel";
import type { Direction } from "./direction";
import { type GearModel, type GearRequest, gearSchema } from "./forge";
import type { Random } from "./levelUp";
import { type EffectType, effectsToAdd, type SpellClass } from "./skill";
import type { SkillModel } from "./skillMaker";

/** Stands in for the AI in tests and simulations. The game never uses it. */

type Pair<T> = readonly [T, T];

/** The parts each type brings to a skill, in two versions. */
const PARTS: Readonly<
  Record<
    SpellClass,
    { first: Pair<string>; last: Pair<string>; effects: Pair<EffectType> }
  >
> = {
  physical: {
    first: ["Iron", "Veteran's"],
    last: ["Reprisal", "Onslaught"],
    effects: ["empower", "weaken"],
  },
  fire: {
    first: ["Burning", "Ember"],
    last: ["Pyre", "Flare"],
    effects: ["burn", "empower"],
  },
  frost: {
    first: ["Winter's", "Frozen"],
    last: ["Grip", "Avalanche"],
    effects: ["freeze", "shield"],
  },
  storm: {
    first: ["Thunder", "Tempest"],
    last: ["Call", "Surge"],
    effects: ["empower", "weaken"],
  },
  nature: {
    first: ["Briar", "Wildwood"],
    last: ["Bloom", "Snare"],
    effects: ["heal", "summon"],
  },
  shadow: {
    first: ["Midnight", "Hollow"],
    last: ["Curse", "Embrace"],
    effects: ["weaken", "drain"],
  },
  holy: {
    first: ["Radiant", "Oathbound"],
    last: ["Judgement", "Vow"],
    effects: ["shield", "heal"],
  },
};

const VERSIONS: readonly { first: 0 | 1; last: 0 | 1 }[] = [
  { first: 0, last: 0 },
  { first: 1, last: 1 },
  { first: 0, last: 1 },
  { first: 1, last: 0 },
];

function propose(
  direction: Direction,
  { first, last }: (typeof VERSIONS)[number],
) {
  const [main, second = main] = direction.types;
  const special = direction.types.flatMap((type) => {
    const { effects } = PARTS[type];
    const wanted = [effects[last], effects[1 - last]];
    return (
      wanted.find((effect) => effect && direction.effects.includes(effect)) ??
      []
    );
  });
  const effects = [...new Set<EffectType>(["damage", ...special])].filter(
    (type) => direction.effects.includes(type),
  );
  return {
    name: `${PARTS[second].first[first]} ${PARTS[main].last[last]}`,
    flavour: "An old technique of the frontier, made your own.",
    shape: direction.shapes[last] ?? direction.shapes[0],
    effects: (effects.length > 0 ? effects : direction.effects)
      .slice(0, effectsToAdd(direction))
      .map((type) => ({ type, weight: 1 })),
  };
}

/** Combines the parts of every type in the mix, under a name that isn't taken. */
export function fakeSkill(
  direction: Direction,
  avoidNames: readonly string[],
): ReturnType<typeof propose> {
  const versions = VERSIONS.map((version) => propose(direction, version));
  // A hero that knows them all gets a second kind of the same technique.
  for (let rank = 1; ; rank++) {
    const ranked = versions.map((skill) =>
      rank === 1 ? skill : { ...skill, name: `${skill.name} ${rank}` },
    );
    const fresh = ranked.find((skill) => !avoidNames.includes(skill.name));
    if (fresh) return fresh;
  }
}

/** One power or one rule, from what the request allows. */
function fakeGear(request: GearRequest, random: Random) {
  const { rule, types, powers } = gearSchema(request).properties;
  const { when, effect } = powers.items.properties;
  const one = <T>(from: readonly T[]) =>
    from[Math.floor(random() * from.length)];
  let number = 1;
  while (request.avoidNames.includes(`Essence ${number}`)) number++;
  return {
    plan: "It fits.",
    ...(rule ? { rule: one(rule.enum) } : {}),
    types: [one(types.items.enum)],
    powers: rule
      ? []
      : [
          {
            when: one(when.enum),
            effect: one(effect.enum),
            boost: "none",
            weight: 1,
          },
        ],
    name: `Essence ${number}`,
    flavour: "Light turns slowly inside it, and never goes out.",
  };
}

export function fakeModel(random: Random): SkillModel & GearModel {
  return {
    propose: async ({ direction, avoidNames }) => ({
      answer: fakeSkill(direction, avoidNames),
    }),
    forge: async (request) => ({ answer: fakeGear(request, random) }),
  };
}

/** For a model whose every answer should be good. */
export const NO_RESCUE: Rescue<unknown> = {
  onFailure: ({ problem }) => {
    throw new Error(problem);
  },
  waitForPlayer: () => Promise.reject(new Error("Nobody is playing")),
};

import type { Direction } from "./direction";
import {
  buildSkill,
  type EffectType,
  effectsToAdd,
  type Skill,
  type SpellClass,
} from "./skill";

type Pair<T> = readonly [T, T];

/** The parts each type brings to a hand-made skill, in two versions. */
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

function build(
  direction: Direction,
  { first, last }: (typeof VERSIONS)[number],
): Skill {
  const [main, second = main] = direction.types;
  const special = direction.types.flatMap((type) => {
    const { effects } = PARTS[type];
    const wanted = [effects[last], effects[1 - last]];
    return (
      wanted.find((effect) => effect && direction.effects.includes(effect)) ??
      []
    );
  });
  return buildSkill(
    {
      name: `${PARTS[second].first[first]} ${PARTS[main].last[last]}`,
      flavour: "An old technique of the frontier, made your own.",
      shape: direction.shapes[last] ?? direction.shapes[0],
      effects: [...new Set<EffectType>(["damage", ...special])]
        .slice(0, effectsToAdd(direction))
        .map((type) => ({ type, weight: 1 })),
    },
    direction,
  );
}

/** Combines the parts of every type in the mix, so any mix has a skill without AI. */
export function handmadeSkill(
  direction: Direction,
  avoidNames: readonly string[],
): Skill {
  const versions = VERSIONS.map((version) => build(direction, version));
  // A hero that knows them all gets a second kind of the same technique.
  for (let rank = 1; ; rank++) {
    const ranked = versions.map((skill) =>
      rank === 1 ? skill : { ...skill, name: `${skill.name} ${rank}` },
    );
    const fresh = ranked.find((skill) => !avoidNames.includes(skill.name));
    if (fresh) return fresh;
  }
}

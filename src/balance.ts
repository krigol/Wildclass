import {
  type Boost,
  type Drawback,
  type Effect,
  type EffectPlan,
  type EffectType,
  InvalidSkillError,
  MAX_EFFECTS,
  type Skill,
  type Trigger,
} from "./skill";

export interface WeightedEffect extends EffectPlan {
  readonly weight: number;
  /** A core effect is what the skill is about, so it is never dropped. */
  readonly core?: boolean;
}

/** What one energy buys in a base skill, in points of damage. */
export const BASE_POWER = 6;
/** Designed skills get more for the same energy, but base skills have no cooldown. */
const DESIGNED_BONUS = 1.3;
/** Extra strength for each level after the first. */
const GROWTH_PER_LEVEL = 0.15;
const TRAINED_POWER = 1.25;

/** Extra damage for following a skill with one of another type. */
const MIX_DAMAGE = 3;

export const BURN_TURNS = 3;
export const WEAKEN_TURNS = 2;
/** Effects that wait for a hit or a skill last this turn and the next. */
export const TRIGGER_TURNS = 2;
/** A seed blooms at the end of the turn after next. */
export const BLOOM_TURNS = 3;
const ALLY_DAMAGE = 6;
/** How much stronger a growing ally gets each turn. */
export const ALLY_GROWTH = 3;
export const SPEND_BONUS = 2;
export const DETONATE_BONUS = 1.5;
export const DOUBLED = 2;
export const FROZEN_BONUS = 3;
/** How much stronger an effect gets for each earlier use in the fight. */
export const RAMP_GROWTH = 0.5;

/** The usual cooldown of a designed skill, by energy cost. */
const COOLDOWNS: Readonly<Record<number, number>> = { 1: 2, 2: 2, 3: 3 };

/** The longest cooldown, only for a wish that asks for a long one. */
export const MAX_COOLDOWN = 4;
/** The longest cooldown that a wish gets without asking for a longer one. */
export const MAX_UNASKED_COOLDOWN = 3;
/** Every other turn. Effects that would lock the enemy each turn need at least this. */
export const EVERY_OTHER_TURN = 2;
/** Extra power for each turn of cooldown over the usual one, or less for each under it. */
const WAIT_POWER = 0.15;

/**
 * Power points for one unit of an effect, where one point is worth one damage,
 * and the most units one skill may have.
 */
const PRICES: Readonly<Record<EffectType, { price: number; max: number }>> = {
  damage: { price: 1, max: 60 },
  burn: { price: 2, max: 15 },
  freeze: { price: 8, max: 1 },
  shield: { price: 0.8, max: 60 },
  heal: { price: 1, max: 30 },
  weaken: { price: 1.5, max: 15 },
  empower: { price: 0.8, max: 40 },
  summon: { price: 4, max: 4 },
  detonate: { price: 5, max: 1 },
  echo: { price: 5, max: 1 },
  energy: { price: 6, max: 1 },
  drain: { price: 1.6, max: 30 },
  momentum: { price: 3, max: 6 },
  curse: { price: 8, max: 2 },
  keep: { price: 2, max: 1 },
  strip: { price: 5, max: 1 },
  stoke: { price: 7, max: 1 },
  refresh: { price: 8, max: 1 },
};

/**
 * How often a waiting effect is expected to happen. A thaw and a block are hard
 * to arrange, and a seed takes long to bloom.
 */
const TRIGGER_PRICES: Readonly<Record<Trigger, number>> = {
  thaw: 0.7,
  hit: 1.3,
  skill: 2.5,
  block: 0.8,
  bloom: 0.45,
  attack: 3,
  ally: 2,
  burn: 1.6,
  turn: 1.8,
  heal: 1.5,
  start: 0.6, // Only gear waits for this, and it happens once in a fight.
};

/** How much more often a waiting effect happens if it lasts the whole fight. */
const FIGHT_PRICE = 2.2;
/** So many uses of a skill add up in what it does for the rest of the fight. */
export const MAX_STACKS = 3;
/** What each use after the first adds, as a share of the first. */
const STACK_GROWTH = 0.5;

/** How much a boost is expected to add. */
const BOOST_PRICES: Readonly<Record<Boost, number>> = {
  burning: 1.4,
  frozen: 1.4,
  chain: 2,
  combo: 1.2,
  finish: 1.2,
  wounded: 1.4,
  pack: 1.4,
  spend: 1.2,
  grow: 1.1,
  ramp: 1.5,
  missing: 1.5,
  overflow: 0.8, // Plain healing is often wasted, so it is cheaper here.
};

/** Extra power in return for a drawback. */
const DRAWBACK_POWER: Readonly<Record<Drawback, number>> = {
  health: 1.6,
  once: 1.8,
};
/** An effect worth less than this many points only clutters the skill. */
export const SMALLEST_EFFECT = 3;
/** Lower for repeatable skills, because a small effect adds up when used again. */
export const SMALLEST_REPEATED_EFFECT = 1;
const DRAWBACK_HEALTH_PER_ENERGY = 4;
/** Lower, because a base skill can be used several times a turn. */
const BASE_DRAWBACK_HEALTH = 2;
/** Extra damage for each skill already used this turn. The same at every level. */
export const COMBO_DAMAGE = 1;

/** These count turns or happen once, so they stay the same at every level. */
const FIXED_EFFECTS: readonly EffectType[] = [
  "freeze",
  "summon",
  "detonate",
  "echo",
  "energy",
  "curse",
  "keep",
  "strip",
  "stoke",
  "refresh",
];

/** Used every turn, these would lock the enemy or grow without end. */
const COOLDOWN_EFFECTS: ReadonlySet<EffectType> = new Set([
  "freeze",
  "curse",
  "energy",
  "echo",
  "refresh",
  "stoke",
  "momentum",
]);

/** Whether a skill with this effect has to rest for a turn between uses. */
export function needsCooldown({ type, boost }: EffectPlan): boolean {
  return COOLDOWN_EFFECTS.has(type) || boost === "ramp";
}

/** Power points for a skill. Wishes and repeatable skills have another cooldown than usual. */
export function budgetFor(
  cost: number,
  drawback?: Drawback,
  cooldown = cooldownFor(cost),
): number {
  if (cooldown === 0 && drawback === "health") {
    // It costs as little health as a basic attack, so it gets as little for it.
    return (BASE_POWER + BASE_DRAWBACK_HEALTH) * cost;
  }
  const extra = drawback ? DRAWBACK_POWER[drawback] : 1;
  const patience =
    cooldown === 0
      ? 1
      : // Never less than without a cooldown, which is better for the player.
        Math.max(
          1,
          DESIGNED_BONUS * (1 + WAIT_POWER * (cooldown - cooldownFor(cost))),
        );
  return Math.round(BASE_POWER * cost * patience * extra);
}

export function cooldownFor(cost: number): number {
  const cooldown = COOLDOWNS[cost];
  if (cooldown === undefined) {
    throw new InvalidSkillError(`Unsupported cost: ${cost}`);
  }
  return cooldown;
}

/** Strength grows with the hero's level, so an early skill stays useful. */
export function scaled(amount: number, level: number): number {
  return Math.round(amount * (1 + GROWTH_PER_LEVEL * (level - 1)));
}

/** Whether training makes this effect stronger. */
export function growsWithTraining({ type }: EffectPlan): boolean {
  return !FIXED_EFFECTS.includes(type);
}

/**
 * Whether using the skill again makes this effect stronger. "ramp" already grows with
 * each use, and what counts turns or happens once has no half.
 */
export function canStack(effect: EffectPlan): boolean {
  return (
    effect.lasts === "fight" &&
    effect.boost !== "ramp" &&
    growsWithTraining(effect)
  );
}

export function stacksUp({ effects, drawback }: Skill): boolean {
  return drawback !== "once" && effects.some(canStack);
}

/** The effect after so many uses of its skill in one fight. Each one adds at least 1. */
export function stacked(effect: Effect, stacks: number): Effect {
  if (!canStack(effect)) return effect;
  const factor = 1 + STACK_GROWTH * (stacks - 1);
  const amount = Math.max(
    Math.round(effect.amount * factor),
    effect.amount + stacks - 1,
  );
  return { ...effect, amount };
}

/** What an ally deals in its first attack. */
export function allyDamage(level: number): number {
  return scaled(ALLY_DAMAGE, level);
}

export function mixDamage(level: number): number {
  return scaled(MIX_DAMAGE, level);
}

/** What a skill with the health drawback costs. Base skills have no cooldown. */
export function drawbackHealth(
  { cost, cooldown }: Pick<Skill, "cost" | "cooldown">,
  level: number,
): number {
  const perEnergy =
    cooldown === 0 ? BASE_DRAWBACK_HEALTH : DRAWBACK_HEALTH_PER_ENERGY;
  return scaled(perEnergy * cost, level);
}

export function effectsAt(skill: Skill, level: number): readonly Effect[] {
  const grown = (power: number) =>
    skill.effects.map((effect) =>
      growsWithTraining(effect)
        ? { ...effect, amount: scaled(effect.amount * power, level) }
        : effect,
    );
  const normal = grown(1);
  if (!skill.trained) return normal;

  const trained = grown(TRAINED_POWER);
  if (trained.some(({ amount }, index) => amount !== normal[index]?.amount)) {
    return trained;
  }
  // Small amounts can round back to what they were, but training always helps.
  const first = normal.findIndex(growsWithTraining);
  return normal.map((effect, index) =>
    index === first ? { ...effect, amount: effect.amount + 1 } : effect,
  );
}

/** Power points for one unit, with what a trigger or a boost changes. */
export function priceOf({ type, when, boost, lasts }: EffectPlan): number {
  return (
    PRICES[type].price *
    (when ? TRIGGER_PRICES[when] : 1) *
    (lasts ? FIGHT_PRICE : 1) *
    (boost ? BOOST_PRICES[boost] : 1)
  );
}

/** The most units of an effect that one skill may have. */
export function maxOf({ type }: EffectPlan): number {
  return PRICES[type].max;
}

export function powerOf(effects: readonly Effect[]): number {
  return effects.reduce(
    (sum, effect) => sum + effect.amount * priceOf(effect),
    0,
  );
}

/** From here on, a skill looks strong, and then very strong. */
const STRONG = BASE_POWER * 2;
const VERY_STRONG = BASE_POWER * 3.3;

/**
 * How impressive effects should look. Base skills are 1, most skills for two energy
 * are 2, and those for three are 3. The level doesn't count, because enemies grow too.
 */
export function strengthOf(effects: readonly Effect[]): 1 | 2 | 3 {
  const power = powerOf(effects);
  if (power >= VERY_STRONG) return 3;
  return power >= STRONG ? 2 : 1;
}

/**
 * Splits the power budget between effects by weight. Core effects get one unit
 * first. Another effect whose share is too small to matter is dropped, and its share
 * goes to the rest. Without `addsDamage`, power that no effect can use is lost.
 */
export function balance(
  wanted: readonly WeightedEffect[],
  budget: number,
  addsDamage = true,
  smallest = SMALLEST_EFFECT,
): Effect[] {
  const core = wanted.filter((effect) => effect.core);
  const shared =
    budget - core.reduce((sum, effect) => sum + priceOf(effect), 0);
  if (shared < 0) {
    throw new InvalidSkillError("The cost is too low for this skill");
  }
  // A core effect that can't grow is already complete, so it needs no share.
  const shareOf = ({ type, weight, core: isCore }: WeightedEffect) =>
    isCore && PRICES[type].max === 1 ? 0 : weight;
  const totalWeight = wanted.reduce((sum, effect) => sum + shareOf(effect), 0);
  const effects = wanted.map((effect) => {
    const { weight: _, core: isCore, ...plan } = effect;
    const first = isCore ? 1 : 0;
    const points = (shared * shareOf(effect)) / Math.max(1, totalWeight);
    const share = Math.floor(points / priceOf(plan));
    return { ...plan, amount: Math.min(PRICES[plan.type].max, first + share) };
  });
  const tooSmall = effects
    .map((effect, index) => ({ index, power: powerOf([effect]) }))
    .filter(({ index, power }) => !wanted[index]?.core && power < smallest)
    .at(-1);
  if (tooSmall) {
    return balance(
      wanted.filter((_, index) => index !== tooSmall.index),
      budget,
      addsDamage,
      smallest,
    );
  }
  return spendLeftover(effects, budget, addsDamage ? smallest : undefined);
}

/**
 * Spends what rounding and the limits left over, so every skill is worth its
 * cost. If its own effects are full, such as a lone freeze, it also deals damage.
 */
function spendLeftover(
  effects: readonly Effect[],
  budget: number,
  /** The least damage worth adding, or nothing to add none. */
  smallestDamage: number | undefined,
): Effect[] {
  let left = budget - powerOf(effects);
  const filled = effects.map((effect) => {
    const price = priceOf(effect);
    const extra = Math.min(
      PRICES[effect.type].max - effect.amount,
      Math.floor(left / price),
    );
    left -= extra * price;
    return { ...effect, amount: effect.amount + extra };
  });
  const damage = Math.floor(left);
  if (
    smallestDamage !== undefined &&
    damage >= smallestDamage &&
    filled.length < MAX_EFFECTS
  ) {
    filled.push({ type: "damage", amount: damage });
  }
  return filled;
}

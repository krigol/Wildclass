import {
  ALLY_GROWTH,
  allyDamage,
  BLOOM_TURNS,
  BURN_TURNS,
  COMBO_DAMAGE,
  canStack,
  DETONATE_BONUS,
  DOUBLED,
  drawbackHealth,
  effectsAt,
  FROZEN_BONUS,
  MAX_STACKS,
  mixDamage,
  RAMP_GROWTH,
  SPEND_BONUS,
  scaled,
  stacked,
  TRIGGER_TURNS,
  WEAKEN_TURNS,
} from "./balance";
import { GUARD } from "./baseSkills";
import { capitalise } from "./describe";
import type { AilmentName, EnemyKind, EnemyMove } from "./enemies";
import {
  asSkill,
  BLEND_FACTOR,
  EXTRA_TURNS,
  type Gear,
  hasLaw,
  SPARK_ENERGY,
  UNDYING_HEALTH,
} from "./gear";
import type { Fighter, Happening } from "./happenings";
import {
  type Boost,
  type Effect,
  type EffectType,
  isAttack,
  isBoost,
  type Skill,
  type Trigger,
} from "./skill";

export const ENERGY_PER_TURN = 3;
/** From this turn on, the enemy hits harder every turn, so no fight lasts forever. */
export const RAGE_TURN = 10;
const RAGE_DAMAGE = 3;
/** Poison and fire on the hero hurt this many times. */
export const AILMENT_TURNS = 3;
/** For this many turns, the attacks of a sapped hero are weaker. */
export const SAP_TURNS = 2;
/** What a sapped hero's attacks lose. A share, so many small hits lose no more. */
export const SAP_SHARE = 0.3;

export interface Hero {
  readonly level: number;
  readonly health: number;
  readonly skills: readonly Skill[];
  readonly gear: readonly Gear[];
}

/** An effect that repeats for a number of turns. */
interface Lasting {
  readonly amount: number;
  readonly turns: number;
  /** Added to the amount after each turn. */
  readonly growth?: number;
}

export interface Enemy {
  readonly kind: EnemyKind;
  readonly health: number;
  readonly shield: number;
  readonly burns: readonly Lasting[];
  readonly weakens: readonly Lasting[];
  readonly frozen: boolean;
  /** Set after a freeze until it acts, so it can't be frozen forever. */
  readonly resistsFreeze: boolean;
  /** How many of its next attacks also hit itself. */
  readonly curses: number;
  /** Extra damage for each of its attacks, for the rest of the fight. */
  readonly fury: number;
  /** The number of moves made when its second phase began. */
  readonly changedAt?: number;
  /** Set once it stood up again after its first fall. */
  readonly risen?: boolean;
}

/** Poison or fire on the hero. It ignores the shield. */
export interface Ailment extends Lasting {
  readonly name: AilmentName;
}

/** An effect that waits for something to happen. */
export interface Waiting {
  readonly skill: Skill;
  /** With the strength of all its stacks. */
  readonly effect: Effect;
  readonly when: Trigger;
  /**
   * Turns left, counting this one. One that waits for a thaw stays until then,
   * and a seed blooms at the end of its last turn. It can last the whole fight.
   */
  readonly turns: number;
  /** How many uses of the skill add up in it. Always 1 if it can't stack. */
  readonly stacks: number;
  /** Set if it comes from gear, which waits in every fight. */
  readonly fromGear?: boolean;
}

/** Which skills were ready in a turn, and which were used. */
export interface TurnRecord {
  readonly ready: readonly Skill[];
  readonly used: readonly Skill[];
}

export interface Fight {
  readonly level: number;
  readonly gear: readonly Gear[];
  readonly health: number;
  readonly shield: number;
  /** Extra damage for the next attack. */
  readonly empower: number;
  /** Extra damage for every attack. Lost after a turn without one. */
  readonly momentum: number;
  /** Whether the hero attacked this turn. */
  readonly attacked: boolean;
  /** Whether the shield stays when the next turn begins. */
  readonly keepsShield: boolean;
  readonly allies: readonly Lasting[];
  readonly ailments: readonly Ailment[];
  /** Turns, counting this one, in which the hero's attacks are weaker. */
  readonly sappedTurns: number;
  /** Energy that will be missing next turn. */
  readonly tired: number;
  readonly waiting: readonly Waiting[];
  readonly energy: number;
  /** The hero's skills, then Guard. */
  readonly skills: readonly Skill[];
  /** Turns until each skill is ready again, in the same order as skills. */
  readonly cooldowns: readonly number[];
  readonly enemy: Enemy;
  /** Moves used or skipped, so it says which one is next. */
  readonly movesMade: number;
  readonly turn: number;
  /** Every turn so far. The last one is still being played. */
  readonly turns: readonly TurnRecord[];
  /** Whether gear already saved the hero from a deadly hit. */
  readonly revived: boolean;
  readonly outcome: "fighting" | "won" | "lost";
  /** What happened since the last turn ended, in plain words. */
  readonly log: readonly string[];
  /** What the last action did to the fighters, in order. */
  readonly happenings: readonly Happening[];
}

export function maxHealth({
  level,
  gear,
}: Pick<Hero, "level" | "gear">): number {
  const fromGear = gear.reduce((sum, { health }) => sum + health, 0);
  return 60 + 10 * (level - 1) + fromGear;
}

export function energyPerTurn({ gear }: Pick<Hero, "gear">): number {
  return ENERGY_PER_TURN + (hasLaw(gear, "spark") ? SPARK_ENERGY : 0);
}

function readySkills(
  skills: readonly Skill[],
  cooldowns: readonly number[],
): Skill[] {
  return skills.filter((_, index) => cooldowns[index] === 0);
}

export function startFight(hero: Hero, kind: EnemyKind): Fight {
  const skills = [...hero.skills, GUARD];
  const waiting = hero.gear.flatMap((piece) => {
    const skill = asSkill(piece);
    return effectsAt(skill, hero.level).flatMap((effect): Waiting[] =>
      effect.when
        ? [
            {
              skill,
              effect,
              when: effect.when,
              turns: Number.POSITIVE_INFINITY,
              stacks: 1,
              fromGear: true,
            },
          ]
        : [],
    );
  });
  const fight: Fight = {
    level: hero.level,
    gear: hero.gear,
    health: hero.health,
    shield: 0,
    empower: 0,
    momentum: 0,
    attacked: false,
    keepsShield: false,
    allies: [],
    ailments: [],
    sappedTurns: 0,
    tired: 0,
    waiting,
    energy: energyPerTurn(hero),
    skills,
    cooldowns: skills.map(() => 0),
    enemy: {
      kind,
      health: kind.health,
      shield: 0,
      burns: [],
      weakens: [],
      frozen: false,
      resistsFreeze: false,
      curses: 0,
      fury: 0,
    },
    movesMade: 0,
    turn: 1,
    turns: [{ ready: skills, used: [] }],
    revived: false,
    outcome: "fighting",
    log: [],
    happenings: [],
  };
  return trigger(fight, "start");
}

export function canUse(fight: Fight, index: number): boolean {
  const skill = fight.skills[index];
  return (
    skill !== undefined &&
    fight.outcome === "fighting" &&
    fight.cooldowns[index] === 0 &&
    skill.cost <= fight.energy
  );
}

/** The next move as the enemy knows it, before fury, rage and weaken. */
function plannedMove({ enemy, movesMade }: Fight): EnemyMove {
  const { kind, changedAt } = enemy;
  const { secondPhase } = kind;
  if (secondPhase && changedAt !== undefined && movesMade >= changedAt) {
    const { moves } = secondPhase;
    return moves[(movesMade - changedAt) % moves.length] ?? moves[0];
  }
  return kind.moves[movesMade % kind.moves.length] ?? kind.moves[0];
}

/** What the enemy will do next, with fury, rage and weaken already counted. */
export function nextMove(fight: Fight): EnemyMove {
  const { enemy, turn } = fight;
  const move = plannedMove(fight);
  if (move.damage === 0) return move;
  const rage =
    Math.max(0, turn - RAGE_TURN + 1) * (enemy.kind.rage ?? RAGE_DAMAGE);
  // Fury and rage are split between the hits, but weaken counts for each of them.
  const angrier =
    move.damage + Math.ceil((enemy.fury + rage) / (move.hits ?? 1));
  return { ...move, damage: Math.max(0, angrier - total(enemy.weakens)) };
}

function total(effects: readonly Lasting[]): number {
  return effects.reduce((sum, effect) => sum + effect.amount, 0);
}

function passTurn<T extends Lasting>(effects: readonly T[]): T[] {
  return effects
    .map((effect) => ({
      ...effect,
      amount: effect.amount + (effect.growth ?? 0),
      turns: effect.turns - 1,
    }))
    .filter((effect) => effect.turns > 0);
}

function say(fight: Fight, line: string): Fight {
  return { ...fight, log: [...fight.log, line] };
}

function happen(fight: Fight, happening: Happening): Fight {
  return { ...fight, happenings: [...fight.happenings, happening] };
}

/** What to show if these effects of the skill make the hero stronger, before they happen. */
function boostBy(
  { health }: Fight,
  skill: Skill,
  effects: readonly Effect[],
): Happening[] {
  return effects.some(isBoost)
    ? [{ kind: "boost", who: "hero", from: health, to: health, skill }]
    : [];
}

/** Says which skill did everything new that has no other cause yet. */
function castBy(before: Fight, after: Fight, skill: Skill): Fight {
  const known = before.happenings.length;
  const target: Record<Happening["kind"], Fighter> = {
    hit: "enemy",
    gain: "hero",
    boost: "hero",
  };
  return {
    ...after,
    happenings: after.happenings.map((happening, index) =>
      index < known ||
      happening.skill ||
      happening.who !== target[happening.kind] ||
      (happening.kind === "hit" && happening.cause)
        ? happening
        : { ...happening, skill },
    ),
  };
}

/** Takes damage from the shield first, then from health. */
function hit<T extends { readonly health: number; readonly shield: number }>(
  target: T,
  damage: number,
): T {
  const blocked = Math.min(target.shield, damage);
  return {
    ...target,
    shield: target.shield - blocked,
    health: Math.max(0, target.health - (damage - blocked)),
  };
}

/** `cause` is what to show instead of an attack by the hero. */
function hitEnemy(
  fight: Fight,
  damage: number,
  source: string,
  cause?: string,
): Fight {
  const enemy = hit(fight.enemy, damage);
  const blocked = fight.enemy.shield - enemy.shield;
  const note = blocked > 0 ? ` (${blocked} blocked)` : "";
  const next = happen(
    say({ ...fight, enemy }, `${source}: ${damage} damage${note}.`),
    {
      kind: "hit",
      who: "enemy",
      from: fight.enemy.health,
      to: enemy.health,
      blocked,
      ...(cause ? { cause } : {}),
    },
  );
  if (enemy.health > 0) return changePhase(next);
  return enemy.kind.rises && !enemy.risen
    ? standUp(next, enemy.kind.rises)
    : say({ ...next, outcome: "won" }, `${enemy.kind.name} falls.`);
}

/** Its first fall puts out its burns. Everything else on it stays. */
function standUp(fight: Fight, share: number): Fight {
  const { enemy } = fight;
  const health = Math.round(enemy.kind.health * share);
  return happen(
    say(
      { ...fight, enemy: { ...enemy, health, burns: [], risen: true } },
      `${enemy.kind.name} falls apart, and stands up again with ${health} health!`,
    ),
    { kind: "gain", who: "enemy", from: enemy.health, to: health, shield: 0 },
  );
}

/** Below half health, some enemies stop what they were doing and fight differently. */
function changePhase(fight: Fight): Fight {
  const { enemy, movesMade } = fight;
  const { secondPhase, health } = enemy.kind;
  if (!secondPhase || enemy.changedAt !== undefined) return fight;
  if (enemy.health * 2 >= health) return fight;
  return say(
    { ...fight, enemy: { ...enemy, changedAt: movesMade } },
    secondPhase.text,
  );
}

/** The hero ended the turn knowing the next move, so a new phase begins after it. */
function keepPlan(before: Fight, after: Fight): Fight {
  const { enemy, movesMade } = after;
  return before.enemy.changedAt === enemy.changedAt
    ? after
    : { ...after, enemy: { ...enemy, changedAt: movesMade + 1 } };
}

/** The skills used this turn, in order. */
function usedThisTurn(fight: Fight): readonly Skill[] {
  return fight.turns.at(-1)?.used ?? [];
}

/** How many times the skill was used before in this fight. */
function earlierUses(fight: Fight, name: string): number {
  const uses = fight.turns
    .flatMap(({ used }) => used)
    .filter((skill) => skill.name === name).length;
  // The use that is happening now is already recorded.
  return Math.max(0, uses - 1);
}

/** Makes an effect that isn't damage stronger. It looks at `before`. */
function boostedAmount(
  { type, amount, boost }: Effect,
  before: Fight,
  caster: string,
): number {
  if (!boost || type === "damage" || type === "summon") return amount;
  return Math.round(amount * factorOf(boost, before, caster));
}

function factorOf(boost: Boost, before: Fight, caster: string): number {
  const { enemy, health, allies } = before;
  switch (boost) {
    case "burning":
      return enemy.burns.length > 0 ? DOUBLED : 1;
    case "frozen":
      return enemy.frozen ? FROZEN_BONUS : 1;
    case "finish":
      return enemy.health * 2 < enemy.kind.health ? DOUBLED : 1;
    case "wounded":
      return health * 2 < maxHealth(before) ? DOUBLED : 1;
    case "chain":
      return Math.max(1, usedThisTurn(before).length);
    case "pack":
      return 1 + allies.length;
    case "ramp":
      return 1 + RAMP_GROWTH * earlierUses(before, caster);
    case "missing":
      return 2 - health / maxHealth(before);
    default:
      return 1;
  }
}

/** How often, and how hard, boosted damage hits. It looks at `before`. */
function boosted(
  { amount, boost }: Effect,
  before: Fight,
  caster: string,
): number[] {
  switch (boost) {
    case "burning":
      return [before.enemy.burns.length > 0 ? amount * DOUBLED : amount];
    case "frozen":
      return [before.enemy.frozen ? amount * FROZEN_BONUS : amount];
    case "chain":
      return usedThisTurn(before).map(() => amount);
    case "combo": {
      // The skill itself is already recorded as used.
      const others = Math.max(0, usedThisTurn(before).length - 1);
      return [amount + others * COMBO_DAMAGE];
    }
    case "finish": {
      const { health, kind } = before.enemy;
      return [health * 2 < kind.health ? amount * DOUBLED : amount];
    }
    case "wounded":
      return [
        before.health * 2 < maxHealth(before) ? amount * DOUBLED : amount,
      ];
    case "pack":
      return [amount, ...before.allies.map(() => amount)];
    case "spend":
      return [amount + Math.round(before.shield * SPEND_BONUS)];
    case "ramp":
    case "missing":
      return [Math.round(amount * factorOf(boost, before, caster))];
    default:
      return [amount];
  }
}

/** Sets off all the burn that is left, with a bonus. */
function detonate(fight: Fight, source: string): Fight {
  const { enemy } = fight;
  const left = enemy.burns.reduce(
    (sum, burn) => sum + burn.amount * burn.turns,
    0,
  );
  if (left === 0) return say(fight, `${source}: there is no burn to set off.`);
  return hurtPastShield(
    { ...fight, enemy: { ...enemy, burns: [] } },
    Math.round(left * DETONATE_BONUS),
    `${source} sets off the burn`,
    BURNING,
  );
}

/** The last skill of this turn that isn't an echo itself. */
function skillToRepeat(fight: Fight): Skill | undefined {
  return usedThisTurn(fight)
    .filter(({ effects }) => !effects.some(({ type }) => type === "echo"))
    .at(-1);
}

/**
 * Repeats what the skill before this one did at once, for free. It never repeats
 * "refresh", or it would make itself ready again and could be used without end.
 */
function echo(fight: Fight, source: string): Fight {
  const skill = skillToRepeat(fight);
  if (!skill) return say(fight, `${source}: there is no skill to repeat.`);
  const repeated = effectsAt(skill, fight.level).filter(
    ({ type, when }) => when === undefined && type !== "refresh",
  );
  if (repeated.length === 0) {
    return say(fight, `${source}: ${skill.name} has nothing to repeat.`);
  }
  const { happenings } = fight;
  const begun = {
    ...fight,
    happenings: [...happenings, ...boostBy(fight, skill, repeated)],
  };
  const done = applyAll(
    begun,
    repeated,
    `${source} repeats ${skill.name}`,
    skill.name,
  );
  // It should look like the skill that it repeats.
  return castBy(fight, done, skill);
}

/**
 * Boosts look at the fight as it was before the first of these effects. `source` is
 * for the log, and `caster` is the skill that the effects belong to.
 */
function applyAll(
  fight: Fight,
  effects: readonly Effect[],
  source: string,
  caster = source,
): Fight {
  return inOrder(effects).reduce(
    (state, effect) => applyEffect(state, effect, source, fight, caster),
    fight,
  );
}

/**
 * Runs the effects that waited for this. A skill's effects that wait for a thaw are
 * used up, and gear always stays.
 */
function trigger(
  fight: Fight,
  when: Trigger,
  matches: (waiting: Waiting) => boolean = () => true,
): Fight {
  const due = fight.waiting.filter(
    (waiting) => waiting.when === when && matches(waiting),
  );
  const rest =
    when === "thaw"
      ? fight.waiting.filter(
          (waiting) => waiting.fromGear || !due.includes(waiting),
        )
      : fight.waiting;
  return due.reduce(
    (state, { skill, effect }) =>
      castBy(state, applyEffect(state, effect, skill.name, state), skill),
    { ...fight, waiting: rest },
  );
}

/** What a hit deals with everything that changes all hits of the hero. */
function hitDamage({ momentum, sappedTurns }: Fight, damage: number): number {
  const full = damage + momentum;
  return sappedTurns > 0 ? Math.round(full * (1 - SAP_SHARE)) : full;
}

/**
 * What a waiting effect would do if it happened now, with one number for each hit.
 * Empower is left out, because only the next hit gets it, whichever that is.
 */
export function amountsNow(
  fight: Fight,
  { skill, effect, when }: Waiting,
): number[] {
  // The skill that sets these off already counts as used. Any other skill will do.
  const before =
    when === "skill" || when === "attack" ? recordUse(fight, GUARD) : fight;
  if (effect.type === "damage") {
    return boosted(effect, before, skill.name).map((damage) =>
      hitDamage(fight, damage),
    );
  }
  const amount = boostedAmount(effect, before, skill.name);
  return [effect.type === "drain" ? hitDamage(fight, amount) : amount];
}

/** One hit by the hero. The first one uses up empower. */
function attack(fight: Fight, damage: number, source: string): Fight {
  if (fight.outcome !== "fighting") return fight;
  return hitEnemy(
    { ...fight, empower: 0, attacked: true },
    hitDamage(fight, damage + fight.empower),
    source,
  );
}

/** Skips what waits for a heal, so that the caller can finish first. */
function restore(
  fight: Fight,
  amount: number,
  source: string,
  overflows = false,
): Fight {
  const health = Math.min(maxHealth(fight), fight.health + amount);
  const restored = health - fight.health;
  const extra = overflows ? amount - restored : 0;
  const note = extra > 0 ? `, and ${extra} shield from the rest` : "";
  const next = say(
    { ...fight, health, shield: fight.shield + extra },
    `${source}: ${restored} health restored${note}.`,
  );
  return restored + extra > 0
    ? happen(next, {
        kind: "gain",
        who: "hero",
        from: fight.health,
        to: health,
        shield: extra,
      })
    : next;
}

function heal(
  fight: Fight,
  amount: number,
  source: string,
  overflows = false,
): Fight {
  const healed = restore(fight, amount, source, overflows);
  return healed.health > fight.health ? trigger(healed, "heal") : healed;
}

function burnTurns({ gear }: Fight): number {
  return BURN_TURNS + (hasLaw(gear, "wildfire") ? EXTRA_TURNS : 0);
}

function applyEffect(
  fight: Fight,
  effect: Effect,
  source: string,
  before: Fight,
  caster = source,
): Fight {
  const { type } = effect;
  const amount = boostedAmount(effect, before, caster);
  if (fight.outcome !== "fighting") return fight;
  const { enemy } = fight;
  switch (type) {
    case "damage": {
      const spent = effect.boost === "spend" ? before.shield : 0;
      return boosted(effect, before, caster).reduce(
        (state, damage) => attack(state, damage, source),
        { ...fight, shield: Math.max(0, fight.shield - spent) },
      );
    }
    case "drain": {
      const after = attack(fight, amount, source).enemy;
      const isDown = after.health === 0 || after.risen !== enemy.risen;
      const lost = isDown ? enemy.health : enemy.health - after.health;
      // Heals first, so the log still ends with the enemy's fall.
      const healed = restore(fight, lost, source);
      const hit = attack(healed, amount, source);
      return healed.health > fight.health ? trigger(hit, "heal") : hit;
    }
    case "momentum":
      return say(
        { ...fight, momentum: fight.momentum + amount },
        `${source}: your hits deal ${amount} more damage while you keep hitting.`,
      );
    case "curse":
      return say(
        { ...fight, enemy: { ...enemy, curses: enemy.curses + amount } },
        `${source}: the enemy is cursed.`,
      );
    case "keep":
      return say(
        { ...fight, keepsShield: true },
        `${source}: your shield will hold for another turn.`,
      );
    case "strip":
      return say(
        { ...fight, enemy: { ...enemy, shield: 0 } },
        `${source}: the enemy's shield is gone.`,
      );
    case "stoke": {
      const burns = enemy.burns.map((burn) => ({
        ...burn,
        amount: burn.amount * 2,
      }));
      return say(
        { ...fight, enemy: { ...enemy, burns } },
        burns.length > 0
          ? `${source}: the burn doubles.`
          : `${source}: there is no burn to double.`,
      );
    }
    case "refresh":
      return say(
        {
          ...fight,
          cooldowns: fight.cooldowns.map((turns, index) =>
            Number.isFinite(turns) && fight.skills[index]?.name !== source
              ? 0
              : turns,
          ),
        },
        `${source}: your other skills are ready again.`,
      );
    case "detonate":
      return detonate(fight, source);
    case "echo":
      return echo(fight, source);
    case "energy":
      return say(
        { ...fight, energy: fight.energy + amount },
        `${source}: ${amount} energy.`,
      );
    case "burn": {
      const burns = [...enemy.burns, { amount, turns: burnTurns(fight) }];
      return say(
        { ...fight, enemy: { ...enemy, burns } },
        `${source}: the enemy burns.`,
      );
    }
    case "freeze":
      if (enemy.frozen) {
        return say(fight, `${source}: the enemy is already frozen.`);
      }
      if (enemy.resistsFreeze) {
        return say(fight, `${source}: the enemy resists the freeze.`);
      }
      return say(
        { ...fight, enemy: { ...enemy, frozen: true } },
        `${source}: the enemy is frozen.`,
      );
    case "weaken": {
      const weakens = [...enemy.weakens, { amount, turns: WEAKEN_TURNS }];
      return say(
        { ...fight, enemy: { ...enemy, weakens } },
        `${source}: the enemy hits ${amount} weaker.`,
      );
    }
    case "shield":
      return happen(
        say(
          { ...fight, shield: fight.shield + amount },
          `${source}: ${amount} shield.`,
        ),
        {
          kind: "gain",
          who: "hero",
          from: fight.health,
          to: fight.health,
          shield: amount,
        },
      );
    case "heal":
      return heal(fight, amount, source, effect.boost === "overflow");
    case "empower":
      return say(
        { ...fight, empower: fight.empower + amount },
        `${source}: your next hit gets ${amount} more damage.`,
      );
    case "summon": {
      const ally = {
        amount: allyDamage(fight.level),
        turns: amount + (hasLaw(fight.gear, "pack") ? EXTRA_TURNS : 0),
        growth: effect.boost === "grow" ? scaled(ALLY_GROWTH, fight.level) : 0,
      };
      return say(
        { ...fight, allies: [...fight.allies, ally] },
        `${source}: an ally joins you.`,
      );
    }
  }
}

/** Empower and momentum come last, so a skill never boosts its own damage. */
function inOrder(effects: readonly Effect[]): Effect[] {
  const isLast = ({ type }: Effect) =>
    type === "empower" || type === "momentum";
  return [
    ...effects.filter((effect) => !isLast(effect)),
    ...effects.filter(isLast),
  ];
}

/**
 * What the skill adds if it brings a type that the last typed skill of this turn
 * didn't have. Without this, using a single type would always be the best plan.
 */
export function mixBonus(fight: Fight, skill: Skill): number {
  const last = usedThisTurn(fight)
    .filter(({ types }) => types.length > 0)
    .at(-1);
  if (!last || skill.types.every((type) => last.types.includes(type))) return 0;
  const factor = hasLaw(fight.gear, "blend") ? BLEND_FACTOR : 1;
  return mixDamage(fight.level) * factor;
}

const MIXING = "Mixing types";
const BURNING = "Burning";
const ALLY = "Your ally";

const DAMAGING: ReadonlySet<EffectType> = new Set([
  "damage",
  "burn",
  "drain",
  "detonate",
]);

/** The bonus fits what the skill does, so a pure heal never deals damage. */
export function mixBonusType({ effects }: Skill): "damage" | "heal" | "shield" {
  const does = new Set(effects.map(({ type }) => type));
  if (effects.some(({ type }) => DAMAGING.has(type))) return "damage";
  if (does.has("heal")) return "heal";
  return does.has("shield") ? "shield" : "damage";
}

function addMixBonus(fight: Fight, skill: Skill, bonus: number): Fight {
  if (bonus === 0 || fight.outcome !== "fighting") return fight;
  const type = mixBonusType(skill);
  // Plain damage, because an attack would use up empower.
  if (type === "damage") return hitEnemy(fight, bonus, MIXING, MIXING);
  if (type === "heal") {
    const overflows = skill.effects.some(({ boost }) => boost === "overflow");
    return heal(fight, bonus, MIXING, overflows);
  }
  return applyEffect(fight, { type, amount: bonus }, MIXING, fight);
}

export function useSkill(fight: Fight, index: number): Fight {
  const skill = fight.skills[index];
  if (!skill || !canUse(fight, index)) {
    throw new RangeError(`Skill ${index} can't be used now`);
  }
  const { drawback } = skill;
  const price =
    drawback === "health"
      ? Math.min(fight.health - 1, drawbackHealth(skill, fight.level))
      : 0;
  const { health } = fight;
  const boost = boostBy(fight, skill, skill.effects);
  const paid: Fight = {
    ...fight,
    health: health - price,
    energy: fight.energy - skill.cost,
    cooldowns: fight.cooldowns.map((turns, other) =>
      other === index ? cooldownAfterUse(skill, fight.gear) : turns,
    ),
    log:
      price > 0
        ? [...fight.log, `${skill.name} costs you ${price} health.`]
        : fight.log,
    happenings:
      price > 0
        ? [
            ...boost,
            {
              kind: "hit",
              who: "hero",
              from: health,
              to: health - price,
              blocked: 0,
              cause: skill.name,
            },
          ]
        : boost,
  };
  const effects = effectsAt(skill, fight.level);
  // Using a skill again makes what lasts the whole fight stronger, and starts its
  // other waiting effects over. Seeds that are already planted stay, because each one
  // blooms only once.
  const stacks = Math.min(MAX_STACKS, stacksOf(fight, skill) + 1);
  const waiting = [
    ...paid.waiting.filter(
      (other) => other.skill !== skill || other.when === "bloom",
    ),
    ...inOrder(effects).flatMap((effect) =>
      effect.when === undefined
        ? []
        : [
            {
              skill,
              effect: stacked(effect, stacks),
              when: effect.when,
              turns: waitingTurns(effect),
              stacks: canStack(effect) ? stacks : 1,
            },
          ],
    ),
  ];
  const now = effects.filter((effect) => effect.when === undefined);
  // An echo must not find its own skill, so the skill is recorded in between.
  const [echoes, others] = [
    now.filter((effect) => effect.type === "echo"),
    now.filter((effect) => effect.type !== "echo"),
  ];
  const echoed = applyAll({ ...paid, waiting }, echoes, skill.name);
  const once = applyAll(recordUse(echoed, skill), others, skill.name);
  const isFirst = usedThisTurn(fight).length === 0;
  const used =
    isFirst && hasLaw(fight.gear, "encore")
      ? happensAgain(once, others, skill)
      : once;
  const followed = trigger(
    addMixBonus(used, skill, mixBonus(fight, skill)),
    "skill",
    (other) =>
      other.skill !== skill &&
      other.skill.types.some((type) => skill.types.includes(type)),
  );
  const repeated = echoes.length > 0 ? skillToRepeat(fight) : undefined;
  // Once for each use, however often it hits.
  const done = castBy(paid, followed, skill);
  return isAttack(skill) || (repeated && isAttack(repeated))
    ? trigger(done, "attack", (other) => other.skill !== skill)
    : done;
}

/** Like an echo, it never makes skills ready, or there could be no end. */
function happensAgain(
  fight: Fight,
  effects: readonly Effect[],
  { name }: Skill,
): Fight {
  const again = effects.filter(({ type }) => type !== "refresh");
  return applyAll(fight, again, `${name} again`, name);
}

/** How many uses of the skill already add up. */
function stacksOf({ waiting }: Fight, skill: Skill): number {
  const stacking = waiting.find(
    (other) => other.skill === skill && canStack(other.effect),
  );
  return stacking?.stacks ?? 0;
}

function waitingTurns({ when, lasts }: Effect): number {
  if (lasts) return Number.POSITIVE_INFINITY;
  return when === "bloom" ? BLOOM_TURNS : TRIGGER_TURNS;
}

function recordUse(fight: Fight, skill: Skill): Fight {
  return {
    ...fight,
    turns: fight.turns.map((record, turn) =>
      turn === fight.turns.length - 1
        ? { ...record, used: [...record.used, skill] }
        : record,
    ),
  };
}

function cooldownAfterUse(
  { cooldown, drawback }: Skill,
  gear: readonly Gear[],
): number {
  if (drawback === "once") return Number.POSITIVE_INFINITY;
  if (cooldown === 0) return 0;
  // This turn's end takes one off. Even with haste it is at least one, so no skill
  // with a cooldown works twice in a turn.
  return Math.max(1, cooldown - (hasLaw(gear, "haste") ? 1 : 0));
}

function alliesAttack(fight: Fight): Fight {
  const attacked = fight.allies.reduce(
    (state, ally) =>
      state.outcome === "fighting"
        ? trigger(hitEnemy(state, ally.amount, ALLY, ALLY), "ally")
        : state,
    fight,
  );
  // An attack can call new allies, and they stay for their full time.
  const called = attacked.allies.slice(fight.allies.length);
  return { ...attacked, allies: [...passTurn(fight.allies), ...called] };
}

/** Burning and curses ignore shields. */
function hurtPastShield(
  fight: Fight,
  damage: number,
  source: string,
  cause = source,
): Fight {
  const { shield } = fight.enemy;
  const burned = hitEnemy(
    { ...fight, enemy: { ...fight.enemy, shield: 0 } },
    damage,
    source,
    cause,
  );
  // An enemy that fell and stood up again lost its shield on the way.
  return burned.enemy.risen === fight.enemy.risen
    ? { ...burned, enemy: { ...burned.enemy, shield } }
    : burned;
}

function enemyBurns(fight: Fight): Fight {
  const { burns } = fight.enemy;
  if (burns.length === 0 || fight.outcome !== "fighting") return fight;
  // The turn passes first, because an enemy that stands up again loses its burns.
  const enemy = { ...fight.enemy, burns: passTurn(burns) };
  const burned = hurtPastShield({ ...fight, enemy }, total(burns), BURNING);
  return trigger(burned, "burn");
}

/** Poison and fire hurt the hero, whatever its shield. */
function heroSuffers(fight: Fight): Fight {
  const { ailments } = fight;
  if (ailments.length === 0 || fight.outcome !== "fighting") return fight;
  const names = [...new Set(ailments.map(({ name }) => name))];
  const cause = capitalise(names.join(" and "));
  const damage = total(ailments);
  const health = Math.max(0, fight.health - damage);
  return fallOrStand(
    happen(
      say(
        { ...fight, health, ailments: passTurn(ailments) },
        `${cause}: you lose ${fight.health - health} health.`,
      ),
      {
        kind: "hit",
        who: "hero",
        from: fight.health,
        to: health,
        blocked: 0,
        cause,
      },
    ),
  );
}

/** A hero without health falls, unless its gear knows a way out. */
function fallOrStand(fight: Fight): Fight {
  if (fight.health > 0) return fight;
  return fight.revived || !hasLaw(fight.gear, "undying")
    ? say({ ...fight, outcome: "lost" }, "You fall.")
    : revive(fight);
}

/** What a move does besides its damage, in plain words. */
function describeGains(fight: Fight, move: EnemyMove): string {
  const { enemy } = fight;
  const restored = Math.min(move.heals ?? 0, enemy.kind.health - enemy.health);
  return [
    ...(move.shield > 0 ? [`${move.shield} shield`] : []),
    ...(restored > 0 ? [`${restored} health restored`] : []),
    ...(move.grows ? [`${move.grows} more damage from now on`] : []),
    ...(move.saps ? ["your hits are weaker"] : []),
  ].join(", ");
}

function enemyActs(fight: Fight): Fight {
  if (fight.outcome !== "fighting") return fight;
  const { enemy } = fight;
  const weakens = passTurn(enemy.weakens);
  const { name } = enemy.kind;
  if (enemy.frozen) {
    return trigger(
      say(
        {
          ...fight,
          // The planned move is lost, so a freeze can cancel a big hit.
          movesMade: fight.movesMade + 1,
          enemy: { ...enemy, weakens, frozen: false, resistsFreeze: true },
        },
        `${name} is frozen and skips ${plannedMove(fight).name}.`,
      ),
      "thaw",
    );
  }
  const move = nextMove(fight);
  const rested = healed(enemy, move.heals ?? 0);
  const acted: Fight = {
    ...enemyGains(fight, rested.health, move.shield),
    movesMade: fight.movesMade + 1,
    // One more, because the end of this turn takes one off.
    sappedTurns: move.saps ? SAP_TURNS + 1 : fight.sappedTurns,
    enemy: {
      ...rested,
      weakens,
      shield: (enemy.kind.hardShell ? enemy.shield : 0) + move.shield,
      resistsFreeze: false,
      fury: enemy.fury + (move.grows ?? 0),
    },
  };
  const gained = describeGains(fight, move);
  // An attack that was weakened to nothing is still an attack.
  if (plannedMove(fight).damage === 0) {
    return say(acted, `${name} uses ${move.name}: ${gained || "no effect"}.`);
  }
  let state = acted;
  let dealt = 0;
  let lost = 0;
  for (let hits = 0; hits < (move.hits ?? 1); hits++) {
    // A counterattack can weaken the enemy, which counts from the next hit on.
    const weaker = total(state.enemy.weakens) - total(weakens);
    const damage = Math.max(0, move.damage - weaker);
    lost += state.health - struckBy(state, { ...move, damage }).health;
    state = enemyHits(state, { ...move, damage }, hits === 0 ? gained : "");
    if (state.outcome !== "fighting") return state;
    dealt += damage;
  }
  return suffersCurse(lost > 0 ? wounded(state, move, lost) : state, dealt);
}

/** Shows what the enemy gets, without giving it. */
function enemyGains(fight: Fight, to: number, shield: number): Fight {
  const from = fight.enemy.health;
  if (to === from && shield === 0) return fight;
  return happen(fight, { kind: "gain", who: "enemy", from, to, shield });
}

function healed(enemy: Enemy, amount: number): Enemy {
  const health = Math.min(enemy.kind.health, enemy.health + amount);
  return { ...enemy, health };
}

/** The last skill used this turn can't be used in the next one. Guard always works. */
function sealLast(fight: Fight): Fight {
  const last = usedThisTurn(fight)
    .filter(
      (skill) =>
        skill !== GUARD &&
        // One that is used up for the whole fight has nothing left to seal.
        fight.cooldowns[fight.skills.indexOf(skill)] !==
          Number.POSITIVE_INFINITY,
    )
    .at(-1);
  if (!last) return fight;
  const cooldowns = fight.cooldowns.map((turns, index) =>
    // The end of this turn takes one off.
    fight.skills[index] === last ? Math.max(2, turns + 1) : turns,
  );
  return say({ ...fight, cooldowns }, `${last.name} is sealed for a turn.`);
}

/** What an attack does once it gets through the hero's shield. */
function wounded(
  fight: Fight,
  { ailment, drains, tires = 0, seals }: EnemyMove,
  lost: number,
): Fight {
  const { enemy } = fight;
  const fed = drains ? healed(enemy, lost) : enemy;
  const drained =
    fed.health > enemy.health
      ? say(
          { ...enemyGains(fight, fed.health, 0), enemy: fed },
          `${enemy.kind.name} drinks ${fed.health - enemy.health} health.`,
        )
      : fight;
  const slowed =
    tires > 0
      ? say(
          { ...drained, tired: drained.tired + tires },
          `You will have ${tires} less energy next turn.`,
        )
      : drained;
  const sealed = seals ? sealLast(slowed) : slowed;
  if (!ailment) return sealed;
  const ailments = [...sealed.ailments, { ...ailment, turns: AILMENT_TURNS }];
  return say(
    { ...sealed, ailments },
    `${capitalise(ailment.name)} takes ${ailment.amount} health a turn, for ${AILMENT_TURNS} turns.`,
  );
}

/** The hero's health and shield after one hit. */
function struckBy(
  { health, shield }: Fight,
  { damage, pierces }: EnemyMove,
): Pick<Fight, "health" | "shield"> {
  return pierces
    ? { health: Math.max(0, health - damage), shield }
    : hit({ health, shield }, damage);
}

/** One hit of an attack, and everything the hero has waiting for it. */
function enemyHits(fight: Fight, move: EnemyMove, gained: string): Fight {
  const { name } = fight.enemy.kind;
  const { health, shield } = struckBy(fight, move);
  const blocked = fight.shield - shield;
  const parts = [
    ...(move.damage > 0
      ? [
          `${move.damage} damage, ${blocked} blocked, ${fight.health - health} health lost`,
        ]
      : []),
    ...(gained ? [gained] : []),
  ];
  const struck = happen(
    say(
      { ...fight, health, shield },
      `${name} uses ${move.name}: ${parts.join(", ") || "no effect"}.`,
    ),
    { kind: "hit", who: "hero", from: fight.health, to: health, blocked },
  );
  const alive = fallOrStand(struck);
  if (alive.outcome !== "fighting") return alive;
  const answered = trigger(alive, "hit");
  return blocked > 0 ? trigger(answered, "block") : answered;
}

function revive(fight: Fight): Fight {
  const health = Math.round(maxHealth(fight) * UNDYING_HEALTH);
  return happen(
    say(
      { ...fight, health, revived: true },
      `You refuse to fall, and stand up with ${health} health.`,
    ),
    { kind: "gain", who: "hero", from: fight.health, to: health, shield: 0 },
  );
}

/** A cursed attack also hits the enemy itself, and its shield doesn't help. */
function suffersCurse(fight: Fight, damage: number): Fight {
  const { enemy } = fight;
  if (enemy.curses === 0 || damage === 0) return fight;
  return hurtPastShield(
    { ...fight, enemy: { ...enemy, curses: enemy.curses - 1 } },
    damage,
    "The curse",
  );
}

/**
 * Seeds bloom, allies attack, burning and poison hurt, the enemy acts, and a new turn
 * begins.
 */
export function endTurn(fight: Fight): Fight {
  if (fight.outcome !== "fighting") {
    throw new RangeError("The fight is over");
  }
  // Unspent energy is lost, but energy gained from here on counts for the next turn.
  const ended: Fight = { ...fight, log: [], happenings: [], energy: 0 };
  const passed = trigger(ended, "turn");
  const bloomed = trigger(passed, "bloom", ({ turns }) => turns === 1);
  const ready = heroSuffers(enemyBurns(alliesAttack(bloomed)));
  const after = enemyActs(keepPlan(fight, ready));
  if (after.outcome !== "fighting") return after;
  const cooldowns = after.cooldowns.map((turns) => Math.max(0, turns - 1));
  return {
    ...after,
    shield:
      after.keepsShield || hasLaw(after.gear, "bulwark") ? after.shield : 0,
    keepsShield: false,
    attacked: false,
    sappedTurns: Math.max(0, after.sappedTurns - 1),
    // Seeds and counterattacks count too, so this looks at the whole turn.
    momentum: after.attacked ? after.momentum : 0,
    energy: Math.max(1, energyPerTurn(after) + after.energy - after.tired),
    tired: 0,
    waiting: after.waiting
      .map((waiting) =>
        waiting.when === "thaw"
          ? waiting
          : { ...waiting, turns: waiting.turns - 1 },
      )
      .filter((waiting) => waiting.turns > 0),
    cooldowns,
    turn: after.turn + 1,
    turns: [
      ...after.turns,
      { ready: readySkills(after.skills, cooldowns), used: [] },
    ],
  };
}

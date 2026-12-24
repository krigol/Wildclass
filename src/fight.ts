import {
  BURN_TURNS,
  BURNING_BONUS,
  DETONATE_BONUS,
  drawbackHealth,
  effectsAt,
  FROZEN_BONUS,
  scaled,
  TRIGGER_TURNS,
  WEAKEN_TURNS,
} from "./balance";
import { GUARD } from "./baseSkills";
import type { EnemyKind, EnemyMove } from "./enemies";
import type { Effect, Skill, Trigger } from "./skill";

export const ENERGY_PER_TURN = 3;
const ALLY_DAMAGE = 6;
/** From this turn on, the enemy hits harder every turn, so no fight lasts forever. */
export const RAGE_TURN = 10;
const RAGE_DAMAGE = 3;

export interface Hero {
  readonly level: number;
  readonly health: number;
  readonly skills: readonly Skill[];
}

/** An effect that repeats for a number of turns. */
interface Lasting {
  readonly amount: number;
  readonly turns: number;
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
}

/** An effect that waits for something to happen. */
export interface Waiting {
  readonly skill: Skill;
  readonly effect: Effect;
  readonly when: Trigger;
  /** Turns left, counting this one. One that waits for a thaw stays until then. */
  readonly turns: number;
}

/** Which skills were ready in a turn, and which were used. */
export interface TurnRecord {
  readonly ready: readonly Skill[];
  readonly used: readonly Skill[];
}

export interface Fight {
  readonly level: number;
  readonly health: number;
  readonly shield: number;
  /** Extra damage for the next attack. */
  readonly empower: number;
  readonly allies: readonly Lasting[];
  readonly waiting: readonly Waiting[];
  readonly energy: number;
  /** The hero's skills, then Guard. */
  readonly skills: readonly Skill[];
  /** Turns until each skill is ready again, in the same order as skills. */
  readonly cooldowns: readonly number[];
  readonly enemy: Enemy;
  readonly movesMade: number;
  readonly turn: number;
  /** Every turn so far. The last one is still being played. */
  readonly turns: readonly TurnRecord[];
  readonly outcome: "fighting" | "won" | "lost";
  /** What happened since the last turn ended, in plain words. */
  readonly log: readonly string[];
}

export function maxHealth(level: number): number {
  return 60 + 10 * (level - 1);
}

function readySkills(
  skills: readonly Skill[],
  cooldowns: readonly number[],
): Skill[] {
  return skills.filter((_, index) => cooldowns[index] === 0);
}

export function startFight(hero: Hero, kind: EnemyKind): Fight {
  const skills = [...hero.skills, GUARD];
  return {
    level: hero.level,
    health: hero.health,
    shield: 0,
    empower: 0,
    allies: [],
    waiting: [],
    energy: ENERGY_PER_TURN,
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
    },
    movesMade: 0,
    turn: 1,
    turns: [{ ready: skills, used: [] }],
    outcome: "fighting",
    log: [],
  };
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

/** What the enemy will do next, with rage and weaken already counted. */
export function nextMove({ enemy, movesMade, turn }: Fight): EnemyMove {
  const { moves } = enemy.kind;
  const move = moves[movesMade % moves.length] ?? moves[0];
  if (move.damage === 0) return move;
  const rage = Math.max(0, turn - RAGE_TURN + 1) * RAGE_DAMAGE;
  return {
    ...move,
    damage: Math.max(0, move.damage + rage - total(enemy.weakens)),
  };
}

function total(effects: readonly Lasting[]): number {
  return effects.reduce((sum, effect) => sum + effect.amount, 0);
}

function passTurn(effects: readonly Lasting[]): Lasting[] {
  return effects
    .map((effect) => ({ ...effect, turns: effect.turns - 1 }))
    .filter((effect) => effect.turns > 0);
}

function say(fight: Fight, line: string): Fight {
  return { ...fight, log: [...fight.log, line] };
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

function hitEnemy(fight: Fight, damage: number, source: string): Fight {
  const enemy = hit(fight.enemy, damage);
  const blocked = fight.enemy.shield - enemy.shield;
  const note = blocked > 0 ? ` (${blocked} blocked)` : "";
  const next = say({ ...fight, enemy }, `${source}: ${damage} damage${note}.`);
  return enemy.health === 0
    ? say({ ...next, outcome: "won" }, `${enemy.kind.name} falls.`)
    : next;
}

/** The skills used this turn, in order. */
function usedThisTurn(fight: Fight): readonly Skill[] {
  return fight.turns.at(-1)?.used ?? [];
}

/** How often, and how hard, boosted damage hits. It looks at `before`. */
function boosted({ amount, boost }: Effect, before: Fight): number[] {
  switch (boost) {
    case "burning":
      return [before.enemy.burns.length > 0 ? amount * BURNING_BONUS : amount];
    case "frozen":
      return [before.enemy.frozen ? amount * FROZEN_BONUS : amount];
    case "chain":
      return usedThisTurn(before).map(() => amount);
    case undefined:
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
  return burnEnemy(
    { ...fight, enemy: { ...enemy, burns: [] } },
    Math.round(left * DETONATE_BONUS),
    `${source} sets off the burn`,
  );
}

/** Repeats what the skill before this one did at once, for free. */
function echo(fight: Fight, source: string): Fight {
  const skill = usedThisTurn(fight)
    .filter(({ effects }) => !effects.some((effect) => effect.type === "echo"))
    .at(-1);
  if (!skill) return say(fight, `${source}: there is no skill to repeat.`);
  const repeated = effectsAt(skill, fight.level).filter(
    (effect) => effect.when === undefined,
  );
  return applyAll(fight, repeated, `${source} repeats ${skill.name}`);
}

/** Boosts look at the fight as it was before the first of these effects. */
function applyAll(
  fight: Fight,
  effects: readonly Effect[],
  source: string,
): Fight {
  return inOrder(effects).reduce(
    (state, effect) => applyEffect(state, effect, source, fight),
    fight,
  );
}

/** Runs the effects that waited for this. Those waiting for a thaw are used up. */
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
      ? fight.waiting.filter((waiting) => !due.includes(waiting))
      : fight.waiting;
  return due.reduce(
    (state, { skill, effect }) => applyEffect(state, effect, skill.name, state),
    { ...fight, waiting: rest },
  );
}

/** One hit by the hero. The first one uses up empower. */
function attack(fight: Fight, damage: number, source: string): Fight {
  if (fight.outcome !== "fighting") return fight;
  return hitEnemy({ ...fight, empower: 0 }, damage + fight.empower, source);
}

function applyEffect(
  fight: Fight,
  effect: Effect,
  source: string,
  before: Fight,
): Fight {
  const { type, amount } = effect;
  if (fight.outcome !== "fighting") return fight;
  const { enemy } = fight;
  switch (type) {
    case "damage":
      return boosted(effect, before).reduce(
        (state, damage) => attack(state, damage, source),
        fight,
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
      const burns = [...enemy.burns, { amount, turns: BURN_TURNS }];
      return say(
        { ...fight, enemy: { ...enemy, burns } },
        `${source}: the enemy burns.`,
      );
    }
    case "freeze":
      if (enemy.frozen || enemy.resistsFreeze) {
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
      return say(
        { ...fight, shield: fight.shield + amount },
        `${source}: ${amount} shield.`,
      );
    case "heal": {
      const health = Math.min(maxHealth(fight.level), fight.health + amount);
      return say(
        { ...fight, health },
        `${source}: ${health - fight.health} health restored.`,
      );
    }
    case "empower":
      return say(
        { ...fight, empower: fight.empower + amount },
        `${source}: your next attack gets ${amount} more damage.`,
      );
    case "summon": {
      const ally = { amount: scaled(ALLY_DAMAGE, fight.level), turns: amount };
      return say(
        { ...fight, allies: [...fight.allies, ally] },
        `${source}: an ally joins you.`,
      );
    }
  }
}

/** Empower comes last, so a skill never boosts its own damage. */
function inOrder(effects: readonly Effect[]): Effect[] {
  return [
    ...effects.filter((effect) => effect.type !== "empower"),
    ...effects.filter((effect) => effect.type === "empower"),
  ];
}

export function useSkill(fight: Fight, index: number): Fight {
  const skill = fight.skills[index];
  if (!skill || !canUse(fight, index)) {
    throw new RangeError(`Skill ${index} can't be used now`);
  }
  const { drawback } = skill;
  const price =
    drawback === "health"
      ? Math.min(fight.health - 1, drawbackHealth(skill.cost, fight.level))
      : 0;
  const paid: Fight = {
    ...fight,
    health: fight.health - price,
    energy: fight.energy - skill.cost,
    cooldowns: fight.cooldowns.map((turns, other) =>
      other === index ? cooldownAfterUse(skill) : turns,
    ),
    log:
      price > 0
        ? [...fight.log, `${skill.name} costs you ${price} health.`]
        : fight.log,
  };
  const effects = effectsAt(skill, fight.level);
  // Using a skill again starts its waiting effects over instead of adding more.
  const waiting = [
    ...paid.waiting.filter((other) => other.skill !== skill),
    ...effects.flatMap((effect) =>
      effect.when === undefined
        ? []
        : [{ skill, effect, when: effect.when, turns: TRIGGER_TURNS }],
    ),
  ];
  const now = effects.filter((effect) => effect.when === undefined);
  // An echo must not find its own skill, so the skill is recorded in between.
  const [echoes, others] = [
    now.filter((effect) => effect.type === "echo"),
    now.filter((effect) => effect.type !== "echo"),
  ];
  const echoed = applyAll({ ...paid, waiting }, echoes, skill.name);
  const used = applyAll(recordUse(echoed, skill), others, skill.name);
  return trigger(
    used,
    "skill",
    (other) =>
      other.skill !== skill &&
      other.skill.types.some((type) => skill.types.includes(type)),
  );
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

function cooldownAfterUse({ cooldown, drawback }: Skill): number {
  if (drawback === "once") return Number.POSITIVE_INFINITY;
  // One more than the cooldown, because this turn's end takes one off.
  return cooldown > 0 ? cooldown + 1 : 0;
}

function alliesAttack(fight: Fight): Fight {
  const attacked = fight.allies.reduce(
    (state, ally) =>
      state.outcome === "fighting"
        ? hitEnemy(state, ally.amount, "Your ally")
        : state,
    fight,
  );
  return { ...attacked, allies: passTurn(fight.allies) };
}

/** Burning ignores shields. */
function burnEnemy(fight: Fight, damage: number, source: string): Fight {
  const { shield } = fight.enemy;
  const burned = hitEnemy(
    { ...fight, enemy: { ...fight.enemy, shield: 0 } },
    damage,
    source,
  );
  return { ...burned, enemy: { ...burned.enemy, shield } };
}

function enemyBurns(fight: Fight): Fight {
  const { burns } = fight.enemy;
  if (burns.length === 0 || fight.outcome !== "fighting") return fight;
  const burned = burnEnemy(fight, total(burns), "Burning");
  return { ...burned, enemy: { ...burned.enemy, burns: passTurn(burns) } };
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
          enemy: { ...enemy, weakens, frozen: false, resistsFreeze: true },
        },
        `${name} is frozen and misses its turn.`,
      ),
      "thaw",
    );
  }
  const move = nextMove(fight);
  const { health, shield } = hit(fight, move.damage);
  const parts = [
    ...(move.damage > 0
      ? [
          `${move.damage} damage, ${fight.shield - shield} blocked, ${fight.health - health} health lost`,
        ]
      : []),
    ...(move.shield > 0 ? [`${move.shield} shield`] : []),
  ];
  const acted = say(
    {
      ...fight,
      health,
      shield,
      movesMade: fight.movesMade + 1,
      enemy: { ...enemy, weakens, shield: move.shield, resistsFreeze: false },
    },
    `${name} uses ${move.name}: ${parts.join(", ") || "no effect"}.`,
  );
  if (health === 0) return say({ ...acted, outcome: "lost" }, "You fall.");
  return move.damage > 0 ? trigger(acted, "hit") : acted;
}

/** Allies attack, burning hurts, the enemy acts, and a new turn begins. */
export function endTurn(fight: Fight): Fight {
  if (fight.outcome !== "fighting") {
    throw new RangeError("The fight is over");
  }
  const after = enemyActs(enemyBurns(alliesAttack({ ...fight, log: [] })));
  if (after.outcome !== "fighting") return after;
  const cooldowns = after.cooldowns.map((turns) => Math.max(0, turns - 1));
  return {
    ...after,
    shield: 0,
    energy: ENERGY_PER_TURN,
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

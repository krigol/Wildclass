import { GUARD } from "./baseSkills";
import type { EnemyKind, EnemyMove } from "./enemies";
import {
  BURN_TURNS,
  type Effect,
  effectsAt,
  type Skill,
  scaled,
  WEAKEN_TURNS,
} from "./skill";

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

function applyEffect(
  fight: Fight,
  { type, amount }: Effect,
  source: string,
): Fight {
  if (fight.outcome !== "fighting") return fight;
  const { enemy } = fight;
  switch (type) {
    case "damage":
      return hitEnemy({ ...fight, empower: 0 }, amount + fight.empower, source);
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
  const paid: Fight = {
    ...fight,
    energy: fight.energy - skill.cost,
    // One more than the cooldown, because this turn's end takes one off.
    cooldowns: fight.cooldowns.map((turns, other) =>
      other === index && skill.cooldown > 0 ? skill.cooldown + 1 : turns,
    ),
    turns: fight.turns.map((record, turn) =>
      turn === fight.turns.length - 1
        ? { ...record, used: [...record.used, skill] }
        : record,
    ),
  };
  return inOrder(effectsAt(skill, fight.level)).reduce(
    (state, effect) => applyEffect(state, effect, skill.name),
    paid,
  );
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
function enemyBurns(fight: Fight): Fight {
  const damage = total(fight.enemy.burns);
  if (damage === 0 || fight.outcome !== "fighting") return fight;
  const { shield } = fight.enemy;
  const burned = hitEnemy(
    { ...fight, enemy: { ...fight.enemy, shield: 0 } },
    damage,
    "Burning",
  );
  return {
    ...burned,
    enemy: { ...burned.enemy, shield, burns: passTurn(fight.enemy.burns) },
  };
}

function enemyActs(fight: Fight): Fight {
  if (fight.outcome !== "fighting") return fight;
  const { enemy } = fight;
  const weakens = passTurn(enemy.weakens);
  const { name } = enemy.kind;
  if (enemy.frozen) {
    return say(
      {
        ...fight,
        enemy: { ...enemy, weakens, frozen: false, resistsFreeze: true },
      },
      `${name} is frozen and misses its turn.`,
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
  return health === 0 ? say({ ...acted, outcome: "lost" }, "You fall.") : acted;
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
    cooldowns,
    turn: after.turn + 1,
    turns: [
      ...after.turns,
      { ready: readySkills(after.skills, cooldowns), used: [] },
    ],
  };
}

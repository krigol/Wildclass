import { button, create } from "./dom";
import {
  canUse,
  ENERGY_PER_TURN,
  type Enemy,
  type Fight,
  maxHealth,
  mixBonus,
  mixBonusType,
  nextMove,
} from "./fight";
import { skillCard } from "./skillCard";

interface FightActions {
  readonly onUse: (index: number) => void;
  readonly onEndTurn: () => void;
}

function healthBar(name: string, health: number, max: number): HTMLElement {
  const bar = create("progress", "");
  bar.max = max;
  bar.value = health;
  bar.ariaLabel = `${name}'s health`;
  return create("div", "health", bar, `${health} / ${max} health`);
}

function total(effects: readonly { readonly amount: number }[]): number {
  return effects.reduce((sum, effect) => sum + effect.amount, 0);
}

function statusLine(statuses: readonly (string | false)[]): HTMLElement {
  const active = statuses.filter((status) => status !== false);
  return create("p", "statuses", active.join(" · ") || "No effects");
}

function describePlan(fight: Fight): string {
  const { name, damage, hits = 1, shield } = nextMove(fight);
  if (fight.enemy.frozen) return `Frozen: it will skip ${name}.`;
  const times = hits > 1 ? `, ${hits} times` : "";
  const parts = [
    ...(damage > 0 ? [`${damage} damage${times}`] : []),
    ...(shield > 0 ? [`gains ${shield} shield`] : []),
  ];
  return `Next move: ${name} (${parts.join(", ") || "no damage"})`;
}

function enemyPanel(fight: Fight): HTMLElement {
  const enemy: Enemy = fight.enemy;
  return create(
    "section",
    "panel enemy",
    create("h2", "", enemy.kind.name),
    healthBar(enemy.kind.name, enemy.health, enemy.kind.health),
    create("p", "plan", describePlan(fight)),
    statusLine([
      enemy.shield > 0 && `${enemy.shield} shield`,
      enemy.burns.length > 0 && `Burning for ${total(enemy.burns)} a turn`,
      enemy.weakens.length > 0 && `Weakened by ${total(enemy.weakens)}`,
      enemy.curses > 0 &&
        `Cursed for ${enemy.curses} ${enemy.curses === 1 ? "attack" : "attacks"}`,
      enemy.resistsFreeze && "Resists freeze until it acts",
    ]),
  );
}

function heroPanel(fight: Fight): HTMLElement {
  return create(
    "section",
    "panel hero",
    create("h2", "", `You, level ${fight.level}`),
    healthBar("Your hero", fight.health, maxHealth(fight.level)),
    create("p", "energy", `${fight.energy} of ${ENERGY_PER_TURN} energy left`),
    statusLine([
      fight.shield > 0 &&
        `${fight.shield} shield${fight.keepsShield ? " that holds" : ""}`,
      fight.momentum > 0 && `Momentum +${fight.momentum}`,
      fight.empower > 0 && `Next attack +${fight.empower}`,
      fight.allies.length > 0 && `Allies attack for ${total(fight.allies)}`,
      ...new Set(fight.waiting.map(({ skill }) => `${skill.name} is active`)),
    ]),
  );
}

const BONUS_NAMES = { damage: "damage", heal: "healing", shield: "shield" };

function useLabel(fight: Fight, index: number): string {
  const wait = fight.cooldowns[index] ?? 0;
  if (wait === Number.POSITIVE_INFINITY) return "Used up for this fight";
  if (wait > 0) return `Ready in ${wait} ${wait === 1 ? "turn" : "turns"}`;
  if (!canUse(fight, index)) return "Not enough energy";
  const skill = fight.skills[index];
  const bonus = skill ? mixBonus(fight, skill) : 0;
  return skill && bonus > 0
    ? `Use, +${bonus} ${BONUS_NAMES[mixBonusType(skill)]} for mixing types`
    : "Use";
}

export function fightView(
  fight: Fight,
  { onUse, onEndTurn }: FightActions,
): HTMLElement[] {
  const cards = fight.skills.map((skill, index) => {
    const use = button(
      useLabel(fight, index),
      () => onUse(index),
      canUse(fight, index),
    );
    use.dataset.key = `use-${index}`;
    use.ariaLabel = `${use.textContent}: ${skill.name}`;
    return skillCard(skill, fight.level, use);
  });
  const end = button("End turn", onEndTurn);
  end.dataset.key = "end-turn";
  return [
    create("div", "sides", heroPanel(fight), enemyPanel(fight)),
    create("div", "actions", end, create("span", "", `Turn ${fight.turn}`)),
    create("div", "cards", ...cards),
  ];
}

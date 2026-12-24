import {
  BURN_TURNS,
  drawbackHealth,
  effectsAt,
  TRIGGER_TURNS,
  WEAKEN_TURNS,
} from "./balance";
import type { Boost, Effect, Skill, SpellClass, Trigger } from "./skill";

export function capitalise(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

const BOOST_TEXT: Readonly<Record<Boost, string>> = {
  burning: ", doubled if the enemy is already burning",
  frozen: ", tripled if the enemy is already frozen",
  chain: " for each skill you used this turn, counting this one",
};

function describeTrigger(when: Trigger, types: readonly SpellClass[]): string {
  switch (when) {
    case "thaw":
      return "When the enemy next thaws: ";
    case "hit":
      return `For ${TRIGGER_TURNS} turns, each time the enemy attacks: `;
    case "skill":
      return `For ${TRIGGER_TURNS} turns, each time you use another ${types.map(capitalise).join(" or ")} skill: `;
  }
}

function describeResult({ type, amount, boost }: Effect): string {
  const turns = amount === 1 ? "turn" : "turns";
  switch (type) {
    case "damage":
      return `deal ${amount} damage${boost ? BOOST_TEXT[boost] : ""}`;
    case "burn":
      return `burn for ${amount} damage a turn, for ${BURN_TURNS} turns`;
    case "freeze":
      return `freeze the enemy, so it misses ${amount} ${turns}`;
    case "shield":
      return `gain ${amount} shield until your next turn`;
    case "heal":
      return `heal ${amount} health`;
    case "weaken":
      return `reduce enemy damage by ${amount} for ${WEAKEN_TURNS} turns`;
    case "empower":
      return `add ${amount} damage to your next attack`;
    case "summon":
      return `summon an ally that attacks for ${amount} ${turns}`;
    case "detonate":
      return "set off all burn on the enemy at once, with half as much again";
    case "echo":
      return "repeat the last skill you used this turn, for free";
    case "energy":
      return `gain ${amount} energy`;
  }
}

export function describeEffect(
  effect: Effect,
  types: readonly SpellClass[],
): string {
  const trigger = effect.when ? describeTrigger(effect.when, types) : "";
  return capitalise(trigger + describeResult(effect));
}

/** Everything the skill does at this level, one line each. */
export function describeSkill(skill: Skill, level: number): string[] {
  const { cost, drawback, types } = skill;
  const lines = effectsAt(skill, level).map((effect) =>
    describeEffect(effect, types),
  );
  if (drawback === "health") {
    lines.unshift(`Lose ${drawbackHealth(cost, level)} health`);
  }
  return lines;
}

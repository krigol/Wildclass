import {
  allyDamage,
  BLOOM_TURNS,
  BURN_TURNS,
  COMBO_DAMAGE,
  drawbackHealth,
  effectsAt,
  HORDE_TURNS,
  SPEND_BONUS,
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
  combo: `, plus ${COMBO_DAMAGE} for each skill you already used this turn`,
  finish: ", doubled if the enemy is below half health",
  wounded: ", doubled if you are below half health",
  pack: ", and again for each ally you have",
  spend: ` plus ${SPEND_BONUS * 100}% of your shield, which is used up`,
  ramp: ", growing by half each time you use it in this fight",
  missing: ", and up to twice as much the less health you have",
  grow: ", growing stronger each turn",
  overflow: ", and healing above full health becomes shield",
};

function describeTrigger(
  when: Trigger,
  types: readonly SpellClass[],
  lasts?: "fight",
): string {
  const time = lasts
    ? "For the rest of the fight"
    : `For ${TRIGGER_TURNS} turns`;
  switch (when) {
    case "thaw":
      return "When the enemy next thaws: ";
    case "hit":
      return `${time}, each time the enemy hits: `;
    case "skill":
      return `${time}, each time you use another ${types.map(capitalise).join(" or ")} skill: `;
    case "block":
      return `${time}, each time your shield blocks a hit: `;
    case "attack":
      return `${time}, each time another skill attacks: `;
    case "ally":
      return `${time}, each time an ally attacks: `;
    case "burn":
      return `${time}, each time the enemy burns: `;
    case "heal":
      return `${time}, each time you heal: `;
    case "other-turn":
      return `${time}, at the end of every second turn: `;
    case "turn":
      return `${time}, when your turn ends: `;
    case "bloom":
      return `In ${BLOOM_TURNS - 1} turns, when your turn ends: `;
  }
}

function period(lasts?: "fight", when?: Trigger): string {
  if (lasts && !when) return "for the rest of the fight";
  return `for ${TRIGGER_TURNS} turns`;
}

/** `shown` is the amount as the player reads it. */
function describeResult(
  { type, amount, boost, count = 1, stays, lasts, when }: Effect,
  level: number,
  shown: string,
): string {
  const turns = amount === 1 ? "turn" : "turns";
  const extra = boost ? BOOST_TEXT[boost] : "";
  switch (type) {
    case "damage":
      return `deal ${shown} damage${extra}`;
    case "burn":
      return `burn for ${shown} damage a turn, for ${BURN_TURNS} turns${extra}`;
    case "freeze":
      return "freeze the enemy, so it skips its next move";
    case "shield":
      return `gain ${shown} shield until your next turn${extra}`;
    case "heal":
      return `heal ${shown} health${extra}`;
    case "weaken":
      return `each enemy hit deals ${shown} less damage for ${WEAKEN_TURNS} turns${extra}`;
    case "empower":
      return `add ${shown} damage to your next attack${extra}`;
    case "summon":
      return `summon an ally that deals ${allyDamage(level)} damage a turn, for ${amount} ${turns}${extra}`;
    case "detonate":
      return "set off all burn on the enemy at once, for 50% more damage";
    case "echo":
      return "repeat the last skill you used this turn, for free, except effects that wait";
    case "energy":
      return `gain ${shown} energy`;
    case "drain":
      return `deal ${shown} damage and heal by the health the enemy loses${extra}`;
    case "momentum":
      return `your attacks deal ${shown} more damage until you go a turn without attacking${extra}`;
    case "curse":
      return amount === 1
        ? "the enemy's next attack hurts the enemy just as much"
        : `the enemy's next ${amount} attacks hurt the enemy just as much`;
    case "horde": {
      const time = stays ? "until the fight ends" : `for ${HORDE_TURNS} turns`;
      return count === 1
        ? `summon an ally that deals ${shown} damage a turn, ${time}${extra}`
        : `summon ${count} allies that each deal ${shown} damage a turn, ${time}${extra}`;
    }
    case "rally":
      return `all your allies deal ${shown} more damage until the fight ends${extra}`;
    case "prolong":
      return `your allies stay ${shown} more ${turns}`;
    case "mirror":
      return `${period(lasts, when)}, the enemy loses all the health that it takes from you`;
    case "leech":
      return `${period(lasts, when)}, your attacks heal you for all the health the enemy loses`;
    case "strip":
      return "destroy the enemy's shield";
    case "stoke":
      return "double the burn on the enemy";
    case "refresh":
      return "your other skills are ready again, except those that work once per fight";
    case "keep":
      return "your shield stays for one more turn";
  }
}

export function describeEffect(
  effect: Effect,
  types: readonly SpellClass[],
  level: number,
  shown = `${effect.amount}`,
): string {
  const trigger = effect.when
    ? describeTrigger(effect.when, types, effect.lasts)
    : "";
  return capitalise(trigger + describeResult(effect, level, shown));
}

export function describeCooldown({ cooldown, drawback }: Skill): string {
  if (drawback === "once") return "once per fight";
  if (cooldown === 0) return "no cooldown";
  return `cooldown ${cooldown} ${cooldown === 1 ? "turn" : "turns"}`;
}

/** Everything the skill does at this level, one line each. */
export function describeSkill(skill: Skill, level: number): string[] {
  return describeAmounts(skill, level, ({ amount }) => `${amount}`);
}

/** Like `describeSkill`, but shows each amount before and after training. */
export function describeTraining(skill: Skill, level: number): string[] {
  const trained = effectsAt({ ...skill, trained: true }, level);
  return describeAmounts(skill, level, ({ amount }, index) => {
    const after = trained[index]?.amount ?? amount;
    return after === amount ? `${amount}` : `${amount} → ${after}`;
  });
}

function describeAmounts(
  skill: Skill,
  level: number,
  show: (effect: Effect, index: number) => string,
): string[] {
  const { drawback, types } = skill;
  const lines = effectsAt(skill, level).map((effect, index) =>
    describeEffect(effect, types, level, show(effect, index)),
  );
  if (drawback === "health") {
    lines.unshift(`Lose ${drawbackHealth(skill, level)} health`);
  }
  return lines;
}

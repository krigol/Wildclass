import {
  allyDamage,
  BLOOM_TURNS,
  BURN_TURNS,
  COMBO_DAMAGE,
  drawbackHealth,
  effectsAt,
  SPEND_BONUS,
  TRIGGER_TURNS,
  WEAKEN_TURNS,
} from "./balance";
import {
  type Boost,
  type Effect,
  isAttack,
  type Skill,
  type SpellClass,
  type Trigger,
} from "./skill";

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

/** Gear always works, so its text names no time and no other skill. */
export function describeTrigger(
  when: Trigger,
  types: readonly SpellClass[],
  lasts?: "fight" | "always",
): string {
  if (lasts === "always") return describeAlways(when, types);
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
      return `${time}, each time you use another Attack skill: `;
    case "ally":
      return `${time}, each time an ally hits: `;
    case "burn":
      return `${time}, each time the enemy burns: `;
    case "heal":
      return `${time}, each time you heal: `;
    case "turn":
      return `${time}, when your turn ends: `;
    case "start":
      return "When the fight begins: ";
    case "bloom":
      return `In ${BLOOM_TURNS - 1} turns, when your turn ends: `;
  }
}

function describeAlways(when: Trigger, types: readonly SpellClass[]): string {
  switch (when) {
    case "thaw":
      return "Each time the enemy thaws: ";
    case "skill":
      return `Each time you use a ${types.map(capitalise).join(" or ")} skill: `;
    case "attack":
      return "Each time you use an Attack skill: ";
    default:
      // "For the rest of the fight, each time …" without the time.
      return capitalise(
        describeTrigger(when, types, "fight").replace(/^For [^,]*, /, ""),
      );
  }
}

/** How gear changes what an effect does. The turns are added. */
export interface Changes {
  readonly burnTurns?: number;
  readonly allyTurns?: number;
  readonly shieldStays?: boolean;
}

/** `shown` is the amount as the player reads it. */
export function describeResult(
  { type, amount, boost }: Effect,
  level: number,
  shown: string,
  { burnTurns = 0, allyTurns = 0, shieldStays = false }: Changes = {},
): string {
  const extra = boost ? BOOST_TEXT[boost] : "";
  // Comes before the time, so it is clear that the amount grows and not the time.
  const middle = extra && `${extra},`;
  switch (type) {
    case "damage":
      return `deal ${shown} damage${extra}`;
    case "burn":
      return `burn for ${shown} damage a turn${middle || ","} for ${BURN_TURNS + burnTurns} turns`;
    case "freeze":
      return "freeze the enemy, so it skips its next move";
    case "shield":
      return shieldStays
        ? `gain ${shown} shield${extra}`
        : `gain ${shown} shield${middle} until your next turn`;
    case "heal":
      return `heal ${shown} health${extra}`;
    case "weaken":
      return `each enemy hit deals ${shown} less damage${middle} for ${WEAKEN_TURNS} turns`;
    case "empower":
      return `add ${shown} damage to your next hit${extra}`;
    case "summon": {
      const turns = amount + allyTurns;
      return `summon an ally that deals ${allyDamage(level)} damage a turn, for ${turns} ${turns === 1 ? "turn" : "turns"}${extra}`;
    }
    case "detonate":
      return "set off all burn on the enemy at once, for 50% more damage";
    case "echo":
      return "repeat the last skill you used this turn, for free, except effects that wait or make skills ready. This counts as an Attack if that skill does";
    case "energy":
      return `gain ${shown} energy`;
    case "drain":
      return `deal ${shown} damage and heal by the health the enemy loses${extra}`;
    case "momentum":
      return `your hits deal ${shown} more damage until you go a turn without hitting${extra}`;
    case "curse":
      return amount === 1
        ? "the enemy's next attack hurts the enemy just as much"
        : `the enemy's next ${amount} attacks hurt the enemy just as much`;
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

/** Its types, and whether it counts as an attack: "Holy + Nature · Attack". */
export function describeKind(skill: Skill): string {
  const types = skill.types.map(capitalise).join(" + ") || "No type";
  return isAttack(skill) ? `${types} · Attack` : types;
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

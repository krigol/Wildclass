import { MAX_STACKS, stacksUp } from "./balance";
import { capitalise, describeResult, describeTrigger } from "./describe";
import { amountsNow, type Fight, type Waiting } from "./fight";
import { changesFrom } from "./gear";
import type { Boost, Effect, Skill } from "./skill";

/** A skill that was used and still does something. */
export interface ActiveSkill {
  readonly skill: Skill;
  /** How many uses add up in it. */
  readonly stacks: number;
  /** Only for skills that get stronger when they are used again. */
  readonly stackNote?: string;
  /** What it would do right now, with the exact numbers. */
  readonly lines: readonly string[];
}

/** These say how an effect works. The others change its amount, which is shown. */
const SHOWN_BOOSTS: readonly (Boost | undefined)[] = ["grow", "overflow"];

/** Everything the hero's skills still do, one entry for each skill. */
export function activeSkills(fight: Fight): ActiveSkill[] {
  const own = fight.waiting.filter(({ fromGear }) => !fromGear);
  const skills = [...new Set(own.map(({ skill }) => skill))];
  return skills.map((skill) => {
    const waiting = own.filter((other) => other.skill === skill);
    const stacks = Math.max(...waiting.map((one) => one.stacks));
    const lasts = waiting.some(({ effect }) => effect.lasts);
    return {
      skill,
      stacks,
      ...(lasts && stacksUp(skill) ? { stackNote: stackNote(stacks) } : {}),
      lines: waiting.map((one) => describeWaiting(fight, one)),
    };
  });
}

function stackNote(stacks: number): string {
  return stacks < MAX_STACKS
    ? `Stack ${stacks} of ${MAX_STACKS}. Using it again adds half.`
    : `Stack ${stacks} of ${MAX_STACKS}. It can't get stronger.`;
}

function describeWaiting(fight: Fight, waiting: Waiting): string {
  const [first = 0, ...others] = amountsNow(fight, waiting);
  const { boost, ...plain } = waiting.effect;
  const effect: Effect = SHOWN_BOOSTS.includes(boost) ? waiting.effect : plain;
  const result = describeResult(
    effect,
    fight.level,
    `${first}`,
    changesFrom(fight.gear),
  );
  const times = others.length > 0 ? `, ${others.length + 1} times` : "";
  const price = boost === "spend" ? ", and your shield is used up" : "";
  return capitalise(`${describeTime(waiting)}${result}${times}${price}`);
}

/** When it happens, with the turns that are left now. */
function describeTime({ skill, effect, when, turns }: Waiting): string {
  if (when === "bloom") {
    if (turns === 1) return "When this turn ends: ";
    if (turns === 2) return "When your next turn ends: ";
  }
  const text = describeTrigger(when, skill.types, "fight");
  if (effect.lasts) return text;
  return text.replace(
    /^For the rest of the fight/,
    turns === 1 ? "This turn" : `For ${turns} turns`,
  );
}

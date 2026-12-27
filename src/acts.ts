import type { PlaceName } from "./art/places";
import type { EnemyId, Growth } from "./enemies";
import type { EventId } from "./events";

/** One part of a run, with its own land, monsters and boss. */
export interface Act {
  readonly name: string;
  /** Shown when the hero arrives. */
  readonly text: string;
  readonly enemies: readonly EnemyId[];
  readonly elites: readonly EnemyId[];
  readonly boss: EnemyId;
  /** At least as many as a path can have. */
  readonly events: readonly EventId[];
  readonly growth: Growth;
  /** Where fights take place, and where elites and the boss wait. */
  readonly places: { readonly fight: PlaceName; readonly elite: PlaceName };
}

export const ACTS: readonly [Act, ...Act[]] = [
  {
    name: "The Thornwood",
    text: "Something in this forest judges everyone who passes, and nobody has come back to say how.",
    enemies: ["wolf", "sentinel", "witch", "toad", "bat", "boar"],
    elites: ["ogre", "tree"],
    boss: "reeve",
    events: ["shrine", "camp", "mushrooms", "lantern"],
    growth: { health: 0.27, damage: 0.08 },
    places: { fight: "twilight", elite: "dusk" },
  },
  {
    name: "The Cinder Mines",
    text: "The Hollow Reeve only collected the debts. They were carried down here, into mines that were closed a hundred years ago. The hammers never stopped, and something under them is still being fed.",
    enemies: ["kobold", "crawler", "hound", "miner", "shaman"],
    elites: ["golem", "spider"],
    boss: "wyrm",
    events: ["cart", "forge", "pool", "canary"],
    growth: { health: 0.13, damage: 0.06, rage: 7 },
    places: { fight: "mine", elite: "forge" },
  },
];

export const LAST_ACT = ACTS.length;

/** The first act is 1. */
export function actPlan(act: number): Act {
  const plan = ACTS[act - 1];
  if (!plan) throw new RangeError(`There is no act ${act}`);
  return plan;
}

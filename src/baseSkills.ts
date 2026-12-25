import { BASE_POWER } from "./balance";
import type { Effect, Skill, SpellClass } from "./skill";

/**
 * Every base skill deals damage and adds a small hint of what its type is about.
 * Each is worth about BASE_POWER. The hints stay small, because a base skill can be
 * used several times a turn.
 */
const EFFECTS: Readonly<Record<SpellClass, readonly Effect[]>> = {
  physical: [
    { type: "damage", amount: 4 },
    { type: "empower", amount: 2 },
  ],
  fire: [
    { type: "damage", amount: 4 },
    { type: "burn", amount: 1 },
  ],
  frost: [
    { type: "damage", amount: 4 },
    { type: "weaken", amount: 1 },
  ],
  storm: [{ type: "damage", amount: 5, boost: "combo" }],
  nature: [
    { type: "damage", amount: 4 },
    { type: "heal", amount: 3, when: "bloom" },
  ],
  shadow: [
    { type: "damage", amount: 6 },
    { type: "heal", amount: 2 },
  ],
  holy: [
    { type: "damage", amount: 4 },
    { type: "shield", amount: 2 },
  ],
};

function baseSkill(
  type: SpellClass,
  name: string,
  shape: Skill["shape"],
  flavour: string,
): Skill {
  return {
    name,
    flavour,
    types: [type],
    shape,
    cost: 1,
    cooldown: 0,
    ...(type === "shadow" ? { drawback: "health" as const } : {}),
    effects: EFFECTS[type],
  };
}

/** One simple skill for each type. All are about equally strong. */
export const BASE_SKILLS: Readonly<Record<SpellClass, Skill>> = {
  physical: baseSkill("physical", "Strike", "slash", "A clean, heavy swing."),
  fire: baseSkill("fire", "Ignite", "bolt", "A spark that wants to grow."),
  frost: baseSkill("frost", "Ice Spike", "bolt", "A shard of winter, thrown."),
  storm: baseSkill(
    "storm",
    "Lightning Bolt",
    "bolt",
    "A crack of white light.",
  ),
  nature: baseSkill("nature", "Thorn Lash", "slash", "A whip of living briar."),
  shadow: baseSkill(
    "shadow",
    "Shadow Pact",
    "bolt",
    "A small bargain with the dark.",
  ),
  holy: baseSkill("holy", "Holy Smite", "beam", "Light falls like a hammer."),
};

/** Every hero can always do this. It has no type, so it never shapes level-ups. */
export const GUARD: Skill = {
  name: "Guard",
  flavour: "You raise your arms and brace.",
  types: [],
  shape: "shield",
  cost: 1,
  cooldown: 0,
  effects: [{ type: "shield", amount: BASE_POWER }],
};

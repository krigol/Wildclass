import { BASE_POWER } from "./balance";
import type { Skill, SpellClass } from "./skill";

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
    effects: [{ type: "damage", amount: BASE_POWER }],
  };
}

/** One plain skill for each type. All are equally strong. */
export const BASE_SKILLS: Readonly<Record<SpellClass, Skill>> = {
  physical: baseSkill("physical", "Strike", "slash", "A clean, heavy swing."),
  fire: baseSkill("fire", "Firebolt", "bolt", "A spark that wants to grow."),
  frost: baseSkill("frost", "Frost Bolt", "bolt", "A shard of winter, thrown."),
  storm: baseSkill(
    "storm",
    "Lightning Bolt",
    "bolt",
    "A crack of white light.",
  ),
  nature: baseSkill("nature", "Thorn Lash", "slash", "A whip of living briar."),
  shadow: baseSkill(
    "shadow",
    "Shadow Bolt",
    "bolt",
    "A thrown piece of night.",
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

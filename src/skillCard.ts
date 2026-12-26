import { BASE_SKILLS } from "./baseSkills";
import { CONCEPTS } from "./concepts";
import { capitalise, describeSkill } from "./describe";
import { create } from "./dom";
import type { Skill, SpellClass } from "./skill";

function describeCooldown({ cooldown, drawback }: Skill): string {
  if (drawback === "once") return "once per fight";
  if (cooldown === 0) return "no cooldown";
  return `cooldown ${cooldown} ${cooldown === 1 ? "turn" : "turns"}`;
}

/** Shows a skill with its strength at this level. Extra lines go at the bottom. */
export function skillCard(
  skill: Skill,
  level: number,
  ...extra: Node[]
): HTMLElement {
  const [main, accent = main] = skill.types;
  const types = skill.types.map(capitalise).join(" + ") || "No type";
  const card = create(
    "article",
    "skill",
    create("h3", "", skill.name),
    create("p", "kind", `${types} · ${capitalise(skill.shape)}`),
    create(
      "p",
      "kind",
      `${skill.cost} energy · ${describeCooldown(skill)}${skill.trained ? " · trained" : ""}`,
    ),
    create(
      "ul",
      "",
      ...describeSkill(skill, level).map((line) => create("li", "", line)),
    ),
    create("p", "flavour", skill.flavour),
    ...extra,
  );
  if (main) card.dataset.class = main;
  if (accent) card.dataset.accent = accent;
  return card;
}

/** Shows how a type plays, for choosing between types. */
export function typeCard(type: SpellClass, ...extra: Node[]): HTMLElement {
  const { title, text } = CONCEPTS[type];
  const base = BASE_SKILLS[type];
  const effects = describeSkill(base, 1).join(". ");
  const card = create(
    "article",
    "skill",
    create("h3", "", capitalise(type)),
    create("p", "kind", title),
    create("p", "", text),
    create("p", "flavour", `Starts with ${base.name}: ${effects}.`),
    ...extra,
  );
  card.dataset.class = type;
  card.dataset.accent = type;
  return card;
}

import { create } from "./dom";
import { describeEffect, effectsAt, type Skill } from "./skill";

export function capitalise(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function describeCooldown(cooldown: number): string {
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
      `${skill.cost} energy · ${describeCooldown(skill.cooldown)}`,
    ),
    create(
      "ul",
      "",
      ...effectsAt(skill, level).map((effect) =>
        create("li", "", describeEffect(effect)),
      ),
    ),
    create("p", "flavour", skill.flavour),
    ...extra,
  );
  if (main) card.dataset.class = main;
  if (accent) card.dataset.accent = accent;
  return card;
}

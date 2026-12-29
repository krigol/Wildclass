import { urlOf } from "./art/images";
import { MAX_STACKS, stacksUp } from "./balance";
import { BASE_SKILLS } from "./baseSkills";
import { CONCEPTS } from "./concepts";
import {
  capitalise,
  describeCooldown,
  describeKind,
  describeSkill,
  describeTraining,
} from "./describe";
import { create } from "./dom";
import type { Skill, SpellClass } from "./skill";

/** Shows a skill with its strength at this level. Extra lines go at the bottom. */
export function skillCard(
  skill: Skill,
  level: number,
  ...extra: Node[]
): HTMLElement {
  const lines = describeSkill(skill, level);
  return cardWith(skill, lines, extra);
}

/** Shows what training would change, such as "Deal 5 → 7 damage". */
export function trainingCard(
  skill: Skill,
  level: number,
  ...extra: Node[]
): HTMLElement {
  const lines = describeTraining(skill, level).map((line) => {
    // Every second part is a change, because the pattern is in brackets.
    const parts = line.split(/(\d+ → \d+)/);
    return parts.map((part, index) =>
      index % 2 ? create("strong", "change", part) : part,
    );
  });
  return cardWith(skill, lines, extra);
}

function cardWith(
  skill: Skill,
  lines: readonly (string | readonly (Node | string)[])[],
  extra: readonly Node[],
): HTMLElement {
  const [main, accent = main] = skill.types;
  const cooldown = create("span", "", describeCooldown(skill));
  // A skill that works once in a fight has no cooldown that anything could change.
  if (skill.cooldown > 0 && skill.drawback !== "once") {
    cooldown.className = "cooldown";
  }
  const card = create(
    "article",
    "skill",
    create("h3", "", skill.name),
    create("p", "kind", describeKind(skill)),
    create(
      "p",
      "kind",
      `${skill.cost} energy · `,
      cooldown,
      `${skill.fused ? " · fused" : ""}${skill.trained ? " · trained" : ""}`,
    ),
    create(
      "ul",
      "",
      ...lines.map((line) => create("li", "", ...[line].flat())),
      ...(stacksUp(skill)
        ? [
            create(
              "li",
              "",
              `Stacks up to ${MAX_STACKS} times: using it again adds half to what lasts the whole fight`,
            ),
          ]
        : []),
    ),
    create("p", "flavour", skill.flavour),
    ...(skill.wish
      ? [create("p", "flavour", `Your wish: “${skill.wish}”`)]
      : []),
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
  const slime = create("img", "");
  slime.src = urlOf(`body-1-${type}`);
  slime.alt = "";
  const card = create(
    "article",
    "skill",
    slime,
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

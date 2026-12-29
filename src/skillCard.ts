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

/**
 * How far the middle of each digit is above the line it stands on, in em. The digits
 * of this font have different heights, and some hang below the line.
 */
const DIGIT_MIDDLES = [
  0.351, 0.266, 0.359, 0.163, 0.352, 0.174, 0.35, 0.161, 0.35, 0.188,
];

/** A number in the exact middle of its picture. */
function costIcon(className: string, amount: number): HTMLElement {
  const icon = create("span", `cost ${className}`, `${amount}`);
  icon.role = "img";
  const middle = DIGIT_MIDDLES[amount] ?? 0.351;
  icon.style.setProperty("--middle", `${middle}em`);
  return icon;
}

/** The energy cost on an orb, and the cooldown on a clock. */
export function costIcons(skill: Skill): HTMLElement[] {
  const { cost, cooldown, drawback } = skill;
  const orb = costIcon("orb", cost);
  orb.ariaLabel = `${cost} energy`;
  if (drawback === "once") {
    // The card says it in words, so a screen reader would say it twice.
    const endless = create("span", "cost clock once");
    endless.ariaHidden = "true";
    return [orb, endless];
  }
  const clock =
    cooldown === 0
      ? create("span", "cost clock none")
      : costIcon("clock", cooldown);
  clock.role = "img";
  clock.ariaLabel = describeCooldown(skill);
  return [orb, clock];
}

function cardWith(
  skill: Skill,
  lines: readonly (string | readonly (Node | string)[])[],
  extra: readonly Node[],
): HTMLElement {
  const [main, accent = main] = skill.types;
  const notes = [
    // No number on the clock could say this.
    ...(skill.drawback === "once" ? [describeCooldown(skill)] : []),
    ...(skill.fused ? ["fused"] : []),
    ...(skill.trained ? ["trained"] : []),
  ];
  const card = create(
    "article",
    "skill",
    create("h3", "", skill.name),
    create("p", "kind", describeKind(skill)),
    create("p", "kind", ...costIcons(skill), notes.join(" · ")),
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

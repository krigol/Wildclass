import { asPlank } from "./art/painted";
import { skillIcon } from "./art/skillIcon";
import { create } from "./dom";
import { paintedCard } from "./paintedView";
import type { Skill } from "./skill";
import { skillCard } from "./skillCard";

/** Where the sheets of parchment for the known skills begin. */
const PAPERS = 65_000;

interface SlotOptions {
  /** The place of the skill among the others. */
  readonly index: number;
  /** Where the sheets of parchment for these skills begin. */
  readonly seed: number;
  /** What a screen reader says for the icon. */
  readonly label: string;
  /** What lies on the icon, beside its cost. */
  readonly marks?: readonly Node[];
  /** Extra lines at the bottom of the card. */
  readonly notes?: readonly Node[];
}

/** The icon of a skill. Pointing at it shows the skill's card. */
export function skillSlot(
  skill: Skill,
  level: number,
  { index, seed, label, marks = [], notes = [] }: SlotOptions,
): { slot: HTMLElement; icon: HTMLButtonElement } {
  const card = skillCard(skill, level, ...notes);
  paintedCard(card, skill.types, seed + index * 700);
  card.id = `skill-card-${index}`;

  const cost = create("span", "cost orb", `${skill.cost}`);
  const icon = create("button", "icon", skillIcon(skill), cost, ...marks);
  icon.type = "button";
  icon.ariaLabel = label;
  icon.setAttribute("aria-describedby", card.id);
  const [main, accent = main] = skill.types;
  if (main) icon.dataset.class = main;
  if (accent) icon.dataset.accent = accent;

  const name = create("span", "name", skill.name);
  return { slot: create("div", "slot", icon, name, card), icon };
}

/** The skills of this run, to look up while choosing or wishing for another. */
export function knownSkills(
  skills: readonly Skill[],
  level: number,
): HTMLElement {
  const slots = skills.map(
    (skill, index) =>
      skillSlot(skill, level, { index, seed: PAPERS, label: skill.name }).slot,
  );
  const plank = create(
    "div",
    "slots",
    create("h2", "", "Your skills"),
    ...slots,
  );
  return create("section", "known", asPlank(plank));
}

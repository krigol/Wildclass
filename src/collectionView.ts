import { search } from "./collection";
import { create } from "./dom";
import type { Skill } from "./skill";
import { skillCard } from "./skillCard";

/** With fewer skills than this, everything is in sight anyway. */
const SEARCH_FROM = 7;

/** Cards of saved skills, with a search once there are many. */
export function savedCards(
  skills: readonly Skill[],
  level: number,
  buttonFor: (skill: Skill) => HTMLElement,
  /** Changes how a finished card looks. */
  dress: (card: HTMLElement, skill: Skill, index: number) => HTMLElement = (
    card,
  ) => card,
): HTMLElement[] {
  // Made once, so that a card keeps its state while the search hides it.
  const cards = new Map(
    skills.map((skill, index) => {
      const card = skillCard(skill, level, buttonFor(skill));
      return [skill, dress(card, skill, index)];
    }),
  );
  const list = create("div", "cards", ...cards.values());
  if (skills.length < SEARCH_FROM) return [list];

  const field = create("input", "");
  field.type = "search";
  field.id = "skill-search";
  field.placeholder = "fire, freeze, 1 energy, a name…";
  field.autocomplete = "off";
  const label = create("label", "", "Search your saved skills");
  label.htmlFor = field.id;
  const count = create("span", "", "");
  count.role = "status";
  field.addEventListener("input", () => {
    const found = search(skills, field.value);
    list.replaceChildren(...found.flatMap((skill) => cards.get(skill) ?? []));
    count.textContent = field.value.trim()
      ? `${found.length} of ${skills.length}`
      : "";
  });
  return [create("div", "search", label, field, count), list];
}

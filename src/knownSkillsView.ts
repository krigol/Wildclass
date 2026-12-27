import { button, create } from "./dom";
import { paintedCard, paintedTitle, signs } from "./paintedView";
import type { Skill } from "./skill";
import { skillCard } from "./skillCard";

/** Which sheets of parchment they are. */
const PAPERS = 65_000;

/** Shows the cards of all skills over the darkened page, until the player closes them. */
function openKnownSkills(
  page: HTMLElement,
  skills: readonly Skill[],
  level: number,
): void {
  const cards = skills.map((skill, index) =>
    paintedCard(skillCard(skill, level), skill.types, PAPERS + index * 700),
  );
  const title = paintedTitle("Your skills");
  title.id = "known-skills-title";
  // The browser keeps the rest of the page out of reach, and closes it with Escape.
  const dialog = create(
    "dialog",
    "known",
    title,
    create("div", "cards", ...cards),
    signs(button("Close", () => dialog.close())),
  );
  dialog.setAttribute("aria-labelledby", title.id);
  dialog.addEventListener("click", ({ target }) => {
    // Anywhere beside the cards.
    if (target instanceof Element && !target.closest(".skill, .sign")) {
      dialog.close();
    }
  });
  dialog.addEventListener("close", () => dialog.remove());
  page.append(dialog);
  dialog.showModal();
}

/** Lets the player look up the skills of this run on a painted page. */
export function knownSkillsButton(
  skills: readonly Skill[],
  level: number,
): HTMLButtonElement {
  const open = button("Your skills", () => {
    const page = open.closest<HTMLElement>(".painted");
    if (page) openKnownSkills(page, skills, level);
  });
  open.ariaHasPopup = "dialog";
  return open;
}

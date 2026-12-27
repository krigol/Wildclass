import { type Collection, canKeep, isFull } from "./collection";
import { savedCards } from "./collectionView";
import { button, create } from "./dom";
import type { Hero } from "./fight";
import type { Skill } from "./skill";
import { skillCard } from "./skillCard";

interface KeepActions {
  /** `replaced` is the saved skill that makes room, if one has to. */
  readonly onKeep: (skill: Skill, replaced?: Skill) => void;
  readonly onSkip: () => void;
}

/** After a boss, the player can save a skill of this run for later ones. */
export function keepView(
  bossName: string,
  { skills, level }: Hero,
  collection: Collection,
  hasNewPlace: boolean,
  { onKeep, onSkip }: KeepActions,
): HTMLElement {
  const area = create("div", "");
  const { places } = collection;
  const isTaken = isFull(collection);

  const showSkills = (): void => {
    const cards = skills
      .filter((skill) => canKeep(collection, skill))
      .map((skill) => {
        const save = button("Save this skill", () => {
          if (isTaken) showReplace(skill);
          else onKeep(skill);
        });
        save.ariaLabel = `Save ${skill.name}`;
        return skillCard(skill, level, save);
      });
    const used = `${collection.skills.length} of ${places} places are taken.`;
    area.replaceChildren(
      create("h2", "", `${bossName} is defeated. Save a skill!`),
      create(
        "p",
        "",
        [
          hasNewPlace
            ? "You won the whole run, so you get one more place for saved skills."
            : "A saved skill stays yours after this run, and you can start later runs with it.",
          "It starts at level 1 again and without its training.",
          isTaken ? `${used} A new skill replaces a saved one.` : used,
        ].join(" "),
      ),
      ...(cards.length > 0
        ? [create("div", "cards", ...cards)]
        : [create("p", "", "This run has no skill that isn't saved yet.")]),
      create(
        "div",
        "actions",
        button(cards.length > 0 ? "Save nothing" : "Continue", onSkip),
      ),
    );
  };
  const showReplace = (skill: Skill): void => {
    const heading = create(
      "h2",
      "",
      `Which saved skill makes room for ${skill.name}?`,
    );
    heading.tabIndex = -1;
    area.replaceChildren(
      heading,
      ...savedCards(collection.skills, 1, (known) => {
        const forget = button("Replace this one", () => onKeep(skill, known));
        forget.ariaLabel = `Replace ${known.name}`;
        return forget;
      }),
      create("div", "actions", button("Back", showSkills)),
    );
    heading.focus();
  };
  showSkills();
  return area;
}

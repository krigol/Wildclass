import type { PlaceName } from "./art/places";
import { type Collection, canKeep, isFull } from "./collection";
import { savedCards } from "./collectionView";
import { button, create } from "./dom";
import type { Hero } from "./fight";
import {
  paintedCard,
  paintedNote,
  paintedPage,
  paintedTitle,
  signs,
} from "./paintedView";
import type { Skill } from "./skill";
import { skillCard } from "./skillCard";

/** Which sheets of parchment they are. */
const PAPERS = { note: 46_000, skills: 47_000, saved: 9_000 };

interface KeepActions {
  /** `replaced` is the saved skill that makes room, if one has to. */
  readonly onKeep: (skill: Skill, replaced?: Skill) => void;
  readonly onSkip: () => void;
}

/** The pressed button is gone, so the keyboard focus needs a new place. */
function focusOn(heading: HTMLElement): void {
  heading.tabIndex = -1;
  heading.focus();
}

/** After a boss, the player can save a skill of this run for later ones. */
export function keepView(
  place: PlaceName,
  bossName: string,
  { skills, level }: Hero,
  collection: Collection,
  hasNewPlace: boolean,
  { onKeep, onSkip }: KeepActions,
): HTMLElement {
  const area = create("div", "");
  const { places } = collection;
  const isTaken = isFull(collection);

  const showSkills = (): HTMLElement => {
    const cards = skills
      .filter((skill) => canKeep(collection, skill))
      .map((skill, index) => {
        const save = button("Save it", () => {
          if (isTaken) showReplace(skill);
          else onKeep(skill);
        });
        save.ariaLabel = `Save ${skill.name}`;
        const seed = PAPERS.skills + index * 700;
        return paintedCard(skillCard(skill, level, save), skill.types, seed);
      });
    const heading = paintedTitle(`${bossName} is defeated. Save a skill!`);
    const used = `${collection.skills.length} of ${places} places are taken.`;
    area.replaceChildren(
      heading,
      paintedNote(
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
        PAPERS.note,
      ),
      ...(cards.length > 0
        ? [create("div", "cards", ...cards)]
        : [
            paintedNote(
              create("p", "", "This run has no skill that isn't saved yet."),
              PAPERS.note + 700,
            ),
          ]),
      signs(button(cards.length > 0 ? "Save nothing" : "Continue", onSkip)),
    );
    return heading;
  };
  const showReplace = (skill: Skill): void => {
    const heading = paintedTitle(
      `Which saved skill makes room for ${skill.name}?`,
    );
    const saved = savedCards(
      collection.skills,
      1,
      (known) => {
        const forget = button("Replace", () => onKeep(skill, known));
        forget.ariaLabel = `Replace ${known.name}`;
        return forget;
      },
      (card, { types }, index) =>
        paintedCard(card, types, PAPERS.saved + index * 700),
    );
    area.replaceChildren(
      heading,
      // With many skills, a search comes before the cards.
      ...saved.slice(0, -1).map((search) => paintedNote(search, PAPERS.note)),
      ...saved.slice(-1),
      signs(button("Back", () => focusOn(showSkills()))),
    );
    focusOn(heading);
  };
  showSkills();
  return paintedPage("keeping column", place, area);
}

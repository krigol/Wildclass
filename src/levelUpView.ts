import { CONCEPTS } from "./concepts";
import { capitalise } from "./describe";
import { button, create } from "./dom";
import {
  paintedBanner,
  paintedCard,
  paintedNote,
  paintedPage,
  paintedTitle,
  signs,
} from "./paintedView";
import { type Choice, MAX_SKILLS } from "./run";
import type { Skill } from "./skill";
import { skillCard } from "./skillCard";
import { inSeconds } from "./timing";

export const CHOICE_TITLES: Readonly<Record<Choice["kind"], string>> = {
  strengthen: "Strengthen",
  twist: "Twist",
  new: "Something new",
};
const CHOICE_HINTS: Readonly<Record<Choice["kind"], string>> = {
  strengthen: "Built on what you use most.",
  twist: "Your style, taken somewhere unexpected.",
  new: "A type you don't have yet, mixed with your favourite.",
};

/** Which sheets of parchment they are. */
const PAPERS = { note: 15_000, offers: 16_000, known: 19_000 };

/** The same forest that the slime grew in. */
export function levelUpPage(...content: readonly HTMLElement[]): HTMLElement {
  return paintedPage("leveling column", "twilight", ...content);
}

function describeOrigin({ made }: Choice): string {
  // A run saved by an older version can still offer hand-made ones.
  if (!made.skill.byAi) return "Hand-made skill.";
  const time = made.timing ? ` in ${inSeconds(made.timing.ms)}` : "";
  return `Designed by AI on this computer${time}.`;
}

/** A new type is a new way to play, so the hint says which one. */
function describeChoice({ kind, made }: Choice): string {
  const [type] = made.skill.types;
  const hint = CHOICE_HINTS[kind];
  return kind === "new" && type
    ? `${hint} ${capitalise(type)}: ${CONCEPTS[type].text}`
    : hint;
}

function choiceCard(
  choice: Choice,
  level: number,
  onChoose: (skill: Skill) => void,
  seed: number,
): HTMLElement {
  const { skill } = choice.made;
  const choose = button("Choose", () => onChoose(skill));
  choose.ariaLabel = `Choose ${skill.name}`;
  const origin = create("p", "origin", describeOrigin(choice));
  const card = skillCard(skill, level, origin, choose);
  card.classList.add("offer");
  card.prepend(
    paintedBanner(CHOICE_TITLES[choice.kind]),
    create("p", "hint", describeChoice(choice)),
  );
  return paintedCard(card, skill.types, seed);
}

/** The skills that the AI offers. Later in a run, the player can also keep what they have. */
export function offersView(
  choices: readonly Choice[],
  level: number,
  onChoose: (skill: Skill) => void,
  /** Whether a new skill has to replace another. */
  isFull: boolean,
  onKeep?: () => void,
): HTMLElement[] {
  const cards = choices.map((choice, index) =>
    choiceCard(choice, level, onChoose, PAPERS.offers + index * 700),
  );
  const intro = onKeep
    ? paintedNote(
        create(
          "div",
          "full",
          create(
            "p",
            "",
            isFull
              ? `Or choose one of these. You already know ${MAX_SKILLS} skills, so a new one replaces another.`
              : "Or choose one of these. You have a free skill place.",
          ),
          button("Keep your skills", onKeep),
        ),
        PAPERS.note,
      )
    : paintedTitle("Or choose one of these.");
  return [intro, create("div", "cards", ...cards)];
}

/** Asks which skill makes room for the new one. */
export function replaceView(
  skill: Skill,
  known: readonly Skill[],
  level: number,
  canReplace: (index: number) => boolean,
  onReplace: (index: number) => void,
  onBack: () => void,
): HTMLElement {
  const cards = known.map((old, index) => {
    const allowed = canReplace(index);
    const forget = button(
      allowed ? "Forget" : "Only attack always ready",
      () => onReplace(index),
      allowed,
    );
    forget.ariaLabel = `${forget.textContent}: ${old.name}`;
    const seed = PAPERS.known + index * 700;
    return paintedCard(skillCard(old, level, forget), old.types, seed);
  });
  return levelUpPage(
    paintedTitle(`Which skill makes room for ${skill.name}?`),
    create("div", "cards", ...cards),
    signs(button("Back", onBack)),
  );
}

import { asSign, asTypeSign, onParchment } from "./art/painted";
import { portrait, scenery } from "./art/scenery";
import { mixDamage } from "./balance";
import { BASE_SKILLS } from "./baseSkills";
import type { Collection } from "./collection";
import { savedCards } from "./collectionView";
import { capitalise } from "./describe";
import { button, create } from "./dom";
import { needsBasicAttack, STARTING_SKILLS, type StartingPick } from "./run";
import { SPELL_CLASSES, type SpellClass } from "./skill";
import { typeCard } from "./skillCard";

/** Each kind of parchment starts with its own sheet, so that they look different. */
const PAPERS = {
  intro: 100,
  status: 900,
  saved: 1300,
  types: 1700,
  skills: 9000,
};

const typesOf = (pick: StartingPick): readonly SpellClass[] =>
  typeof pick === "string" ? [pick] : pick.types;

const nameOf = (pick: StartingPick) =>
  typeof pick === "string" ? capitalise(pick) : pick.name;

/** Where the player picks what a new run starts with. */
export function startView(
  { places, skills }: Collection,
  onStart: (picks: readonly StartingPick[]) => void,
  /** The offer to go on with a saved run, if there is one. */
  goOn?: HTMLElement,
): HTMLElement {
  let picks: readonly StartingPick[] = [];
  const buttons = new Map<StartingPick, HTMLButtonElement>();
  const hint = create("p", "", "");
  hint.role = "status";
  const begin = button("Start the run", () => onStart(picks), false);
  asSign(begin);
  const slime = portrait("twilight");

  const update = () => {
    const isDone = picks.length === STARTING_SKILLS;
    for (const [pick, control] of buttons) {
      const isPicked = picks.includes(pick);
      control.textContent = isPicked ? "Picked" : "Pick";
      control.ariaPressed = String(isPicked);
      control.disabled = isDone && !isPicked;
    }
    begin.disabled = !isDone;
    const extra = isDone ? needsBasicAttack(picks) : undefined;
    // A search can hide a picked card, so the names are down here too.
    const growth = isDone
      ? "Your slime could grow into this. "
      : picks.length === 0
        ? "See here what your slime could grow into."
        : "";
    hint.replaceChildren(
      picks.length > 0
        ? `Picked: ${picks.map(nameOf).join(" and ")}. `
        : "Nothing picked yet. ",
      create("span", "growth", growth),
      extra
        ? `You also get ${BASE_SKILLS[extra].name}, because both of your skills need time between uses.`
        : "",
    );
    const types = [...new Set(picks.flatMap(typesOf))].slice(0, 3);
    const rank = picks.length === 0 ? 1 : isDone ? 3 : 2;
    slime.update({ rank, types });
  };
  const pickButton = (pick: StartingPick) => {
    const control = button("Pick", () => {
      picks = picks.includes(pick)
        ? picks.filter((other) => other !== pick)
        : [...picks, pick];
      update();
    });
    control.ariaLabel = `Pick ${nameOf(pick)}`;
    asTypeSign(control, typesOf(pick));
    buttons.set(pick, control);
    return control;
  };

  const types = SPELL_CLASSES.map((type, index) => {
    const control = pickButton(type);
    control.dataset.key = `pick-${type}`;
    return onParchment(typeCard(type, control), PAPERS.types + index * 700);
  });
  // The cards come last, after the search if there is one.
  const saved = skills.length > 0 ? savedCards(skills, 1, pickButton) : [];
  saved
    .flatMap((part) => [...part.querySelectorAll<HTMLElement>(".skill")])
    .forEach((card, index) => {
      onParchment(card, PAPERS.skills + index * 700);
    });
  update();

  const intro = create(
    "section",
    "",
    create(
      "h2",
      "",
      skills.length > 0
        ? `Pick ${STARTING_SKILLS} to start with`
        : `Pick ${STARTING_SKILLS} types to mix`,
    ),
    create(
      "p",
      "",
      `Each type starts with a simple attack for 1 energy, and you learn more skills from how you fight. Switching to another type within a turn adds ${mixDamage(1)} damage, healing or shield, depending on the skill.`,
    ),
  );
  return create(
    "div",
    "painted picking",
    scenery("twilight"),
    create(
      "div",
      "picks",
      create(
        "div",
        "notes",
        onParchment(intro, PAPERS.intro),
        ...(goOn ? [goOn] : []),
      ),
      ...(skills.length > 0
        ? [
            onParchment(
              create(
                "section",
                "",
                create(
                  "h2",
                  "",
                  `Your saved skills (${skills.length} of ${places} places)`,
                ),
                create(
                  "p",
                  "",
                  "They begin with the strength they have at level 1, and grow with you.",
                ),
                ...saved.slice(0, -1),
              ),
              PAPERS.saved,
            ),
            ...saved.slice(-1),
            create("h2", "", "Types"),
          ]
        : []),
      create("div", "cards", ...types),
    ),
    create(
      "aside",
      "",
      slime.element,
      onParchment(create("section", "", hint, begin), PAPERS.status),
    ),
  );
}

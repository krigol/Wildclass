import { LAST_ACT } from "./acts";
import { mixDamage } from "./balance";
import { BASE_SKILLS } from "./baseSkills";
import type { Collection } from "./collection";
import { savedCards } from "./collectionView";
import { capitalise } from "./describe";
import { button, create } from "./dom";
import { needsBasicAttack, STARTING_SKILLS, type StartingPick } from "./run";
import { SPELL_CLASSES } from "./skill";
import { typeCard } from "./skillCard";

const nameOf = (pick: StartingPick) =>
  typeof pick === "string" ? capitalise(pick) : pick.name;

/** Where the player picks what a new run starts with. */
export function startView(
  { places, skills }: Collection,
  onStart: (picks: readonly StartingPick[]) => void,
): HTMLElement[] {
  let picks: readonly StartingPick[] = [];
  const buttons = new Map<StartingPick, HTMLButtonElement>();
  const hint = create("p", "", "");
  hint.role = "status";
  const begin = button("Start the run", () => onStart(picks), false);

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
    hint.textContent = [
      ...(picks.length > 0 ? [`Picked: ${picks.map(nameOf).join(", ")}.`] : []),
      ...(extra
        ? [
            `You also get ${BASE_SKILLS[extra].name}, because both of your skills need time between uses.`,
          ]
        : []),
    ].join(" ");
  };
  const pickButton = (pick: StartingPick) => {
    const control = button("Pick", () => {
      picks = picks.includes(pick)
        ? picks.filter((other) => other !== pick)
        : [...picks, pick];
      update();
    });
    control.ariaLabel = `Pick ${nameOf(pick)}`;
    buttons.set(pick, control);
    return control;
  };

  const types = SPELL_CLASSES.map((type) => {
    const control = pickButton(type);
    control.dataset.key = `pick-${type}`;
    return typeCard(type, control);
  });
  const saved =
    skills.length > 0
      ? [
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
          ...savedCards(skills, 1, pickButton),
          create("h2", "", "Types"),
        ]
      : [];
  update();
  return [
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
      `Your road leads through ${LAST_ACT} acts, and a boss waits at the end of each. Beat one, and you can save a skill for later runs. On the way you consume monster cores that make you far stronger, and you will need it. As you gain experience, you learn skills shaped by how you fight. Every type starts with a simple attack for 1 energy that hints at how it plays. In a fight, switching to another type within a turn adds ${mixDamage(1)} damage, healing or shield, depending on the skill.`,
    ),
    ...saved,
    create("div", "cards", ...types),
    create("div", "actions start", begin, hint),
  ];
}

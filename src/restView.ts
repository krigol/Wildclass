import { button, create } from "./dom";
import { type Hero, maxHealth } from "./fight";
import { canTrain, REST_RECOVERY } from "./run";
import { skillCard } from "./skillCard";

export function restView(
  hero: Hero,
  actions: { readonly onRest: () => void; readonly onTrain: () => void },
): HTMLElement[] {
  const full = maxHealth(hero.level);
  const recovered = Math.min(
    full - hero.health,
    Math.round(full * REST_RECOVERY),
  );
  return [
    create("h2", "", "A quiet clearing"),
    create(
      "p",
      "",
      "There is time for one thing: sleep by the fire, or practise until it burns down.",
    ),
    create("p", "energy", `You have ${hero.health} of ${full} health.`),
    create(
      "div",
      "cards",
      create(
        "section",
        "panel option",
        create("p", "", `Recover ${recovered} health.`),
        button("Rest", actions.onRest),
      ),
      create(
        "section",
        "panel option",
        create(
          "p",
          "",
          "Make one skill about 25% stronger for the rest of the run.",
        ),
        button("Train a skill", actions.onTrain, hero.skills.some(canTrain)),
      ),
    ),
  ];
}

export function trainingView(
  { skills, level }: Hero,
  actions: {
    readonly onTrain: (index: number) => void;
    readonly onSkip: () => void;
    readonly skipLabel: string;
  },
): HTMLElement[] {
  const cards = skills.map((skill, index) => {
    if (!canTrain(skill)) {
      const reason = skill.trained
        ? "Already trained"
        : "Nothing to make stronger";
      return skillCard(
        skill,
        level,
        button(reason, () => {}, false),
      );
    }
    const pick = button("Train this skill", () => actions.onTrain(index));
    pick.ariaLabel = `Train ${skill.name}`;
    // The card shows what the skill will do, so the choice is easy to compare.
    return skillCard({ ...skill, trained: true }, level, pick);
  });
  return [
    create("h2", "", "Train a skill"),
    create("p", "", "Each card shows the skill as it will be after training."),
    create("div", "cards", ...cards),
    create("div", "actions", button(actions.skipLabel, actions.onSkip)),
  ];
}

import type { PlaceName } from "./art/places";
import type { Cast } from "./art/scenery";
import { button, create } from "./dom";
import { type Hero, maxHealth } from "./fight";
import {
  optionOn,
  paintedCard,
  paintedNote,
  paintedPage,
  paintedTitle,
  scenicPage,
  signs,
  toldOn,
} from "./paintedView";
import { canTrain, REST_RECOVERY } from "./run";
import { skillCard, trainingCard } from "./skillCard";

/** Which sheets of parchment they are. */
const PAPERS = { rest: 37_000, note: 41_000, skills: 42_000 };

export function restView(
  place: PlaceName,
  cast: Cast,
  hero: Hero,
  actions: { readonly onRest: () => void; readonly onTrain: () => void },
): HTMLElement {
  const full = maxHealth(hero);
  const recovered = Math.min(
    full - hero.health,
    Math.round(full * REST_RECOVERY),
  );
  return scenicPage(
    place,
    { ...cast, hasFire: true },
    toldOn(
      PAPERS.rest,
      create("h2", "", "A quiet clearing"),
      create(
        "p",
        "",
        "There is time for one thing: sleep by the fire, or practise until it burns down.",
      ),
      create("p", "energy", `You have ${hero.health} of ${full} health.`),
    ),
    optionOn(
      PAPERS.rest + 700,
      `Recover ${recovered} health.`,
      button("Rest", actions.onRest),
    ),
    optionOn(
      PAPERS.rest + 1400,
      "Make one skill about 25% stronger for the rest of the run.",
      button("Train a skill", actions.onTrain, hero.skills.some(canTrain)),
    ),
  );
}

export function trainingView(
  place: PlaceName,
  { skills, level }: Hero,
  /** What happened just before. */
  news: readonly string[],
  actions: {
    readonly onTrain: (index: number) => void;
    readonly onSkip: () => void;
    readonly skipLabel: string;
  },
): HTMLElement {
  const cards = skills.map((skill, index) => {
    const seed = PAPERS.skills + index * 700;
    if (!canTrain(skill)) {
      const reason = skill.trained ? "Already trained" : "Can't be stronger";
      const card = skillCard(
        skill,
        level,
        button(reason, () => {}, false),
      );
      return paintedCard(card, skill.types, seed);
    }
    const pick = button("Train", () => actions.onTrain(index));
    pick.ariaLabel = `Train ${skill.name}`;
    return paintedCard(trainingCard(skill, level, pick), skill.types, seed);
  });
  const intro = [
    ...news,
    "Each card shows its numbers before and after training.",
  ];
  return paintedPage(
    "training column",
    place,
    paintedTitle("Train a skill"),
    paintedNote(create("p", "", intro.join(" ")), PAPERS.note),
    create("div", "cards", ...cards),
    signs(button(actions.skipLabel, actions.onSkip)),
  );
}

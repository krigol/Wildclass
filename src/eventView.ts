import type { PlaceName } from "./art/places";
import type { Cast } from "./art/scenery";
import { button, create } from "./dom";
import { describeChoice, type EventChoice, type GameEvent } from "./events";
import { type Hero, maxHealth } from "./fight";
import { optionOn, scenicPage, toldOn } from "./paintedView";
import { canTrain } from "./run";

/** Which sheets of parchment they are. */
const PAPERS = { story: 34_000, choices: 35_000 };

export function eventView(
  place: PlaceName,
  cast: Cast,
  { title, text, choices }: GameEvent,
  hero: Hero,
  experience: HTMLElement,
  onChoose: (choice: EventChoice) => void,
): HTMLElement {
  const full = maxHealth(hero);
  const hasTrainable = hero.skills.some(canTrain);
  const isUseful = ({ results }: EventChoice) =>
    hasTrainable || results.some(({ training }) => !training);
  const options = choices.map((choice, index) => {
    const canChoose = isUseful(choice);
    const text = describeChoice(choice, hero.health, full);
    return optionOn(
      PAPERS.choices + index * 700,
      canChoose ? text : `${text} None of your skills can be trained further.`,
      button(choice.label, () => onChoose(choice), canChoose),
    );
  });
  return scenicPage(
    place,
    cast,
    toldOn(
      PAPERS.story,
      create("h2", "", title),
      create("p", "", text),
      create("p", "energy", `You have ${hero.health} of ${full} health.`),
      experience,
    ),
    ...options,
  );
}

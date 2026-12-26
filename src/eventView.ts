import { button, create } from "./dom";
import { describeChoice, type EventChoice, type GameEvent } from "./events";
import { type Hero, maxHealth } from "./fight";
import { canTrain } from "./run";

export function eventView(
  { title, text, choices }: GameEvent,
  hero: Hero,
  onChoose: (choice: EventChoice) => void,
): HTMLElement[] {
  const full = maxHealth(hero.level);
  const hasTrainable = hero.skills.some(canTrain);
  const isUseful = ({ results }: EventChoice) =>
    hasTrainable || results.some(({ training }) => !training);
  const options = choices.map((choice) =>
    create(
      "section",
      "panel option",
      create("p", "", describeChoice(choice, hero.health, full)),
      ...(isUseful(choice)
        ? [button(choice.label, () => onChoose(choice))]
        : [
            create("p", "", "None of your skills can be trained further."),
            button(choice.label, () => {}, false),
          ]),
    ),
  );
  return [
    create("h2", "", title),
    create("p", "", text),
    create("p", "energy", `You have ${hero.health} of ${full} health.`),
    create("div", "cards", ...options),
  ];
}

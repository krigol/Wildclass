import { button, create } from "./dom";
import { describeChoice, type EventChoice, type GameEvent } from "./events";
import { type Hero, maxHealth } from "./fight";

export function eventView(
  { title, text, choices }: GameEvent,
  hero: Hero,
  onChoose: (choice: EventChoice) => void,
): HTMLElement[] {
  const full = maxHealth(hero.level);
  const options = choices.map((choice) =>
    create(
      "section",
      "panel option",
      create("p", "", describeChoice(choice, full)),
      button(choice.label, () => onChoose(choice)),
    ),
  );
  return [
    create("h2", "", title),
    create("p", "", text),
    create("p", "energy", `You have ${hero.health} of ${full} health.`),
    create("div", "cards", ...options),
  ];
}

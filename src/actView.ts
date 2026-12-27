import type { Act } from "./acts";
import { urlOf } from "./art/images";
import { PLACES } from "./art/places";
import { button, create } from "./dom";

/** What the hero sees on the way into a new act. */
export function actView(
  act: number,
  { name, text, places }: Act,
  onEnter: () => void,
): HTMLElement[] {
  const picture = create("img", "act-picture");
  picture.src = urlOf(PLACES[places.fight].image);
  picture.alt = "";
  return [
    create("h2", "", `Act ${act}: ${name}`),
    picture,
    create("p", "", text),
    create(
      "p",
      "",
      "You sleep for a whole day and wake up with full health. Your skills and monster cores stay with you, but everything here is stronger.",
    ),
    create("div", "actions", button("Go on", onEnter)),
  ];
}

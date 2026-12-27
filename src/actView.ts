import type { Act } from "./acts";
import type { Cast } from "./art/scenery";
import { button, create } from "./dom";
import { scenicPage, signs, toldOn } from "./paintedView";

/** Which sheet of parchment it is. */
const PAPER = 40_000;

/** What the hero sees on the way into a new act. */
export function actView(
  act: number,
  { name, text, places }: Act,
  cast: Cast,
  onEnter: () => void,
): HTMLElement {
  return scenicPage(
    places.fight,
    cast,
    toldOn(
      PAPER,
      create("h2", "", `Act ${act}: ${name}`),
      create("p", "", text),
      create(
        "p",
        "",
        "You sleep for a whole day and wake up with full health. Your skills and monster cores stay with you, but everything here is stronger.",
      ),
      signs(button("Go on", onEnter)),
    ),
  );
}

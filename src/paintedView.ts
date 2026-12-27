import { asBanner, asSign, asTypeSign, onParchment } from "./art/painted";
import type { PlaceName } from "./art/places";
import { type Cast, scenery } from "./art/scenery";
import { create } from "./dom";
import type { SpellClass } from "./skill";

/** A whole screen in the painted look, with a place behind it. */
export function paintedPage(
  className: string,
  place: PlaceName,
  ...content: readonly HTMLElement[]
): HTMLElement {
  return create("div", `painted ${className}`, scenery(place), ...content);
}

/** A page that tells what happens on the right, while someone stands on the left. */
export function scenicPage(
  place: PlaceName,
  cast: Cast,
  ...content: readonly HTMLElement[]
): HTMLElement {
  return create(
    "div",
    "painted",
    scenery(place, cast),
    create("div", "scenic", ...content),
  );
}

/** The sheet with the story of a scenic page. */
export function toldOn(seed: number, ...content: Node[]): HTMLElement {
  return onParchment(create("section", "told", ...content), seed);
}

/** One thing to do on a scenic page. */
export function optionOn(
  seed: number,
  text: string,
  choose: HTMLButtonElement,
): HTMLElement {
  asSign(choose);
  return onParchment(
    create("section", "option", create("p", "", text), choose),
    seed,
  );
}

/** The words that lie on the scene itself. */
export function paintedTitle(text: string): HTMLHeadingElement {
  return create("h2", "title", text);
}

/** The banner that says what kind of offer a card is. */
export function paintedBanner(text: string): HTMLHeadingElement {
  return asBanner(create("h2", "ribbon", text));
}

/** Puts a card on parchment with stains of these types, and makes its button a sign of them. */
export function paintedCard(
  card: HTMLElement,
  types: readonly SpellClass[],
  seed: number,
): HTMLElement {
  for (const button of card.querySelectorAll("button")) {
    asTypeSign(button, types);
  }
  return onParchment(card, seed, types);
}

/** A sheet of parchment around some text, or around the way back to the AI. */
export function paintedNote(content: HTMLElement, seed: number): HTMLElement {
  for (const button of content.querySelectorAll("button")) asSign(button);
  return onParchment(create("div", "note", content), seed);
}

/** Buttons and links in a row, each as a sign. */
export function signs(...buttons: HTMLElement[]): HTMLElement {
  buttons.forEach((button) => {
    asSign(button);
  });
  return create("div", "actions", ...buttons);
}

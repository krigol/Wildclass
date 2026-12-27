import { asBanner, asSign, asTypeSign, onParchment } from "./art/painted";
import type { PlaceName } from "./art/places";
import { scenery } from "./art/scenery";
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

/** The words that lie on the scene itself. */
export function paintedTitle(text: string): HTMLHeadingElement {
  return create("h2", "title", text);
}

/** The banner that says what kind of offer a card is. */
export function paintedBanner(text: string): HTMLHeadingElement {
  return asBanner(create("h2", "ribbon", text));
}

/** Puts a card on parchment, and makes its button a sign of these types. */
export function paintedCard(
  card: HTMLElement,
  types: readonly SpellClass[],
  seed: number,
): HTMLElement {
  for (const button of card.querySelectorAll("button")) {
    asTypeSign(button, types);
  }
  return onParchment(card, seed);
}

/** A sheet of parchment around some text, or around the way back to the AI. */
export function paintedNote(content: HTMLElement, seed: number): HTMLElement {
  for (const button of content.querySelectorAll("button")) asSign(button);
  return onParchment(create("div", "note", content), seed);
}

/** Buttons under everything else, each as a sign. */
export function signs(...buttons: HTMLButtonElement[]): HTMLElement {
  buttons.forEach((button) => {
    asSign(button);
  });
  return create("div", "actions", ...buttons);
}

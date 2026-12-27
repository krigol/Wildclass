export function byId<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`Missing #${id} element`);
  return element;
}

/** Creates an element. Strings become plain text, so AI text can't add markup. */
export function create<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.append(...children);
  return element;
}

export function button(
  label: string,
  onClick: () => void,
  enabled = true,
): HTMLButtonElement {
  const element = create("button", "", label);
  element.type = "button";
  element.disabled = !enabled;
  element.addEventListener("click", onClick);
  return element;
}

/**
 * Scrolls an element with the class "slide" up and out of view, and removes it.
 * What it holds keeps its size, and everything below moves up with it.
 */
export function slideAway(element: HTMLElement): void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    element.remove();
    return;
  }
  // Without the element, the margins around it overlap, and a negative margin of its
  // own is gone. The slide ends just there, so that nothing jumps when it is removed.
  const below = element.nextElementSibling;
  const topBelow = () => below?.getBoundingClientRect().top ?? 0;
  const height = element.offsetHeight;
  const before = topBelow();
  element.style.display = "none";
  const overlap = below ? before - topBelow() - height : 0;
  element.style.display = "";
  const slide = element.animate(
    [
      { height: `${height}px`, marginBottom: "0" },
      { height: "0", marginBottom: `${-overlap}px` },
    ],
    { duration: 800, easing: "ease-in-out", fill: "forwards" },
  );
  slide.addEventListener("finish", () => element.remove());
}

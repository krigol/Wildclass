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

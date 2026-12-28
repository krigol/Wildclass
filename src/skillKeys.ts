type Key = Pick<
  KeyboardEvent,
  "code" | "repeat" | "ctrlKey" | "altKey" | "metaKey"
>;

/**
 * Which skill of the fight bar a key uses, counted from 0. It goes by the place of
 * the key, because some keyboard layouts only type digits together with Shift.
 */
export function skillOfKey(key: Key): number | undefined {
  // Holding a key down must not use a skill again, and Ctrl+1 belongs to the browser.
  if (key.repeat || key.ctrlKey || key.altKey || key.metaKey) return undefined;
  const digit = /^(?:Digit|Numpad)([1-9])$/.exec(key.code)?.[1];
  return digit ? Number(digit) - 1 : undefined;
}

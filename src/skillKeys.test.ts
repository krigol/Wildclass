import { expect, test } from "vitest";
import { MAX_SKILLS } from "./run";
import { skillOfKey } from "./skillKeys";

const PLAIN = { repeat: false, ctrlKey: false, altKey: false, metaKey: false };

test("a number key uses the skill in that place, on both parts of the keyboard", () => {
  // The skills of a full hero, and Guard.
  for (let index = 0; index <= MAX_SKILLS; index++) {
    for (const part of ["Digit", "Numpad"]) {
      expect(skillOfKey({ ...PLAIN, code: `${part}${index + 1}` })).toBe(index);
    }
  }
});

test("other keys use no skill", () => {
  for (const code of ["Digit0", "Numpad0", "NumpadEnter", "Enter", "F1", ""]) {
    expect(skillOfKey({ ...PLAIN, code })).toBeUndefined();
  }
});

test("a held key and the browser's own shortcuts use no skill", () => {
  for (const held of ["repeat", "ctrlKey", "altKey", "metaKey"]) {
    expect(
      skillOfKey({ ...PLAIN, code: "Digit1", [held]: true }),
    ).toBeUndefined();
  }
});

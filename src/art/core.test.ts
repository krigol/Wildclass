import { expect, it } from "vitest";
import { CORE_SHAPES, coreShape } from "./core";

it("gives a core the same shape every time, and uses all shapes", () => {
  const names = Array.from({ length: 60 }, (_, index) => `Core ${index}`);
  const shapes = names.map(coreShape);
  expect(names.map(coreShape)).toEqual(shapes);
  expect(new Set(shapes)).toEqual(new Set(CORE_SHAPES));
});

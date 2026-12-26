import { create } from "./dom";
import {
  describeExperience,
  type ExperienceChange,
  experienceSteps,
} from "./experience";
import type { Run } from "./run";

/** A box for each point of experience. The ones that bring a level show it. */
export function experienceBar(
  run: Run,
  change: ExperienceChange = {},
): HTMLElement {
  const steps = experienceSteps(run, change).map(({ state, level }) =>
    create("span", state, ...(level ? [`${level}`] : [])),
  );
  const boxes = create("div", "experience-steps", ...steps);
  // The text next to it says the same.
  boxes.ariaHidden = "true";
  boxes.title = "Each box is 1 experience. A number is the level it brings.";
  return create(
    "div",
    "experience",
    boxes,
    create("span", "", describeExperience(run, change)),
  );
}

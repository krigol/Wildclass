import type { Context } from "./art/draw";
import { drawGear, eatingMoment } from "./art/eating";
import { loadImages } from "./art/images";
import type { SlimeLook } from "./art/slime/slime";
import { capitalise } from "./describe";
import { button, create } from "./dom";
import type { ForgedGear, GearGoal } from "./forge";
import { describeGear, type Gear } from "./gear";
import { inSeconds } from "./timing";

const TITLES: Readonly<Record<GearGoal, string>> = {
  fits: "Made for you",
  wild: "Something strange",
};
const HINTS: Readonly<Record<GearGoal, string>> = {
  fits: "Feeds what you already do.",
  wild: "Bends a rule of the game.",
};

const ICON_SIZE = 120;

/** A picture of the piece. It stays empty if the paintings can't load. */
function gearIcon({ types }: Gear): HTMLCanvasElement {
  const canvas = create("canvas", "gear-icon");
  canvas.width = ICON_SIZE;
  canvas.height = ICON_SIZE;
  canvas.ariaHidden = "true";
  const context: Context | null = canvas.getContext("2d");
  if (context) {
    context.imageSmoothingQuality = "high";
    const middle = ICON_SIZE / 2;
    void loadImages().then(
      () => drawGear(context, types, [middle, middle], middle * 0.8),
      () => {},
    );
  }
  return canvas;
}

/** Shows a piece with its strength at this level. Extra lines go at the bottom. */
export function gearCard(
  gear: Gear,
  level: number,
  ...extra: Node[]
): HTMLElement {
  const [main, accent = main] = gear.types;
  const card = create(
    "article",
    "skill gear",
    create("h3", "", gear.name),
    create("p", "kind", `${gear.types.map(capitalise).join(" + ")} · Gear`),
    create(
      "ul",
      "",
      ...describeGear(gear, level).map((line) => create("li", "", line)),
    ),
    create("p", "flavour", gear.flavour),
    ...extra,
  );
  if (main) card.dataset.class = main;
  if (accent) card.dataset.accent = accent;
  return card;
}

/** What the slime has swallowed. Pointing at a piece shows its card. */
export function gearRow(gear: readonly Gear[], level: number): HTMLElement[] {
  if (gear.length === 0) return [];
  const pieces = gear.map((piece) => {
    const icon = create("button", "gear-piece", gearIcon(piece));
    icon.type = "button";
    icon.ariaLabel = `${piece.name}: ${describeGear(piece, level).join(". ")}`;
    return create("div", "gear-slot", icon, gearCard(piece, level));
  });
  return [create("div", "gear-row", ...pieces)];
}

function describeOrigin({ gear, timing }: ForgedGear): string {
  if (!gear.byAi) return "Hand-made piece.";
  const time = timing ? ` in ${inSeconds(timing.ms)}` : "";
  return `Designed by AI on this computer${time}.`;
}

/** Two pieces to choose from, after a win that drops gear. */
export function dropView(
  enemyName: string,
  level: number,
  forged: readonly ForgedGear[],
  onSwallow: (gear: Gear) => void,
): HTMLElement[] {
  const cards = forged.map((piece) => {
    const { goal, gear, problem } = piece;
    const swallow = button("Swallow it", () => onSwallow(gear));
    swallow.ariaLabel = `Swallow ${gear.name}`;
    return create(
      "section",
      "choice",
      create("h2", "", TITLES[goal]),
      create("p", "", HINTS[goal]),
      gearCard(gear, level, gearIcon(gear), swallow),
      create("p", "origin", describeOrigin(piece)),
      ...(problem ? [create("p", "problem", problem)] : []),
    );
  });
  return [
    dropTitle(enemyName),
    create(
      "p",
      "",
      "Your slime can swallow one piece. It works by itself from then on, together with everything else you have swallowed.",
    ),
    create("div", "cards", ...cards),
  ];
}

export function dropTitle(enemyName: string): HTMLElement {
  // Some names already begin with it.
  const name = enemyName.replace(/^The /, "");
  return create("h2", "", `What the ${name} left behind`);
}

/** The slime eats the piece. The player can go on at any time. */
export function eatingView(
  gear: Gear,
  look: SlimeLook,
  level: number,
  onContinue: () => void,
): HTMLElement[] {
  return [
    create("h2", "", `You swallow ${gear.name}`),
    eatingMoment(gear, look).element,
    create("p", "energy", `${describeGear(gear, level).join(". ")}.`),
    create("div", "actions", button("Continue", onContinue)),
  ];
}

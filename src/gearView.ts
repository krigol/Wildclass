import { type CoreLook, drawCore } from "./art/core";
import type { Context } from "./art/draw";
import { eatingMoment } from "./art/eating";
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

const ICON_SIZE = 200;
/** The colours move slowly, so a few pictures a second are enough. */
const MILLISECONDS_PER_PICTURE = 50;

/** A picture of the core, whose colours can keep flowing. It stays empty without paintings. */
export function coreIcon(core: CoreLook, flows = true): HTMLCanvasElement {
  const canvas = create("canvas", "gear-icon");
  canvas.width = ICON_SIZE;
  canvas.height = ICON_SIZE;
  canvas.ariaHidden = "true";
  const context: Context | null = canvas.getContext("2d");
  if (!context) return canvas;
  context.imageSmoothingQuality = "high";
  const middle = ICON_SIZE / 2;
  const isStill =
    !flows || matchMedia("(prefers-reduced-motion: reduce)").matches;
  let last = Number.NEGATIVE_INFINITY;
  const draw = (milliseconds: number) => {
    if (!canvas.isConnected) return;
    if (milliseconds - last >= MILLISECONDS_PER_PICTURE) {
      last = milliseconds;
      context.clearRect(0, 0, ICON_SIZE, ICON_SIZE);
      const time = isStill ? 0 : milliseconds / 1000;
      drawCore(context, core, [middle, middle], middle * 0.94, { time });
    }
    if (!isStill) requestAnimationFrame(draw);
  };
  void loadImages().then(
    () => requestAnimationFrame(draw),
    () => {},
  );
  return canvas;
}

/** Shows a core with its strength at this level. Extra lines go at the bottom. */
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
    create(
      "p",
      "kind",
      `${gear.types.map(capitalise).join(" + ")} · Monster core`,
    ),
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

/** The cores inside the slime. They stand still, because there can be many. Pointing at one shows its card. */
export function gearRow(gear: readonly Gear[], level: number): HTMLElement[] {
  if (gear.length === 0) return [];
  const pieces = gear.map((piece) => {
    const icon = create("button", "gear-piece", coreIcon(piece, false));
    icon.type = "button";
    icon.ariaLabel = `${piece.name}: ${describeGear(piece, level).join(". ")}`;
    return create("div", "gear-slot", icon, gearCard(piece, level));
  });
  return [create("div", "gear-row", ...pieces)];
}

function describeOrigin({ gear, timing }: ForgedGear): string {
  // A run saved by an older version can still offer hand-made ones.
  if (!gear.byAi) return "Hand-made core.";
  const time = timing ? ` in ${inSeconds(timing.ms)}` : "";
  return `Designed by AI on this computer${time}.`;
}

/** Two forms of one core to choose from, after a win over a powerful monster. */
export function dropView(
  enemyName: string,
  level: number,
  forged: readonly ForgedGear[],
  onSwallow: (gear: Gear) => void,
): HTMLElement[] {
  const cards = forged.map((piece) => {
    const { goal, gear } = piece;
    const consume = button("Consume it", () => onSwallow(gear));
    consume.ariaLabel = `Consume ${gear.name}`;
    return create(
      "section",
      "choice",
      create("h2", "", TITLES[goal]),
      create("p", "", HINTS[goal]),
      gearCard(gear, level, coreIcon(gear), consume),
      create("p", "origin", describeOrigin(piece)),
    );
  });
  return [
    dropTitle(enemyName),
    create(
      "p",
      "",
      "Few monsters grow strong enough to have a core, and this one did. Its essence can take two forms, and your slime can consume one. It works by itself from then on, together with every core you consumed before.",
    ),
    create("div", "cards", ...cards),
  ];
}

export function dropTitle(enemyName: string): HTMLElement {
  // Some names already begin with it.
  const name = enemyName.replace(/^The /, "");
  return create("h2", "", `The core of the ${name}`);
}

/** The slime eats the core. The player can go on at any time. */
export function eatingView(
  gear: Gear,
  look: SlimeLook,
  level: number,
  onContinue: () => void,
): HTMLElement[] {
  return [
    create("h2", "", `You consume ${gear.name}`),
    eatingMoment(gear, look).element,
    create("p", "energy", `${describeGear(gear, level).join(". ")}.`),
    create("div", "actions", button("Continue", onContinue)),
  ];
}

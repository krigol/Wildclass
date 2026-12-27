import { type CoreLook, drawCore } from "./art/core";
import type { Context } from "./art/draw";
import { loadImages } from "./art/images";
import { capitalise } from "./describe";
import { create } from "./dom";
import { describeGear, type Gear } from "./gear";
import { paintedCard } from "./paintedView";

/** Where the sheets of parchment for the cards begin. */
const PAPERS = 24_000;
const ICON_SIZE = 300;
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

/** The cores inside the slime, with their cards on parchment. */
export function paintedGearRow(
  gear: readonly Gear[],
  level: number,
): HTMLElement[] {
  const row = gearRow(gear, level);
  row
    .flatMap((part) => [...part.querySelectorAll<HTMLElement>(".skill")])
    .forEach((card, index) => {
      paintedCard(card, gear[index]?.types ?? [], PAPERS + index * 700);
    });
  return row;
}

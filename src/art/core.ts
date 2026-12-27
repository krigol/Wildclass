import type { SpellClass } from "../skill";
import {
  type Context,
  fillCircle,
  isolated,
  newLayer,
  type Point,
  place,
  pointAt,
  radial,
  TURN,
} from "./draw";
import type { ImageName } from "./images";
import { drawLight, TYPE_LIGHT } from "./slimeMoment";

/** The paintings are white, and take the colours of the core's types. */
export const CORE_SHAPES = [
  "core-orb",
  "core-gem",
  "core-heart",
  "core-spike",
] as const satisfies readonly ImageName[];

/** Red, green and blue. Stronger than TYPE_LIGHT, because white mixes into them. */
const ESSENCE: Readonly<Record<SpellClass, string>> = {
  physical: "150,164,190",
  fire: "255,106,32",
  frost: "72,196,255",
  storm: "134,98,255",
  nature: "84,206,62",
  shadow: "196,44,150",
  holy: "255,212,64",
};

/** How far the colours turn in a second, in degrees. */
const FLOW = 24;
/** Big enough for the eating scene. Small cores are scaled down from it. */
const LAYER = 320;

/** What a core looks like. The name decides the shape, so it never changes. */
export interface CoreLook {
  readonly name: string;
  readonly types: readonly SpellClass[];
}

export function coreShape(name: string): (typeof CORE_SHAPES)[number] {
  let sum = 0;
  for (const letter of name) sum = (sum * 31 + letter.charCodeAt(0)) % 9973;
  return CORE_SHAPES[sum % CORE_SHAPES.length] ?? "core-orb";
}

/** Every colour drifts around the middle and fades into the others. */
function pourEssence(
  layer: Context,
  types: readonly SpellClass[],
  time: number,
): void {
  const [main = "physical"] = types;
  const middle: Point = [LAYER / 2, LAYER / 2];
  layer.fillStyle = `rgb(${ESSENCE[main]})`;
  layer.fillRect(0, 0, LAYER, LAYER);
  types.forEach((type, index) => {
    if (types.length === 1) return;
    const degrees = 215 + (index * 360) / types.length + time * FLOW;
    const reach = LAYER * (0.24 + 0.04 * Math.sin(time * 0.9 + index * 2));
    const at = pointAt(middle, degrees, reach);
    const radius = LAYER * 0.46;
    fillCircle(
      layer,
      at,
      radius,
      radial(layer, at, 0, radius, [
        [0, `rgba(${ESSENCE[type]},1)`],
        [0.45, `rgba(${ESSENCE[type]},.9)`],
        [1, `rgba(${ESSENCE[type]},0)`],
      ]),
    );
  });
}

let essence: Context | undefined;
let coloured: Context | undefined;

/** A monster core, with the colours of its types flowing into each other. */
export function drawCore(
  context: Context,
  { name, types }: CoreLook,
  at: Point,
  radius: number,
  { time = 0, glows = false } = {},
): void {
  const shape = coreShape(name);
  const middle: Point = [LAYER / 2, LAYER / 2];
  essence ??= newLayer(LAYER, LAYER);
  coloured ??= newLayer(LAYER, LAYER);
  const layer = coloured;
  pourEssence(essence, types, time);

  layer.clearRect(0, 0, LAYER, LAYER);
  place(layer, shape, middle, LAYER);
  isolated(layer, () => {
    layer.globalCompositeOperation = "multiply";
    layer.drawImage(essence?.canvas ?? layer.canvas, 0, 0);
    // The brightest parts of the crystal stay almost white.
    layer.globalCompositeOperation = "soft-light";
    place(layer, shape, middle, LAYER);
    layer.globalCompositeOperation = "destination-in";
    place(layer, shape, middle, LAYER);
  });

  const light = TYPE_LIGHT[types[0] ?? "physical"];
  if (glows) drawLight(context, at, radius * 1.9, light, 0.55);
  isolated(context, () => {
    context.translate(...at);
    context.rotate(Math.sin((time * TURN) / 5) * 0.06);
    context.drawImage(layer.canvas, -radius, -radius, radius * 2, radius * 2);
  });
}

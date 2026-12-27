import type { SpellClass } from "../skill";
import {
  type Context,
  DEGREE,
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
  "core-shell",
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
const LAYER = 360;
const MIDDLE: Point = [LAYER / 2, LAYER / 2];
/** The colours are soft, so a small picture is enough, and much faster to stir. */
const PAINT = 120;
const PAINT_MIDDLE: Point = [PAINT / 2, PAINT / 2];
/** How much further the middle has turned than the edge, in degrees. */
const SWIRL = 210;
/** More rings make a smoother swirl. */
const RINGS = 24;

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

/** Every colour fills one side and fades into the others. */
function pourEssence(
  layer: Context,
  types: readonly SpellClass[],
  time: number,
): void {
  const [main = "physical"] = types;
  layer.fillStyle = `rgb(${ESSENCE[main]})`;
  layer.fillRect(0, 0, PAINT, PAINT);
  if (types.length < 2) return;
  types.forEach((type, index) => {
    const degrees = 215 + (index * 360) / types.length;
    const reach = PAINT * (0.33 + 0.05 * Math.sin(time * 0.9 + index * 2));
    const at = pointAt(PAINT_MIDDLE, degrees, reach);
    const radius = PAINT * (types.length > 2 ? 0.42 : 0.5);
    fillCircle(
      layer,
      at,
      radius,
      radial(layer, at, 0, radius, [
        [0, `rgba(${ESSENCE[type]},1)`],
        [0.5, `rgba(${ESSENCE[type]},.95)`],
        [1, `rgba(${ESSENCE[type]},0)`],
      ]),
    );
  });
}

/** Turns the inside further than the outside, like stirred paint. */
function stir(layer: Context, colours: Context, time: number): void {
  const twist = SWIRL + 30 * Math.sin(time * 0.5);
  for (let ring = 0; ring < RINGS; ring++) {
    const share = ring / RINGS;
    isolated(layer, () => {
      layer.translate(...PAINT_MIDDLE);
      layer.beginPath();
      layer.arc(0, 0, PAINT * 0.71 * (1 - share), 0, TURN);
      layer.clip();
      layer.rotate((time * FLOW + twist * share) * DEGREE);
      // The corners stay filled while it turns.
      layer.scale(1.42, 1.42);
      layer.drawImage(colours.canvas, -PAINT / 2, -PAINT / 2);
    });
  }
}

const shines = new Map<ImageName, Context>();

/** Only the brightest spots of a painting, which stay white on every colour. */
function shineOf(shape: ImageName): Context {
  const known = shines.get(shape);
  if (known) return known;
  const shine = newLayer(LAYER, LAYER);
  shine.fillRect(0, 0, LAYER, LAYER);
  place(shine, shape, MIDDLE, LAYER);
  shine.globalCompositeOperation = "multiply";
  // Each time, everything that isn't white gets darker.
  for (let time = 0; time < 5; time++) shine.drawImage(shine.canvas, 0, 0);
  shines.set(shape, shine);
  return shine;
}

let colours: Context | undefined;
let stirred: Context | undefined;
let finished: Context | undefined;

/** A monster core, with the colours of its types flowing into each other. */
export function drawCore(
  context: Context,
  { name, types }: CoreLook,
  at: Point,
  radius: number,
  { time = 0, glows = false } = {},
): void {
  const shape = coreShape(name);
  colours ??= newLayer(PAINT, PAINT);
  stirred ??= newLayer(PAINT, PAINT);
  finished ??= newLayer(LAYER, LAYER);
  const [essence, layer] = [stirred, finished];
  pourEssence(colours, types, time);
  if (types.length > 1) stir(essence, colours, time);
  else essence.drawImage(colours.canvas, 0, 0);

  layer.clearRect(0, 0, LAYER, LAYER);
  place(layer, shape, MIDDLE, LAYER);
  isolated(layer, () => {
    layer.globalCompositeOperation = "multiply";
    layer.drawImage(essence.canvas, 0, 0, LAYER, LAYER);
    layer.globalCompositeOperation = "soft-light";
    place(layer, shape, MIDDLE, LAYER);
    layer.globalCompositeOperation = "screen";
    layer.drawImage(shineOf(shape).canvas, 0, 0);
    layer.globalCompositeOperation = "destination-in";
    place(layer, shape, MIDDLE, LAYER);
  });

  const light = TYPE_LIGHT[types[0] ?? "physical"];
  if (glows) drawLight(context, at, radius * 1.9, light, 0.55);
  isolated(context, () => {
    context.translate(...at);
    context.rotate(Math.sin((time * TURN) / 5) * 0.06);
    context.drawImage(layer.canvas, -radius, -radius, radius * 2, radius * 2);
  });
}

import type { SpellClass } from "../../skill";
import {
  type Context,
  fillCircle,
  isolated,
  newLayer,
  type Point,
  radial,
} from "../draw";
import { imageOf, type SlimeBody } from "../images";
import { type Body, bodyOf, PAINTING, type Rank } from "./body";
import { CROWNS } from "./crowns";
import { drawHalo } from "./halo";
import type { Slime } from "./parts";
import { SECOND_TYPES, type SecondType } from "./secondType";
import { THIRD_TYPES } from "./thirdType";

export interface SlimeLook {
  readonly rank: Rank;
  /** Up to three types, the strongest one first. A plain slime has none. */
  readonly types: readonly SpellClass[];
}

let layers: { readonly skin: Context; readonly face: Context } | undefined;
const outlines = new Map<SlimeBody, Context>();

/** Only the painted outline of a body, so that ice still ends in a clean line. */
function outlineOf(painting: SlimeBody): Context {
  const known = outlines.get(painting);
  if (known) return known;
  const layer = newLayer(PAINTING, PAINTING);
  layer.drawImage(imageOf(painting), 0, 0, PAINTING, PAINTING);
  const picture = layer.getImageData(0, 0, PAINTING, PAINTING);
  const { data } = picture;
  const alphas = data.filter((_, index) => index % 4 === 3);
  const isOutside = (x: number, y: number) =>
    x < 0 ||
    y < 0 ||
    x >= PAINTING ||
    y >= PAINTING ||
    (alphas[y * PAINTING + x] ?? 0) < 90;
  const nearby = [
    [7, 0],
    [-7, 0],
    [0, 7],
    [0, -7],
    [5, 5],
    [-5, 5],
    [5, -5],
    [-5, -5],
  ] as const;
  alphas.forEach((alpha, index) => {
    const x = index % PAINTING;
    const y = Math.floor(index / PAINTING);
    if (alpha > 0 && !nearby.some(([dx, dy]) => isOutside(x + dx, y + dy))) {
      data[index * 4 + 3] = 0;
    }
  });
  layer.putImageData(picture, 0, 0);
  outlines.set(painting, layer);
  return layer;
}

/** The body with the second type on its skin. The face stays as painted. */
function drawPaintedBody(
  context: Context,
  body: Body,
  painting: SlimeBody,
  paint: NonNullable<SecondType["painted"]>,
): void {
  layers ??= {
    skin: newLayer(PAINTING, PAINTING),
    face: newLayer(PAINTING, PAINTING),
  };
  const { skin, face } = layers;
  const image = imageOf(painting);

  skin.clearRect(0, 0, PAINTING, PAINTING);
  skin.drawImage(image, 0, 0, PAINTING, PAINTING);
  isolated(skin, () => {
    skin.globalCompositeOperation = "source-atop";
    paint(skin, body);
  });

  face.clearRect(0, 0, PAINTING, PAINTING);
  isolated(face, () => {
    face.translate(...body.face.middle);
    face.scale(body.face.width, body.face.height);
    const soft = radial(face, [0, 0], 0.8, 1, [
      [0, "#000"],
      [1, "rgba(0,0,0,0)"],
    ]);
    fillCircle(face, [0, 0], 1, soft);
  });
  isolated(face, () => {
    face.globalCompositeOperation = "source-in";
    face.drawImage(image, 0, 0, PAINTING, PAINTING);
  });

  context.drawImage(skin.canvas, 0, 0);
  context.drawImage(face.canvas, 0, 0);
}

/** Holy as the third type floats above whatever is on the slime's head. */
function haloOf(
  { body, time }: Slime,
  { rank, types: [strongest] }: SlimeLook,
) {
  const { radius, head } = body;
  const isBig = rank === 3;
  const horned = strongest === "shadow";
  const flat = strongest && ["frost", "fire", "nature"].includes(strongest);
  const aboveHead = isBig
    ? radius * (flat ? -0.06 : 0.2)
    : radius * (strongest === "physical" ? 0.44 : 0.3);
  const aboveHorns = { 1: 46, 2: -34, 3: 26 }[rank];
  const shift = isBig ? { holy: 12, shadow: 7 }[strongest as string] : 0;
  const middle: Point = [
    body.middle[0] + (shift ?? 0),
    (horned ? aboveHorns : head - aboveHead) + Math.sin(time * 1.7) * 4,
  ];
  return {
    middle,
    radiusX: radius * (horned ? 0.5 : 0.56),
    radiusY: radius * 0.17,
    width: radius * 0.09,
  };
}

/** Every rank 3 body belongs to a type, so a plain slime stays at rank 2. */
function bodyFor({ rank: wanted, types: [strongest] }: SlimeLook) {
  const rank = wanted === 3 && !strongest ? 2 : wanted;
  const painting: SlimeBody =
    rank === 3 && strongest
      ? `body-3-${strongest}`
      : `body-${rank === 1 ? 1 : 2}-${strongest ?? "plain"}`;
  return { rank, painting, body: bodyOf(rank, painting) };
}

/** Low in the face, where the paintings have their mouths. */
function mouthIn({ face }: Body): Point {
  return [face.middle[0], face.middle[1] + face.height * 0.75];
}

export interface SlimeParts {
  readonly mouth: Point;
  readonly belly: Point;
  /** Where a consumed core stays. */
  readonly core: Point;
  readonly coreRadius: number;
  /** The top of the skull, without a crown. */
  readonly head: Point;
}

/** Where its parts are, measured from the feet of a slime at rest. */
export function partsOf(look: SlimeLook, size: number): SlimeParts {
  const { body } = bodyFor(look);
  const scale = (body.size * size) / body.radius;
  const fromFeet = ([x, y]: Point): Point => [
    (x - body.middle[0]) * scale,
    (y - body.ground) * scale,
  ];
  return {
    mouth: fromFeet(mouthIn(body)),
    belly: fromFeet(body.belly.middle),
    core: fromFeet(body.core.middle),
    coreRadius: body.core.radius * scale,
    head: fromFeet([body.middle[0], body.head]),
  };
}

/** A wide open mouth over the painted one. */
function drawMouth(context: Context, body: Body, open: number): void {
  const { width, height } = body.face;
  isolated(context, () => {
    context.translate(...mouthIn(body));
    context.beginPath();
    context.ellipse(
      0,
      0,
      width * (0.35 + 0.35 * open),
      height * (0.1 + 1.1 * open),
      0,
      0,
      Math.PI * 2,
    );
    context.fillStyle = "#3a1030";
    context.fill();
    context.lineWidth = 9;
    context.strokeStyle = "#241226";
    context.stroke();
    context.clip();
    const tongue: Point = [0, height * (0.2 + 1.1 * open)];
    fillCircle(context, tongue, width * 0.42, "#e8698a");
  });
}

/**
 * Draws the hero with its feet on a point. The strongest type decides the body,
 * the second one covers it, and the third one adds a prop. Before rank 3, the
 * second one stays behind the body, so that it hides neither the slime nor its legs.
 */
export function drawSlime(
  context: Context,
  [x, ground]: Point,
  size: number,
  look: SlimeLook,
  time: number,
  /** How far the mouth is open, from 0 to 1. At 0 it stays as painted. */
  mouth = 0,
): void {
  const [strongest, second, third] = look.types;
  const { rank, painting, body } = bodyFor(look);
  const slime: Slime = { context, body, time };
  const scale = (body.size * size) / body.radius;
  const isStiff =
    rank === 3 && (strongest === "frost" || strongest === "physical");
  const breath = Math.sin(time * 2.6) * (isStiff ? 0.007 : 0.02);
  const sway = Math.sin(time * 2.6 + 1) * 0.06;
  const secondType = second && SECOND_TYPES[second];
  const cover = rank === 3 ? secondType : undefined;
  const thirdType = third && THIRD_TYPES[third];
  const crown =
    rank === 3 || !strongest ? undefined : { plan: CROWNS[strongest], rank };
  const halo = third === "holy" ? haloOf(slime, look) : undefined;

  isolated(context, () => {
    context.translate(x, ground);
    context.scale(scale, scale);

    const shadowWidth = body.floats ? 0.95 : rank === 3 ? 1.35 : 1.08;
    context.fillStyle = "rgba(40,20,60,.2)";
    context.beginPath();
    context.ellipse(
      0,
      -body.radius * 0.02,
      body.radius * shadowWidth,
      body.radius * 0.15,
      0,
      0,
      Math.PI * 2,
    );
    context.fill();

    if (body.floats) {
      context.translate(0, (Math.sin(time * 1.8) - 1) * body.radius * 0.05);
    }
    context.scale(1 - breath, 1 + breath);
    if (rank === 3 && strongest === "fire") {
      context.transform(1, 0, Math.sin(time * 3.1) * 0.03, 1, 0, 0);
    }
    // From here on, everything is placed as in the 640 by 640 paintings.
    context.translate(-body.middle[0], -body.ground);

    secondType?.behind?.(slime, thirdType?.taken(body) ?? []);
    thirdType?.behind?.(slime);
    if (halo) drawHalo(context, halo, "back");
    crown?.plan.behind?.(slime, crown.rank, sway);
    if (cover?.painted) {
      drawPaintedBody(context, body, painting, cover.painted);
      if (second === "frost") {
        context.drawImage(outlineOf(painting).canvas, 0, 0);
      }
    } else {
      context.drawImage(imageOf(painting), 0, 0, PAINTING, PAINTING);
    }
    crown?.plan.inFront?.(slime, crown.rank);
    cover?.inFront?.(slime);
    thirdType?.inFront?.(slime);
    if (halo) drawHalo(context, halo, "front");
    if (mouth > 0) drawMouth(context, body, mouth);
  });
}

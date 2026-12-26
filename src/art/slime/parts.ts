import {
  type Context,
  DEGREE,
  isolated,
  type Placing,
  type Point,
  place,
  pointAt,
  scatter,
} from "../draw";
import { type ImageName, imageOf } from "../images";
import { type Body, edge, outside } from "./body";

/** A slime while it is being drawn. */
export interface Slime {
  readonly context: Context;
  readonly body: Body;
  /** In seconds. Everything that moves follows it. */
  readonly time: number;
}

interface Growth {
  /** How far the root is hidden behind the body. */
  readonly sink: number;
  /** Leans to one side, in degrees. */
  readonly tilt?: number;
  /** A small extra lean that changes over time, in radians. */
  readonly sway?: number;
  readonly flipped?: boolean;
  /** Where the root is, from the left edge (0) to the right edge (1). */
  readonly root?: number;
}

/** Draws a part that grows out of the body's edge. */
export function grow(
  { context, body }: Slime,
  name: ImageName,
  degrees: number,
  length: number,
  { sink, tilt = 0, sway = 0, flipped, root = 0.5 }: Growth,
): void {
  const image = imageOf(name);
  const width = (length * image.width) / image.height;
  isolated(context, () => {
    context.translate(...body.middle);
    context.rotate(degrees * DEGREE);
    context.translate(0, sink - edge(body, degrees));
    context.rotate(tilt * DEGREE + sway);
    if (flipped) context.scale(-1, 1);
    context.drawImage(image, -width * root, -length, width, length);
  });
}

export function growLeaf(
  slime: Slime,
  degrees: number,
  length: number,
  sway: number,
): void {
  if (degrees < 0) {
    grow(slime, "leaf-left", degrees, length, {
      sink: 26,
      root: 0.93,
      tilt: 24,
      sway,
    });
  } else {
    grow(slime, "leaf-right", degrees, length, {
      sink: 26,
      root: 0.1,
      tilt: -24,
      sway,
    });
  }
}

/** A point this far outside the body's outline. */
export function beside(
  { body }: Slime,
  degrees: number,
  distance: number,
): Point {
  return pointAt(body.middle, degrees, outside(body, degrees) + distance);
}

/** A crust of ice with an irregular edge, made of small triangles. */
export function drawIce(
  context: Context,
  middle: Point,
  radius: number,
  seed: number,
  turn = 0,
): void {
  const corners = 15;
  const [x, y] = middle;
  const outer = Array.from({ length: corners }, (_, index): Point => {
    const angle = turn + (index / corners) * Math.PI * 2;
    const distance = radius * (0.72 + scatter(seed * 3 + index * 1.7) * 0.5);
    return [x + Math.cos(angle) * distance, y + Math.sin(angle) * distance];
  });
  const inner = outer.map(
    ([outerX, outerY], index): Point => [
      x + (outerX - x) * (0.42 + scatter(seed + index + 30) * 0.14),
      y + (outerY - y) * (0.42 + scatter(seed + index + 60) * 0.14),
    ],
  );
  const colors = ["#ffffff", "#d5f3ff", "#a9e2fb", "#7fcdf5", "#c3ecff"];
  const triangle = (color: number, points: readonly Point[]) => {
    const shade = colors[color % colors.length] ?? "#ffffff";
    context.fillStyle = shade;
    context.strokeStyle = shade;
    context.lineWidth = 1;
    context.beginPath();
    for (const point of points) context.lineTo(...point);
    context.closePath();
    context.fill();
    context.stroke();
  };

  isolated(context, () => {
    context.globalAlpha = 0.88;
    context.lineJoin = "round";
    context.strokeStyle = "rgba(96,170,222,.65)";
    context.lineWidth = 3.5;
    context.beginPath();
    for (const point of outer) context.lineTo(...point);
    context.closePath();
    context.stroke();
    outer.forEach((corner, index) => {
      const next = (index + 1) % corners;
      const nextCorner = outer[next] ?? corner;
      const inside = inner[index] ?? middle;
      const nextInside = inner[next] ?? middle;
      triangle(index * 3, [corner, nextCorner, inside]);
      triangle(index * 3 + 2, [inside, nextInside, nextCorner]);
      triangle(index * 2 + 1, [inside, nextInside, middle]);
    });
  });
}

/** A flower on a ring of leaves. */
export function drawBlossom(
  context: Context,
  [x, y]: Point,
  radius: number,
  rotation: number,
): void {
  const leaf = imageOf("leaf-right");
  const flower = imageOf("flower");
  const length = radius * 1.25;
  const width = (length * leaf.width) / leaf.height;
  isolated(context, () => {
    context.translate(x, y);
    context.rotate(rotation * DEGREE);
    for (let index = 0; index < 6; index++) {
      isolated(context, () => {
        context.rotate((index * 60 - 24) * DEGREE);
        context.drawImage(leaf, -width * 0.1, -length, width, length);
      });
    }
    // Only the head of the painted flower is used, without its stem.
    const headHeight = flower.height * 0.74;
    const size = radius * 1.2;
    context.beginPath();
    context.arc(0, 0, radius * 0.62, 0, Math.PI * 2);
    context.clip();
    context.drawImage(
      flower,
      0,
      0,
      flower.width,
      headHeight,
      -size / 2,
      -size * 0.46,
      size,
      (size * headHeight) / flower.width,
    );
  });
}

export function placeBeside(
  slime: Slime,
  name: ImageName,
  degrees: number,
  distance: number,
  width: number,
  placing: Placing,
): void {
  place(slime.context, name, beside(slime, degrees, distance), width, placing);
}

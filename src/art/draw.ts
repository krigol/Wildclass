import { type ImageName, imageOf } from "./images";

export type Context = CanvasRenderingContext2D;
export type Point = readonly [x: number, y: number];

export const TURN = Math.PI * 2;
export const DEGREE = Math.PI / 180;

/** A number from 0 to 1 that looks random, but is always the same for a seed. */
export function scatter(seed: number): number {
  const value = Math.sin(seed * 127.1 + 11.7) * 43758.5;
  return value - Math.floor(value);
}

export function mix(from: number, to: number, share: number): number {
  return from + (to - from) * share;
}

/** The point at this distance and angle from a centre. 0 degrees is up. */
export function pointAt(
  [x, y]: Point,
  degrees: number,
  distance: number,
): Point {
  const angle = degrees * DEGREE;
  return [x + Math.sin(angle) * distance, y - Math.cos(angle) * distance];
}

/** A new canvas that nobody sees, for putting a picture together. */
export function newLayer(width: number, height: number): Context {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: false });
  if (!context) throw new Error("This browser can't draw on a canvas");
  return context;
}

/** Undoes everything that `draw` changes about the context. */
export function isolated(context: Context, draw: () => void): void {
  context.save();
  draw();
  context.restore();
}

export function fillCircle(
  context: Context,
  [x, y]: Point,
  radius: number,
  color: string | CanvasGradient,
): void {
  context.fillStyle = color;
  context.beginPath();
  context.arc(x, y, radius, 0, TURN);
  context.fill();
}

/** Traces straight lines through the points. */
export function trace(
  context: Context,
  points: readonly Point[],
  closed = false,
): void {
  context.beginPath();
  for (const [x, y] of points) context.lineTo(x, y);
  if (closed) context.closePath();
}

export type ColorStop = readonly [position: number, color: string];

/** Colours that change from the middle outwards. */
export function radial(
  context: Context,
  [x, y]: Point,
  from: number,
  to: number,
  stops: readonly ColorStop[],
): CanvasGradient {
  const gradient = context.createRadialGradient(x, y, from, x, y, to);
  for (const [position, color] of stops) gradient.addColorStop(position, color);
  return gradient;
}

export interface Placing {
  /** In degrees. */
  readonly rotation?: number;
  readonly flipped?: boolean;
  readonly alpha?: number;
  /** Stretches the height. */
  readonly stretch?: number;
  /** The point is under the picture instead of in its middle. */
  readonly standing?: boolean;
}

/** Draws a painting at a point, as wide as given. */
export function place(
  context: Context,
  name: ImageName,
  [x, y]: Point,
  width: number,
  placing: Placing = {},
): void {
  const { rotation = 0, flipped, alpha = 1, stretch = 1, standing } = placing;
  const image = imageOf(name);
  const height = ((width * image.height) / image.width) * stretch;
  isolated(context, () => {
    context.translate(x, y);
    context.rotate(rotation * DEGREE);
    if (flipped) context.scale(-1, 1);
    context.globalAlpha *= alpha;
    const top = standing ? -height : -height / 2;
    context.drawImage(image, -width / 2, top, width, height);
  });
}

/** Draws a painting that stands on a point and is as tall as given. */
export function placeByHeight(
  context: Context,
  name: ImageName,
  point: Point,
  height: number,
  rotation: number,
  flipped = false,
): void {
  const image = imageOf(name);
  const width = (height * image.width) / image.height;
  place(context, name, point, width, { rotation, flipped, standing: true });
}

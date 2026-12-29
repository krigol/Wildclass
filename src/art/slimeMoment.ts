import { create } from "../dom";
import type { SpellClass } from "../skill";
import {
  type Context,
  fillCircle,
  isolated,
  mix,
  type Point,
  radial,
  scatter,
  TURN,
} from "./draw";
import { type ImageName, imageOf, loadImages } from "./images";
import {
  drawSlime,
  partsOf,
  type SlimeLook,
  type SlimeParts,
} from "./slime/slime";

/** Red, green and blue of each type's light. */
export const TYPE_LIGHT: Readonly<Record<SpellClass, string>> = {
  physical: "217,222,232",
  fire: "255,154,77",
  frost: "159,227,255",
  storm: "196,166,255",
  nature: "150,224,122",
  shadow: "240,139,224",
  holy: "255,227,154",
};

/** How the slime holds itself. Everything left out is at rest. */
export interface Pose {
  /** Height above the ground, in slime sizes. */
  readonly lift?: number;
  /** 1 is normal. More is tall and thin, less is flat and wide. */
  readonly stretch?: number;
  /** 1 is normal. */
  readonly scale?: number;
  /** Leans to the right, in degrees. */
  readonly lean?: number;
  /** How far the mouth is open, from 0 to 1. */
  readonly mouth?: number;
  /** How bright the light behind the slime is, from 0 to 1. */
  readonly glow?: number;
}

/** The parts of the slime are where they are in its present pose. */
export interface MomentStage extends SlimeParts {
  readonly context: Context;
  readonly width: number;
  readonly height: number;
  /** Where the slime stands when it isn't in the air. */
  readonly feet: Point;
  /** How big the slime is. Other things should be measured with it. */
  readonly size: number;
  /** Runs on after the moment has ended, for things that keep moving. */
  readonly time: number;
}

/** Every time is in seconds since the start, and stops at `seconds`. */
export interface MomentPlan {
  /** What happens, for players who can't see it. */
  readonly label: string;
  readonly seconds: number;
  readonly forest: ImageName & `forest-${string}`;
  /** Red, green and blue, such as one from TYPE_LIGHT. */
  readonly light: string;
  readonly look: (at: number) => SlimeLook;
  readonly pose: (at: number) => Pose;
  readonly behind?: (stage: MomentStage, at: number) => void;
  readonly inFront?: (stage: MomentStage, at: number) => void;
}

export interface Moment {
  readonly element: HTMLCanvasElement;
  /** Settles when it ends, is skipped by a click, or can't be shown. */
  readonly finished: Promise<void>;
}

const DENSITY = 2;
/** A picture as big as the window would otherwise be too much work on a big screen. */
const MAX_DOTS = 4_000_000;
/** Where feet stand, as a share of the forest's height. */
const GROUND = 0.87;
/** A slime of rank 3 is about three quarters of this, and rank 1 half as tall. */
const SLIME_SIZE = 0.92;

const SPARK_SECONDS = 0.9;

/** The share of the way from one time to another, from 0 to 1. */
export function between(at: number, from: number, to: number): number {
  return Math.min(1, Math.max(0, (at - from) / (to - from)));
}

/** Starts and ends slowly. */
export function eased(share: number): number {
  return share * share * (3 - 2 * share);
}

/** Swings like jelly after a push at 0 seconds, and calms down. */
export function wobble(since: number): number {
  return since < 0 ? 0 : Math.exp(-since * 3.6) * Math.cos(since * 15);
}

function drawForest(
  context: Context,
  name: ImageName,
  width: number,
  height: number,
): void {
  const forest = imageOf(name);
  const scale = Math.max(width / forest.width, height / forest.height);
  const [wide, high] = [forest.width * scale, forest.height * scale];
  context.drawImage(
    forest,
    (width - wide) / 2,
    (height - high) * GROUND,
    wide,
    high,
  );
}

export function drawLight(
  context: Context,
  at: Point,
  radius: number,
  light: string,
  strength: number,
): void {
  fillCircle(
    context,
    at,
    radius,
    radial(context, at, 0, radius, [
      [0, `rgba(${light},${strength})`],
      [0.5, `rgba(${light},${strength * 0.45})`],
      [1, `rgba(${light},0)`],
    ]),
  );
}

/** Bits of light that fly out from a point. `since` is in seconds. */
export function drawSparks(
  { context, size }: MomentStage,
  [x, y]: Point,
  light: string,
  since: number,
  count = 22,
): void {
  const age = since / SPARK_SECONDS;
  if (age <= 0 || age >= 1) return;
  for (let index = 0; index < count; index++) {
    const angle = scatter(index) * TURN;
    const distance = size * mix(0.1, 0.6, scatter(index + 50)) * Math.sqrt(age);
    const spark: Point = [
      x + Math.cos(angle) * distance,
      y + Math.sin(angle) * distance * 0.8 + age * age * size * 0.2,
    ];
    const radius = size * 0.022 * (1 - age);
    fillCircle(context, spark, radius, `rgba(${light},${1 - age})`);
  }
}

/** Green text that rises above the slime. `share` goes from 0 to 1, and it stays. */
export function drawNote(
  { context, head: [x, top], size }: MomentStage,
  text: string,
  share: number,
): void {
  if (share <= 0) return;
  isolated(context, () => {
    context.globalAlpha = Math.min(1, share * 4);
    context.font = `${size * 0.085}px Fondamento, serif`;
    context.textAlign = "center";
    context.lineJoin = "round";
    context.lineWidth = size * 0.018;
    context.strokeStyle = "#14172a";
    context.fillStyle = "#8ff0a0";
    // A slime of rank 3 reaches almost to the top of the picture.
    const y = Math.max(size * 0.1, top - size * (0.1 + 0.08 * eased(share)));
    context.strokeText(text, x, y);
    context.fillText(text, x, y);
  });
}

function drawMoment(
  context: Context,
  width: number,
  height: number,
  plan: MomentPlan,
  at: number,
  time: number,
): void {
  drawForest(context, plan.forest, width, height);
  const look = plan.look(at);
  const { lift = 0, stretch = 1, scale = 1, lean = 0, ...pose } = plan.pose(at);
  const { mouth = 0, glow = 0 } = pose;
  const size = Math.min(height, width * 1.1) * SLIME_SIZE;
  const feet: Point = [width / 2, height * 0.93];

  /** The same steps for the slime and for finding its parts. */
  const transform = new DOMMatrix()
    .translate(feet[0], feet[1] - lift * size)
    .rotate(lean)
    // What it loses in height it gains in width.
    .scale(scale / Math.sqrt(stretch), scale * stretch);
  const inPose = ([x, y]: Point): Point => {
    const moved = transform.transformPoint(new DOMPoint(x, y));
    return [moved.x, moved.y];
  };
  const parts = partsOf(look, size);
  const stage: MomentStage = {
    context,
    width,
    height,
    feet,
    size,
    time,
    mouth: inPose(parts.mouth),
    belly: inPose(parts.belly),
    core: inPose(parts.core),
    coreRadius: parts.coreRadius,
    head: inPose(parts.head),
  };

  if (glow > 0) {
    drawLight(context, stage.mouth, size * 0.8, plan.light, glow);
  }
  plan.behind?.(stage, at);
  isolated(context, () => {
    const { a, b, c, d, e, f } = transform;
    context.transform(a, b, c, d, e, f);
    drawSlime(context, [0, 0], size, look, time, mouth);
  });
  plan.inFront?.(stage, at);
}

/**
 * Plays a short scene with the living slime, such as a level-up. At its end the
 * slime stays and keeps breathing, until the canvas leaves the page.
 */
export function playMoment(plan: MomentPlan): Moment {
  const canvas = create("canvas", "moment");
  canvas.role = "img";
  canvas.ariaLabel = plan.label;
  const context = canvas.getContext("2d");
  const stillness = matchMedia("(prefers-reduced-motion: reduce)");
  let begin: number | undefined;
  let isSkipped = stillness.matches;
  canvas.addEventListener("click", () => {
    isSkipped = true;
  });

  const finished = new Promise<void>((resolve) => {
    const draw = (milliseconds: number) => {
      if (!canvas.isConnected || !context) {
        resolve();
        return;
      }
      begin ??= milliseconds;
      const elapsed = (milliseconds - begin) / 1000;
      const at = isSkipped ? plan.seconds : Math.min(elapsed, plan.seconds);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const most = Math.sqrt(MAX_DOTS / (width * height || 1));
      const dots = Math.min(DENSITY, most);
      const pixelWidth = Math.round(width * dots);
      const pixelHeight = Math.round(height * dots);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      if (pixelWidth > 0 && pixelHeight > 0) {
        context.setTransform(dots, 0, 0, dots, 0, 0);
        context.imageSmoothingQuality = "high";
        const time = stillness.matches ? 0 : elapsed;
        drawMoment(context, width, height, plan, at, time);
      }
      if (at >= plan.seconds) resolve();
      requestAnimationFrame(draw);
    };
    void loadImages().then(
      () => requestAnimationFrame(draw),
      (error: unknown) => {
        console.warn("The moment can't be drawn", error);
        canvas.hidden = true;
        resolve();
      },
    );
  });
  return { element: canvas, finished };
}

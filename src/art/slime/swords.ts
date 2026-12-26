import {
  type Context,
  DEGREE,
  fillCircle,
  isolated,
  type Point,
  trace,
} from "../draw";
import { edge } from "./body";
import type { Slime } from "./parts";

const OUTLINE = "#1b1f45";

/** A sword standing on its guard, with the blade up. */
export function drawSword(
  context: Context,
  length: number,
  width: number,
): void {
  const tip = -length + width * 1.15;
  /** Points are given in blade widths from the middle, and as heights. */
  const shape = (color: string, points: readonly Point[]) => {
    context.fillStyle = color;
    trace(
      context,
      points.map(([x, y]) => [x * width, y]),
      true,
    );
    context.fill();
  };
  const blade: readonly Point[] = [
    [-0.42, 0],
    [-0.5, tip],
    [0, -length],
    [0.5, tip],
    [0.42, 0],
  ];

  isolated(context, () => {
    context.lineJoin = "round";
    context.lineCap = "round";

    // The grip and its round end.
    trace(context, [
      [0, 0],
      [0, width * 0.95],
    ]);
    context.strokeStyle = OUTLINE;
    context.lineWidth = width * 0.62;
    context.stroke();
    context.strokeStyle = "#8a4a34";
    context.lineWidth = width * 0.34;
    context.stroke();
    fillCircle(context, [0, width * 1.15], width * 0.4, OUTLINE);
    fillCircle(context, [0, width * 1.15], width * 0.25, "#d98259");

    // The blade: a bright and a dark half, a groove, and a gleam.
    trace(
      context,
      blade.map(([x, y]) => [x * width, y]),
      true,
    );
    context.strokeStyle = OUTLINE;
    context.lineWidth = width * 0.36;
    context.stroke();
    shape("#e9eef7", [
      [-0.42, 0],
      [-0.5, tip],
      [0, -length],
      [0, 0],
    ]);
    shape("#a3adc4", [
      [0.42, 0],
      [0.5, tip],
      [0, -length],
      [0, 0],
    ]);
    shape("#c3ccdc", [
      [-0.13, 0],
      [-0.13, -length * 0.72],
      [0, -length * 0.79],
      [0, 0],
    ]);
    shape("#7d88a4", [
      [0.13, 0],
      [0.13, -length * 0.72],
      [0, -length * 0.79],
      [0, 0],
    ]);
    shape("rgba(255,255,255,.95)", [
      [-0.36, -length * 0.5],
      [-0.4, -length * 0.8],
      [-0.22, -length * 0.84],
      [-0.2, -length * 0.54],
    ]);

    // The guard, with its gleam a little higher.
    const guard = (color: string, thickness: number, raised = 0) => {
      const y = -width * raised;
      context.beginPath();
      context.moveTo(-width * 0.9, y - width * 0.25);
      context.quadraticCurveTo(
        0,
        y + width * 0.2,
        width * 0.9,
        y - width * 0.25,
      );
      context.strokeStyle = color;
      context.lineWidth = width * thickness;
      context.stroke();
    };
    guard(OUTLINE, 0.82);
    guard("#c46c48", 0.48);
    guard("#f7b795", 0.15, 0.09);
  });
}

/** Wings behind the body. The swords fan out from an arm, like feathers. */
export function drawSwordWings({ context, body, time }: Slime): void {
  const feathers = 7;
  const { radius } = body;
  const [middleX, middleY] = body.middle;
  const {
    turn,
    height,
    depth,
    size = 1,
  } = body.wing ?? {
    turn: 0,
    height: 0.02,
    depth: 0.16,
  };
  const flap = Math.sin(time * 2.1) * 4;
  const shoulder =
    Math.min(...[90, -90, 100, -100].map((angle) => edge(body, angle))) -
    radius * depth;
  for (const side of [-1, 1]) {
    isolated(context, () => {
      context.translate(middleX, middleY + radius * height);
      context.scale(side, 1);
      context.translate(shoulder, 0);
      context.rotate((turn + flap) * DEGREE);
      context.scale(size, size);
      for (let index = 0; index < feathers; index++) {
        const share = index / (feathers - 1);
        isolated(context, () => {
          context.translate(
            radius * 0.56 * share,
            -radius * (0.78 * share - 0.2 * share * share),
          );
          context.rotate(
            (142 - share * 112 + flap * (1 - share) * 0.8) * DEGREE,
          );
          const length = radius * (0.56 + 0.62 * Math.sin(share * 1.45));
          drawSword(context, length, radius * 0.2);
        });
      }
    });
  }
}

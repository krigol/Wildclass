import { type Road, MAP_WIDTH as WIDTH } from "../../mapLayout";
import { type Context, isolated, type Point, scatter, trace } from "../draw";
import { shape } from "./land";

/** The colour, width and strength of the ink. */
const ROADS = {
  walked: ["#b8322c", 6, 1],
  open: ["#4a261d", 5.4, 1],
  ahead: ["#6d4029", 4.2, 0.85],
  missed: ["#8a5a35", 3.6, 0.42],
} as const;

/** Draws a dashed line in ink. Every dash is a separate stroke of the pen. */
export function drawRoad(
  context: Context,
  { points, state }: Road,
  seed: number,
): void {
  const [color, width, alpha] = ROADS[state];
  let total = 0;
  const along = points.map((point, index) => {
    const before = points[index - 1];
    if (before) total += Math.hypot(point[0] - before[0], point[1] - before[1]);
    return total;
  });
  if (points.length < 2) return;
  const count = Math.max(1, Math.round((total + 7) / 18));
  const beat = (total + 7) / count;
  isolated(context, () => {
    context.strokeStyle = color;
    context.globalAlpha = alpha;
    context.lineCap = "round";
    context.lineJoin = "round";
    for (let n = 0; n < count; n++) {
      const dash = points.filter(
        (_, index) =>
          (along[index] ?? 0) >= n * beat &&
          (along[index] ?? 0) <= n * beat + beat - 7 - width * 0.4,
      );
      context.lineWidth = width * (0.88 + scatter(seed + n) * 0.24);
      trace(context, dash);
      context.stroke();
    }
  });
}

/** Draws a big X from a wet brush: somebody was here. */
export function drawCross(
  context: Context,
  [x, y]: Point,
  size: number,
  seed: number,
): void {
  isolated(context, () => {
    context.translate(x, y);
    context.rotate((scatter(seed) - 0.5) * 0.3);
    for (const side of [1, -1]) {
      trace(
        context,
        [
          [-1 * side, -0.94],
          [-0.68 * side, -1],
          [0.1 * side, -0.14],
          [0.98 * side, 0.86],
          [0.76 * side, 1],
          [-0.12 * side, 0.16],
        ].map(([a, b]) => [(a ?? 0) * size, (b ?? 0) * size * 0.86] as const),
        true,
      );
      context.fillStyle = "#b8322c";
      context.lineJoin = "round";
      context.lineWidth = 5;
      context.strokeStyle = "#b8322c";
      context.stroke();
      context.fill();
    }
  });
}

/** The ribbon under the title. */
export function drawRibbon(context: Context): void {
  const middle = WIDTH / 2;
  isolated(context, () => {
    context.lineJoin = "round";
    context.lineWidth = 5;
    context.strokeStyle = "#2b1a22";
    for (const side of [-1, 1]) {
      const at = (x: number, y: number): Point => [middle + side * x, y];
      shape(
        context,
        [at(140, 30), at(214, 24), at(196, 48), at(218, 76), at(140, 78)],
        "#8e2430",
      );
      shape(context, [at(140, 62), at(166, 64), at(140, 78)], "#5a1524");
    }
    const curve = () => {
      context.beginPath();
      context.moveTo(middle - 166, 16);
      context.quadraticCurveTo(middle, 0, middle + 166, 16);
      context.lineTo(middle + 166, 64);
      context.quadraticCurveTo(middle, 48, middle - 166, 64);
      context.closePath();
    };
    curve();
    context.fillStyle = "#c23a3a";
    context.fill();
    isolated(context, () => {
      curve();
      context.clip();
      context.fillStyle = "rgba(90,15,40,.28)";
      context.beginPath();
      context.moveTo(middle - 170, 53);
      context.quadraticCurveTo(middle, 37, middle + 170, 53);
      context.lineTo(middle + 170, 70);
      context.lineTo(middle - 170, 70);
      context.fill();
    });
    curve();
    context.stroke();
  });
}

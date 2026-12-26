import { type Context, isolated, type Point, scatter } from "../draw";

interface Bolt {
  /** Rough points that the lightning passes through. */
  readonly way: readonly Point[];
  readonly width: number;
  readonly seed: number;
  readonly forks: number;
  /** How far it swings to the sides. */
  readonly jag?: number;
}

interface Branch {
  readonly points: readonly Point[];
  readonly width: number;
  /** The width at the tip, compared to the start. */
  readonly tip: number;
}

/** Splits long lines in two, and pushes each new point to one side. */
function addCorners(
  way: readonly Point[],
  seed: number,
  jag: number,
): readonly Point[] {
  let points = way;
  let count = 0;
  for (let pass = 0; pass < 8; pass++) {
    const finer: Point[] = points.slice(0, 1);
    for (let index = 1; index < points.length; index++) {
      const [startX, startY] = points[index - 1] as Point;
      const [endX, endY] = points[index] as Point;
      const length = Math.hypot(endX - startX, endY - startY);
      if (length > 19) {
        count++;
        const push =
          (scatter(seed + count * 1.37) - 0.5) *
          Math.min(length * 0.62, 60) *
          jag;
        finer.push([
          (startX + endX) / 2 - ((endY - startY) / length) * push,
          (startY + endY) / 2 + ((endX - startX) / length) * push,
        ]);
      }
      finer.push([endX, endY]);
    }
    if (finer.length === points.length) break;
    points = finer;
  }
  return points;
}

function fork(
  points: readonly Point[],
  index: number,
  { width, seed, forks }: Bolt,
): Branch {
  const share =
    0.25 + (0.5 * (index + scatter(seed + index * 9) * 0.6)) / forks;
  const start = Math.floor(points.length * share);
  const [x, y] = points[start] as Point;
  const [nextX, nextY] = points[
    Math.min(points.length - 1, start + 3)
  ] as Point;
  const side = scatter(seed + index * 5 + 2) > 0.5 ? 1 : -1;
  const direction =
    Math.atan2(nextY - y, nextX - x) +
    side * (0.55 + scatter(seed + index) * 0.4);
  const length = 42 + scatter(seed + index * 3) * 46;
  const branch: Point[] = [[x, y]];
  for (let step = 1; step < 6; step++) {
    const angle = direction + (scatter(seed + index * 17 + step) - 0.5) * 1.3;
    const [lastX, lastY] = branch[step - 1] as Point;
    branch.push([
      lastX + (Math.cos(angle) * length) / 5,
      lastY + (Math.sin(angle) * length) / 5,
    ]);
  }
  return { points: branch, width: width * 0.5, tip: 0.12 };
}

/** One unbroken line that only gets thinner towards its tip, with thin forks. */
export function drawLightning(context: Context, bolt: Bolt): void {
  const points = addCorners(bolt.way, bolt.seed, bolt.jag ?? 1);
  const branches: Branch[] = [
    { points, width: bolt.width, tip: 0.35 },
    ...Array.from({ length: bolt.forks }, (_, index) =>
      fork(points, index, bolt),
    ),
  ];
  const stroke = (color: string, share: number, extra: number) => {
    context.strokeStyle = color;
    for (const branch of branches) {
      const last = branch.points.length - 1;
      for (let index = 0; index < last; index++) {
        const taper = 1 - ((1 - branch.tip) * index) / last;
        context.lineWidth = branch.width * share * taper + extra;
        context.beginPath();
        context.moveTo(...(branch.points[index] as Point));
        context.lineTo(...(branch.points[index + 1] as Point));
        context.stroke();
      }
    }
  };

  context.lineJoin = "round";
  context.lineCap = "round";
  isolated(context, () => {
    context.globalAlpha *= 0.2;
    stroke("#ffc400", 1, 26);
    context.globalAlpha *= 1.7;
    stroke("#ffd21a", 1, 14);
  });
  stroke("#a34a00", 1, 3);
  stroke("#ffc400", 1, 0);
  stroke("#ffffff", 0.58, 0);
}

import { MAP_HEIGHT as HEIGHT, MAP_WIDTH as WIDTH } from "../../mapLayout";
import {
  type Context,
  fillCircle,
  isolated,
  type Point,
  scatter,
  trace,
} from "../draw";

export const LINE = "#2b1a22";

/** Smooth noise from -1 to 1. */
export function noise(at: number, seed: number): number {
  const cell = Math.floor(at);
  const t = at - cell;
  const soft = t * t * (3 - 2 * t);
  return (
    (scatter(seed + cell) * (1 - soft) + scatter(seed + cell + 1) * soft) * 2 -
    1
  );
}

/** A tear in the edge: which side, how far along it, how deep and how wide. */
type Rip = readonly [side: number, share: number, deep: number, wide: number];

const RIPS: readonly Rip[] = [
  [0, 0.17, 34, 15],
  [0, 0.71, 52, 20],
  [1, 0.76, 40, 18],
  [2, 0.3, 58, 20],
  [2, 0.62, 26, 13],
  [3, 0.24, 44, 18],
  [0, 0.93, 22, 26],
  [2, 0.88, 30, 30],
];

/**
 * The worn outline of a sheet, clockwise from the top left. Without rips it is
 * whole. `cut` is how much of each side is left out at the corners.
 */
export function edge(
  [left, top]: Point,
  [right, bottom]: Point,
  rips: readonly Rip[] = [],
  seed = 0,
  cut = 0,
): Point[] {
  const corners: readonly Point[] = [
    [left, top],
    [right, top],
    [right, bottom],
    [left, bottom],
  ];
  const inward: readonly Point[] = [
    [0, 1],
    [-1, 0],
    [0, -1],
    [1, 0],
  ];
  const points: Point[] = [];
  corners.forEach(([x, y], side) => {
    const [endX, endY] = corners[(side + 1) % 4] as Point;
    const length = Math.hypot(endX - x, endY - y);
    const [inX, inY] = inward[side] as Point;
    for (let along = cut; along < length - cut; along += 6) {
      let depth =
        9 +
        noise(along / 70, seed + side * 90 + 4) * 9 +
        noise(along / 17, seed + side * 90 + 44) * 4.5 +
        noise(along / 6, seed + side * 90 + 400) * 1.8;
      // Worn round at the corners.
      const corner = Math.min(along, length - along);
      if (corner < 34) depth += ((34 - corner) / 34) ** 2 * 20;
      for (const [on, share, deep, wide] of rips) {
        const away =
          Math.abs(along - share * length + noise(along / 9, 7) * 3) / wide;
        if (on === side && away < 1) depth += deep * (1 - away) ** 1.25;
      }
      points.push([
        x + ((endX - x) * along) / length + inX * depth,
        y + ((endY - y) * along) / length + inY * depth,
      ]);
    }
  });
  return points;
}

export function blob(
  context: Context,
  [x, y]: Point,
  rx: number,
  ry: number,
  seed: number,
  color: string,
): void {
  const points = Array.from({ length: 60 }, (_, index): Point => {
    const angle = (index / 60) * Math.PI * 2;
    const far =
      1 +
      Math.sin(angle * 3 + seed) * 0.09 +
      Math.sin(angle * 5 + seed * 2) * 0.07 +
      Math.sin(angle * 8 + seed * 3) * 0.03;
    return [x + Math.cos(angle) * rx * far, y + Math.sin(angle) * ry * far];
  });
  trace(context, points, true);
  context.fillStyle = color;
  context.fill();
}

function burn(context: Context, at: Point, size: number, seed: number): void {
  blob(context, at, size * 1.35, size * 1.35, seed, "rgba(150,88,40,.45)");
  blob(context, at, size * 1.08, size * 1.08, seed + 0.4, "#8a5230");
  blob(context, at, size * 0.86, size * 0.86, seed + 0.8, "#4e2c25");
}

/** Each has a place, a size and a number for its shape. */
const HOLES = [
  [262, 88, 9, 1],
  [252, 588, 12, 4],
  [1000, 78, 7, 2],
] as const;

function drawDirt(context: Context): void {
  // Damp and dirt.
  blob(context, [330, 470], 150, 74, 1, "rgba(190,136,72,.2)");
  blob(context, [350, 484], 92, 44, 2.2, "rgba(190,136,72,.18)");
  blob(context, [760, 170], 170, 78, 3, "rgba(255,236,186,.32)");
  blob(context, [560, 390], 190, 80, 5, "rgba(255,236,186,.28)");
  blob(context, [930, 500], 120, 60, 7, "rgba(178,120,64,.2)");
  for (let index = 0; index < 150; index++) {
    const at: Point = [
      scatter(index + 0.3) * WIDTH,
      scatter(index + 500.7) * HEIGHT,
    ];
    fillCircle(
      context,
      at,
      0.8 + scatter(index + 90) * 1.7,
      "rgba(120,72,36,.3)",
    );
  }
  // A mug stood here once.
  isolated(context, () => {
    context.strokeStyle = "rgba(140,82,38,.3)";
    context.lineCap = "round";
    for (const [radius, width, from, to] of [
      [53, 7, 0.4, 5.6],
      [47, 2.5, 1.2, 6.6],
      [58, 2, 3, 5],
    ] as const) {
      context.lineWidth = width;
      context.beginPath();
      context.arc(596, 548, radius, from, to);
      context.stroke();
    }
  });
}

function drawFolds(context: Context): void {
  // It was folded for years.
  for (const [index, x] of [
    WIDTH * 0.255,
    WIDTH * 0.5,
    WIDTH * 0.752,
  ].entries()) {
    const line = (shift: number) =>
      Array.from(
        { length: 40 },
        (_, n): Point => [
          x + shift + noise(n / 4, index * 50 + 9) * 3,
          (n / 39) * HEIGHT,
        ],
      );
    context.beginPath();
    const fold = [...line(0), ...line(index % 2 ? -30 : 30).reverse()];
    trace(context, fold, true);
    context.fillStyle = "rgba(150,96,48,.13)";
    context.fill();
    context.lineWidth = 2;
    context.strokeStyle = "rgba(128,78,40,.42)";
    trace(context, line(0));
    context.stroke();
    context.strokeStyle = "rgba(255,240,200,.6)";
    trace(context, line(index % 2 ? 2 : -2));
    context.stroke();
  }
  const across = (shift: number) =>
    Array.from(
      { length: 80 },
      (_, n): Point => [
        (n / 79) * WIDTH,
        HEIGHT * 0.512 + shift + noise(n / 5, 71) * 3,
      ],
    );
  context.lineWidth = 2;
  context.strokeStyle = "rgba(128,78,40,.36)";
  trace(context, across(0));
  context.stroke();
  context.strokeStyle = "rgba(255,240,200,.5)";
  trace(context, across(2));
  context.stroke();
}

/** The old paper, painted in flat shades with a dark outline like everything else. */
export function drawPaper(context: Context): void {
  const outline = edge([20, 34], [WIDTH - 20, HEIGHT - 20], RIPS);
  isolated(context, () => {
    context.shadowColor = "rgba(8,8,24,.55)";
    context.shadowBlur = 26;
    context.shadowOffsetY = 20;
    trace(context, outline, true);
    context.fillStyle = "#c08c4c";
    context.fill();
  });
  isolated(context, () => {
    trace(context, outline, true);
    context.clip();
    context.fillStyle = "#c4924f";
    context.fillRect(0, 0, WIDTH, HEIGHT);
    // Lighter towards the middle, in steps.
    const steps = [
      [17, "#d3a562"],
      [33, "#dfb777"],
      [58, "#e8c68a"],
    ] as const;
    for (const [inset, color] of steps) {
      const inner = outline.map(([x, y], index): Point => {
        const far = inset + noise(index / 9, inset) * inset * 0.42;
        const [towardX, towardY] = [WIDTH / 2 - x, HEIGHT / 2 - y];
        return [
          x + Math.max(-far, Math.min(far, towardX)),
          y + Math.max(-far, Math.min(far, towardY)),
        ];
      });
      trace(context, inner, true);
      context.fillStyle = color;
      context.fill();
    }
    drawDirt(context);
    drawFolds(context);
    burn(context, [WIDTH - 22, HEIGHT - 20], 62, 2);
    burn(context, [26, 40], 46, 5);
    burn(context, [WIDTH * 0.585, 30], 30, 8);
    burn(context, [18, 470], 26, 3);
    for (const [x, y, size, seed] of HOLES)
      burn(context, [x, y], size * 1.7, seed);
  });
  // Holes go through to whatever lies under the map.
  for (const [x, y, size, seed] of HOLES) {
    isolated(context, () => {
      context.globalCompositeOperation = "destination-out";
      blob(context, [x, y], size, size * 0.85, seed + 2, "#000");
    });
    context.lineWidth = 3;
    context.strokeStyle = LINE;
    context.stroke();
  }
  trace(context, outline, true);
  context.lineJoin = "round";
  context.lineWidth = 5;
  context.strokeStyle = LINE;
  context.stroke();
}

/** Rolls up the corner at the bottom left. Call it last, so nothing lies on it. */
export function drawCurl(context: Context): void {
  isolated(context, () => {
    context.lineJoin = "round";
    context.lineWidth = 5;
    context.strokeStyle = LINE;
    context.globalCompositeOperation = "destination-out";
    context.beginPath();
    context.moveTo(0, HEIGHT - 122);
    context.lineTo(28, HEIGHT - 116);
    context.quadraticCurveTo(74, HEIGHT - 84, 146, HEIGHT - 30);
    context.lineTo(150, HEIGHT);
    context.lineTo(0, HEIGHT);
    context.fill();
    context.globalCompositeOperation = "source-over";
    const roll = () => {
      context.beginPath();
      context.moveTo(27, HEIGHT - 118);
      context.quadraticCurveTo(80, HEIGHT - 128, 106, HEIGHT - 104);
      context.quadraticCurveTo(134, HEIGHT - 76, 147, HEIGHT - 29);
      context.quadraticCurveTo(84, HEIGHT - 58, 27, HEIGHT - 118);
    };
    roll();
    context.fillStyle = "#b07c41";
    context.fill();
    isolated(context, () => {
      context.clip();
      blob(context, [92, HEIGHT - 104], 48, 22, 1, "#cf9f5e");
      blob(context, [66, HEIGHT - 52], 62, 20, 1, "#8f5f33");
    });
    roll();
    context.stroke();
  });
}

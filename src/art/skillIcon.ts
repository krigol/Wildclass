import { create } from "../dom";
import type { Shape, Skill, SpellClass } from "../skill";
import {
  type Context,
  DEGREE,
  fillCircle,
  isolated,
  type Point,
  place,
  pointAt,
  trace,
} from "./draw";
import { type ImageName, loadImages } from "./images";
import { drawSword } from "./slime/swords";

/** Icons are drawn on squares of this size, and every number here fits them. */
const SIZE = 160;
const MIDDLE: Point = [80, 80];
const LIGHT = "rgba(255,255,255,.85)";
const GLOW = "rgba(255,255,255,.35)";

/** The painting that stands for a type, and its width compared to its size. */
const PAINTINGS: Readonly<
  Record<Exclude<SpellClass, "physical">, readonly [ImageName, number]>
> = {
  fire: ["flame", 0.78],
  frost: ["shard", 0.42],
  storm: ["bolt", 0.52],
  nature: ["leaf-right", 0.68],
  shadow: ["smoke", 0.95],
  holy: ["sun-rays", 1.1],
};

/** Draws one type's sign around a point. 0 degrees is upright. */
type DrawSign = (at: Point, size: number, degrees?: number) => void;

/** Draws one type's sign around a point. It needs the paintings to be loaded. */
export function drawSign(
  context: Context,
  type: SpellClass,
  at: Point,
  size: number,
  degrees = 0,
): void {
  if (type === "holy") fillCircle(context, at, size * 0.32, "#fff3b8");
  if (type !== "physical") {
    const [name, width] = PAINTINGS[type];
    place(context, name, at, size * width, { rotation: degrees });
    return;
  }
  isolated(context, () => {
    context.translate(...at);
    context.rotate(degrees * DEGREE);
    context.translate(0, size * 0.3);
    drawSword(context, size * 0.8, size * 0.22);
  });
}

function drawLine(
  context: Context,
  points: readonly Point[],
  width: number,
  color: string,
): void {
  context.lineCap = "round";
  context.lineJoin = "round";
  context.strokeStyle = color;
  context.lineWidth = width;
  trace(context, points);
  context.stroke();
}

/** How each shape arranges the signs. `sign(0)` is the strongest type. */
const ARRANGEMENTS: Readonly<
  Record<Shape, (context: Context, sign: (index: number) => DrawSign) => void>
> = {
  bolt: (context, sign) => {
    for (const [x, y, length] of [
      [34, 92, 26],
      [50, 110, 36],
      [68, 126, 26],
    ] as const) {
      drawLine(
        context,
        [
          [x, y],
          [x - length * 0.7, y + length * 0.7],
        ],
        7,
        LIGHT,
      );
    }
    sign(1)([62, 98], 62, 45);
    sign(0)([94, 66], 104, 45);
  },
  beam: (context, sign) => {
    const line: readonly Point[] = [
      [48, 112],
      [150, 10],
    ];
    drawLine(context, line, 46, GLOW);
    drawLine(context, line, 22, LIGHT);
    sign(1)([112, 48], 56, 45);
    sign(0)([52, 108], 92, 45);
  },
  burst: (context, sign) => {
    const star = Array.from({ length: 24 }, (_, index) =>
      pointAt(MIDDLE, index * 15, index % 2 ? 44 : 76),
    );
    context.fillStyle = GLOW;
    trace(context, star, true);
    context.fill();
    for (const index of [0, 1, 2]) {
      const degrees = index * 120;
      sign(index)(pointAt(MIDDLE, degrees, 38), 68, degrees);
    }
  },
  rain: (context, sign) => {
    const drops = [
      [36, 70],
      [80, 104],
      [124, 60],
    ] as const;
    drops.forEach(([x, y], index) => {
      for (const side of [-9, 9]) {
        drawLine(
          context,
          [
            [x + side, y - 34],
            [x + side, y - 58],
          ],
          5,
          LIGHT,
        );
      }
      sign(index)([x, y], 64, 180);
    });
  },
  slash: (context, sign) => {
    context.fillStyle = LIGHT;
    context.beginPath();
    context.moveTo(16, 126);
    context.quadraticCurveTo(128, 146, 142, 18);
    context.quadraticCurveTo(108, 112, 16, 126);
    context.fill();
    sign(1)([110, 112], 58, 45);
    sign(0)([68, 70], 104, 45);
  },
  shield: (context, sign) => {
    place(context, "shield", MIDDLE, 126);
    sign(1)([108, 112], 50);
    sign(0)([80, 74], 74);
  },
  summon: (context, sign) => {
    for (const [width, color] of [
      [16, GLOW],
      [6, LIGHT],
    ] as const) {
      context.strokeStyle = color;
      context.lineWidth = width;
      context.beginPath();
      context.ellipse(80, 126, 62, 18, 0, 0, Math.PI * 2);
      context.stroke();
    }
    sign(1)([124, 84], 50, 12);
    sign(2)([36, 84], 50, -12);
    sign(0)([80, 74], 100);
  },
};

/** Shapes that show one big sign get more only if the skill has more types. */
const REPEATS: ReadonlySet<Shape> = new Set(["burst", "rain"]);

function drawIcon(context: Context, { types, shape }: Skill): void {
  ARRANGEMENTS[shape](context, (index) => {
    const type = REPEATS.has(shape)
      ? types[index % types.length]
      : types[index];
    return (at, size, degrees) => {
      if (type) drawSign(context, type, at, size, degrees);
    };
  });
}

/** A picture of what a skill does. It stays empty if the paintings can't load. */
export function skillIcon(skill: Skill): HTMLCanvasElement {
  const canvas = create("canvas", "");
  canvas.width = SIZE;
  canvas.height = SIZE;
  canvas.ariaHidden = "true";
  const context = canvas.getContext("2d");
  if (context) {
    context.imageSmoothingQuality = "high";
    // The fight scene reports it when the paintings can't be loaded.
    void loadImages().then(
      () => drawIcon(context, skill),
      () => {},
    );
  }
  return canvas;
}

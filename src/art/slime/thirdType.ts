import type { SpellClass } from "../../skill";
import { mix, type Point, place, scatter } from "../draw";
import type { Body } from "./body";
import { drawFireOrb, drawImp, drawStormCloud } from "./orbs";
import { beside, type Slime } from "./parts";

export interface ThirdType {
  /** The angles it needs, so that the second type leaves them free. */
  readonly taken: (body: Body) => readonly number[];
  readonly behind?: (slime: Slime) => void;
  readonly inFront?: (slime: Slime) => void;
}

/** Snow whirls around the body in three loops. */
function drawWhirl(
  { context, body, time }: Slime,
  half: "behind" | "in front",
): void {
  const { radius, face, head, bottom, belly } = body;
  const near = half === "in front";
  const middle = (body.left + body.right) / 2;
  const halfWidth = (body.right - body.left) / 2;
  const faceTop = face.middle[1] - face.height;
  const low = bottom - radius * 0.12;
  const belowFace = face.middle[1] + face.height * 1.55;
  const loops = [
    { y: low, width: halfWidth * 1.08 + 30, share: 0.2 },
    {
      y: Math.min(low - radius * 0.34, Math.max(belly.middle[1], belowFace)),
      width: halfWidth * 1.16 + 34,
      share: 0.19,
    },
    {
      y: (head + faceTop) / 2 - radius * 0.12,
      width: halfWidth * 0.98 + 30,
      share: 0.17,
    },
  ];
  const from = near ? 0 : Math.PI;
  const to = from + Math.PI;

  context.lineCap = "butt";
  loops.forEach(({ y, width, share }, loop) => {
    // The highest loop would cross the face, so only its far half is drawn.
    if (near && loop === 2) return;
    const height = width * share;
    const turn = time * 2.2 + loop * 2.1;

    for (const [color, isEdge] of [
      ["rgba(96,170,228,.6)", true],
      ["rgba(240,251,255,.96)", false],
    ] as const) {
      context.strokeStyle = color;
      for (let strand = 0; strand < 3; strand++) {
        const size = 1 - strand * 0.09;
        const strandY = y + (strand - 1) * radius * 0.085;
        const on = (angle: number): Point => [
          middle + Math.cos(angle) * width * size,
          strandY +
            Math.sin(angle) * height * size +
            Math.cos(angle) * radius * 0.07,
        ];
        for (let index = 0; index < 30; index++) {
          const start = mix(from, to, index / 30);
          const end = mix(from, to, (index + 1.15) / 30);
          const thick =
            0.5 + 0.5 * Math.sin(start * 2 - turn * 2 + strand * 1.7);
          if (thick < 0.12) continue;
          const base = 0.095 * thick * (strand === 1 ? 1.2 : 0.6);
          context.lineWidth = radius * (isEdge ? base + 0.012 : base * 0.72);
          context.beginPath();
          context.moveTo(...on(start));
          context.lineTo(...on(end));
          context.stroke();
        }
      }
    }

    for (let index = 0; index < 7; index++) {
      const angle =
        ((index / 7) * Math.PI * 2 + turn * 0.8 + loop) % (Math.PI * 2);
      if (angle < Math.PI !== near) continue;
      const seed = index + loop * 7;
      const flake: Point = [
        middle +
          Math.cos(angle) * width * (1.02 + scatter(index * 3 + loop) * 0.12),
        y +
          Math.sin(angle) * height -
          radius * (scatter(index * 5 + loop) - 0.5) * 0.34,
      ];
      const size = radius * (0.1 + scatter(seed) * 0.13) * 2;
      place(context, "snowflake", flake, size, { rotation: angle * 90 });
    }
  });
}

/** How each type looks as the third strongest one: always one kind of prop. */
export const THIRD_TYPES: Readonly<Record<SpellClass, ThirdType>> = {
  frost: {
    taken: () => [],
    behind: (slime) => drawWhirl(slime, "behind"),
    inFront: (slime) => drawWhirl(slime, "in front"),
  },
  fire: {
    taken: ({ side }) => (side ? [-side, 0, side] : [-62, 62]),
    inFront: (slime) => {
      const { context, body, time } = slime;
      const { side } = body;
      const orbs = [
        { angle: -(side ?? 64), width: 0.5, distance: 0.36 },
        { angle: side ?? 64, width: 0.56, distance: 0.36 },
        {
          angle: side ? 0 : 14,
          width: 0.36,
          distance: side ? 0.5 : 0.34,
        },
      ];
      orbs.forEach(({ angle, width, distance }, index) => {
        const bob = Math.sin(time * 1.7 + index * 2) * 8;
        const at = beside(slime, angle, body.radius * distance + bob);
        drawFireOrb(context, at, body.radius * width, time, index);
      });
    },
  },
  storm: {
    taken: ({ side = 60 }) => [-side, side],
    inFront: (slime) => {
      const { context, body, time } = slime;
      const side = body.side ?? 60;
      for (const angle of [-side, side]) {
        const [x, y] = beside(slime, angle, body.radius * 0.4);
        const at: Point = [x, y + Math.sin(time * 1.6 + angle) * 6];
        drawStormCloud(context, at, body.radius * 0.82, angle > 0, time);
      }
    },
  },
  nature: {
    taken: () => [],
    // It sits at the brow, always on the body, so it never floats beside a head.
    inFront: ({ context, body, time }) => {
      const { middle, width, height } = body.face;
      const brow: Point = [middle[0] - width * 1.14, middle[1] - height * 2.3];
      const rotation = -10 + Math.sin(time * 1.6) * 2.5;
      place(context, "bloom", brow, body.radius * 0.76, { rotation });
    },
  },
  shadow: {
    taken: ({ side = 62 }) => [side],
    inFront: (slime) => {
      const { context, body, time } = slime;
      const [x, y] = beside(slime, body.side ?? 58, body.radius * 0.44);
      const at: Point = [
        x + Math.sin(time * 1.1) * 5,
        y + Math.sin(time * 1.7) * 8,
      ];
      drawImp(context, at, body.radius * 1.1);
    },
  },
  // The halo has two halves around the whole slime, so slime.ts draws it.
  holy: { taken: () => [0] },
  physical: {
    taken: () => [],
    inFront: ({ context, body }) => {
      const [x, y] = body.belly.middle;
      const { width } = body.belly;
      const at: Point = [
        x + width * 0.95,
        Math.min(y + width * 0.2, body.bottom - body.radius * 0.42),
      ];
      place(context, "shield", at, body.radius * 0.86, { rotation: 7 });
    },
  },
};

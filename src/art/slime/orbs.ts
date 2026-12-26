import {
  type Context,
  fillCircle,
  isolated,
  type Point,
  place,
  radial,
  scatter,
  trace,
} from "../draw";
import { imageOf } from "../images";

interface Flames {
  readonly color: string;
  readonly height: number;
  readonly width: number;
  /** Where each tongue stands, from -1 (left) to 1 (right). */
  readonly at: readonly number[];
}

/** From back to front: tall and dark, then shorter and hotter. */
const TONGUES: readonly Flames[] = [
  {
    color: "#ff9a1f",
    height: 1.62,
    width: 0.4,
    at: [-0.66, -0.2, 0.3, 0.74],
  },
  { color: "#ffc93a", height: 1.2, width: 0.36, at: [-0.46, 0.04, 0.52] },
  { color: "#fff2a0", height: 0.76, width: 0.3, at: [-0.24, 0.24] },
];

/** The fire inside the ball. `seed` makes each ball burn differently. */
function drawInnerFire(
  context: Context,
  [x, y]: Point,
  radius: number,
  time: number,
  seed: number,
): void {
  context.fillStyle = context.createRadialGradient(
    x,
    y + radius * 0.45,
    radius * 0.1,
    x,
    y + radius * 0.2,
    radius * 1.25,
  );
  for (const [position, color] of [
    [0, "#ffb52e"],
    [0.55, "#f4731a"],
    [1, "#c93a0c"],
  ] as const) {
    context.fillStyle.addColorStop(position, color);
  }
  context.fillRect(x - radius, y - radius, radius * 2, radius * 2);

  for (const { color, height, width, at } of TONGUES) {
    at.forEach((position, index) => {
      const flicker = 1 + Math.sin(time * 6 + position * 8 + seed * 2) * 0.1;
      const top = radius * height * (1 - Math.abs(position) * 0.32) * flicker;
      const lean =
        radius *
        (0.16 * (index % 2 ? -1 : 1) +
          Math.sin(time * 4.3 + position * 6 + seed) * 0.07);
      const half = radius * width;
      const middle = x + position * radius;
      const base = y + radius * 1.02;
      const tip = middle + lean;
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(middle - half, base);
      context.bezierCurveTo(
        middle - half * 1.15,
        base - top * 0.42,
        tip - half * 0.1,
        base - top * 0.55,
        tip,
        base - top,
      );
      context.bezierCurveTo(
        tip + half * 0.42,
        base - top * 0.62,
        middle + half * 1.2,
        base - top * 0.42,
        middle + half,
        base,
      );
      context.fill();
    });
  }

  for (let index = 0; index < 5; index++) {
    const rise = (time * 0.45 + scatter(index * 4 + seed * 3 + 2)) % 1;
    const bubble: Point = [
      x + (scatter(index * 7 + seed) - 0.5) * radius * 1.2,
      y + radius * (0.75 - rise * 1.5),
    ];
    const size = radius * (0.055 + scatter(index + seed) * 0.05);
    fillCircle(context, bubble, size, "rgba(255,244,170,.95)");
    context.strokeStyle = "rgba(214,74,8,.8)";
    context.lineWidth = radius * 0.035;
    context.stroke();
  }
}

/** A ball of fire, with flames on top and sparks flying off. */
export function drawFireOrb(
  context: Context,
  [x, y]: Point,
  width: number,
  time: number,
  seed: number,
): void {
  const image = imageOf("fire-orb");
  const height = (width * image.height) / image.width;
  const radius = width * 0.42;
  const ball: Point = [x, y + height / 2 - width * 0.5];
  const [, ballY] = ball;

  isolated(context, () => {
    fillCircle(
      context,
      ball,
      radius * 2,
      radial(context, ball, radius * 0.6, radius * 2, [
        [0, "rgba(255,190,60,.55)"],
        [1, "rgba(255,120,20,0)"],
      ]),
    );
    place(context, "fire-orb", [x, y], width);
    isolated(context, () => {
      context.beginPath();
      context.arc(...ball, radius, 0, Math.PI * 2);
      context.clip();
      drawInnerFire(context, ball, radius, time, seed);
    });

    // Light on the glass.
    context.strokeStyle = "rgba(255,226,130,.9)";
    context.lineWidth = radius * 0.07;
    context.beginPath();
    context.arc(...ball, radius * 0.88, 0.5, 1.9);
    context.stroke();
    context.strokeStyle = "#fffdf0";
    context.lineCap = "round";
    context.lineWidth = radius * 0.12;
    context.beginPath();
    context.arc(...ball, radius * 0.74, -2.75, -2.25);
    context.stroke();

    for (const [offsetX, offsetY, share, side] of [
      [-0.02, -0.86, 0.46, 1],
      [-0.42, -0.62, 0.3, -1],
      [0.42, -0.6, 0.32, 1],
    ] as const) {
      const size =
        width * share * (1 + Math.sin(time * 5 + offsetX * 9) * 0.07);
      isolated(context, () => {
        context.translate(
          x + offsetX * radius,
          ballY + offsetY * radius + radius * 0.12,
        );
        context.scale(side, 1);
        const lick = imageOf("flame-lick");
        context.drawImage(lick, -size * 0.3, -size, size * 0.6, size);
      });
    }

    for (let index = 0; index < 6; index++) {
      const rise = (time * 0.5 + scatter(index + seed * 7)) % 1;
      const spark: Point = [
        x + (scatter(index * 3 + seed) - 0.5) * width * 0.95,
        ballY - height * 0.25 - rise * width * 0.75,
      ];
      const size = width * 0.034 * (1.3 - rise);
      fillCircle(context, spark, size * 1.6, "#c93c06");
      fillCircle(context, spark, size, "#ffd65c");
    }
  });
}

/** Parts of circles that shape the cloud: middle, radius, start and end angle. */
type Roll = readonly [number, number, number, number, number];
const LIT_ROLLS: readonly Roll[] = [
  [2, 17, 15, -2.7, -0.9],
  [-22, 27, 11, -3, -1.2],
  [27, 26, 11, -2.1, -0.3],
  [-33, 43, 9, -3.3, -1.6],
  [36, 42, 8, -1.6, 0.2],
];
const SHADED_ROLLS: readonly Roll[] = [
  [-12, 42, 12, 0.5, 2.3],
  [12, 38, 14, 0.35, 2.2],
  [-28, 47, 9, 0.5, 2.2],
  [29, 46, 9, 0.6, 2.4],
  [3, 24, 9, 0.3, 1.9],
];

/** A thundercloud with rain and its own small bolt. */
export function drawStormCloud(
  context: Context,
  [x, y]: Point,
  width: number,
  flipped: boolean,
  time: number,
): void {
  const image = imageOf("storm-cloud");
  const height = (width * image.height) / image.width;
  isolated(context, () => {
    context.translate(x, y);
    // From here on, the cloud is 100 wide.
    const scale = width / 100;
    context.scale(flipped ? -scale : scale, scale);
    const top = -height / scale / 2;
    context.lineCap = "round";

    for (let index = 0; index < 7; index++) {
      if (index === 3) continue; // The bolt is there.
      const fall = (time * 0.9 + scatter(index * 2.1)) % 1;
      const dropX = -34 + index * 11.5;
      const dropY = 8 + fall * 34;
      context.globalAlpha = 1 - fall * 0.6;
      trace(context, [
        [dropX, dropY],
        [dropX - 2.4, dropY + 7],
      ]);
      context.strokeStyle = "#22407e";
      context.lineWidth = 3.4;
      context.stroke();
      context.strokeStyle = "#9fd0ff";
      context.lineWidth = 1.7;
      context.stroke();
    }
    context.globalAlpha = 1;

    context.fillStyle = radial(context, [2, 24], 0, 34, [
      [0, "rgba(255,224,70,.6)"],
      [1, "rgba(255,214,40,0)"],
    ]);
    context.fillRect(-40, -12, 84, 72);
    context.drawImage(image, -50, top, 100, -top * 2);

    const drawRolls = (
      rolls: readonly Roll[],
      color: string,
      thick: number,
    ) => {
      context.strokeStyle = color;
      context.lineWidth = thick;
      for (const [rollX, rollY, radius, from, to] of rolls) {
        context.beginPath();
        context.arc(rollX, top + rollY, radius, from, to);
        context.stroke();
      }
    };
    drawRolls(LIT_ROLLS, "rgba(168,204,255,.9)", 2.5);
    drawRolls(SHADED_ROLLS, "rgba(18,30,84,.6)", 2.6);

    // The bolt lights the cloud from below.
    context.fillStyle = radial(context, [0, top + 56], 0, 26, [
      [0, "rgba(255,232,120,.75)"],
      [1, "rgba(255,224,80,0)"],
    ]);
    context.beginPath();
    context.ellipse(0, top + 54, 24, 8, 0, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = "#fffde0";
    context.lineWidth = 2.2;
    context.lineJoin = "miter";
    trace(context, [
      [-1, top + 66],
      [-7, top + 77],
      [3, top + 77.5],
      [-5, top + 91],
    ]);
    context.stroke();

    for (const [sparkX, sparkY, size] of [
      [-21, 74, 2.3],
      [17, 84, 2.6],
      [-15, 93, 1.8],
      [22, 72, 1.7],
    ] as const) {
      const radius = size * (0.7 + 0.5 * Math.sin(time * 7 + sparkX));
      const spark: Point = [sparkX, top + sparkY];
      fillCircle(context, spark, radius + 1.2, "#8a5200");
      fillCircle(context, spark, radius, "#fff08a");
    }
  });
}

/** A scrap of living smoke with the grin of a rank 3 Shadow slime. */
export function drawImp(context: Context, [x, y]: Point, width: number): void {
  place(context, "smoke", [x, y], width);
  isolated(context, () => {
    context.translate(x - width * 0.05, y + width * 0.06);
    context.shadowColor = "#e58bff";
    context.shadowBlur = width * 0.1;
    // From here on, the smoke is 1 wide.
    context.scale(width, width);
    context.fillStyle = "#fdf6ff";
    for (const side of [-1, 1]) {
      context.beginPath();
      context.moveTo(side * 0.07, -0.05);
      context.quadraticCurveTo(side * 0.12, -0.17, side * 0.25, -0.17);
      context.quadraticCurveTo(side * 0.23, -0.02, side * 0.07, -0.05);
      context.fill();
    }
    context.beginPath();
    context.moveTo(-0.24, 0.05);
    context.quadraticCurveTo(0, 0.11, 0.24, 0.03);
    context.quadraticCurveTo(0.02, 0.31, -0.24, 0.05);
    context.fill();
    context.shadowBlur = 0;
    context.strokeStyle = "#3a1260";
    context.lineWidth = 0.014;
    for (let tooth = -3; tooth < 4; tooth++) {
      trace(context, [
        [tooth * 0.055, 0.05],
        [tooth * 0.05, 0.21],
      ]);
      context.stroke();
    }
  });
}

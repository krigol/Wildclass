import {
  type Context,
  DEGREE,
  fillCircle,
  isolated,
  mix,
  type Point,
  radial,
} from "../draw";

/** A twinkling star with four points. */
export function drawStar(
  context: Context,
  [x, y]: Point,
  radius: number,
  twinkle = 1,
): void {
  isolated(context, () => {
    context.translate(x, y);
    context.fillStyle = radial(context, [0, 0], 0, radius * 1.7, [
      [0, "rgba(255,240,150,.85)"],
      [1, "rgba(255,214,80,0)"],
    ]);
    context.fillRect(-radius * 2, -radius * 2, radius * 4, radius * 4);
    context.scale(twinkle, twinkle);
    context.lineJoin = "round";
    context.beginPath();
    context.moveTo(0, -radius);
    for (const [tipX, tipY] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ] as const) {
      context.quadraticCurveTo(0, 0, tipX * radius, tipY * radius);
    }
    context.closePath();
    context.strokeStyle = "#b06a00";
    context.lineWidth = 5;
    context.stroke();
    context.fillStyle = "#ffe978";
    context.fill();
    fillCircle(context, [0, 0], radius * 0.17, "#fffdf0");
  });
}

/** Direction and width in degrees, and the length compared to the others. */
export type Beam = readonly [degrees: number, width: number, length: number];

/** Soft beams from one point. They fade to nothing, so no edge is visible. */
export function drawBeams(
  context: Context,
  [x, y]: Point,
  length: number,
  strength: number,
  time: number,
  beams: readonly Beam[],
): void {
  isolated(context, () => {
    context.translate(x, y);
    beams.forEach(([degrees, width, share], index) => {
      const reach =
        length * share * (1 + Math.sin(time * 1.3 + index * 2.1) * 0.06);
      const glow =
        strength * (0.85 + Math.sin(time * 1.9 + index * 1.7) * 0.15);
      const middle = (degrees - 90) * DEGREE;
      // A wide soft beam with a narrow bright one inside.
      for (const [part, alpha] of [
        [1, 0.5],
        [0.45, 0.8],
      ] as const) {
        const half = (width * DEGREE * part) / 2;
        context.fillStyle = radial(context, [0, 0], 0, reach, [
          [0, `rgba(255,240,160,${glow * alpha})`],
          [0.35, `rgba(255,200,48,${glow * alpha})`],
          [1, "rgba(255,176,20,0)"],
        ]);
        context.beginPath();
        context.moveTo(0, 0);
        context.arc(0, 0, reach, middle - half, middle + half);
        context.closePath();
        context.fill();
      }
    });
  });
}

interface Halo {
  readonly middle: Point;
  readonly radiusX: number;
  readonly radiusY: number;
  readonly width: number;
}

/** Half of a golden ring, so that a head fits between the two halves. */
export function drawHalo(
  context: Context,
  { middle: [x, y], radiusX, radiusY, width }: Halo,
  half: "back" | "front",
): void {
  const from = half === "back" ? Math.PI : 0;
  const to = from + Math.PI;
  const on = (angle: number): Point => [
    x + Math.cos(angle) * radiusX,
    y + Math.sin(angle) * radiusY,
  ];
  const band = (
    color: string,
    thickness: number,
    raised = 0,
    start = from,
    end = to,
  ) => {
    context.strokeStyle = color;
    context.lineWidth = width * thickness;
    context.beginPath();
    context.ellipse(x, y - width * raised, radiusX, radiusY, 0, start, end);
    context.stroke();
  };

  isolated(context, () => {
    context.lineCap = "butt";
    isolated(context, () => {
      context.globalAlpha = 0.3;
      band("#ffd95e", 3.2);
    });
    band("#7d4700", 1.6);
    const shades = 48;
    for (let index = 0; index < shades; index++) {
      const start = mix(from, to, index / shades);
      const end = mix(from, to, (index + 1.25) / shades);
      const light = 0.5 + 0.5 * Math.sin(start * 3 + 1.1);
      const [red, green, blue] = [
        Math.floor(226 + 29 * light),
        Math.floor(158 + 58 * light),
        Math.floor(20 + 62 * light),
      ];
      const color = `rgb(${red},${green},${blue})`;
      band(color, 1.08, 0, start, Math.min(end, to));
    }
    band("#fff6b8", 0.2, 0.33);
    band("rgba(150,84,0,.75)", 0.13, -0.34);

    const marks = 18;
    for (let index = 0; index < marks; index++) {
      const [markX, markY] = on(mix(from, to, (index + 0.5) / marks));
      if (index % 6 === 3) {
        fillCircle(context, [markX, markY], width * 0.5, "#7d4700");
        fillCircle(context, [markX, markY], width * 0.35, "#fffbe6");
        fillCircle(
          context,
          [markX + width * 0.09, markY + width * 0.1],
          width * 0.17,
          "#ffd34d",
        );
      } else {
        context.strokeStyle = "rgba(140,78,0,.8)";
        context.lineWidth = width * 0.13;
        context.beginPath();
        context.moveTo(markX - width * 0.24, markY + width * 0.2);
        context.quadraticCurveTo(
          markX,
          markY - width * 0.34,
          markX + width * 0.24,
          markY + width * 0.2,
        );
        context.stroke();
      }
    }
    if (half === "front") {
      for (const [angle, size] of [
        [0.5, 1.5],
        [2.5, 1.15],
      ] as const) {
        const [starX, starY] = on(angle);
        drawStar(context, [starX, starY - width * 0.2], width * size);
      }
    }
  });
}

export function twinkleOf(time: number, index: number): number {
  return 0.82 + Math.sin(time * 2.4 + index * 1.9) * 0.18;
}

/** Thin rays around a point. */
export function drawRay(
  context: Context,
  [startX, startY]: Point,
  [endX, endY]: Point,
  width: number,
  color: string,
  end: string,
): void {
  const gradient = context.createLinearGradient(startX, startY, endX, endY);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, end);
  context.strokeStyle = gradient;
  context.lineWidth = width;
  context.lineCap = "round";
  context.beginPath();
  context.moveTo(startX, startY);
  context.lineTo(endX, endY);
  context.stroke();
}

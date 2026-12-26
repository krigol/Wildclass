import type { SpellClass } from "../../skill";
import {
  type Context,
  fillCircle,
  isolated,
  newLayer,
  type Point,
  place,
  placeByHeight,
  pointAt,
  radial,
  scatter,
} from "../draw";
import { type ImageName, imageOf } from "../images";
import { type Body, edge, outside, PAINTING } from "./body";
import { type Beam, drawBeams, drawRay, drawStar, twinkleOf } from "./halo";
import { drawLightning } from "./lightning";
import {
  drawBlossom,
  drawIce,
  grow,
  growLeaf,
  placeBeside,
  type Slime,
} from "./parts";
import { drawSwordWings } from "./swords";

export interface SecondType {
  /** Behind and around the body. It leaves room at the angles of the third type. */
  readonly behind?: (slime: Slime, taken: readonly number[]) => void;
  /** Painted on the body. It is cut to the outline and kept off the face. */
  readonly painted?: (context: Context, body: Body) => void;
  readonly inFront?: (slime: Slime) => void;
}

/** Calls `draw` for every angle that the third type doesn't need. */
function around(
  angles: readonly number[],
  taken: readonly number[],
  draw: (angle: number, index: number) => void,
): void {
  angles.forEach((angle, index) => {
    if (taken.every((other) => Math.abs(other - angle) >= 27)) {
      draw(angle, index);
    }
  });
}

/** Floating ice stones: angle, distance from the body and width. */
const GEMS = [
  [-104, 42, 44],
  [-76, 62, 66],
  [-49, 44, 50],
  [-24, 58, 40],
  [24, 60, 42],
  [49, 42, 58],
  [76, 66, 68],
  [104, 40, 46],
] as const;
const GEM_IMAGES: readonly ImageName[] = [
  "gem-1",
  "gem-2",
  "gem-3",
  "gem-4",
  "gem-5",
];

const frost: SecondType = {
  behind: (slime, taken) => {
    around(
      GEMS.map(([angle]) => angle),
      taken,
      (angle, index) => {
        const [, distance, width] = GEMS[index] ?? GEMS[0];
        const bob = Math.sin(slime.time * 1.5 + index * 1.9) * 7;
        const image = GEM_IMAGES[index % GEM_IMAGES.length] ?? "gem-1";
        placeBeside(slime, image, angle, distance + bob, width, {
          stretch: 1.45,
          rotation: angle * 0.55,
        });
      },
    );
  },
  painted: (context, { belly, face, middle, radius }) => {
    const [x, y] = belly.middle;
    const { width } = belly;
    const brow: Point = [
      middle[0] + radius * 0.72,
      face.middle[1] - face.height * 2.2,
    ];
    drawIce(context, [x - width * 0.82, y + width * 0.12], width * 0.68, 3);
    drawIce(context, brow, width * 0.48, 8, 0.4);
    drawIce(
      context,
      [x + width * 0.72, y + width * 0.34],
      width * 0.42,
      14,
      0.9,
    );
  },
};

const fire: SecondType = {
  behind: ({ context, body, time }) => {
    const width = (body.right - body.left) * 1.24;
    const height = body.bottom - body.head;
    const sway = Math.sin(time * 4) * 0.03;
    const image = imageOf("flame-wide");
    isolated(context, () => {
      context.translate((body.left + body.right) / 2, body.bottom);
      context.transform(1, 0, sway, 1, 0, 0);
      context.globalAlpha = 0.62;
      context.drawImage(
        image,
        -width / 2,
        -height * 1.14,
        width,
        height * 1.16,
      );
      context.transform(1, 0, -sway * 2.4, 1, 0, 0);
      context.globalAlpha = 0.8;
      context.scale(-1, 1);
      context.drawImage(
        image,
        -width * 0.48,
        -height * 0.78,
        width * 0.96,
        height * 0.8,
      );
    });
  },
  painted: (context, { bottom, head }) => {
    const height = (bottom - head) * 0.17;
    const top = bottom - height;
    // Waves of heat rise from below: red, orange, then yellow.
    for (const [offset, color, size, waves] of [
      [0, "rgba(250,100,26,.88)", 1, 7],
      [0.36, "rgba(255,166,40,.9)", 0.9, 8],
      [0.68, "rgba(255,232,120,.85)", 0.8, 9],
    ] as const) {
      const wave = PAINTING / waves;
      const y = top + height * offset;
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(0, PAINTING);
      context.lineTo(0, y);
      for (let index = 0; index < waves; index++) {
        const lower = index % 2 ? height * 0.18 : 0;
        const x = wave * (index + 0.5);
        context.arc(x, y + lower, wave * 0.52 * size, Math.PI, 0);
      }
      context.lineTo(PAINTING, PAINTING);
      context.fill();
    }
  },
  inFront: ({ context, body, time }) => {
    const { middle, width } = body.belly;
    const sway = Math.sin(time * 5) * 4;
    for (const [offset, size, flipped, side] of [
      [-1, 0.58, false, 1],
      [1, 0.66, true, -1],
      [-0.5, 0.3, true, -1],
      [0.45, 0.27, false, 1],
    ] as const) {
      const foot: Point = [middle[0] + width * offset, body.bottom + 4];
      place(context, "flame-lick", foot, width * size, {
        alpha: 0.6,
        flipped,
        standing: true,
        rotation: sway * side,
      });
    }
  },
};

/** Lightning changes its shape a few times a second. */
const flickerOf = (time: number) => Math.floor(time * 2.5) % 4;

const storm: SecondType = {
  behind: ({ context, body, time }, taken) => {
    around([-66, -30, 30, 66], taken, (angle, index) => {
      const length = [92, 64, 72, 96][index] ?? 0;
      const bend = index % 2 ? 15 : -13;
      drawLightning(context, {
        way: [
          pointAt(body.middle, angle, edge(body, angle) - 34),
          pointAt(body.middle, angle + bend, outside(body, angle) + length),
        ],
        width: 10,
        seed: index * 7 + flickerOf(time) * 13 + 1,
        forks: 2,
      });
    });
  },
  // Two long strikes run over the whole body and around the face.
  inFront: ({ context, body, time }) => {
    const { head, bottom, left, right, radius } = body;
    const [middleX] = body.middle;
    const [bellyX, bellyY] = body.belly.middle;
    const { width } = body.belly;
    const [faceX, faceY] = body.face.middle;
    const faceTop = faceY - body.face.height;
    const besideFace = Math.min(
      faceX - body.face.width - 16,
      middleX - radius * 0.62,
    );
    const flicker = flickerOf(time) * 17;
    drawLightning(context, {
      way: [
        [middleX - radius * 0.1, head - 42],
        [middleX - radius * 0.42, head + (faceTop - head) * 0.45],
        [besideFace, faceY - body.face.height * 0.2],
        [besideFace - 6, faceY + body.face.height * 1.7],
        [Math.max(left - 34, besideFace - radius * 0.7), bellyY + width * 0.5],
      ],
      width: 13,
      seed: 3 + flicker,
      forks: 2,
      jag: 0.75,
    });
    drawLightning(context, {
      way: [
        [Math.min(right + 44, bellyX + width * 1.75), faceY + body.face.height],
        [bellyX + width * 0.8, faceY + body.face.height * 1.95],
        [bellyX - width * 0.05, bellyY + width * 0.2],
        [bellyX - width * 0.5, bottom - width * 0.18],
      ],
      width: 14,
      seed: 11 + flicker,
      forks: 3,
      jag: 0.8,
    });
  },
};

/** The vine hangs across the belly, just below the face. */
function vineOf({ belly, face, bottom }: Body) {
  const [x, y] = belly.middle;
  const top = face.middle[1] + face.height * 1.02;
  const lowest = Math.min(y + belly.width * 0.62, bottom - 34);
  return {
    x,
    top,
    width: belly.width * 2.35,
    height: Math.max(belly.width * 0.95, lowest - top),
  };
}

const LEAVES = [
  [-100, 84],
  [-78, 118],
  [-56, 102],
  [-34, 86],
  [34, 90],
  [56, 108],
  [78, 120],
  [100, 82],
] as const;

const nature: SecondType = {
  behind: (slime, taken) => {
    around(
      LEAVES.map(([angle]) => angle),
      taken,
      (angle, index) => {
        const [, length] = LEAVES[index] ?? LEAVES[0];
        const sway = Math.sin(slime.time * 2 + index) * 0.06;
        growLeaf(slime, angle, (length * slime.body.radius) / 165, sway);
      },
    );
  },
  painted: (context, body) => {
    const { x, top, width, height } = vineOf(body);
    const image = imageOf("vine-loop");
    context.drawImage(image, x - width / 2, top, width, height);
  },
  inFront: ({ context, body }) => {
    const { radius } = body;
    const onHead = pointAt(body.middle, 27, edge(body, 27) - radius * 0.13);
    drawBlossom(context, onHead, radius * 0.24, 20);
    // Two more hold the ends of the vine.
    const { x, top, width } = vineOf(body);
    const size = Math.min(radius * 0.29, body.belly.width * 0.34);
    for (const side of [-1, 1]) {
      const end: Point = [x + side * width * 0.4, top + width * 0.1];
      drawBlossom(context, end, size, side * 14);
    }
  },
};

const TENTACLES = [
  [-98, 120],
  [-73, 175],
  [-48, 140],
  [48, 150],
  [73, 170],
  [98, 115],
] as const;

const shadow: SecondType = {
  behind: (slime, taken) => {
    const { context, body, time } = slime;
    around(
      TENTACLES.map(([angle]) => angle),
      taken,
      (angle, index) => {
        const [, length] = TENTACLES[index] ?? TENTACLES[0];
        grow(slime, "tentacle", angle, (length * body.radius) / 160, {
          sink: 30,
          flipped: angle < 0,
          tilt: angle < 0 ? 10 : -10,
          sway: Math.sin(time * 1.6 + index * 1.3) * 0.12,
        });
      },
    );
    const y = body.bottom - body.radius * 0.5;
    const drift = (start: number) => Math.sin(time * 1.1 + start) * 7;
    place(context, "smoke", [body.left - 8 + drift(0), y], body.radius * 0.95, {
      alpha: 0.92,
    });
    place(context, "smoke", [body.right + 8 + drift(2), y], body.radius * 0.9, {
      alpha: 0.92,
      flipped: true,
    });
  },
  painted: (context, { belly }) => {
    const [x, y] = belly.middle;
    const { width } = belly;
    // Darkness rises over the belly in rolling edges.
    context.globalAlpha = 0.88;
    for (const [offset, color] of [
      [0, "#c02fc0"],
      [9, "#5a1b86"],
      [width * 0.34, "#33105c"],
    ] as const) {
      const top = y + width * 0.16 + offset;
      context.fillStyle = color;
      context.beginPath();
      for (let index = 0; index < 8; index++) {
        const rollX = x - width * 1.5 + index * width * 0.43;
        const rollY = top + width * (index % 2 ? 0.51 : 0.3);
        context.moveTo(rollX, rollY);
        context.arc(rollX, rollY, width * 0.36, 0, Math.PI * 2);
      }
      context.fill();
      context.fillRect(0, top + width * 0.4, PAINTING, PAINTING);
    }
    context.globalAlpha = 1;
    const left: Point = [x - width * 0.55, y + width * 0.9];
    const right: Point = [x + width * 0.62, y + width];
    placeByHeight(context, "tentacle", left, width * 1.05, 18);
    placeByHeight(context, "tentacle", right, width * 0.9, -20, true);
  },
  inFront: ({ context, body, time }) => {
    const { bottom, radius } = body;
    const [x] = body.middle;
    const left: Point = [
      x - radius * 0.95 + Math.sin(time) * 6,
      bottom - radius * 0.17,
    ];
    const right: Point = [
      x + radius * 0.98 - Math.sin(time * 0.9) * 6,
      bottom - radius * 0.15,
    ];
    place(context, "smoke", left, radius * 0.62, { alpha: 0.9 });
    place(context, "smoke", right, radius * 0.52, {
      alpha: 0.9,
      flipped: true,
    });
  },
};

const BACK_BEAMS: readonly Beam[] = [
  [-97, 5, 0.8],
  [-84, 9, 1],
  [-70, 4, 0.86],
  [-58, 12, 1.05],
  [-43, 5, 0.9],
  [-31, 9, 1.02],
  [-16, 4, 0.86],
  [-4, 11, 1.04],
  [10, 4, 0.9],
  [23, 9, 1.05],
  [37, 5, 0.86],
  [50, 12, 1.04],
  [65, 4, 0.9],
  [77, 9, 1],
  [92, 5, 0.84],
];
const CHEST_BEAMS: readonly Beam[] = [
  [-92, 9, 0.95],
  [-79, 4, 0.75],
  [-66, 10, 1.05],
  [-52, 4, 0.8],
  [-40, 8, 0.95],
  [40, 8, 0.95],
  [53, 4, 0.8],
  [67, 10, 1.05],
  [80, 4, 0.75],
  [93, 9, 0.95],
  [108, 5, 0.7],
  [122, 8, 0.72],
  [138, 4, 0.55],
  [155, 7, 0.5],
  [180, 6, 0.46],
  [-108, 5, 0.7],
  [-122, 8, 0.72],
  [-138, 4, 0.55],
  [-155, 7, 0.5],
  [-22, 6, 0.6],
  [-7, 8, 0.62],
  [9, 6, 0.6],
  [24, 7, 0.62],
];

let rayLayer: Context | undefined;

/** The rays from the chest are drawn apart, so the face can be cut out of them. */
function drawChestRays({ context, body, time }: Slime): void {
  rayLayer ??= newLayer(PAINTING, PAINTING);
  const layer = rayLayer;
  const { chest, face, radius } = body;
  const length = radius * 1.5;
  layer.clearRect(0, 0, PAINTING, PAINTING);
  drawBeams(layer, chest, length, 0.86, time, CHEST_BEAMS);
  for (let index = 0; index < 30; index++) {
    const angle = index * 12.4;
    const start = pointAt(chest, angle, radius * 0.225);
    const share = 0.3 + scatter(index * 2.3) * 0.35;
    const end = pointAt(chest, angle, length * share);
    drawRay(
      layer,
      start,
      end,
      2.4,
      "rgba(255,255,240,.95)",
      "rgba(255,236,150,0)",
    );
  }
  isolated(layer, () => {
    layer.globalCompositeOperation = "destination-out";
    layer.translate(...face.middle);
    layer.scale(face.width * 1.25, face.height * 1.45);
    fillCircle(
      layer,
      [0, 0],
      1,
      radial(layer, [0, 0], 0.72, 1, [
        [0, "#000"],
        [1, "rgba(0,0,0,0)"],
      ]),
    );
  });
  context.drawImage(layer.canvas, 0, 0);
}

function drawChestOrb({ context, body, time }: Slime): void {
  const radius = body.radius * 0.15;
  const { chest } = body;
  const [x, y] = chest;
  fillCircle(
    context,
    chest,
    radius * 2.9,
    radial(context, chest, 0, radius * 2.9, [
      [0, "rgba(255,250,214,.95)"],
      [0.4, "rgba(255,226,110,.6)"],
      [1, "rgba(255,210,70,0)"],
    ]),
  );
  const pulse = radius * (1 + Math.sin(time * 2.2) * 0.07);
  const shine = context.createRadialGradient(
    x - pulse * 0.25,
    y - pulse * 0.3,
    0,
    x,
    y,
    pulse,
  );
  shine.addColorStop(0, "#ffffff");
  shine.addColorStop(0.5, "#fff6c4");
  shine.addColorStop(1, "#ffcf3f");
  fillCircle(context, chest, pulse, shine);
  context.strokeStyle = "#c98200";
  context.lineWidth = 3;
  context.stroke();
  isolated(context, () => {
    context.strokeStyle = "rgba(255,236,150,.8)";
    context.lineWidth = 2.5;
    context.setLineDash([pulse * 0.5, pulse * 0.34]);
    context.lineDashOffset = time * 7;
    context.beginPath();
    context.arc(x, y, pulse * 1.5, 0, Math.PI * 2);
    context.stroke();
  });
}

const holy: SecondType = {
  behind: ({ context, body, time }) => {
    const { radius } = body;
    const middle: Point = [
      (body.left + body.right) / 2,
      body.middle[1] + radius * 0.15,
    ];
    context.fillStyle = radial(context, middle, radius * 0.4, radius * 1.7, [
      [0, "rgba(255,226,110,.75)"],
      [1, "rgba(255,214,84,0)"],
    ]);
    context.beginPath();
    context.arc(...middle, radius * 1.7, Math.PI * 0.93, Math.PI * 2.07);
    context.fill();
    for (let index = 0; index < 38; index++) {
      const angle = -97 + index * 5.2;
      const from = radius * (1.02 + scatter(index) * 0.2);
      const to = radius * (1.45 + scatter(index * 3) * 0.4);
      drawRay(
        context,
        pointAt(middle, angle, from),
        pointAt(middle, angle, to),
        2.6,
        "rgba(255,250,205,.9)",
        "rgba(255,190,40,0)",
      );
    }
    drawBeams(context, middle, radius * 2.05, 0.95, time, BACK_BEAMS);
  },
  inFront: (slime) => {
    const { context, body, time } = slime;
    const { radius, head, face, belly } = body;
    const [chestX, chestY] = body.chest;
    const [middleX] = body.middle;
    const [faceX, faceY] = face.middle;
    const [bellyX, bellyY] = belly.middle;
    drawChestRays(slime);
    drawChestOrb(slime);

    // Golden dust, but not on the face.
    for (let index = 0; index < 18; index++) {
      const angle = scatter(index * 3.7) * Math.PI * 2;
      const distance = radius * (0.45 + scatter(index * 5.9) * 1.05);
      const x = chestX + Math.cos(angle) * distance;
      const y =
        chestY -
        Math.abs(Math.sin(angle)) * distance +
        Math.sin(time * 1.2 + index) * 5;
      const fromFace = Math.hypot(
        (x - faceX) / (face.width * 1.2),
        (y - faceY) / (face.height * 1.4),
      );
      if (fromFace < 1) continue;
      fillCircle(context, [x, y], 4, "rgba(196,124,0,.75)");
      fillCircle(context, [x, y], 2.8, "#fff4b4");
    }

    const stars: readonly (readonly [...Point, size: number])[] = [
      [body.left + 6, faceY - face.height * 0.9, 21],
      [middleX + radius * 0.62, head + radius * 0.1, 24],
      [body.right - 2, faceY + face.height * 1.5, 18],
      [bellyX - belly.width * 0.62, faceY + face.height * 1.75, 22],
      [bellyX + belly.width * 0.52, bellyY + belly.width * 0.3, 17],
      [middleX - radius * 0.5, head + radius * 0.16, 14],
      [bellyX - belly.width * 1.28, bellyY + belly.width * 0.55, 15],
    ];
    stars.forEach(([x, y, size], index) => {
      const twinkle = twinkleOf(time, index);
      drawStar(context, [x, y], (size * radius) / 165, twinkle);
    });
  },
};

/** How each type looks as the second strongest one. */
export const SECOND_TYPES: Readonly<Record<SpellClass, SecondType>> = {
  frost,
  fire,
  storm,
  nature,
  shadow,
  holy,
  physical: { behind: drawSwordWings },
};

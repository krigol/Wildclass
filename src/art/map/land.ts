import {
  MAP_HEIGHT as HEIGHT,
  type Road,
  MAP_WIDTH as WIDTH,
} from "../../mapLayout";
import { type Context, isolated, type Point, scatter, trace } from "../draw";

const INK = "#7a4c2c";

type Doodle = (context: Context, seed: number) => void;

export function shape(
  context: Context,
  points: readonly Point[],
  fill: string,
): void {
  trace(context, points, true);
  context.fillStyle = fill;
  context.fill();
  context.stroke();
}
function strokes(
  context: Context,
  ...lines: readonly (readonly Point[])[]
): void {
  for (const line of lines) {
    trace(context, line);
    context.stroke();
  }
}

const pine: Doodle = (context) => {
  shape(
    context,
    [
      [-2.5, 0],
      [-2.5, -9],
      [2.5, -9],
      [2.5, 0],
    ],
    "#a87344",
  );
  shape(
    context,
    [
      [0, -42],
      [7, -29],
      [4, -29],
      [11, -18],
      [7, -18],
      [14, -7],
      [-14, -7],
      [-7, -18],
      [-11, -18],
      [-4, -29],
      [-7, -29],
    ],
    "#b9b06c",
  );
  isolated(context, () => {
    context.globalAlpha = 0.55;
    strokes(
      context,
      [
        [3, -31],
        [6, -27],
      ],
      [
        [4, -20],
        [9, -16],
      ],
      [
        [4, -11],
        [10, -9],
      ],
    );
  });
};
const oak: Doodle = (context) => {
  shape(
    context,
    [
      [-3, 0],
      [-2, -14],
      [3, -14],
      [4, 0],
    ],
    "#a87344",
  );
  context.beginPath();
  for (const [x, y, r, a, b] of [
    [-9, -19, 9, 1.4, 4.4],
    [-2, -30, 10, 3.2, 6],
    [9, -21, 10, 5, 7.6],
  ] as const)
    context.arc(x, y, r, a, b);
  context.closePath();
  context.fillStyle = "#c2b573";
  context.fill();
  context.stroke();
  isolated(context, () => {
    context.globalAlpha = 0.55;
    strokes(
      context,
      [
        [4, -24],
        [8, -20],
        [12, -21],
      ],
      [
        [-6, -20],
        [-3, -17],
      ],
    );
  });
};
const dead: Doodle = (context) => {
  isolated(context, () => {
    context.lineWidth = 3.4;
    strokes(
      context,
      [
        [0, 0],
        [-1, -16],
        [2, -34],
      ],
      [
        [-1, -14],
        [-12, -27],
      ],
      [
        [0, -20],
        [11, -32],
      ],
    );
  });
  strokes(
    context,
    [
      [-8, -22],
      [-15, -23],
    ],
    [
      [7, -28],
      [14, -27],
    ],
    [
      [1, -28],
      [-5, -37],
    ],
    [
      [-5, 1],
      [6, 1],
    ],
  );
};
const hills: Doodle = (context) => {
  for (const [x, w, h] of [
    [14, 22, 17],
    [-10, 26, 23],
  ] as const) {
    context.beginPath();
    context.moveTo(x - w, 0);
    context.quadraticCurveTo(x, -h * 2, x + w, 0);
    context.fillStyle = "#d8b672";
    context.fill();
    context.stroke();
    strokes(
      context,
      [
        [x + w * 0.4, -h * 0.62],
        [x + w * 0.55, -h * 0.3],
      ],
      [
        [x + w * 0.2, -h * 0.72],
        [x + w * 0.3, -h * 0.4],
      ],
    );
  }
};
const mountain: Doodle = (context) => {
  shape(
    context,
    [
      [2, 0],
      [18, -30],
      [24, -24],
      [40, 0],
    ],
    "#cfa969",
  );
  shape(
    context,
    [
      [-32, 0],
      [-14, -30],
      [-8, -27],
      [2, -48],
      [12, -30],
      [17, -28],
      [30, 0],
    ],
    "#dcb878",
  );
  trace(
    context,
    [
      [2, -48],
      [12, -30],
      [17, -28],
      [30, 0],
      [10, 0],
      [6, -14],
      [9, -24],
      [3, -34],
    ],
    true,
  );
  context.fillStyle = "rgba(140,88,46,.38)";
  context.fill();
  strokes(
    context,
    [
      [-14, -20],
      [-19, -9],
    ],
    [
      [-6, -16],
      [-9, -5],
    ],
  );
};
const reeds: Doodle = (context) => {
  strokes(
    context,
    [
      [-20, 0],
      [-10, 0],
    ],
    [
      [-4, 3],
      [16, 3],
    ],
    [
      [-12, 7],
      [2, 7],
    ],
    [
      [-6, 0],
      [-9, -17],
    ],
    [
      [0, 0],
      [0, -22],
    ],
    [
      [6, 0],
      [11, -16],
    ],
  );
  isolated(context, () => {
    context.lineWidth = 5;
    context.lineCap = "round";
    strokes(
      context,
      [
        [0, -20],
        [0, -26],
      ],
      [
        [11, -15],
        [13, -20],
      ],
    );
  });
};
const graves: Doodle = (context) => {
  for (const [x, y, s] of [
    [13, -3, 0.8],
    [-9, 0, 1],
  ] as const)
    isolated(context, () => {
      context.translate(x, y);
      context.scale(s, s);
      context.rotate(x > 0 ? 0.12 : -0.08);
      context.beginPath();
      context.moveTo(-9, 0);
      context.lineTo(-9, -17);
      context.arc(0, -17, 9, Math.PI, 0);
      context.lineTo(9, 0);
      context.closePath();
      context.fillStyle = "#cdb083";
      context.fill();
      context.stroke();
      strokes(
        context,
        [
          [0, -21],
          [0, -9],
        ],
        [
          [-4, -17],
          [4, -17],
        ],
      );
    });
  strokes(context, [
    [-24, 1],
    [26, 1],
  ]);
};
/** The way into a mine, with beams around the dark. */
const mineshaft: Doodle = (context) => {
  context.beginPath();
  context.moveTo(-28, 0);
  context.quadraticCurveTo(-24, -34, 0, -36);
  context.quadraticCurveTo(24, -34, 28, 0);
  context.closePath();
  context.fillStyle = "#cfa969";
  context.fill();
  context.stroke();
  shape(
    context,
    [
      [-11, 0],
      [-9, -21],
      [9, -21],
      [11, 0],
    ],
    "#6b4330",
  );
  isolated(context, () => {
    context.lineWidth = 3.6;
    strokes(
      context,
      [
        [-12, 0],
        [-10, -22],
      ],
      [
        [12, 0],
        [10, -22],
      ],
      [
        [-15, -22],
        [15, -22],
      ],
    );
  });
};
const crystals: Doodle = (context) => {
  for (const [x, height, lean] of [
    [-10, 20, -5],
    [11, 17, 6],
    [0, 32, 1],
  ] as const) {
    shape(
      context,
      [
        [x - 6, 0],
        [x - 6 + lean, -height * 0.7],
        [x + lean, -height],
        [x + 6 + lean, -height * 0.7],
        [x + 6, 0],
      ],
      "#c9c08e",
    );
    strokes(context, [
      [x + lean, -height],
      [x + 1, 0],
    ]);
  }
};
const minecart: Doodle = (context) => {
  shape(
    context,
    [
      [-19, -20],
      [19, -20],
      [14, -5],
      [-14, -5],
    ],
    "#b98a55",
  );
  for (const x of [-8, 8]) {
    context.beginPath();
    context.arc(x, -3, 4.5, 0, 7);
    context.fillStyle = "#e0c48c";
    context.fill();
    context.stroke();
  }
  strokes(
    context,
    [
      [-27, 2],
      [27, 2],
    ],
    [
      [-12, -20],
      [-7, -27],
      [0, -23],
      [6, -28],
      [12, -20],
    ],
  );
};

const snowPine: Doodle = (context, seed) => {
  pine(context, seed);
  for (const [y, width] of [
    [-29, 5],
    [-18, 8],
    [-7, 11],
  ] as const) {
    context.beginPath();
    context.ellipse(0, y, width, 3, 0, Math.PI, 0);
    context.fillStyle = "#f3e6c4";
    context.fill();
    context.stroke();
  }
};
const tower: Doodle = (context) => {
  shape(
    context,
    [
      [-9, 0],
      [-8, -30],
      [-12, -30],
      [-12, -41],
      [-7, -41],
      [-7, -37],
      [-3, -37],
      [-3, -41],
      [3, -41],
      [3, -37],
      [7, -37],
      [7, -41],
      [12, -41],
      [12, -30],
      [8, -30],
      [9, 0],
    ],
    "#cdb083",
  );
  strokes(
    context,
    [
      [0, -25],
      [0, -18],
    ],
    [
      [-5, -10],
      [-1, -10],
    ],
    [
      [2, -5],
      [6, -5],
    ],
    [
      [-16, 1],
      [17, 1],
    ],
  );
};
/** A wall that fell long ago. */
const ruin: Doodle = (context) => {
  shape(
    context,
    [
      [-24, 0],
      [-24, -24],
      [-17, -28],
      [-14, -18],
      [-7, -14],
      [-4, 0],
    ],
    "#cdb083",
  );
  shape(
    context,
    [
      [8, 0],
      [9, -13],
      [16, -20],
      [22, -17],
      [23, 0],
    ],
    "#cdb083",
  );
  strokes(
    context,
    [
      [-20, -14],
      [-14, -14],
    ],
    [
      [-17, -7],
      [-9, -7],
    ],
    [
      [13, -8],
      [19, -8],
    ],
    [
      [-29, 1],
      [28, 1],
    ],
  );
};

/**
 * Which drawings the land of each act has, from where the hero enters to the boss.
 */
const LANDS: readonly (readonly (readonly Doodle[])[])[] = [
  [
    [oak, oak, hills, pine],
    [pine, pine, oak, mountain],
    [reeds, pine, dead, reeds],
    [graves, dead, mountain, dead],
  ],
  [
    [hills, dead, mineshaft, hills],
    [mountain, minecart, crystals, mountain],
    [crystals, mineshaft, mountain, minecart],
    [mountain, crystals, dead, mountain],
  ],
  [
    [snowPine, mountain, snowPine, dead],
    [snowPine, ruin, snowPine, mountain],
    [graves, tower, dead, ruin],
    [tower, mountain, graves, tower],
  ],
];

/** Fills the free space with what grows and stands in this act. */
export function drawLand(
  context: Context,
  stops: readonly Point[],
  roads: readonly Road[],
  seed: number,
  act: number,
): void {
  const taken: Point[] = [];
  const free = ([x, y]: Point) =>
    !stops.some(([sx, sy], index) => {
      const boss = index === stops.length - 1;
      return (
        Math.abs(x - sx) < (boss ? 86 : 60) &&
        y > sy - (boss ? 90 : 52) &&
        y < sy + (boss ? 150 : 116)
      );
    }) &&
    !roads.some(({ points }) =>
      points.some(
        ([px, py]) => Math.abs(px - x) < 27 && py < y + 9 && py > y - 46,
      ),
    ) &&
    !taken.some(([tx, ty]) => Math.hypot(tx - x, (ty - y) * 1.25) < 46) &&
    !(x > 955 && (y < 240 || y > 430)) &&
    !(x < 165 && y > 470) &&
    !(Math.abs(x - WIDTH / 2) < 190 && y < 124);
  for (let attempt = 0; attempt < 2600 && taken.length < 64; attempt++) {
    const at: Point = [
      70 + scatter(seed + attempt * 1.7) * (WIDTH - 140),
      108 + scatter(seed + attempt * 2.9 + 400) * (HEIGHT - 172),
    ];
    if (free(at)) taken.push(at);
  }
  taken.sort((a, b) => a[1] - b[1]);
  for (const [x, y] of taken)
    isolated(context, () => {
      const roll = scatter(x * 0.37 + y);
      const zone = Math.max(
        0,
        Math.min(3, Math.floor((x / WIDTH) * 4 + (roll - 0.5) * 0.5)),
      );
      const list = LANDS[act - 1]?.[zone] ?? [];
      context.translate(x, y);
      const size = 0.86 + scatter(y) * 0.24;
      context.scale(size, size);
      context.strokeStyle = INK;
      context.lineWidth = 2;
      context.lineJoin = context.lineCap = "round";
      context.globalAlpha = 0.8;
      list[Math.floor(scatter(x + y * 3.1) * list.length)]?.(context, roll);
    });
}

export function drawCompass(
  context: Context,
  [x, y]: Point,
  size: number,
): void {
  isolated(context, () => {
    context.translate(x, y);
    context.rotate(0.14);
    context.scale(size / 50, size / 50);
    context.strokeStyle = "#5d3524";
    context.lineWidth = 2.2;
    context.lineJoin = "round";
    for (const r of [37, 31]) {
      context.beginPath();
      context.arc(0, 0, r, 0, 7);
      if (r === 37) {
        context.fillStyle = "#dcb878";
        context.fill();
      }
      context.stroke();
    }
    // The small points first, so that the big ones lie on top of them.
    for (const [first, far, wide] of [
      [1, 27, 6],
      [0, 50, 9],
    ] as const) {
      for (let eighth = first; eighth < 8; eighth += 2)
        isolated(context, () => {
          context.rotate((eighth * Math.PI) / 4);
          shape(
            context,
            [
              [0, 0],
              [-wide, -wide],
              [0, -far],
            ],
            "#f0d6a0",
          );
          shape(
            context,
            [
              [0, 0],
              [wide, -wide],
              [0, -far],
            ],
            eighth === 0 ? "#b8322c" : "#8a5230",
          );
        });
    }
    // An N for north.
    context.lineWidth = 2.6;
    strokes(context, [
      [-5, -55],
      [-5, -68],
      [5, -55],
      [5, -68],
    ]);
  });
}

export function drawLake(context: Context, [x, y]: Point): void {
  isolated(context, () => {
    context.translate(x, y);
    context.lineJoin = context.lineCap = "round";
    context.strokeStyle = INK;
    context.lineWidth = 2.4;
    context.beginPath();
    context.moveTo(-88, 8);
    context.bezierCurveTo(-90, -30, -40, -26, -22, -38);
    context.bezierCurveTo(10, -54, 60, -46, 76, -20);
    context.bezierCurveTo(90, 6, 66, 32, 30, 33);
    context.bezierCurveTo(-6, 36, -20, 50, -52, 42);
    context.bezierCurveTo(-76, 36, -88, 26, -88, 8);
    context.fillStyle = "#b9c0a0";
    context.fill();
    context.stroke();
    context.globalAlpha = 0.6;
    context.lineWidth = 1.8;
    for (const [wx, wy] of [
      [-62, 14],
      [-40, -12],
      [44, -28],
      [50, 16],
      [-34, 30],
      [8, 24],
    ] as const) {
      context.beginPath();
      context.moveTo(wx - 9, wy);
      context.quadraticCurveTo(wx - 4.5, wy - 6, wx, wy);
      context.quadraticCurveTo(wx + 4.5, wy - 6, wx + 9, wy);
      context.stroke();
    }
    // Here be monsters.
    context.globalAlpha = 1;
    context.lineWidth = 2.6;
    context.strokeStyle = "#5d3524";
    for (const [hx, r] of [
      [34, 9],
      [10, 13],
    ] as const) {
      context.beginPath();
      context.arc(hx, 6, r, Math.PI, 0);
      context.arc(hx, 6, r * 0.42, 0, Math.PI, true);
      context.closePath();
      context.fillStyle = "#8d9a63";
      context.fill();
      context.stroke();
    }
    context.beginPath();
    context.moveTo(-26, 6);
    context.bezierCurveTo(-30, -14, -22, -32, -36, -31);
    context.bezierCurveTo(-44, -31, -46, -24, -55, -23);
    context.bezierCurveTo(-58, -35, -44, -45, -32, -43);
    context.bezierCurveTo(-10, -40, -16, -14, -14, 6);
    context.closePath();
    context.fillStyle = "#8d9a63";
    context.fill();
    context.stroke();
    context.beginPath();
    context.arc(-37, -36, 1.6, 0, 7);
    context.fillStyle = "#3a2018";
    context.fill();
  });
}

import {
  type Context,
  isolated,
  newLayer,
  type Point,
  place,
  trace,
} from "../draw";

const LINE = "#1d1a35";

function board(context: Context, points: readonly Point[], fill: string): void {
  trace(context, points, true);
  context.fillStyle = fill;
  context.fill();
  context.stroke();
}
/** A canvas for a drawing of 100 by 100. */
function newSign(size = 300): Context {
  const context = newLayer(size, size);
  context.scale(size / 100, size / 100);
  context.lineJoin = context.lineCap = "round";
  context.lineWidth = 3.4;
  context.strokeStyle = LINE;
  return context;
}

/** A signpost to who knows where. */
export function signpost(): HTMLCanvasElement {
  const context = newSign();
  board(
    context,
    [
      [45, 94],
      [46, 14],
      [55, 12],
      [56, 94],
    ],
    "#8a5230",
  );
  board(
    context,
    [
      [51, 14],
      [55, 12],
      [56, 94],
      [51, 94],
    ],
    "#6d3c28",
  );
  board(
    context,
    [
      [16, 24],
      [76, 20],
      [90, 37],
      [77, 54],
      [15, 56],
      [20, 40],
    ],
    "#d99a52",
  );
  isolated(context, () => {
    trace(
      context,
      [
        [16, 46],
        [82, 45],
        [77, 54],
        [15, 56],
      ],
      true,
    );
    context.fillStyle = "#b87439";
    context.fill();
    context.lineWidth = 1.6;
    context.strokeStyle = "#a5642f";
    trace(context, [
      [24, 32],
      [36, 31],
    ]);
    context.stroke();
    trace(context, [
      [66, 30],
      [76, 30],
    ]);
    context.stroke();
  });
  trace(
    context,
    [
      [16, 24],
      [76, 20],
      [90, 37],
      [77, 54],
      [15, 56],
      [20, 40],
    ],
    true,
  );
  context.stroke();
  context.font = "900 33px system-ui, sans-serif";
  context.textAlign = "center";
  context.lineWidth = 6;
  context.strokeText("?", 51, 49.5);
  context.fillStyle = "#ffe08a";
  context.fillText("?", 51, 49.5);
  place(context, "mushrooms", [30, 97], 25, { standing: true });
  place(context, "grass", [67, 98], 25, { standing: true });
  return context.canvas;
}

/** Somewhere to sleep. */
export function campfire(size?: number): HTMLCanvasElement {
  const context = newSign(size);
  for (const [x, y] of [
    [17, 86],
    [83, 86],
  ] as const)
    place(context, "rock", [x, y], 23);
  place(context, "flame", [50, 86], 58, { standing: true });
  for (const side of [-1, 1])
    isolated(context, () => {
      context.translate(50, 82);
      context.scale(side, 1);
      context.rotate(0.24);
      context.beginPath();
      context.roundRect(-34, -6, 68, 12, 6);
      context.fillStyle = "#8a5230";
      context.fill();
      context.stroke();
      context.beginPath();
      context.ellipse(31, 0, 4.5, 6, 0, 0, 7);
      context.fillStyle = "#e0a765";
      context.fill();
      context.stroke();
    });
  for (const [x, y] of [
    [33, 94],
    [67, 94],
    [50, 96],
  ] as const)
    place(context, "rock", [x, y - 2], 19);
  return context.canvas;
}

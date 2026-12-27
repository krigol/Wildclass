import {
  type Context,
  isolated,
  newLayer,
  type Point,
  place,
  scatter,
  trace,
} from "./draw";
import { loadImages } from "./images";
import { blob, edge, LINE, noise } from "./map/paper";

type Paint = (context: Context, width: number, height: number) => void;

const DENSITY = 2;
/** Deeper than the edge of the paper is worn, so that two sides never meet. */
const CORNER = 30;

/**
 * Paints the background of an element, and again whenever its size changes. What
 * is inside stays normal text, so it can be read, selected and changed.
 */
function paintBehind(element: HTMLElement, paint: Paint): void {
  let painted = "";
  new ResizeObserver(() => {
    const { offsetWidth: width, offsetHeight: height } = element;
    const size = `${width}x${height}`;
    if (width === 0 || height === 0 || size === painted) return;
    painted = size;
    const layer = newLayer(width * DENSITY, height * DENSITY);
    layer.scale(DENSITY, DENSITY);
    layer.imageSmoothingQuality = "high";
    paint(layer, width, height);
    element.style.background = `url(${layer.canvas.toDataURL()}) 0 0 / 100% 100% no-repeat`;
  }).observe(element, { box: "border-box" });
}

/** The same paper as the map, but well kept: whole, clean and hardly worn. */
function drawParchment(
  context: Context,
  width: number,
  height: number,
  seed: number,
): void {
  const [left, top, right, bottom] = [6, 4, width - 6, height - 14];
  // Two edges would cross at a corner, so the corner is cut off instead.
  const outline = edge([left, top], [right, bottom], [], seed).filter(
    ([x, y]) =>
      Math.max(Math.min(x - left, right - x), Math.min(y - top, bottom - y)) >=
      CORNER,
  );
  isolated(context, () => {
    context.shadowColor = "rgba(20,8,24,.6)";
    // Shadows ignore the scale of the context.
    context.shadowBlur = 10 * DENSITY;
    context.shadowOffsetY = 6 * DENSITY;
    trace(context, outline, true);
    context.fillStyle = "#c4924f";
    context.fill();
  });
  isolated(context, () => {
    trace(context, outline, true);
    context.clip();
    // Lighter towards the middle, in steps.
    for (const [inset, color] of [
      [7, "#d9ae6c"],
      [15, "#e6c385"],
      [27, "#efd29b"],
    ] as const) {
      const inner = outline.map(([x, y], index): Point => {
        const far = inset + noise(index / 9, seed + inset) * inset * 0.42;
        const [towardX, towardY] = [width / 2 - x, height / 2 - y];
        return [
          x + Math.max(-far, Math.min(far, towardX)),
          y + Math.max(-far, Math.min(far, towardY)),
        ];
      });
      trace(context, inner, true);
      context.fillStyle = color;
      context.fill();
    }
    const light: Point = [width * 0.6, height * 0.35];
    const shade: Point = [width * 0.2, height * 0.8];
    blob(context, light, width * 0.3, height * 0.24, seed, "#ffecba66");
    blob(context, shade, width * 0.2, height * 0.14, seed + 2, "#be88481f");
    const specks = Math.round((width * height) / 9000);
    context.fillStyle = "rgba(120,72,36,.25)";
    for (let index = 0; index < specks; index++) {
      const [x, y] = [scatter(seed + index), scatter(seed + index + 500.7)];
      context.fillRect(x * width, y * height, 1.6, 1.6);
    }
  });
  trace(context, outline, true);
  context.lineJoin = "round";
  context.lineWidth = 3;
  context.strokeStyle = LINE;
  context.stroke();
}

/** Puts an element on a sheet of parchment. Every seed is another sheet. */
export function onParchment<T extends HTMLElement>(
  element: T,
  seed: number,
): T {
  element.classList.add("parchment");
  paintBehind(element, (context, width, height) =>
    drawParchment(context, width, height, seed),
  );
  return element;
}

/** A wooden sign with a golden rim. Fire burns on one end, and ice grows on the other. */
function drawSign(context: Context, width: number, height: number): void {
  const [left, top, right, bottom] = [14, 18, width - 14, height - 8];
  const tall = bottom - top;
  const slab = (inset: number) => {
    context.beginPath();
    context.roundRect(
      left + inset,
      top + inset,
      right - left - inset * 2,
      tall - inset * 2,
      tall * 0.26 - inset * 0.5,
    );
  };
  isolated(context, () => {
    context.shadowColor = "rgba(20,8,24,.6)";
    context.shadowBlur = 4 * DENSITY;
    context.shadowOffsetY = 3 * DENSITY;
    slab(0);
    context.fillStyle = LINE;
    context.fill();
  });
  slab(3);
  context.fillStyle = "#e0a63c";
  context.fill();
  isolated(context, () => {
    slab(3);
    context.clip();
    context.fillStyle = "#ffdc82";
    context.fillRect(0, top, width, tall * 0.2);
  });
  slab(7);
  context.fillStyle = LINE;
  context.fill();
  isolated(context, () => {
    slab(9);
    context.clip();
    context.fillStyle = "#6d3b2a";
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#874c33";
    context.fillRect(0, 0, width, top + tall * 0.45);
    // The grain of the wood.
    context.lineWidth = 1.5;
    context.strokeStyle = "rgba(43,26,34,.4)";
    for (let line = 1; line < 5; line++) {
      const y = top + (tall * line) / 5;
      const grain = Array.from(
        { length: Math.ceil(width / 8) + 1 },
        (_, n): Point => [n * 8, y + noise(n / 5, line * 40) * 3],
      );
      trace(context, grain);
      context.stroke();
    }
    // Each end takes the light of its element.
    const light = context.createLinearGradient(left, 0, right, 0);
    light.addColorStop(0, "rgba(255,120,40,.75)");
    light.addColorStop(0.32, "rgba(255,120,40,0)");
    light.addColorStop(0.68, "rgba(72,196,255,0)");
    light.addColorStop(1, "rgba(72,196,255,.75)");
    context.fillStyle = light;
    context.fillRect(0, 0, width, height);
  });
  const middle = top + tall / 2;
  place(
    context,
    "flame",
    [left + tall * 0.34, middle - tall * 0.16],
    tall * 0.72,
  );
  const ice: Point = [right - tall * 0.3, middle];
  place(
    context,
    "shard",
    [ice[0] - tall * 0.26, ice[1] + tall * 0.16],
    tall * 0.3,
    { rotation: -24 },
  );
  place(
    context,
    "shard",
    [ice[0] + tall * 0.24, ice[1] + tall * 0.14],
    tall * 0.32,
    { rotation: 26 },
  );
  place(context, "shard", [ice[0], ice[1] - tall * 0.1], tall * 0.4);
}

/** Turns a button into a painted sign. Without the paintings it stays a plain one. */
export function asSign(button: HTMLButtonElement): void {
  void loadImages().then(
    () => {
      button.classList.add("sign");
      paintBehind(button, drawSign);
    },
    () => {},
  );
}

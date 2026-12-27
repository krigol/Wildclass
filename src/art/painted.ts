import type { SpellClass } from "../skill";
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
import { drawSign as drawTypeSign } from "./skillIcon";
import { TYPE_LIGHT } from "./slimeMoment";

type Paint = (context: Context, width: number, height: number) => void;

const DENSITY = 2;
/** Deeper than the edge of the paper is worn, so that two sides never cross. */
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
  const outline = edge([6, 4], [width - 6, height - 14], [], seed, CORNER);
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

interface SignEnd {
  /** Red, green and blue of the light it throws on the wood. */
  readonly light: string;
  readonly draw: (
    context: Context,
    left: number,
    right: number,
    middle: number,
    tall: number,
  ) => void;
}

const FLAME_END: SignEnd = {
  light: "255,120,40",
  draw: (context, left, _, middle, tall) =>
    place(
      context,
      "flame",
      [left + tall * 0.34, middle - tall * 0.16],
      tall * 0.72,
    ),
};
const ICE_END: SignEnd = {
  light: "72,196,255",
  draw: (context, _, right, middle, tall) => {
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
  },
};

function typeEnd(type: SpellClass, isLeft: boolean): SignEnd {
  return {
    light: TYPE_LIGHT[type],
    draw: (context, left, right, middle, tall) =>
      drawTypeSign(
        context,
        type,
        [isLeft ? left + tall * 0.4 : right - tall * 0.4, middle],
        tall * 0.95,
        isLeft ? -12 : 12,
      ),
  };
}

/** A wooden sign with a golden rim, and an element on each end. */
function drawSign(
  context: Context,
  width: number,
  height: number,
  first: SignEnd,
  last: SignEnd,
): void {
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
    light.addColorStop(0, `rgba(${first.light},.75)`);
    light.addColorStop(0.32, `rgba(${first.light},0)`);
    light.addColorStop(0.68, `rgba(${last.light},0)`);
    light.addColorStop(1, `rgba(${last.light},.75)`);
    context.fillStyle = light;
    context.fillRect(0, 0, width, height);
  });
  const middle = top + tall / 2;
  first.draw(context, left, right, middle, tall);
  last.draw(context, left, right, middle, tall);
}

function paintSign(
  button: HTMLButtonElement,
  first: SignEnd,
  last: SignEnd,
): void {
  void loadImages().then(
    () => {
      button.classList.add("sign");
      paintBehind(button, (context, width, height) =>
        drawSign(context, width, height, first, last),
      );
    },
    () => {},
  );
}

/**
 * Turns a button into a painted sign, with fire on one end and ice on the other.
 * Without the paintings it stays a plain one.
 */
export function asSign(button: HTMLButtonElement): void {
  paintSign(button, FLAME_END, ICE_END);
}

/** A sign that shows the first two of these types on its ends. */
export function asTypeSign(
  button: HTMLButtonElement,
  [first, second = first]: readonly SpellClass[],
): void {
  paintSign(
    button,
    first ? typeEnd(first, true) : FLAME_END,
    second ? typeEnd(second, false) : ICE_END,
  );
}

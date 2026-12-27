import { create } from "../dom";
import { ENEMIES, type EnemyId } from "../enemies";
import {
  type ColorStop,
  type Context,
  newLayer,
  type Point,
  radial,
} from "./draw";
import { type ImageName, imageOf, loadImages } from "./images";
import { drawSlime, type SlimeLook } from "./slime/slime";

/** The light and colours of a forest, so that everything in it fits together. */
interface Forest {
  readonly image: ImageName;
  /** Where feet stand, as a share of the picture's height. */
  readonly feet: number;
  /** Where the far edge of the clearing is. */
  readonly edge: number;
  /** Laid over plants and rocks, so they stay quieter than the fighters. */
  readonly tone: string;
  /** Darkens the lower half of the enemy. The slime keeps its bright colours. */
  readonly shade: string;
  /** The thin edge of light on the fighters. */
  readonly rim: string;
  /** The side the light comes from: 1 is the right one. */
  readonly lightFrom: 1 | -1;
  /** Red, green and blue. */
  readonly haze: string;
  readonly shadow: string;
}

const FORESTS = {
  dusk: {
    image: "forest-dusk",
    feet: 0.87,
    edge: 0.785,
    tone: "rgba(66,34,30,.5)",
    shade: "rgba(92,38,96,.2)",
    rim: "#ffc27a",
    lightFrom: 1,
    haze: "255,170,90",
    shadow: "38,12,30",
  },
  twilight: {
    image: "forest-twilight",
    feet: 0.86,
    edge: 0.74,
    tone: "rgba(24,62,66,.42)",
    shade: "rgba(20,70,96,.17)",
    rim: "#c9fff0",
    lightFrom: -1,
    haze: "150,240,215",
    shadow: "52,34,40",
  },
} as const satisfies Readonly<Record<string, Forest>>;

interface EnemyPlan {
  /** From the ground to its highest point, as a share of the scene. */
  readonly height: number;
  /** Where the ground is in the painting. Mist and paws can be lower. */
  readonly feet: number;
}

const ENEMY_PLANS: Readonly<Record<EnemyId, EnemyPlan>> = {
  wolf: { height: 0.575, feet: 0.98 },
  sentinel: { height: 0.58, feet: 0.996 },
  witch: { height: 0.56, feet: 0.937 },
  ogre: { height: 0.74, feet: 0.996 },
  toad: { height: 0.5, feet: 0.996 },
  bat: { height: 0.5, feet: 1.15 },
  boar: { height: 0.52, feet: 0.996 },
  tree: { height: 0.78, feet: 0.996 },
  reeve: { height: 0.83, feet: 0.997 },
};

export interface FightPicture {
  readonly forest: keyof typeof FORESTS;
  readonly enemy: EnemyId;
  readonly hero: SlimeLook;
}

interface Stage {
  readonly context: Context;
  readonly width: number;
  readonly height: number;
  readonly forest: Forest;
}

/**
 * Canvas dots for each CSS pixel. Fewer look soft on a normal screen, because the
 * canvas rarely lines up with the screen's own dots. More can't be seen.
 */
const DENSITY = 2;
/** For computers that can't keep up with the many dots. */
const LOW_DENSITY = 1;
/** Below about 35 pictures a second, in milliseconds. */
const SLOW_FRAME = 28;
/** A longer gap means that the page was hidden, not that drawing is slow. */
const PAUSE = 250;
const MAX_SLOW_FRAMES = 60;

let fighterLayers: { readonly fighter: Context; readonly rim: Context };

function clear(layer: Context, { canvas }: Context): void {
  if (
    layer.canvas.width !== canvas.width ||
    layer.canvas.height !== canvas.height
  ) {
    layer.canvas.width = canvas.width;
    layer.canvas.height = canvas.height;
  }
  layer.setTransform(1, 0, 0, 1, 0, 0);
  layer.globalCompositeOperation = "source-over";
  layer.globalAlpha = 1;
  layer.clearRect(0, 0, canvas.width, canvas.height);
}

/** Draws one fighter with a thin edge of light, and with a shade if given. */
function drawLit(
  { context, width, height, forest }: Stage,
  paint: (layer: Context) => void,
  shade?: string,
): void {
  fighterLayers ??= { fighter: newLayer(1, 1), rim: newLayer(1, 1) };
  const { fighter, rim } = fighterLayers;
  const { canvas } = fighter;
  clear(fighter, context);
  clear(rim, context);
  const density = canvas.width / width;

  fighter.setTransform(density, 0, 0, density, 0, 0);
  fighter.imageSmoothingQuality = "high";
  paint(fighter);
  fighter.setTransform(1, 0, 0, 1, 0, 0);

  // What is left of the shape after moving it away from the light is its edge.
  const thickness = Math.max(1.5, height * 0.0062) * density;
  rim.drawImage(canvas, 0, 0);
  rim.globalCompositeOperation = "source-in";
  rim.fillStyle = forest.rim;
  rim.fillRect(0, 0, canvas.width, canvas.height);
  rim.globalCompositeOperation = "destination-out";
  rim.drawImage(canvas, -forest.lightFrom * thickness, thickness * 0.8);

  fighter.globalCompositeOperation = "source-atop";
  if (shade) {
    const gradient = fighter.createLinearGradient(
      0,
      height * 0.3 * density,
      0,
      height * forest.feet * density,
    );
    gradient.addColorStop(0, "rgba(0,0,0,0)");
    gradient.addColorStop(1, shade);
    fighter.fillStyle = gradient;
    fighter.fillRect(0, 0, canvas.width, canvas.height);
  }
  fighter.globalAlpha = 0.8;
  fighter.drawImage(rim.canvas, 0, 0);
  context.drawImage(canvas, 0, 0, width, height);
}

function drawGlow(
  context: Context,
  [x, y]: Point,
  radius: number,
  color: string,
  stops: readonly ColorStop[],
  flatness = 1,
): void {
  context.save();
  context.translate(x, y);
  context.scale(1, flatness);
  const colors = stops.map(
    ([position, alpha]) => [position, `rgba(${color},${alpha})`] as const,
  );
  context.fillStyle = radial(context, [0, 0], 0, radius, colors);
  context.fillRect(-radius, -radius, radius * 2, radius * 2);
  context.restore();
}

function drawShadow(
  { context, forest }: Stage,
  at: Point,
  radius: number,
  alpha: number,
): void {
  drawGlow(
    context,
    at,
    radius,
    forest.shadow,
    [
      [0.2, `${alpha}`],
      [0.68, `${alpha * 0.6}`],
      [1, "0"],
    ],
    0.17,
  );
}

const tonedImages = new Map<string, HTMLCanvasElement>();

function tonedImage(name: ImageName, { image, tone }: Forest) {
  const key = `${name} in ${image}`;
  const known = tonedImages.get(key);
  if (known) return known;
  const painting = imageOf(name);
  const layer = newLayer(painting.width, painting.height);
  layer.drawImage(painting, 0, 0);
  layer.globalCompositeOperation = "source-atop";
  layer.fillStyle = tone;
  layer.fillRect(0, 0, painting.width, painting.height);
  tonedImages.set(key, layer.canvas);
  return layer.canvas;
}

/** Draws a plant or rock that stands on a point. */
function drawProp(
  { context, forest }: Stage,
  name: ImageName,
  [x, y]: Point,
  width: number,
  { sway = 0, flipped = false } = {},
): void {
  const image = tonedImage(name, forest);
  const height = (width * image.height) / image.width;
  context.save();
  context.translate(x, y);
  context.transform(flipped ? -1 : 1, 0, sway, 1, 0, 0);
  context.drawImage(image, -width / 2, -height, width, height);
  context.restore();
}

function drawEnemy(
  stage: Stage,
  enemy: EnemyId,
  [x, y]: Point,
  unit: number,
  time: number,
): void {
  const image = imageOf(`enemy-${enemy}`);
  const plan = ENEMY_PLANS[enemy];
  const height = (unit * plan.height) / plan.feet;
  const width = (height * image.width) / image.height;
  const breath = Math.sin(time * 1.9) * 0.008;
  drawShadow(stage, [x + width * 0.03, y], width * 0.56, 0.5);
  drawLit(
    stage,
    (layer) => {
      layer.save();
      layer.translate(x, y);
      layer.scale(1 - breath * 0.4, 1 + breath);
      layer.drawImage(image, -width / 2, -height * plan.feet, width, height);
      layer.restore();
    },
    stage.forest.shade,
  );
}

function drawFight(
  context: Context,
  width: number,
  height: number,
  picture: FightPicture,
  time: number,
): void {
  const forest: Forest = FORESTS[picture.forest];
  const stage: Stage = { context, width, height, forest };
  const background = imageOf(forest.image);
  // The forest fills the stage. A flat stage cuts off its top and bottom, but
  // the ground stays at the same height, so there is room for tall enemies.
  const scale = Math.max(width / background.width, height / background.height);
  const forestWidth = background.width * scale;
  const forestHeight = background.height * scale;
  const forestTop = (height - forestHeight) * forest.feet;
  context.drawImage(
    background,
    (width - forestWidth) / 2,
    forestTop,
    forestWidth,
    forestHeight,
  );

  const isNarrow = width / height < 1.3;
  // Everything in front of the forest is sized by this.
  const unit = Math.min(height, width * (isNarrow ? 0.74 : 0.6));
  const ground =
    forestTop + forestHeight * (forest.feet + (isNarrow ? 0.02 : 0));
  const heroX = width * (isNarrow ? 0.24 : 0.29);
  const enemyX = width * 0.7;

  const haze = (x: number, up: number, radius: number, alpha: number) =>
    drawGlow(context, [x, ground - unit * up], unit * radius, forest.haze, [
      [0, `${alpha}`],
      [1, "0"],
    ]);
  haze(heroX, 0.24, 0.46, 0.42);
  haze(enemyX, 0.3, 0.5, 0.3);

  const edge = forestTop + forestHeight * forest.edge;
  const middle = width * 0.47;
  drawProp(stage, "rock", [middle, edge + unit * 0.012], unit * 0.095);
  drawProp(
    stage,
    "mushrooms",
    [middle - unit * 0.075, edge + unit * 0.02],
    unit * 0.05,
  );

  drawEnemy(stage, picture.enemy, [enemyX, ground], unit, time);
  drawShadow(stage, [heroX, ground + unit * 0.006], unit * 0.21, 0.42);
  drawLit(stage, (layer) => {
    const size = unit * (isNarrow ? 0.49 : 0.55);
    const feet: Point = [heroX, ground + unit * 0.012];
    drawSlime(layer, feet, size, picture.hero, time);
  });

  const sway = Math.sin(time * 1.3) * 0.05;
  const left: Point = [width * 0.5 - unit * 0.16, height + unit * 0.035];
  const right: Point = [width * 0.5 + unit * 0.42, height + unit * 0.05];
  drawProp(stage, "grass", left, unit * 0.2, { sway });
  drawProp(stage, "grass", right, unit * 0.24, { sway: -sway, flipped: true });
}

export interface FightScene {
  readonly element: HTMLCanvasElement;
  /** Changes what the scene shows. */
  readonly update: (picture: FightPicture) => void;
}

/** A living picture of the fight. The game also works when it can't be shown. */
export function createFightScene(): FightScene {
  const canvas = create("canvas", "scene");
  canvas.hidden = true;
  canvas.role = "img";
  const context = canvas.getContext("2d");
  const stillness = matchMedia("(prefers-reduced-motion: reduce)");
  let picture: FightPicture | undefined;
  let isRunning = false;
  let density = DENSITY;
  let lastFrame = 0;
  let slowFrames = 0;

  /** Draws fewer dots if most of the recent pictures came too late. */
  const watchSpeed = (milliseconds: number) => {
    const gap = milliseconds - lastFrame;
    lastFrame = milliseconds;
    if (gap > PAUSE) return;
    slowFrames = Math.max(0, slowFrames + (gap > SLOW_FRAME ? 1 : -1));
    if (slowFrames > MAX_SLOW_FRAMES) density = LOW_DENSITY;
  };

  const draw = (milliseconds: number) => {
    // It stops when the canvas leaves the page, and `update` starts it again.
    isRunning = canvas.isConnected && context !== null;
    if (!isRunning || !context || !picture) return;
    watchSpeed(milliseconds);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const pixelWidth = Math.round(width * density);
    const pixelHeight = Math.round(height * density);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    if (pixelWidth > 0 && pixelHeight > 0) {
      context.setTransform(density, 0, 0, density, 0, 0);
      context.imageSmoothingQuality = "high";
      const time = stillness.matches ? 0 : milliseconds / 1000;
      drawFight(context, width, height, picture, time);
    }
    requestAnimationFrame(draw);
  };
  const start = () => {
    if (isRunning || canvas.hidden) return;
    isRunning = true;
    requestAnimationFrame(draw);
  };

  void loadImages().then(
    () => {
      canvas.hidden = context === null;
      start();
    },
    (error: unknown) => console.warn("The fight can't be drawn", error),
  );
  return {
    element: canvas,
    update: (next) => {
      picture = next;
      const { name } = ENEMIES[next.enemy];
      canvas.ariaLabel = `Your slime faces ${name} in a forest clearing`;
      start();
    },
  };
}

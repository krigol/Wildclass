import { create } from "../dom";
import { ENEMIES, type EnemyId } from "../enemies";
import type { Happening } from "../happenings";
import {
  type ColorStop,
  type Context,
  DEGREE,
  isolated,
  newLayer,
  type Point,
  radial,
} from "./draw";
import { AT_REST, FightShow, type Motion } from "./fightShow";
import { type ImageName, imageOf, loadImages } from "./images";
import { PLACES, type Place, type PlaceName } from "./places";
import { drawSlime, type SlimeLook } from "./slime/slime";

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
  kobold: { height: 0.5, feet: 0.996 },
  crawler: { height: 0.5, feet: 0.996 },
  hound: { height: 0.55, feet: 0.996 },
  miner: { height: 0.62, feet: 0.996 },
  shaman: { height: 0.55, feet: 0.996 },
  golem: { height: 0.76, feet: 0.996 },
  spider: { height: 0.66, feet: 0.996 },
  wyrm: { height: 0.84, feet: 0.996 },
  guard: { height: 0.66, feet: 0.996 },
  gargoyle: { height: 0.56, feet: 0.996 },
  banshee: { height: 0.66, feet: 1.02 },
  doctor: { height: 0.62, feet: 0.996 },
  jester: { height: 0.58, feet: 0.996 },
  headsman: { height: 0.78, feet: 0.996 },
  colossus: { height: 0.8, feet: 0.996 },
  king: { height: 0.86, feet: 0.996 },
  reeve: { height: 0.83, feet: 0.997 },
};

export interface FightPicture {
  readonly place: PlaceName;
  readonly enemy: EnemyId;
  readonly hero: SlimeLook;
}

export interface Stage {
  readonly context: Context;
  readonly width: number;
  readonly height: number;
  readonly place: Place;
}

/**
 * Canvas dots for each CSS pixel. Fewer look soft on a normal screen, because the
 * canvas rarely lines up with the screen's own dots. More can't be seen.
 */
const DENSITY = 2;
/** A picture as big as the window would otherwise be too much work on a big screen. */
const MAX_DOTS = 4_000_000;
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
  { context, width, height, place }: Stage,
  paint: (layer: Context) => void,
  { flash, opacity }: Motion,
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
  rim.fillStyle = place.rim;
  rim.fillRect(0, 0, canvas.width, canvas.height);
  rim.globalCompositeOperation = "destination-out";
  rim.drawImage(canvas, -place.lightFrom * thickness, thickness * 0.8);

  fighter.globalCompositeOperation = "source-atop";
  if (shade) {
    const gradient = fighter.createLinearGradient(
      0,
      height * 0.3 * density,
      0,
      height * place.feet * density,
    );
    gradient.addColorStop(0, "rgba(0,0,0,0)");
    gradient.addColorStop(1, shade);
    fighter.fillStyle = gradient;
    fighter.fillRect(0, 0, canvas.width, canvas.height);
  }
  fighter.globalAlpha = 0.8;
  fighter.drawImage(rim.canvas, 0, 0);
  if (flash > 0) {
    fighter.globalAlpha = flash;
    fighter.fillStyle = "#fff0d0";
    fighter.fillRect(0, 0, canvas.width, canvas.height);
  }
  isolated(context, () => {
    context.globalAlpha = opacity;
    context.drawImage(canvas, 0, 0, width, height);
  });
}

/** Tilts and squeezes a fighter that stands on the point. */
function pose(layer: Context, [x, y]: Point, { stretch, tilt }: Motion): void {
  layer.translate(x, y);
  layer.rotate(tilt * DEGREE);
  // What it loses in height it gains in width.
  layer.scale(1 / Math.sqrt(stretch), stretch);
  layer.translate(-x, -y);
}

export function drawGlow(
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
  { context, place }: Stage,
  at: Point,
  radius: number,
  alpha: number,
): void {
  drawGlow(
    context,
    at,
    radius,
    place.shadow,
    [
      [0.2, `${alpha}`],
      [0.68, `${alpha * 0.6}`],
      [1, "0"],
    ],
    0.17,
  );
}

const tonedImages = new Map<string, HTMLCanvasElement>();

function tonedImage(name: ImageName, { image, tone }: Place) {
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
export function drawProp(
  { context, place }: Stage,
  name: ImageName,
  [x, y]: Point,
  width: number,
  { sway = 0, flipped = false } = {},
): void {
  const image = tonedImage(name, place);
  const height = (width * image.height) / image.width;
  context.save();
  context.translate(x, y);
  context.transform(flipped ? -1 : 1, 0, sway, 1, 0, 0);
  context.drawImage(image, -width / 2, -height, width, height);
  context.restore();
}

export function drawEnemy(
  stage: Stage,
  enemy: EnemyId,
  [x, y]: Point,
  unit: number,
  time: number,
  motion: Motion = AT_REST,
): void {
  const image = imageOf(`enemy-${enemy}`);
  const plan = ENEMY_PLANS[enemy];
  const height = (unit * plan.height) / plan.feet;
  const width = (height * image.width) / image.height;
  const breath = Math.sin(time * 1.9) * 0.008;
  drawShadow(stage, [x + width * 0.03, y], width * 0.56, 0.5 * motion.opacity);
  drawLit(
    stage,
    (layer) => {
      layer.save();
      pose(layer, [x, y], motion);
      layer.translate(x, y);
      layer.scale(1 - breath * 0.4, 1 + breath);
      layer.drawImage(image, -width / 2, -height * plan.feet, width, height);
      layer.restore();
    },
    motion,
    stage.place.shade,
  );
}

/** Draws the place behind everything, and says where it ended up. */
export function drawPlace({ context, width, height, place }: Stage): {
  readonly top: number;
  readonly height: number;
} {
  const background = imageOf(place.image);
  // The place fills the stage. A flat stage cuts off its top and bottom, but
  // the ground stays at the same height, so there is room for tall enemies.
  const scale = Math.max(width / background.width, height / background.height);
  const placeWidth = background.width * scale;
  const placeHeight = background.height * scale;
  const top = (height - placeHeight) * place.feet;
  context.drawImage(
    background,
    (width - placeWidth) / 2,
    top,
    placeWidth,
    placeHeight,
  );
  return { top, height: placeHeight };
}

export function drawHero(
  stage: Stage,
  [x, y]: Point,
  size: number,
  look: SlimeLook,
  time: number,
  motion: Motion = AT_REST,
): void {
  const { lift, opacity } = motion;
  drawShadow(
    stage,
    [x, y - size * 0.011],
    size * 0.38,
    0.42 * (1 - lift) * opacity,
  );
  const feet: Point = [x, y - lift * size];
  drawLit(
    stage,
    (layer) =>
      isolated(layer, () => {
        pose(layer, feet, motion);
        drawSlime(layer, feet, size, look, time);
      }),
    motion,
  );
}

function drawFight(
  context: Context,
  width: number,
  height: number,
  picture: FightPicture,
  time: number,
  show: FightShow,
  now: number,
): void {
  const place: Place = PLACES[picture.place];
  const stage: Stage = { context, width, height, place };
  const { top: forestTop, height: forestHeight } = drawPlace(stage);

  const isNarrow = width / height < 1.3;
  // Everything in front of the background is sized by this. In most
  // windows, the tallest enemies fit between the numbers and the skills.
  const unit = Math.min(height, width * (isNarrow ? 0.74 : 0.6)) * 0.7;
  // Raised, so that the skills don't cover the slime.
  const ground = forestTop + forestHeight * place.feet - height * 0.08;
  const heroX = width * (isNarrow ? 0.24 : 0.29);
  const enemyX = width * 0.7;

  const haze = (x: number, up: number, radius: number, alpha: number) =>
    drawGlow(context, [x, ground - unit * up], unit * radius, place.haze, [
      [0, `${alpha}`],
      [1, "0"],
    ]);
  haze(heroX, 0.24, 0.46, 0.42);
  haze(enemyX, 0.3, 0.5, 0.3);

  const gloom = show.gloom(now);
  if (gloom > 0) {
    context.fillStyle = `rgba(12,8,36,${gloom * 0.5})`;
    context.fillRect(0, 0, width, height);
  }

  const edge = forestTop + forestHeight * place.edge;
  const middle = width * 0.47;
  drawProp(
    stage,
    place.props.large,
    [middle, edge + unit * 0.012],
    unit * 0.095,
  );
  drawProp(
    stage,
    place.props.small,
    [middle - unit * 0.075, edge + unit * 0.02],
    unit * 0.05,
  );

  const size = unit * (isNarrow ? 0.49 : 0.55);
  const enemyMotion = show.motion("enemy", now);
  const heroMotion = show.motion("hero", now);
  drawEnemy(
    stage,
    picture.enemy,
    [enemyX + enemyMotion.shift * unit, ground],
    unit,
    time,
    enemyMotion,
  );
  const feet: Point = [
    heroX + heroMotion.shift * unit,
    ground + unit * 0.012 - heroMotion.lift * size,
  ];
  show.drawAuras(context, feet, size, now, "behind");
  drawHero(
    stage,
    [heroX + heroMotion.shift * unit, ground + unit * 0.012],
    size,
    picture.hero,
    time,
    heroMotion,
  );
  show.drawAuras(context, feet, size, now, "inFront");

  const { isStill } = place.props;
  const sway = isStill ? 0 : Math.sin(time * 1.3) * 0.05;
  const left: Point = [width * 0.5 - unit * 0.16, height + unit * 0.035];
  const right: Point = [width * 0.5 + unit * 0.42, height + unit * 0.05];
  drawProp(stage, place.props.front, left, unit * 0.2, { sway });
  drawProp(stage, place.props.front, right, unit * 0.24, {
    sway: -sway,
    flipped: true,
  });
  // On the chest of the enemy, because the parchment can hide its head.
  const chest = ENEMY_PLANS[picture.enemy].height * 0.74;
  const target = {
    from: [heroX + size * 0.2, ground - size * 0.4],
    chest: [enemyX, ground - unit * ENEMY_PLANS[picture.enemy].height * 0.5],
    ground,
    unit,
  } as const;
  show.drawSpells(context, target, now);
  show.drawNumbers(
    context,
    "enemy",
    [enemyX, ground - unit * chest],
    unit,
    now,
  );
  show.drawNumbers(context, "hero", [heroX, ground - size * 0.7], unit, now);
}

type Paint = (
  context: Context,
  width: number,
  height: number,
  time: number,
) => void;

/** A canvas that keeps moving while it is on the page. It stays hidden without paintings. */
export function livingPicture(
  className: string,
  paint: Paint,
): { readonly element: HTMLCanvasElement; readonly start: () => void } {
  const canvas = create("canvas", className);
  canvas.hidden = true;
  canvas.role = "img";
  const context = canvas.getContext("2d");
  const stillness = matchMedia("(prefers-reduced-motion: reduce)");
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
    // It stops when the canvas leaves the page, and `start` starts it again.
    isRunning = canvas.isConnected && context !== null;
    if (!isRunning || !context) return;
    watchSpeed(milliseconds);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const dots = Math.min(density, Math.sqrt(MAX_DOTS / (width * height || 1)));
    const pixelWidth = Math.round(width * dots);
    const pixelHeight = Math.round(height * dots);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    if (pixelWidth > 0 && pixelHeight > 0) {
      context.setTransform(dots, 0, 0, dots, 0, 0);
      context.imageSmoothingQuality = "high";
      const time = stillness.matches ? 0 : milliseconds / 1000;
      paint(context, width, height, time);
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
    (error: unknown) => console.warn("The picture can't be drawn", error),
  );
  return { element: canvas, start };
}

export interface FightScene {
  readonly element: HTMLCanvasElement;
  /** Changes what the scene shows, and plays what just happened, if anything did. */
  readonly update: (
    picture: FightPicture,
    happenings?: readonly Happening[],
  ) => void;
}

/** A living picture of the fight. The game also works when it can't be shown. */
export function createFightScene(): FightScene {
  let picture: FightPicture | undefined;
  const show = new FightShow();
  const { element, start } = livingPicture(
    "scene",
    (context, width, height, time) => {
      const now = performance.now() / 1000;
      if (picture) drawFight(context, width, height, picture, time, show, now);
    },
  );
  return {
    element,
    update: (next, happenings) => {
      picture = next;
      if (happenings) show.play(happenings, performance.now() / 1000);
      else show.clear();
      const { name } = ENEMIES[next.enemy];
      element.ariaLabel = `Your slime faces ${name}`;
      start();
    },
  };
}

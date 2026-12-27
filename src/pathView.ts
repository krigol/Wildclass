import { actPlan } from "./acts";
import { type Context, newLayer, type Point } from "./art/draw";
import { type ImageName, loadImages, urlOf } from "./art/images";
import { drawCompass, drawLake, drawLand } from "./art/map/land";
import { drawCross, drawRibbon, drawRoad } from "./art/map/marks";
import { drawCurl, drawPaper } from "./art/map/paper";
import { campfire, signpost } from "./art/map/signs";
import { drawSlime } from "./art/slime/slime";
import { button, create } from "./dom";
import { ENEMIES } from "./enemies";
import { experienceBar } from "./experienceView";
import { maxHealth } from "./fight";
import {
  keyOf,
  MAP_HEIGHT,
  MAP_START,
  MAP_WIDTH,
  middleOf,
  roadsOf,
  seedOf,
  stillPossible,
} from "./mapLayout";
import { paintedNote, paintedPage } from "./paintedView";
import type { Path, Stop } from "./path";
import { nextStops, type Position, type Run } from "./run";
import { slimeLook } from "./slimeLook";

const PLACES: Readonly<Record<Stop["place"], string>> = {
  fight: "Fight",
  elite: "Elite",
  boss: "Boss",
  event: "Event",
  rest: "Rest",
};
const HINTS: readonly (readonly [Stop["place"], string])[] = [
  ["fight", "1 experience."],
  ["elite", "a hard fight for 2 experience and a monster core."],
  ["event", "a surprise with a choice."],
  ["rest", "recover health or train a skill."],
  ["boss", "beat it to save a skill for later runs."],
];

/** Which sheets of parchment they are. */
const PAPERS = { status: 70_000, hints: 71_000 };

/** How wide the drawings are, in units of the map. */
const FIGURE_WIDTHS = {
  wolf: 86,
  sentinel: 74,
  witch: 82,
  ogre: 96,
  toad: 84,
  bat: 88,
  boar: 90,
  tree: 88,
  kobold: 76,
  crawler: 90,
  hound: 90,
  miner: 82,
  shaman: 78,
  golem: 94,
  spider: 98,
  wyrm: 142,
  guard: 84,
  gargoyle: 88,
  banshee: 80,
  doctor: 78,
  jester: 80,
  headsman: 94,
  colossus: 98,
  king: 146,
  reeve: 142,
  event: 72,
  rest: 72,
} as const;

/** Canvas pixels for each unit of the map, so it is sharp on most screens. */
const DENSITY = 2;

const isSame = (one: Position, other: Position) =>
  one.step === other.step && one.index === other.index;

function moveTo(element: HTMLElement, [x, y]: Point): void {
  element.style.left = `${(x / MAP_WIDTH) * 100}%`;
  element.style.top = `${(y / MAP_HEIGHT) * 100}%`;
}

function newMapLayer(): Context {
  const layer = newLayer(MAP_WIDTH * DENSITY, MAP_HEIGHT * DENSITY);
  layer.scale(DENSITY, DENSITY);
  return layer;
}

/** The paper and the land don't change during a run, so they are drawn once. */
const lands = new WeakMap<Path, HTMLCanvasElement>();

function landOf(run: Run, seed: number): HTMLCanvasElement {
  const { act, path } = run;
  const known = lands.get(path);
  if (known) return known;
  const layer = newMapLayer();
  const stops = path.flatMap((list, step) =>
    list.map((_, index) => middleOf(path, { step, index }, seed)),
  );
  drawPaper(layer);
  drawLand(layer, [MAP_START, ...stops], roadsOf(run, seed), seed, act);
  drawCompass(layer, [1100, 142], 46);
  drawLake(layer, [1062, 528]);
  drawCurl(layer);
  drawRibbon(layer);
  lands.set(path, layer.canvas);
  return layer.canvas;
}

function drawMap(run: Run, seed: number): HTMLCanvasElement {
  const layer = newMapLayer();
  layer.drawImage(landOf(run, seed), 0, 0, MAP_WIDTH, MAP_HEIGHT);
  roadsOf(run, seed).forEach((road, index) => {
    drawRoad(layer, road, index * 9);
  });
  layer.canvas.className = "map-paper";
  layer.canvas.ariaHidden = "true";
  return layer.canvas;
}

/** Red crosses over the stops that the hero has been to, and over the start. */
function drawCrosses({ path, route }: Run, seed: number): HTMLCanvasElement {
  const layer = newMapLayer();
  const [startX, startY] = MAP_START;
  drawCross(layer, [startX, startY + 22], 15, seed);
  for (const position of route) {
    drawCross(layer, middleOf(path, position, seed), 26, seed + position.step);
  }
  layer.canvas.className = "map-paper";
  layer.canvas.ariaHidden = "true";
  return layer.canvas;
}

function figureOf(stop: Stop): HTMLElement {
  const figure = create("span", "figure");
  const id = "enemy" in stop ? stop.enemy : stop.place;
  const width = (FIGURE_WIDTHS[id] / MAP_WIDTH) * 100;
  figure.style.setProperty("--width", `${width}cqw`);
  if ("enemy" in stop) {
    const image = create("img", "");
    const name: ImageName = `enemy-${stop.enemy}`;
    image.src = urlOf(name);
    image.alt = "";
    figure.append(image);
  } else {
    // These are put together from paintings, so they need them to be loaded.
    void loadImages().then(
      () => figure.append(stop.place === "rest" ? campfire() : signpost()),
      () => undefined,
    );
  }
  return figure;
}

/** The living slime on the map. Without paintings, the map works without it. */
function heroOn(map: HTMLElement, run: Run, at: Point): void {
  const context = newLayer(300, 300);
  const { canvas } = context;
  canvas.className = "map-hero";
  canvas.ariaHidden = "true";
  moveTo(canvas, at);
  const look = slimeLook(run.hero.level, run.usage);
  const stillness = matchMedia("(prefers-reduced-motion: reduce)");
  const draw = (milliseconds: number) => {
    // It stops when the map leaves the page.
    if (!canvas.isConnected) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    const time = stillness.matches ? 0 : milliseconds / 1000;
    drawSlime(context, [150, 262], 190, look, time);
    requestAnimationFrame(draw);
  };
  void loadImages().then(
    () => {
      map.append(canvas);
      map.classList.add("has-hero");
      requestAnimationFrame(draw);
    },
    (error: unknown) => console.warn("The hero can't be drawn", error),
  );
}

/**
 * The whole map, with a button for every stop that the hero can reach now. Above
 * it is the way to the next level, with the experience gained since the last stop
 * if that brought no level-up.
 */
export function pathView(
  run: Run,
  gained: number,
  onTravel: (index: number) => void,
): HTMLElement {
  const { hero, path, route } = run;
  const seed = seedOf(path);
  const reachable = nextStops(run);
  const possible = stillPossible(run);
  const here = route.at(-1);
  const stops = path.flatMap((step, stepIndex) =>
    step.map((stop, index) => {
      const position = { step: stepIndex, index };
      const canGo = reachable.some((other) => isSame(other, position));
      const token = button("", () => onTravel(index), canGo);
      const name = "enemy" in stop ? ENEMIES[stop.enemy].name : "";
      token.append(
        figureOf(stop),
        create("strong", "", PLACES[stop.place]),
        ...(name ? [create("span", "", name)] : []),
      );
      token.className = "stop";
      token.dataset.place = stop.place;
      token.dataset.key = `stop-${keyOf(position)}`;
      token.ariaLabel = `Step ${stepIndex + 1}: ${PLACES[stop.place]}${name ? `, ${name}` : ""}`;
      if (route.some((other) => isSame(other, position))) {
        token.classList.add("visited");
      } else if (!possible.has(keyOf(position))) {
        token.classList.add("missed");
      }
      if (here && isSame(here, position)) token.ariaCurrent = "location";
      moveTo(token, middleOf(path, position, seed));
      return token;
    }),
  );
  const heroAt = here ? middleOf(path, here, seed) : MAP_START;
  const map = create(
    "div",
    "map",
    drawMap(run, seed),
    create("h2", "", actPlan(run.act).name),
    ...stops,
    drawCrosses(run, seed),
  );
  heroOn(map, run, heroAt);
  const scroller = create("div", "map-scroller", map);
  // On a narrow screen the map scrolls, so it starts where the hero is.
  requestAnimationFrame(() => {
    const x = (heroAt[0] / MAP_WIDTH) * scroller.scrollWidth;
    scroller.scrollLeft = x - scroller.clientWidth * 0.35;
  });
  return paintedPage(
    "traveling",
    actPlan(run.act).places.fight,
    paintedNote(
      create(
        "div",
        "path-status",
        create(
          "span",
          "energy",
          `Level ${hero.level} · ${hero.health} of ${maxHealth(hero)} health`,
        ),
        experienceBar(run, { gained }),
      ),
      PAPERS.status,
    ),
    scroller,
    paintedNote(
      create(
        "p",
        "",
        HINTS.map(([place, hint]) => `${PLACES[place]}: ${hint}`).join(" "),
      ),
      PAPERS.hints,
    ),
  );
}

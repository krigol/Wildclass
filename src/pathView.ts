import { button, create } from "./dom";
import { enemyAt } from "./enemies";
import { maxHealth } from "./fight";
import type { Path, Stop } from "./path";
import { experienceLeft, nextStops, type Position, type Run } from "./run";

const PLACES: Readonly<Record<Stop["place"], string>> = {
  fight: "Fight",
  elite: "Elite",
  boss: "Boss",
  event: "Event",
  rest: "Rest",
};
const HINTS: readonly (readonly [Stop["place"], string])[] = [
  ["fight", "1 experience."],
  ["elite", "a hard fight for 2 experience."],
  ["event", "a surprise with a choice."],
  ["rest", "recover health or train a skill."],
];

const isSame = (one: Position, other: Position) =>
  one.step === other.step && one.index === other.index;

/** The middle of a stop, in percent of the map. */
function middleOf(path: Path, { step, index }: Position) {
  const stops = path[step]?.length ?? 1;
  return {
    x: ((step + 0.5) / path.length) * 100,
    y: ((index + 0.5) / stops) * 100,
  };
}

function road(path: Path, from: Position, to: Position, walked: boolean) {
  const [start, end] = [middleOf(path, from), middleOf(path, to)];
  const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
  line.setAttribute("x1", `${start.x}%`);
  line.setAttribute("y1", `${start.y}%`);
  line.setAttribute("x2", `${end.x}%`);
  line.setAttribute("y2", `${end.y}%`);
  if (walked) line.setAttribute("class", "walked");
  return line;
}

function roads({ path, route }: Run): SVGSVGElement {
  const map = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  map.setAttribute("aria-hidden", "true");
  const onRoute = (position: Position) =>
    route.some((other) => isSame(other, position));
  path.forEach((stops, step) => {
    stops.forEach(({ next }, index) => {
      for (const target of next) {
        const from = { step, index };
        const to = { step: step + 1, index: target };
        map.append(road(path, from, to, onRoute(from) && onRoute(to)));
      }
    });
  });
  return map;
}

function describeExperience(run: Run): string {
  const left = experienceLeft(run);
  return left === undefined
    ? "You are at the highest level of this act"
    : `${left} more experience for level ${run.hero.level + 1}`;
}

/** The whole map, with a button for every stop that the hero can reach now. */
export function pathView(
  run: Run,
  onTravel: (index: number) => void,
): HTMLElement[] {
  const { hero, path, route } = run;
  const reachable = nextStops(run);
  const here = route.at(-1);
  const stops = path.flatMap((step, stepIndex) =>
    step.map((stop, index) => {
      const position = { step: stepIndex, index };
      const canGo = reachable.some((other) => isSame(other, position));
      const token = button("", () => onTravel(index), canGo);
      const name =
        "enemy" in stop ? enemyAt(stop.enemy, stepIndex + 1).name : "";
      token.append(
        create("strong", "", PLACES[stop.place]),
        ...(name ? [create("span", "", name)] : []),
      );
      token.className = "stop";
      token.dataset.place = stop.place;
      token.dataset.key = `stop-${stepIndex}-${index}`;
      token.ariaLabel = `Step ${stepIndex + 1}: ${PLACES[stop.place]}${name ? `, ${name}` : ""}`;
      if (route.some((other) => isSame(other, position))) {
        token.classList.add("visited");
      }
      if (here && isSame(here, position)) token.ariaCurrent = "location";
      const { x, y } = middleOf(path, position);
      token.style.left = `${x}%`;
      token.style.top = `${y}%`;
      return token;
    }),
  );
  const map = create("div", "map", roads(run), ...stops);
  const scroller = create("div", "map-scroller", map);
  // On a narrow screen the map scrolls, so it starts where the hero is.
  requestAnimationFrame(() => {
    const share = Math.max(0, route.length - 1) / path.length;
    scroller.scrollLeft = share * scroller.scrollWidth;
  });
  return [
    create("h2", "", "Choose your way"),
    create(
      "p",
      "energy",
      `Level ${hero.level} · ${hero.health} of ${maxHealth(hero.level)} health · ${describeExperience(run)}`,
    ),
    scroller,
    create(
      "p",
      "",
      HINTS.map(([place, hint]) => `${PLACES[place]}: ${hint}`).join(" "),
    ),
  ];
}

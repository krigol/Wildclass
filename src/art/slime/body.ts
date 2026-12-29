import { DEGREE, newLayer, type Point } from "../draw";
import { imageOf, type SlimeBody } from "../images";

export type Rank = 1 | 2 | 3;

/** Bodies are painted on squares of this size, and every number here fits them. */
export const PAINTING = 640;

type BodyKind =
  | "rank1"
  | "rank2"
  | "frost"
  | "fire"
  | "physical"
  | "storm"
  | "nature"
  | "shadow"
  | "holy";

/** Where Physical's sword wings are attached. */
interface Wing {
  /** How far the whole wing turns down, in degrees. */
  readonly turn: number;
  /** The shoulder's height above or below the middle, in radii. */
  readonly height: number;
  /** How deep the shoulder sits in the body, in radii. */
  readonly depth: number;
  readonly size?: number;
}

interface BodyPlan {
  readonly middle: Point;
  readonly radius: number;
  /** The line it stands on. */
  readonly ground: number;
  /** The radius compared to the slime's full size. */
  readonly size: number;
  /** The top of the skull. */
  readonly head: number;
  /** Where Holy's orb shines. */
  readonly chest: Point;
  /** Stays clear of the second type. */
  readonly face: {
    readonly middle: Point;
    readonly width: number;
    readonly height: number;
  };
  /** Where wraps and patches sit. */
  readonly belly: { readonly middle: Point; readonly width: number };
  /** Where a consumed monster core stays: below the mouth, and inside the outline. */
  readonly core: { readonly middle: Point; readonly radius: number };
  readonly floats?: boolean;
  /** The angle at which props beside this body float. */
  readonly side?: number;
  /** The left and right edge, for bodies whose wings or tail don't count. */
  readonly span?: readonly [left: number, right: number];
  readonly wing?: Wing;
}

const face = (x: number, y: number, width: number, height: number) => ({
  middle: [x, y] as const,
  width,
  height,
});
const belly = (x: number, y: number, width: number) => ({
  middle: [x, y] as const,
  width,
});
const core = (x: number, y: number, radius: number) => ({
  middle: [x, y] as const,
  radius,
});
/** Makes every rank 3 body equally tall. */
const sizeOf = (radius: number, top: number, ground: number) =>
  (0.76 * radius) / (ground - top);

const PLANS: Readonly<Record<BodyKind, BodyPlan>> = {
  rank1: {
    middle: [322, 309],
    radius: 181,
    ground: 526,
    size: 0.185,
    head: 130,
    chest: [322, 402],
    face: face(365, 292, 112, 60),
    belly: belly(322, 425, 165),
    core: core(305, 431, 68),
  },
  rank2: {
    middle: [320, 272],
    radius: 192,
    ground: 555,
    size: 0.205,
    head: 80,
    chest: [320, 392],
    face: face(355, 264, 112, 56),
    belly: belly(322, 410, 158),
    core: core(312, 414, 80),
  },
  frost: {
    middle: [320, 320],
    radius: 155,
    ground: 552,
    size: sizeOf(155, 75, 552),
    head: 80,
    chest: [345, 418],
    face: face(365, 312, 92, 50),
    belly: belly(345, 440, 130),
    core: core(345, 438, 63),
  },
  fire: {
    middle: [320, 320],
    radius: 165,
    ground: 584,
    size: sizeOf(165, 60, 584),
    head: 130,
    chest: [327, 462],
    face: face(327, 362, 95, 52),
    belly: belly(327, 475, 150),
    core: core(327, 488, 68),
  },
  physical: {
    middle: [323, 326],
    radius: 163,
    ground: 602,
    size: sizeOf(163, 37, 602),
    head: 70,
    chest: [374, 476],
    face: face(378, 322, 108, 62),
    belly: belly(330, 505, 105),
    core: core(330, 468, 74),
  },
  storm: {
    middle: [315, 258],
    radius: 163,
    ground: 598,
    size: sizeOf(163, 75, 598),
    head: 78,
    chest: [342, 378],
    face: face(348, 264, 82, 44),
    belly: belly(320, 400, 125),
    core: core(320, 400, 69),
    floats: true,
    wing: { turn: 6, height: 0.2, depth: 0.2 },
  },
  nature: {
    middle: [312, 326],
    radius: 156,
    ground: 577,
    size: sizeOf(156, 65, 577),
    head: 70,
    chest: [358, 418],
    face: face(355, 325, 88, 40),
    belly: belly(335, 440, 110),
    core: core(335, 441, 68),
    wing: { turn: 8, height: 0.12, depth: -0.02 },
  },
  shadow: {
    middle: [320, 330],
    radius: 150,
    ground: 602,
    size: sizeOf(150, 50, 602),
    head: 135,
    chest: [342, 414],
    face: face(340, 288, 92, 56),
    belly: belly(318, 465, 105),
    core: core(318, 440, 73),
    floats: true,
    span: [190, 448],
    wing: { turn: 4, height: 0.08, depth: 0 },
  },
  holy: {
    middle: [330, 330],
    radius: 145,
    ground: 590,
    size: sizeOf(145, 98, 590),
    head: 180,
    chest: [328, 440],
    face: face(358, 287, 90, 48),
    belly: belly(328, 440, 85),
    core: core(328, 423, 65),
    floats: true,
    side: 33,
    span: [150, 510],
    wing: { turn: 58, height: 0.3, depth: 0.62, size: 0.84 },
  },
};

export interface Body extends BodyPlan {
  readonly left: number;
  readonly right: number;
  /** The lowest painted point. */
  readonly bottom: number;
  /** How far the outline is from the middle, for every fifth degree from the top. */
  readonly reach: readonly number[];
}

const STEP = 5;
const REACH_STEPS = 360 / STEP;
/** How solid a painted dot has to be to belong to the body. */
const SOLID = 90;

function measure(plan: BodyPlan, painting: SlimeBody): Body {
  const layer = newLayer(PAINTING, PAINTING);
  layer.drawImage(imageOf(painting), 0, 0, PAINTING, PAINTING);
  const { data } = layer.getImageData(0, 0, PAINTING, PAINTING);
  const isSolid = (x: number, y: number) =>
    x >= 0 &&
    y >= 0 &&
    x < PAINTING &&
    y < PAINTING &&
    (data[(Math.floor(y) * PAINTING + Math.floor(x)) * 4 + 3] ?? 0) > SOLID;

  const [middleX, middleY] = plan.middle;
  const reach = Array.from({ length: REACH_STEPS }, (_, index) => {
    const angle = index * STEP * DEGREE;
    let furthest = 0;
    for (let distance = 30; distance < 420; distance += 3) {
      const x = middleX + Math.sin(angle) * distance;
      const y = middleY - Math.cos(angle) * distance;
      if (isSolid(x, y)) furthest = distance;
    }
    return furthest;
  });

  let [left, right, bottom] = [PAINTING, 0, 0];
  for (let y = 0; y < PAINTING; y += 2) {
    for (let x = 0; x < PAINTING; x += 2) {
      if (!isSolid(x, y)) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      bottom = y;
    }
  }
  if (plan.span) [left, right] = plan.span;
  return { ...plan, left, right, bottom, reach };
}

const measured = new Map<BodyKind, Body>();

/** The body for a rank and its strongest type. Each is measured only once. */
export function bodyOf(rank: Rank, painting: SlimeBody): Body {
  const kind =
    rank === 3 ? (painting.replace("body-3-", "") as BodyKind) : `rank${rank}`;
  const known = measured.get(kind as BodyKind);
  if (known) return known;
  // Ranks 1 and 2 have the same outline for every type.
  const outline: SlimeBody = rank === 3 ? painting : `body-${rank}-plain`;
  const body = measure(PLANS[kind as BodyKind], outline);
  measured.set(kind as BodyKind, body);
  return body;
}

function reachNear(
  { reach }: Body,
  degrees: number,
  offsets: readonly number[],
): number[] {
  const index = Math.round(degrees / STEP) + REACH_STEPS;
  return offsets.map((offset) => reach[(index + offset) % REACH_STEPS] ?? 0);
}

/** How far out something must be at this angle to float free of the body. */
export function outside(body: Body, degrees: number): number {
  return Math.max(...reachNear(body, degrees, [-2, -1, 0, 1, 2]));
}

/** How far out something can start at this angle and still touch the body. */
export function edge(body: Body, degrees: number): number {
  return Math.min(...reachNear(body, degrees, [-1, 0, 1]));
}

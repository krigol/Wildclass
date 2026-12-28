import { strengthOf } from "../balance";
import type { Beat } from "../happenings";
import type { Skill, SpellClass } from "../skill";
import {
  type Context,
  DEGREE,
  fillCircle,
  isolated,
  mix,
  type Point,
  place,
  placeByHeight,
  radial,
  scatter,
  TURN,
} from "./draw";
import { drawLightning } from "./slime/lightning";
import { drawSword } from "./slime/swords";
import { TYPE_LIGHT } from "./slimeMoment";

/** One piece of a spell, such as a single bolt of lightning. */
export interface Strike {
  readonly type: SpellClass;
  /** When it hits, in seconds. */
  readonly at: number;
  /** 1 is the size of a weak spell of a single type. */
  readonly size: number;
  /** Where it hits, from -1 to 1, measured from the enemy's chest. */
  readonly aside: number;
  readonly above: number;
  readonly seed: number;
  readonly strength: 1 | 2 | 3;
}

/** Where a spell comes from, and what it hits. */
export interface Target {
  readonly from: Point;
  readonly chest: Point;
  /** The height of the ground. */
  readonly ground: number;
  /** Everything in the scene is measured with it. */
  readonly unit: number;
}

/** How long a strike can be seen before and after it hits. */
const FLIGHT = 0.3;
export const STRIKE_SECONDS = 0.6;

/** Seconds between two strikes of one spell. */
const PACE = { 1: 0.09, 2: 0.1, 3: 0.055 };

/** From left to right. Two types that take turns end up on both sides. */
const FOUR = [1, 3, 2, 0];

/** A weak spell shows each type once, and stronger ones share out more strikes. */
function countOf(strength: 1 | 2 | 3, types: number): number {
  return { 1: types, 2: Math.max(4, types), 3: 13 }[strength];
}

export function strikesOf(skill: Skill, at: number): Strike[] {
  const { types } = skill;
  const strength = strengthOf(skill.effects);
  const count = types.length > 0 ? countOf(strength, types.length) : 0;
  const isAlone = count === 1;
  return Array.from({ length: count }, (_, index) => {
    const seed = at * 7 + index * 3.7;
    // Spread out evenly, but never from one side to the other in order.
    const spot = count === 4 ? (FOUR[index] ?? 0) : (index * 5) % count;
    const column = spot / Math.max(1, count - 1);
    return {
      type: types[index % types.length] as SpellClass,
      at: at + index * PACE[strength],
      size: isAlone
        ? 1
        : { 1: 0.62, 2: 0.78, 3: mix(0.6, 1, scatter(seed)) }[strength],
      aside: isAlone ? 0 : column * 2 - 1,
      above: isAlone ? 0 : scatter(seed + 1) * 2 - 1,
      seed,
      strength,
    };
  });
}

/** Everything that flies in one action. Only a skill's first hit is the whole spell. */
export function strikesFor(beats: readonly Beat[]): Strike[] {
  const seen = new Map<Skill, number>();
  return beats.flatMap(({ happening, at }) => {
    const { kind, who, skill } = happening;
    if (kind !== "hit" || who !== "enemy" || !skill) return [];
    const hits = seen.get(skill) ?? 0;
    seen.set(skill, hits + 1);
    const type = skill.types[hits % skill.types.length];
    if (hits === 0 || !type) return strikesOf(skill, at);
    const aside = scatter(hits) * 1.6 - 0.8;
    const above = scatter(hits + 9) - 0.5;
    const seed = at * 7;
    return [{ type, at, size: 0.7, aside, above, seed, strength: 1 }];
  });
}

/** What a type's strike needs to draw itself at one moment. */
interface Moment {
  readonly context: Context;
  readonly from: Point;
  readonly hit: Point;
  readonly ground: number;
  readonly size: number;
  readonly seed: number;
  /** From 0 to 1 on its way. It stays 1 after the hit. */
  readonly flight: number;
  /** From 0 to 1 after the hit. */
  readonly after: number;
}

function along(
  [x, y]: Point,
  [toX, toY]: Point,
  share: number,
  arc = 0,
): Point {
  return [
    mix(x, toX, share),
    mix(y, toY, share) - Math.sin(share * Math.PI) * arc,
  ];
}

/** Pops up quickly, a little too big at first, and then fades. */
function pop(after: number): {
  readonly grown: number;
  readonly alpha: number;
} {
  const grown = after < 0.25 ? (after / 0.25) * 1.15 : mix(1.15, 1, after);
  return { grown, alpha: Math.min(1, (1 - after) * 2) };
}

function drawFlash(
  { context, hit, size, after }: Moment,
  type: SpellClass,
): void {
  if (after <= 0) return;
  const light = TYPE_LIGHT[type];
  const radius = size * 0.85;
  fillCircle(
    context,
    hit,
    radius,
    radial(context, hit, 0, radius, [
      [0, `rgba(${light},${0.85 * (1 - after)})`],
      [1, `rgba(${light},0)`],
    ]),
  );
}

/** Paintings that fly apart from the point of the hit. */
function scatterPieces(
  { context, hit: [x, y], size, seed, after }: Moment,
  name: "shard" | "snowflake" | "leaf-right" | "flame" | "smoke",
  count: number,
  width: number,
): void {
  for (let index = 0; index < count; index++) {
    const angle = (index / count + scatter(seed + index) * 0.12) * TURN;
    const distance =
      size * mix(0.4, 0.75, scatter(seed + index * 3)) * after ** 0.6;
    const at: Point = [
      x + Math.cos(angle) * distance,
      y + Math.sin(angle) * distance + size * 0.35 * after * after,
    ];
    place(context, name, at, size * width * (1 - after * 0.5), {
      rotation: angle / DEGREE + 90 + after * 90,
      alpha: Math.min(1, (1 - after) * 2),
    });
  }
}

/** Each type can be told apart by how it moves, not only by its colour. */
const DRAW: Readonly<Record<SpellClass, (moment: Moment) => void>> = {
  /** A ball of fire flies in an arc, and flames shoot up where it hits. */
  fire: (moment) => {
    const { context, from, hit, size, flight, after } = moment;
    if (after === 0) {
      const at = (share: number) => along(from, hit, share, size * 0.7);
      for (const [behind, width] of [
        [0.2, 0.2],
        [0.12, 0.28],
      ] as const) {
        if (flight < behind) continue;
        const alpha = 0.7;
        place(context, "flame", at(flight - behind), size * width, {
          rotation: -80,
          alpha,
        });
      }
      place(context, "fire-orb", at(flight), size * 0.42, { rotation: -80 });
      return;
    }
    const { grown, alpha } = pop(after);
    for (const [aside, share] of [
      [-0.26, 0.62],
      [0.27, 0.68],
      [0, 1],
    ] as const) {
      const flicker = 1 + Math.sin(after * 22 + aside * 9) * 0.07;
      const [x, y] = hit;
      place(
        context,
        "flame",
        [x + aside * size, y + size * 0.42],
        size * 0.62 * share * grown,
        { alpha, standing: true, stretch: flicker },
      );
    }
    scatterPieces(moment, "flame", 5, 0.12);
  },
  /** A shard flies fast and straight, and breaks into crystals. */
  frost: (moment) => {
    const { context, from, hit, size, flight, after } = moment;
    if (after === 0) {
      const [x, y] = along(from, hit, flight ** 1.5);
      const angle = Math.atan2(hit[1] - from[1], hit[0] - from[0]) / DEGREE;
      for (const [behind, alpha] of [
        [0.5, 0.25],
        [0.25, 0.5],
        [0, 1],
      ] as const) {
        const at: Point = [x - behind * size * 0.6, y];
        place(context, "shard", at, size * 0.26, {
          rotation: angle + 90,
          alpha,
        });
      }
      return;
    }
    const { grown, alpha } = pop(after);
    const [x, y] = hit;
    place(context, "ice", [x, y + size * 0.4], size * 0.85 * grown, {
      alpha,
      standing: true,
    });
    scatterPieces(moment, "shard", 6, 0.09);
    scatterPieces({ ...moment, seed: moment.seed + 40 }, "snowflake", 4, 0.17);
  },
  /** Lightning comes from the sky, and is there at once. */
  storm: ({ context, hit: [x, y], ground, size, seed, after }) => {
    if (after === 0 || after > 0.75) return;
    // It jumps to another path once, like real lightning.
    const path = seed + (after > 0.3 ? 11 : 0);
    const lean = (scatter(seed) - 0.5) * size;
    // The lines of the lightning are made for a scene of this size.
    const scale = size / 190;
    isolated(context, () => {
      context.globalAlpha = Math.min(1, (0.75 - after) * 3);
      context.scale(scale, scale);
      const top: Point = [(x + lean) / scale, -20];
      const middle: Point = [x / scale, y / scale];
      const end: Point = [(x - lean * 0.2) / scale, ground / scale];
      drawLightning(context, {
        way: [top, middle, end],
        width: 13 * (1 - after * 0.6),
        seed: path,
        forks: 3,
      });
    });
  },
  /** Leaves whirl over like blades, and a flower opens where they hit. */
  nature: (moment) => {
    const { context, from, hit, size, seed, flight, after } = moment;
    if (after === 0) {
      for (let index = 0; index < 4; index++) {
        const own = flight * 1.25 - index * 0.08;
        if (own <= 0 || own > 1) continue;
        const [x, y] = along(from, hit, own, size * 0.25);
        const turn = own * 9 + index * 1.6 + seed;
        const wide = size * 0.24 * Math.sin(own * Math.PI);
        const at: Point = [
          x + Math.cos(turn) * wide * 0.4,
          y + Math.sin(turn) * wide,
        ];
        place(context, "leaf-right", at, size * 0.24, {
          rotation: own * 720 + index * 90,
        });
      }
      return;
    }
    const { grown, alpha } = pop(after);
    scatterPieces(moment, "leaf-right", 7, 0.18);
    place(context, "bloom", hit, size * 0.6 * grown, {
      alpha,
      rotation: after * 40,
    });
  },
  /** Arms of darkness grow out of the ground and close around the enemy. */
  shadow: (moment) => {
    const { context, hit, ground, size, flight, after } = moment;
    const [x, y] = hit;
    const up = after > 0 ? 1 - Math.max(0, after - 0.5) * 2 : flight ** 2;
    const squeeze = after > 0 ? Math.min(1, after * 5) : 0;
    const tall = (ground - y + size * 0.35) * up;
    for (const side of [-1, 1]) {
      if (tall < 1) continue;
      placeByHeight(
        context,
        "tentacle",
        [x + side * size * mix(0.5, 0.24, squeeze), ground + size * 0.05],
        tall,
        side * mix(14, -9, squeeze),
        side > 0,
      );
    }
    if (after === 0) return;
    const { grown, alpha } = pop(after);
    place(context, "smoke", hit, size * 0.75 * grown, { alpha: alpha * 0.85 });
    scatterPieces(moment, "smoke", 5, 0.2);
  },
  /** A pillar of light falls from the sky, and a sun opens in it. */
  holy: ({ context, hit, ground, size, flight, after }) => {
    const [x] = hit;
    const width = size * (after > 0 ? 0.5 * (1 - after) : 0.12 * flight);
    const bright = after > 0 ? 1 - after : flight * 0.6;
    isolated(context, () => {
      for (const [share, alpha] of [
        [1, 0.4],
        [0.62, 0.6],
        [0.28, 0.95],
      ] as const) {
        const half = (width * share) / 2;
        const light = context.createLinearGradient(0, 0, 0, ground);
        const color = share < 0.5 ? "255,255,240" : TYPE_LIGHT.holy;
        light.addColorStop(0, `rgba(${color},0)`);
        light.addColorStop(0.35, `rgba(${color},${alpha * bright})`);
        light.addColorStop(1, `rgba(${color},${alpha * bright})`);
        context.fillStyle = light;
        context.fillRect(x - half, 0, half * 2, ground);
      }
    });
    if (after === 0) return;
    const { grown, alpha } = pop(after);
    place(context, "sun-rays", hit, size * 0.95 * grown, {
      alpha,
      rotation: after * 70,
    });
    fillCircle(context, hit, size * 0.2 * grown, `rgba(255,250,220,${alpha})`);
  },
  /** A sword cuts through, and leaves a bright line. */
  physical: ({ context, hit, size, seed, flight, after }) => {
    const side = scatter(seed) > 0.5 ? 1 : -1;
    const swing = after > 0 ? Math.min(1, 0.5 + after * 2) : flight ** 3 * 0.5;
    if (flight < 0.35) return;
    const start = -115;
    const angle = mix(start, 75, swing);
    isolated(context, () => {
      context.translate(...hit);
      context.scale(side * -1, 1);
      context.translate(-size * 0.35, size * 0.2);
      context.globalAlpha = Math.min(1, (flight - 0.35) * 4, (1 - after) * 2);
      context.lineCap = "round";
      const radius = size * 0.8;
      for (const [width, color] of [
        [0.22, "rgba(217,222,232,.45)"],
        [0.09, "rgba(255,255,255,.95)"],
      ] as const) {
        context.strokeStyle = color;
        context.lineWidth = size * width * (1 - after * 0.8);
        context.beginPath();
        const tail = mix(start, angle, after);
        context.arc(0, 0, radius, (tail - 90) * DEGREE, (angle - 90) * DEGREE);
        context.stroke();
      }
      context.rotate(angle * DEGREE);
      drawSword(context, size * 0.95, size * 0.2);
    });
  },
};

/** Draws one strike. `since` is in seconds, and negative before it hits. */
export function drawStrike(
  context: Context,
  { type, size, aside, above, seed }: Strike,
  { from, chest: [x, y], ground, unit }: Target,
  since: number,
): void {
  if (since <= -FLIGHT || since >= STRIKE_SECONDS) return;
  const moment: Moment = {
    context,
    from,
    hit: [x + aside * unit * 0.24, y + above * unit * 0.13],
    ground,
    size: unit * 0.54 * size,
    seed,
    flight: Math.min(1, 1 + since / FLIGHT),
    after: Math.max(0, since / STRIKE_SECONDS),
  };
  drawFlash(moment, type);
  DRAW[type](moment);
}

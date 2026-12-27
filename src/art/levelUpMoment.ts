import { type Hero, maxHealth } from "../fight";
import { slimeLook } from "../slimeLook";
import type { Usage } from "../usage";
import { fillCircle, isolated, mix, type Point, scatter, TURN } from "./draw";
import type { Rank } from "./slime/body";
import {
  between,
  drawLight,
  drawNote,
  drawSparks,
  eased,
  type Moment,
  type MomentStage,
  type Pose,
  playMoment,
  TYPE_LIGHT,
  wobble,
} from "./slimeMoment";

interface Size {
  /** When the gathered light bursts and the new slime appears, in seconds. */
  readonly burst: number;
  readonly seconds: number;
  /** How much of everything there is, from 0 to 1. */
  readonly power: number;
}

const NEW_LEVEL: Size = { burst: 0.7, seconds: 2.6, power: 0.25 };
/**
 * An evolution, by the rank that the slime has after it. At rank 1 it only gets its
 * colours, and at rank 3 it is the biggest moment of a run.
 */
const EVOLUTION: Readonly<Record<Rank, Size>> = {
  1: { burst: 1.1, seconds: 3.2, power: 0.45 },
  2: { burst: 1.4, seconds: 3.6, power: 0.55 },
  3: { burst: 3.2, seconds: 6.4, power: 1 },
};

/** Higher than this, a slime of rank 3 leaves the picture. */
const LIFT = 0.08;
/** How long the slime takes to come down after the burst. */
const FALL = 0.22;
/** At rank 3, the new body shows this long before it stays. */
const GLIMPSES = 1.5;
const MOTES = 60;
const RAYS = 14;

function poseAt(at: number, { burst, power }: Size): Pose {
  const charge = eased(between(at, 0, burst));
  if (at < burst) {
    const trembling = Math.sin(at * 46) * charge ** 2 * 2.4 * power;
    return {
      lift: charge ** 2 * LIFT * power,
      stretch: 1 - Math.sin(charge * Math.PI) * 0.16,
      scale: 1 + charge * 0.08,
      lean: trembling,
      glow: charge * mix(0.45, 0.9, power),
    };
  }
  const since = at - burst;
  const fallen = between(since, 0, FALL);
  return {
    lift: (1 - fallen ** 2) * LIFT * power,
    stretch: 1 - wobble(since - FALL) * mix(0.16, 0.32, power),
    scale: 1 + (1 - eased(between(since, 0, 0.7))) * 0.08,
    glow: mix(0.9, mix(0.12, 0.4, power), eased(between(since, 0, 1.2))),
  };
}

/** Whether the new body shows already: at rank 3, it flickers up twice before. */
function isNew(at: number, { burst }: Size, rank: Rank): boolean {
  if (at >= burst) return true;
  const share = between(at, burst - GLIMPSES, burst);
  return rank === 3 && (share * 3) % 1.5 > 1.05;
}

/** Light that is drawn from everywhere into the slime. */
function drawMotes(
  { context, belly, size }: MomentStage,
  light: string,
  at: number,
  { burst, power }: Size,
): void {
  const count = Math.round(MOTES * power);
  for (let index = 0; index < count; index++) {
    const start = scatter(index) * burst * 0.7;
    const way = between(at, start, start + burst * 0.3);
    if (way === 0 || way === 1) continue;
    const angle = scatter(index + 100) * TURN + way * 1.4;
    const distance =
      size * mix(0.7, 1.3, scatter(index + 200)) * (1 - way ** 2);
    const mote: Point = [
      belly[0] + Math.cos(angle) * distance,
      belly[1] + Math.sin(angle) * distance * 0.7,
    ];
    const alpha = Math.min(1, way * 3) * 0.95;
    fillCircle(context, mote, size * 0.014, `rgba(${light},${alpha})`);
  }
}

/** Beams that turn slowly behind the slime. */
function drawRays(
  { context, belly, size, time }: MomentStage,
  light: string,
  strength: number,
): void {
  if (strength <= 0) return;
  const length = size * 1.5;
  isolated(context, () => {
    context.translate(...belly);
    context.rotate(time * 0.18);
    const fade = context.createRadialGradient(0, 0, 0, 0, 0, length);
    fade.addColorStop(0, `rgba(${light},${strength})`);
    fade.addColorStop(1, `rgba(${light},0)`);
    context.fillStyle = fade;
    context.beginPath();
    for (let ray = 0; ray < RAYS; ray++) {
      const angle = (ray / RAYS) * TURN;
      const half = (TURN / RAYS) * mix(0.14, 0.3, scatter(ray));
      context.moveTo(0, 0);
      context.arc(0, 0, length, angle - half, angle + half);
      context.closePath();
    }
    context.fill();
  });
}

/** A ring over the ground, from where the slime lands. */
function drawShockwave(
  { context, feet: [x, y], size }: MomentStage,
  light: string,
  since: number,
  power: number,
): void {
  const share = between(since, 0, 0.8);
  if (share === 0 || share === 1) return;
  const radius = size * mix(0.2, mix(0.7, 1.7, power), Math.sqrt(share));
  isolated(context, () => {
    context.beginPath();
    context.ellipse(x, y, radius, radius * 0.16, 0, 0, TURN);
    context.lineWidth = size * 0.03 * (1 - share);
    context.strokeStyle = `rgba(${light},${1 - share})`;
    context.stroke();
  });
}

function cover(
  { context, width, height }: MomentStage,
  color: string,
  alpha: number,
): void {
  if (alpha <= 0) return;
  context.fillStyle = `rgba(${color},${alpha})`;
  context.fillRect(0, 0, width, height);
}

const EVOLUTION_LABELS: Readonly<Record<Rank, string>> = {
  1: "takes on the colours of its magic",
  2: "grows legs",
  3: "takes its final form",
};

/** The slime of this hero reaches the next level, and perhaps evolves. */
export function levelUpMoment(hero: Hero, usage: Usage): Moment {
  const level = hero.level + 1;
  const before = slimeLook(hero.level, usage);
  const after = slimeLook(level, usage);
  const { rank } = after;
  const getsColours = before.types.length === 0 && after.types.length > 0;
  const evolves = getsColours || rank !== before.rank;
  const plan = evolves ? EVOLUTION[rank] : NEW_LEVEL;
  const { burst, seconds, power } = plan;
  const light = TYPE_LIGHT[after.types[0] ?? "physical"];
  const health = maxHealth({ ...hero, level }) - maxHealth(hero);
  /** Only an evolution makes the forest go dark. */
  const darkness = evolves ? 0.7 * power : 0;

  return playMoment({
    label: evolves
      ? `Your slime reaches level ${level} and ${EVOLUTION_LABELS[rank]}`
      : `Your slime reaches level ${level}`,
    seconds,
    forest: "forest-twilight",
    light,
    look: (at) => (isNew(at, plan, rank) ? after : before),
    pose: (at) => poseAt(at, plan),
    behind: (stage, at) => {
      const dark =
        between(at, 0, burst * 0.6) - between(at, burst, burst + 1.5);
      cover(stage, "13,12,34", darkness * dark);
      if (at < burst) drawMotes(stage, light, at, plan);
      const rays =
        at < burst
          ? between(at, burst * 0.5, burst) ** 2 * 0.6
          : mix(0.85, rank === 3 ? 0.4 : 0, between(at, burst + 0.4, seconds));
      if (evolves) drawRays(stage, light, rays * power);
      drawShockwave(stage, light, at - burst - FALL, power);
      const sparks = Math.round(mix(14, 70, power));
      drawSparks(stage, stage.belly, light, at - burst, sparks);
      if (evolves) {
        drawSparks(
          stage,
          stage.belly,
          "255,252,240",
          at - burst - 0.25,
          sparks,
        );
      }
    },
    inFront: (stage, at) => {
      // The slime itself turns into light before it bursts.
      const melting = at < burst ? between(at, burst * 0.55, burst) ** 2 : 0;
      if (melting > 0) {
        const radius = stage.size * mix(0.35, 0.7, power);
        drawLight(stage.context, stage.belly, radius, light, melting * power);
      }
      if (at >= burst) {
        const flash = (1 - between(at, burst, burst + 0.6)) ** 2;
        if (evolves) cover(stage, "255,252,240", flash * 0.9 * power);
      }
      const share = between(at, burst + 0.5, Math.min(seconds, burst + 1.7));
      drawNote(stage, `+${health} full health`, share);
    },
  });
}

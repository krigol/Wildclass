import type { Gear } from "../gear";
import type { SpellClass } from "../skill";
import {
  type Context,
  fillCircle,
  isolated,
  mix,
  type Point,
  scatter,
} from "./draw";
import { drawSign } from "./skillIcon";
import type { SlimeLook } from "./slime/slime";
import {
  between,
  drawLight,
  eased,
  type Moment,
  type MomentStage,
  playMoment,
  TYPE_LIGHT,
  wobble,
} from "./slimeMoment";

/** When things happen, in seconds. */
const FLIES = 0.7;
const GULP = 1.35;
const GROWS = 2.2;
const SECONDS = 3.2;

/** How many bits of light fly out when the slime swallows. */
const SPARKS = 22;

/** A piece of gear: the signs of its types in a glowing drop. */
export function drawGear(
  context: Context,
  types: readonly SpellClass[],
  at: Point,
  radius: number,
  { time = 0, glows = false } = {},
): void {
  const [main = "physical", second] = types;
  const light = TYPE_LIGHT[main];
  if (glows) drawLight(context, at, radius * 1.9, light, 0.55);
  fillCircle(context, at, radius, "rgba(24,20,46,.82)");
  context.lineWidth = radius * 0.1;
  context.strokeStyle = `rgb(${light})`;
  context.stroke();
  isolated(context, () => {
    context.translate(...at);
    context.rotate(Math.sin(time * 1.6) * 0.12);
    if (second) {
      const beside: Point = [radius * 0.42, radius * 0.4];
      drawSign(context, second, beside, radius * 0.75);
    }
    drawSign(context, main, [0, second ? -radius * 0.12 : 0], radius * 1.35);
  });
  // The shine that makes it look like a drop.
  isolated(context, () => {
    context.beginPath();
    context.ellipse(
      at[0] - radius * 0.4,
      at[1] - radius * 0.55,
      radius * 0.24,
      radius * 0.12,
      -0.6,
      0,
      Math.PI * 2,
    );
    context.fillStyle = "rgba(255,255,255,.6)";
    context.fill();
  });
}

function drawSparks(
  { context, mouth, size }: MomentStage,
  light: string,
  since: number,
): void {
  const age = since / 0.9;
  if (age <= 0 || age >= 1) return;
  for (let index = 0; index < SPARKS; index++) {
    const angle = scatter(index) * Math.PI * 2;
    const distance = size * mix(0.1, 0.6, scatter(index + 50)) * Math.sqrt(age);
    const spark: Point = [
      mouth[0] + Math.cos(angle) * distance,
      mouth[1] + Math.sin(angle) * distance * 0.8 + age * age * size * 0.2,
    ];
    const radius = size * 0.022 * (1 - age);
    fillCircle(context, spark, radius, `rgba(${light},${1 - age})`);
  }
}

function drawHealth(
  { context, head: [x, top], size }: MomentStage,
  health: number,
  at: number,
): void {
  const share = between(at, GROWS, SECONDS);
  if (share === 0) return;
  isolated(context, () => {
    context.globalAlpha = Math.min(1, share * 4);
    context.font = `700 ${size * 0.075}px system-ui, sans-serif`;
    context.textAlign = "center";
    context.lineJoin = "round";
    context.lineWidth = size * 0.018;
    context.strokeStyle = "#14172a";
    context.fillStyle = "#8ff0a0";
    const text = `+${health} full health`;
    // A slime of rank 3 reaches almost to the top of the picture.
    const y = Math.max(size * 0.1, top - size * (0.1 + 0.08 * eased(share)));
    context.strokeText(text, x, y);
    context.fillText(text, x, y);
  });
}

/** The piece hangs in the air, flies into the mouth and stays in the jelly. */
function drawPiece(stage: MomentStage, { types }: Gear, at: number): void {
  const { context, feet, mouth, belly, size, time } = stage;
  const radius = size * 0.11;
  if (at < GULP) {
    const flight = eased(between(at, FLIES, GULP));
    const start: Point = [
      feet[0] + size * 0.75,
      feet[1] - size * 0.55 + Math.sin(time * 3) * size * 0.02,
    ];
    const arc = Math.sin(flight * Math.PI) * size * 0.28;
    const spot: Point = [
      mix(start[0], mouth[0], flight),
      mix(start[1], mouth[1], flight) - arc,
    ];
    drawGear(context, types, spot, radius * mix(1, 0.6, flight ** 3), {
      time,
      glows: true,
    });
    return;
  }
  const sunk = eased(between(at, GULP, GROWS));
  const bob = Math.sin(time * 1.7) * size * 0.012;
  const spot: Point = [
    mix(mouth[0], belly[0], sunk),
    mix(mouth[1], belly[1], sunk) + bob,
  ];
  isolated(context, () => {
    context.globalAlpha = mix(0, 0.6, between(at, GULP, GULP + 0.35));
    drawGear(context, types, spot, radius * 0.72, { time });
  });
}

/** The slime eats a piece of gear. */
export function eatingMoment(gear: Gear, look: SlimeLook): Moment {
  const light = TYPE_LIGHT[gear.types[0] ?? "physical"];
  return playMoment({
    label: `Your slime swallows ${gear.name}`,
    seconds: SECONDS,
    forest: "forest-dusk",
    light,
    look: () => look,
    pose: (at) => {
      const reaching = eased(between(at, FLIES - 0.35, GULP - 0.1));
      const isShut = at >= GULP;
      const chewing =
        at > GULP + 0.2 && at < GROWS
          ? Math.max(0, Math.sin((at - GULP - 0.2) * 16)) * 0.22
          : 0;
      const growth = Math.sin(between(at, GROWS, GROWS + 0.6) * Math.PI);
      return {
        lean: isShut ? 0 : reaching * 7,
        stretch: isShut ? 1 - wobble(at - GULP) * 0.26 : 1 + reaching * 0.16,
        scale: 1 + growth * 0.12,
        mouth: isShut ? chewing : reaching,
        glow: isShut
          ? 0.75 * (1 - between(at, GULP, GROWS)) + growth * 0.8 + 0.12
          : 0.12,
      };
    },
    inFront: (stage, at) => {
      drawPiece(stage, gear, at);
      drawSparks(stage, light, at - GULP);
      drawHealth(stage, gear.health, at);
    },
  });
}

import type { Gear } from "../gear";
import { type CoreLook, drawCore } from "./core";
import { isolated, mix, type Point } from "./draw";
import type { SlimeLook } from "./slime/slime";
import {
  between,
  drawNote,
  drawSparks,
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

/** The core hangs in the air, flies into the mouth and stays in the jelly. */
function drawFlight(stage: MomentStage, core: CoreLook, at: number): void {
  const { context, feet, mouth, core: rest, coreRadius, size, time } = stage;
  const radius = size * 0.14;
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
    drawCore(context, core, spot, radius * mix(1, 0.6, flight ** 3), {
      time,
      glows: true,
    });
    return;
  }
  const sunk = eased(between(at, GULP, GROWS));
  const bob = Math.sin(time * 1.7) * coreRadius * 0.12;
  const spot: Point = [
    mix(mouth[0], rest[0], sunk),
    mix(mouth[1], rest[1], sunk) + bob,
  ];
  isolated(context, () => {
    context.globalAlpha = mix(0, 0.6, between(at, GULP, GULP + 0.35));
    drawCore(context, core, spot, mix(radius * 0.6, coreRadius, sunk), {
      time,
    });
  });
}

/** The slime consumes a monster core. */
export function eatingMoment(gear: Gear, look: SlimeLook): Moment {
  const light = TYPE_LIGHT[gear.types[0] ?? "physical"];
  return playMoment({
    label: `Your slime consumes ${gear.name}`,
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
      drawFlight(stage, gear, at);
      drawSparks(stage, stage.mouth, light, at - GULP);
      drawNote(
        stage,
        `+${gear.health} full health`,
        between(at, GROWS, SECONDS),
      );
    },
  });
}

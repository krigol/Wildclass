import type { EnemyId } from "../enemies";
import type { Point } from "./draw";
import {
  drawEnemy,
  drawGlow,
  drawHero,
  drawPlace,
  drawProp,
  livingPicture,
  type Stage,
} from "./fightScene";
import { campfire } from "./map/signs";
import { PLACES, type Place, type PlaceName } from "./places";
import type { SlimeLook } from "./slime/slime";

/** Who stands on the left of a place. */
export interface Cast {
  readonly hero?: SlimeLook;
  readonly enemy?: EnemyId;
  /** Whether a fire burns beside them. */
  readonly hasFire?: boolean;
}

/** Big enough to be sharp on a big screen. */
const FIRE_SIZE = 700;
const FIRE_LIGHT = "255,150,60";
const HERO_X = 0.2;
const ENEMY_X = 0.21;
const FIRE_X = 0.37;

/** A place that fills the window behind a page, with nobody in it or with a few. */
export function scenery(
  name: PlaceName,
  { hero, enemy, hasFire }: Cast = {},
): HTMLCanvasElement {
  const place: Place = PLACES[name];
  let fire: HTMLCanvasElement | undefined;
  const { element } = livingPicture(
    "splash",
    (context, width, height, time) => {
      const stage: Stage = { context, width, height, place };
      const { top, height: placeHeight } = drawPlace(stage);
      const ground = top + placeHeight * place.feet;
      const unit = Math.min(height, width * 0.51);
      if (enemy) {
        drawEnemy(stage, enemy, [width * ENEMY_X, ground], unit * 0.95, time);
      }
      if (hero) {
        const at: Point = [width * HERO_X, ground + unit * 0.02];
        drawHero(stage, at, unit * 0.6, hero, time);
      }
      if (hasFire) {
        fire ??= campfire(FIRE_SIZE);
        const size = unit * 0.24;
        const at: Point = [width * FIRE_X, ground + unit * 0.05];
        const flicker =
          0.4 + Math.sin(time * 7) * 0.03 + Math.sin(time * 3) * 0.04;
        drawGlow(context, [at[0], at[1] - size / 2], unit * 0.55, FIRE_LIGHT, [
          [0, `${flicker}`],
          [1, "0"],
        ]);
        context.drawImage(fire, at[0] - size / 2, at[1] - size, size, size);
      }
      const sway = place.props.isStill ? 0 : Math.sin(time * 1.3) * 0.05;
      for (const [x, size] of [
        [0.02, 0.24],
        // The fire burns there.
        [0.36, hasFire ? 0 : 0.18],
        [0.97, 0.26],
      ] as const) {
        drawProp(
          stage,
          place.props.front,
          [width * x, height + unit * 0.05],
          unit * size,
          { sway, flipped: x > 0.5 },
        );
      }
    },
  );
  // It is only decoration.
  element.role = "presentation";
  return element;
}

export interface Portrait {
  readonly element: HTMLCanvasElement;
  /** Changes how the slime looks. */
  readonly update: (look: SlimeLook) => void;
}

/** The slime alone, in the light of a place. */
export function portrait(name: PlaceName): Portrait {
  const place = PLACES[name];
  let look: SlimeLook = { rank: 1, types: [] };
  const { element } = livingPicture(
    "portrait",
    (context, width, height, time) => {
      context.clearRect(0, 0, width, height);
      const size = Math.min(height * 0.62, width * 0.88);
      drawHero(
        { context, width, height, place },
        [width / 2, height * 0.93],
        size,
        look,
        time,
      );
    },
  );
  element.ariaLabel = "Your slime";
  return {
    element,
    update: (next) => {
      look = next;
    },
  };
}

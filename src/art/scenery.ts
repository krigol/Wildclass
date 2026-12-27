import {
  drawHero,
  drawPlace,
  drawProp,
  livingPicture,
  type Stage,
} from "./fightScene";
import { PLACES, type PlaceName } from "./places";
import type { SlimeLook } from "./slime/slime";

/** A quiet place that fills the window behind a page. */
export function scenery(name: PlaceName): HTMLCanvasElement {
  const place = PLACES[name];
  const { element } = livingPicture(
    "splash",
    (context, width, height, time) => {
      const stage: Stage = { context, width, height, place };
      drawPlace(stage);
      const unit = Math.min(height, width * 0.51);
      const sway = Math.sin(time * 1.3) * 0.05;
      for (const [x, size] of [
        [0.02, 0.24],
        [0.36, 0.18],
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

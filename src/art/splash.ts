import {
  drawEnemy,
  drawGlow,
  drawHero,
  drawPlace,
  drawProp,
  livingPicture,
  type Stage,
} from "./fightScene";
import { PLACES } from "./places";

/** The grown slime against the three bosses, for the first page of the game. */
export function splash(): HTMLCanvasElement {
  const place = PLACES.dusk;
  const { element, start } = livingPicture(
    "",
    (context, width, height, time) => {
      const stage: Stage = { context, width, height, place };
      const { top, height: placeHeight } = drawPlace(stage);
      const ground = top + placeHeight * place.feet;
      const unit = Math.min(height, width * 0.55);
      const middle = width / 2;
      const haze = (x: number, up: number, radius: number, alpha: number) =>
        drawGlow(
          context,
          [middle + unit * x, ground - unit * up],
          unit * radius,
          place.haze,
          [
            [0, `${alpha}`],
            [1, "0"],
          ],
        );
      const back = ground - unit * 0.05;
      drawEnemy(stage, "wyrm", [middle + unit * 0.12, back], unit * 0.8, time);
      drawEnemy(
        stage,
        "reeve",
        [middle + unit * 0.74, back],
        unit * 0.84,
        time + 1,
      );
      // What is further away is paler.
      haze(0.4, 0.3, 0.7, 0.4);
      drawEnemy(
        stage,
        "king",
        [middle + unit * 0.44, ground],
        unit * 0.92,
        time + 2,
      );
      haze(-0.48, 0.3, 0.6, 0.45);
      drawHero(
        stage,
        [middle - unit * 0.52, ground + unit * 0.06],
        unit * 0.7,
        { rank: 3, types: ["frost", "storm", "fire"] },
        time,
      );
      const sway = Math.sin(time * 1.3) * 0.05;
      for (const [x, size] of [
        [-0.86, 0.26],
        [-0.02, 0.2],
        [0.8, 0.28],
      ] as const) {
        drawProp(
          stage,
          place.props.front,
          [middle + unit * x, height + unit * 0.04],
          unit * size,
          { sway, flipped: x > 0 },
        );
      }
    },
  );
  element.ariaLabel =
    "A big, colourful slime stands against three bosses in a dark forest";
  start();
  return element;
}

import type { SpellClass } from "../../skill";
import { DEGREE, isolated, place } from "../draw";
import { imageOf } from "../images";
import { grow, growLeaf, type Slime } from "./parts";

/** Pairs of an angle and a length, for each rank. */
type Spikes = readonly (readonly [degrees: number, length: number])[];

interface CrownPlan {
  /** Drawn behind the body, before it. */
  readonly behind?: (slime: Slime, rank: 1 | 2, sway: number) => void;
  /** Drawn on top of the body. */
  readonly inFront?: (slime: Slime, rank: 1 | 2) => void;
}

const SHARDS: Readonly<Record<1 | 2, Spikes>> = {
  1: [
    [-24, 112],
    [24, 112],
    [0, 150],
  ],
  2: [
    [-38, 86],
    [38, 86],
    [-20, 120],
    [20, 120],
    [0, 165],
  ],
};
const FLAMES: Readonly<Record<1 | 2, Spikes>> = {
  1: [
    [-24, 105],
    [24, 105],
    [0, 140],
  ],
  2: [
    [-38, 84],
    [38, 84],
    [-20, 115],
    [20, 115],
    [0, 160],
  ],
};
const BOLTS: Readonly<Record<1 | 2, Spikes>> = {
  1: [
    [-22, 112],
    [22, 112],
  ],
  2: [
    [-36, 104],
    [36, 104],
    [-13, 146],
    [13, 146],
  ],
};

/** The steel cap. Its rim is as wide as the head where it sits. */
function drawHelmet({ context, body }: Slime, rank: 1 | 2): void {
  const { radius, head, reach } = body;
  const [middleX, middleY] = body.middle;
  const height = middleY - head - radius * (rank === 1 ? 0.44 : 0.4);
  let half = 0;
  for (let index = 0; index <= 18; index++) {
    const angle = index * 5 * DEGREE;
    const distance = reach[index] ?? 0;
    if (Math.cos(angle) * distance >= height) {
      half = Math.max(half, Math.sin(angle) * distance);
    }
  }
  const image = imageOf("helmet");
  const width = half * 2 + radius * 0.09;
  const fullHeight = (width * image.height) / image.width;
  // The dome is pressed flatter than the rim, so both parts are drawn apart.
  const rimShare = 0.34;
  const rim = fullHeight * rimShare * 0.8;
  const dome = fullHeight * (1 - rimShare) * 0.56;
  const bottom = head + radius * (rank === 1 ? 0.6 : 0.56);
  const left = middleX + 1 - width / 2;
  const split = image.height * (1 - rimShare);
  const rimTop = bottom - rim;
  context.drawImage(
    image,
    0,
    split,
    image.width,
    image.height * rimShare,
    left,
    rimTop,
    width,
    rim,
  );
  context.drawImage(
    image,
    0,
    0,
    image.width,
    split + 1,
    left,
    rimTop - dome,
    width,
    dome + 0.8,
  );
}

/** What the strongest type adds to ranks 1 and 2. A rank 3 body needs no crown. */
export const CROWNS: Readonly<Record<SpellClass, CrownPlan>> = {
  frost: {
    behind: (slime, rank) => {
      for (const [degrees, length] of SHARDS[rank]) {
        grow(slime, "shard", degrees, length, { sink: 46 });
      }
    },
  },
  fire: {
    behind: (slime, rank, sway) => {
      for (const [degrees, length] of FLAMES[rank]) {
        grow(slime, "flame", degrees, length, { sink: 28, sway: sway * 1.6 });
      }
    },
  },
  storm: {
    behind: (slime, rank, sway) => {
      for (const [degrees, length] of BOLTS[rank]) {
        grow(slime, "bolt", degrees, length, {
          sink: 24,
          flipped: degrees > 0,
          tilt: degrees < 0 ? 6 : -6,
          sway: sway * 0.6,
        });
      }
    },
  },
  nature: {
    behind: (slime, rank, sway) => {
      if (rank === 2) {
        for (const degrees of [-32, 32]) growLeaf(slime, degrees, 92, sway);
      }
      const length = rank === 1 ? 104 : 138;
      grow(slime, "sprout", 0, length, { sink: 20, sway });
    },
  },
  shadow: {
    behind: (slime, rank) => {
      for (const degrees of [-30, 30]) {
        grow(slime, "horn", degrees, rank === 1 ? 118 : 158, {
          sink: 34,
          flipped: degrees > 0,
        });
      }
    },
  },
  holy: {
    behind: ({ context, body }, rank) => {
      const width = rank === 1 ? 390 : 470;
      const half = (rank === 1 ? 34 : 56) * DEGREE;
      const y = body.head + width * (rank === 1 ? 0.29 : 0.27);
      isolated(context, () => {
        context.translate(body.middle[0], y);
        // Only the rays above the head are shown.
        context.beginPath();
        context.moveTo(0, 0);
        context.arc(0, 0, width, -Math.PI / 2 - half, -Math.PI / 2 + half);
        context.closePath();
        context.clip();
        place(context, "sun-rays", [0, 0], width);
      });
    },
  },
  physical: { inFront: drawHelmet },
};

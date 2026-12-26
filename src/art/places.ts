import type { ImageName } from "./images";

/** The light, colours and things of a place, so that everything in it fits together. */
export interface Place {
  readonly image: ImageName;
  /** Where feet stand, as a share of the picture's height. */
  readonly feet: number;
  /** Where the far edge of the clearing is. */
  readonly edge: number;
  /** Laid over plants and rocks, so they stay quieter than the fighters. */
  readonly tone: string;
  /** Darkens the lower half of the enemy. The slime keeps its bright colours. */
  readonly shade: string;
  /** The thin edge of light on the fighters. */
  readonly rim: string;
  /** The side the light comes from: 1 is the right one. */
  readonly lightFrom: 1 | -1;
  /** Red, green and blue. */
  readonly haze: string;
  readonly shadow: string;
  /** What stands behind the fighters and in front of them. */
  readonly props: {
    readonly large: ImageName;
    readonly small: ImageName;
    readonly front: ImageName;
    /** Whether what is in front is too heavy to sway. */
    readonly isStill?: boolean;
  };
}

const FOREST_PROPS = {
  large: "rock",
  small: "mushrooms",
  front: "grass",
} as const;
const MINE_PROPS = { large: "crystal", small: "ore", front: "roots" } as const;

const CASTLE_PROPS = {
  large: "ice",
  small: "ice",
  front: "snow-grass",
} as const;

export const PLACES = {
  dusk: {
    image: "forest-dusk",
    feet: 0.87,
    edge: 0.785,
    tone: "rgba(66,34,30,.5)",
    shade: "rgba(92,38,96,.2)",
    rim: "#ffc27a",
    lightFrom: 1,
    haze: "255,170,90",
    shadow: "38,12,30",
    props: FOREST_PROPS,
  },
  twilight: {
    image: "forest-twilight",
    feet: 0.86,
    edge: 0.74,
    tone: "rgba(24,62,66,.42)",
    shade: "rgba(20,70,96,.17)",
    rim: "#c9fff0",
    lightFrom: -1,
    haze: "150,240,215",
    shadow: "52,34,40",
    props: FOREST_PROPS,
  },
  mine: {
    image: "mine-tunnel",
    feet: 0.87,
    edge: 0.76,
    tone: "rgba(16,44,66,.42)",
    shade: "rgba(18,52,92,.2)",
    rim: "#a9f2ff",
    lightFrom: 1,
    haze: "120,220,230",
    shadow: "10,16,34",
    props: MINE_PROPS,
  },
  forge: {
    image: "mine-forge",
    feet: 0.87,
    edge: 0.76,
    tone: "rgba(70,28,18,.48)",
    shade: "rgba(96,26,30,.22)",
    rim: "#ffb066",
    lightFrom: -1,
    haze: "255,140,70",
    shadow: "26,8,14",
    props: { large: "ore", small: "ore", front: "ore", isStill: true },
  },
  courtyard: {
    image: "castle-yard",
    feet: 0.87,
    edge: 0.76,
    tone: "rgba(30,50,92,.34)",
    shade: "rgba(28,48,104,.2)",
    rim: "#dcecff",
    lightFrom: -1,
    haze: "170,205,245",
    shadow: "24,30,58",
    props: CASTLE_PROPS,
  },
  hall: {
    image: "castle-hall",
    feet: 0.87,
    edge: 0.8,
    tone: "rgba(22,34,72,.42)",
    shade: "rgba(20,36,86,.22)",
    rim: "#b9e8ff",
    lightFrom: 1,
    haze: "130,190,230",
    shadow: "12,16,36",
    props: { ...CASTLE_PROPS, large: "candles" },
  },
} as const satisfies Readonly<Record<string, Place>>;

export type PlaceName = keyof typeof PLACES;

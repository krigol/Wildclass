import type { EnemyId } from "../enemies";
import type { SpellClass } from "../skill";

const urls = import.meta.glob<string>("./images/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});

export type SlimeBody =
  `body-${1 | 2}-${SpellClass | "plain"}` | `body-3-${SpellClass}`;

export type ImageName =
  | SlimeBody
  | `gem-${1 | 2 | 3 | 4 | 5}`
  | `core-${"orb" | "gem" | "heart" | "shell"}`
  | "bloom"
  | "bolt"
  | `enemy-${EnemyId}`
  | "fire-orb"
  | "flame"
  | "flame-lick"
  | "flame-wide"
  | "flower"
  | "candles"
  | "castle-hall"
  | "castle-yard"
  | "crystal"
  | "forest-dusk"
  | "forest-twilight"
  | "grass"
  | "helmet"
  | "horn"
  | "ice"
  | "leaf-left"
  | "leaf-right"
  | "mine-forge"
  | "mine-tunnel"
  | "mushrooms"
  | "ore"
  | "rock"
  | "roots"
  | "shard"
  | "shield"
  | "smoke"
  | "snow-grass"
  | "snowflake"
  | "sprout"
  | "storm-cloud"
  | "sun-rays"
  | "tentacle"
  | "vine-loop";

const images = new Map<string, HTMLImageElement>();

async function load(path: string, url: string): Promise<void> {
  const image = new Image();
  image.src = url;
  await image.decode();
  images.set(path.replace("./images/", "").replace(".webp", ""), image);
}

let loading: Promise<unknown> | undefined;

/** Loads every painting once. Call it before drawing anything. */
export async function loadImages(): Promise<void> {
  loading ??= Promise.all(
    Object.entries(urls).map(([path, url]) => load(path, url)),
  ).catch((error: unknown) => {
    // The next call tries again, because the network may be back by then.
    loading = undefined;
    throw error;
  });
  await loading;
}

/** Where a painting is, to show it in the page without drawing it. */
export function urlOf(name: ImageName): string {
  const url = urls[`./images/${name}.webp`];
  if (!url) throw new Error(`There is no painting ${name}`);
  return url;
}

export function imageOf(name: ImageName): HTMLImageElement {
  const image = images.get(name);
  if (!image) throw new Error(`The painting ${name} is not loaded`);
  return image;
}

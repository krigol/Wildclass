import {
  type Beat,
  beatsOf,
  CAST_SECONDS,
  FALL_SECONDS,
  type Fighter,
  type Happening,
  LEAP_SECONDS,
} from "../happenings";
import { AURA_SECONDS, type Aura, aurasFor, drawAura } from "./aura";
import { type Context, isolated, type Point } from "./draw";
import {
  drawStrike,
  STRIKE_SECONDS,
  type Strike,
  strikesFor,
  type Target,
} from "./spells";

/** How a fighter holds itself. */
export interface Motion {
  /** To the right, as a share of the scene's unit. */
  readonly shift: number;
  /** Above the ground, as a share of its size. */
  readonly lift: number;
  /** 1 is normal. More is tall and thin, less is flat and wide. */
  readonly stretch: number;
  /** How brightly it lights up, from 0 to 1. */
  readonly flash: number;
  /** To the right, in degrees. */
  readonly tilt: number;
  /** 1 is solid, and 0 can't be seen. */
  readonly opacity: number;
}

export const AT_REST: Motion = {
  shift: 0,
  lift: 0,
  stretch: 1,
  flash: 0,
  tilt: 0,
  opacity: 1,
};

/** Everything in seconds. */
const RETURN = 0.26;
const FLINCH = 0.6;
const FLASH = 0.25;
const SWELL = 0.35;
const NUMBER = 1.3;
/** How far a fighter jumps at the other one. */
const REACH: Readonly<Record<Fighter, number>> = { hero: 0.45, enemy: -0.34 };

const RED = "#ff7a5c";
const CREAM = "#fff3d8";
const GREEN = "#8ff0a0";
const BLUE = "#9fe3ff";

interface Line {
  readonly text: string;
  readonly color: string;
}

/** Numbers that pop up where something happened. */
export interface Popup {
  readonly who: Fighter;
  readonly lines: readonly Line[];
  readonly at: number;
  /** Moves it aside, so that several can be read at once. */
  readonly slot: number;
}

function eased(share: number): number {
  return share * share * (3 - 2 * share);
}

/** From 0 to 1 and back, with 1 at the hit. */
function reach(since: number): number {
  if (since <= -LEAP_SECONDS || since >= RETURN) return 0;
  return eased(since < 0 ? 1 + since / LEAP_SECONDS : 1 - since / RETURN);
}

/** Magic is thrown from where the slime stands, so it only hops a little. */
function throwsIt({ skill }: Happening): boolean {
  const type = skill?.types[0];
  return type !== undefined && type !== "physical";
}

/** How far a fighter is on its way to the other one, from 0 to 1. */
function leapOf({ happening, at }: Beat, now: number): number {
  return throwsIt(happening)
    ? reach(now - at + CAST_SECONDS - LEAP_SECONDS) * 0.25
    : reach(now - at);
}

/** Swings back after a push at 0 seconds. */
function flinch(since: number): number {
  if (since < 0 || since >= FLINCH) return 0;
  return Math.exp(-since * 7) * Math.cos(since * 17);
}

function isAttackOf(who: Fighter, happening: Happening): boolean {
  return (
    happening.kind === "hit" &&
    happening.cause === undefined &&
    happening.who !== who
  );
}

/**
 * From 0 to 1 while a beaten fighter falls. One that stands up again has a gain
 * after its last hit, so it never falls.
 */
export function fallAt(
  beats: readonly Beat[],
  who: Fighter,
  now: number,
): number {
  const last = beats.findLast(({ happening }) => happening.who === who);
  if (last?.happening.to !== 0) return 0;
  return Math.min(1, Math.max(0, (now - last.at) / FALL_SECONDS));
}

/** How a fighter moves at a time, from everything that happens around then. */
export function motionAt(
  beats: readonly Beat[],
  who: Fighter,
  now: number,
): Motion {
  const attacks = beats.filter(({ happening }) => isAttackOf(who, happening));
  const leap = Math.max(0, ...attacks.map((beat) => leapOf(beat, now)));
  const own = beats.filter(({ happening }) => happening.who === who);
  const last = own.findLast(({ at }) => at <= now);
  let push = 0;
  let flash = 0;
  let swell = 0;
  if (last) {
    const since = now - last.at;
    if (last.happening.kind !== "hit") {
      if (since < SWELL) swell = Math.sin((since / SWELL) * Math.PI);
    } else {
      const hurts = last.happening.from > last.happening.to;
      push = flinch(since) * (hurts ? 1 : 0.4);
      flash = Math.max(0, 1 - since / FLASH) * (hurts ? 0.5 : 0.2);
    }
  }
  const away = who === "hero" ? -1 : 1;
  const fall = fallAt(beats, who, now);
  // Slow at first, like anything heavy that tips over.
  const tip = who === "enemy" ? fall ** 2 : 0;
  // The slime has nothing to tip over, so it melts into a puddle and stays there.
  const melt = who === "hero" ? eased(fall) : 0;
  return {
    shift: REACH[who] * leap + away * push * 0.06,
    lift: who === "hero" ? Math.sin(leap * Math.PI) * 0.22 : 0,
    stretch: (1 - push * 0.09 + swell * 0.06) * (1 - melt * 0.62),
    flash,
    tilt: tip * 38,
    opacity: 1 - eased(Math.max(0, tip * 2 - 1)),
  };
}

/** The biggest line comes first. */
export function linesFor(happening: Happening): Line[] {
  const { who, from, to } = happening;
  if (happening.kind === "boost") return [];
  if (happening.kind === "gain") {
    const { shield } = happening;
    return [
      ...(to > from ? [{ text: `+${to - from}`, color: GREEN }] : []),
      ...(shield > 0 ? [{ text: `+${shield} shield`, color: BLUE }] : []),
    ];
  }
  const { blocked, cause } = happening;
  const lost = from - to;
  return [
    ...(lost > 0 || blocked === 0
      ? [
          {
            text: lost > 0 ? `−${lost}` : "0",
            color: who === "hero" ? RED : CREAM,
          },
        ]
      : []),
    ...(blocked > 0 ? [{ text: `${blocked} blocked`, color: BLUE }] : []),
    ...(cause ? [{ text: cause, color: CREAM }] : []),
  ];
}

/**
 * Adds the next beats. Whatever hasn't landed yet lands now. Without it, an enemy
 * that is about to stand up again would look beaten.
 */
export function withBeats(
  before: readonly Beat[],
  beats: readonly Beat[],
  now: number,
): Beat[] {
  return [
    ...before
      .filter(({ at }) => at > now - FLINCH)
      .map((beat) => ({ ...beat, at: Math.min(beat.at, now) })),
    ...beats,
  ];
}

/** Adds the numbers of the next beats, each beside the ones that can still be seen. */
export function withNumbers(
  before: readonly Popup[],
  beats: readonly Beat[],
  now: number,
): Popup[] {
  // Nothing waits for what is still playing, so its missing numbers appear at once.
  const popups = before
    .filter(({ at }) => at > now - NUMBER)
    .map((popup) => ({ ...popup, at: Math.min(popup.at, now) }));
  for (const { happening, at } of beats) {
    const { who } = happening;
    const lines = linesFor(happening);
    if (lines.length === 0) continue;
    const taken = new Set(
      popups.filter((other) => other.who === who).map(({ slot }) => slot),
    );
    let slot = 0;
    while (taken.has(slot)) slot++;
    popups.push({ who, lines, at, slot });
  }
  return popups;
}

/** Plays what happens in a fight. Every time is in seconds, on the page's clock. */
export class FightShow {
  #beats: readonly Beat[] = [];
  #popups: readonly Popup[] = [];
  #strikes: readonly Strike[] = [];
  #auras: readonly Aura[] = [];
  readonly #stillness = matchMedia("(prefers-reduced-motion: reduce)");

  clear(): void {
    this.#beats = [];
    this.#popups = [];
    this.#strikes = [];
    this.#auras = [];
  }

  play(happenings: readonly Happening[], now: number): void {
    const next = beatsOf(happenings).map(({ happening, at }) => ({
      happening,
      at: now + at,
    }));
    this.#beats = withBeats(this.#beats, next, now);
    this.#popups = withNumbers(this.#popups, next, now);
    // Spells that are on their way still arrive, even if the next one is faster.
    this.#strikes = [
      ...this.#strikes.filter(({ at }) => at > now - STRIKE_SECONDS),
      ...strikesFor(next),
    ];
    this.#auras = [
      ...this.#auras.filter(({ at }) => at > now - AURA_SECONDS),
      ...aurasFor(next),
    ];
  }

  motion(who: Fighter, now: number): Motion {
    if (!this.#stillness.matches) return motionAt(this.#beats, who, now);
    // Whoever is beaten only grows paler.
    return { ...AT_REST, opacity: 1 - fallAt(this.#beats, who, now) * 0.7 };
  }

  /** How dark the scene is behind a very strong spell, from 0 to 1. */
  gloom(now: number): number {
    if (this.#stillness.matches) return 0;
    // Two spells can overlap, so they aren't always in order.
    const times = this.#strikes
      .filter(({ strength }) => strength === 3)
      .map(({ at }) => at);
    if (times.length === 0) return 0;
    const share = Math.min(
      (now - Math.min(...times)) / 0.3 + 1,
      (Math.max(...times) + 0.6 - now) / 0.4,
    );
    return eased(Math.min(1, Math.max(0, share)));
  }

  /** Magic that hits the enemy. It moves a lot, so it follows the reduced motion setting. */
  drawSpells(context: Context, target: Target, now: number): void {
    if (this.#stillness.matches) return;
    for (const strike of this.#strikes) {
      drawStrike(context, strike, target, now - strike.at);
    }
  }

  /** The light around a slime that gets stronger. */
  drawAuras(
    context: Context,
    feet: Point,
    size: number,
    lift: number,
    now: number,
    side: "behind" | "inFront",
  ): void {
    const isStill = this.#stillness.matches;
    for (const aura of this.#auras) {
      drawAura(context, aura, feet, size, lift, now - aura.at, side, isStill);
    }
  }

  drawNumbers(
    context: Context,
    who: Fighter,
    [x, y]: Point,
    unit: number,
    now: number,
  ): void {
    for (const popup of this.#popups) {
      const age = (now - popup.at) / NUMBER;
      if (popup.who !== who || age < 0 || age >= 1) continue;
      const isStill = this.#stillness.matches;
      const rise = isStill ? 0 : (1 - (1 - age) ** 3) * 0.16;
      const pop = isStill ? 1 : 1 + 0.5 * Math.max(0, 1 - age * 8);
      const column = [0, -1, 1][popup.slot % 3] ?? 0;
      const row = Math.floor(popup.slot / 3) % 3;
      isolated(context, () => {
        context.translate(
          x + column * unit * 0.24,
          y + unit * (row * 0.13 - rise),
        );
        context.scale(pop, pop);
        context.globalAlpha = Math.min(1, (1 - age) * 3);
        context.textAlign = "center";
        context.lineJoin = "round";
        context.strokeStyle = "#1d1020";
        let below = 0;
        popup.lines.forEach(({ text, color }, index) => {
          const size = unit * (index === 0 ? 0.13 : 0.062);
          context.font = `${size}px Fondamento, serif`;
          context.lineWidth = size * 0.22;
          context.fillStyle = color;
          context.strokeText(text, 0, below);
          context.fillText(text, 0, below);
          below += unit * 0.07;
        });
      });
    }
  }
}

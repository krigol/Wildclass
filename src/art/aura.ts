import { strengthOf } from "../balance";
import type { Beat } from "../happenings";
import { isBoost, type SpellClass } from "../skill";
import {
  type Context,
  fillCircle,
  isolated,
  type Point,
  radial,
  scatter,
  TURN,
} from "./draw";
import { drawSign } from "./skillIcon";
import { TYPE_LIGHT } from "./slimeMoment";

/** The light around a slime that gets stronger. */
export interface Aura {
  /** Empty for Guard, which has no type. */
  readonly types: readonly SpellClass[];
  readonly strength: 1 | 2 | 3;
  readonly at: number;
}

const AURA_SECONDS = 1.1;
/** The slime's own colour, for skills without a type. */
const PLAIN_LIGHT = "150,240,232";
const MOTES = { 1: 6, 2: 11, 3: 18 };

/** Only boosts glow, and the glow only counts what makes the hero stronger. */
export function auraOf({ happening, at }: Beat): Aura | undefined {
  const { kind, skill } = happening;
  if (kind === "hit" || !skill) return undefined;
  const strength = strengthOf(skill.effects.filter(isBoost));
  // It is brightest when the skill lands, so it starts a little earlier.
  return { types: skill.types, strength, at: at - 0.2 };
}

function lightOf(type: SpellClass | undefined): string {
  return type ? TYPE_LIGHT[type] : PLAIN_LIGHT;
}

export function drawAura(
  context: Context,
  { types, strength, at: seed }: Aura,
  [x, y]: Point,
  size: number,
  since: number,
  side: "behind" | "inFront",
  isStill: boolean,
): void {
  const age = since / AURA_SECONDS;
  if (age <= 0 || age >= 1) return;
  const power = Math.sin(Math.min(1, age * 1.6) * Math.PI * 0.5) * (1 - age);
  const typeAt = (index: number) => types[index % (types.length || 1)];
  const middle = y - size * 0.32;

  if (side === "behind") {
    // Each type gets its own part of the light, so that a mix shows all its colours.
    const parts = Math.max(1, types.length);
    for (let index = 0; index < parts; index++) {
      const aside = (index - (parts - 1) / 2) * size * 0.34;
      const radius = size * (0.62 + strength * 0.14);
      const light = lightOf(typeAt(index));
      const at: Point = [x + aside, middle];
      const bright = power * (0.75 + strength * 0.2);
      const glow = radial(context, at, 0, radius, [
        [0, `rgba(${light},${Math.min(1, bright)})`],
        [0.45, `rgba(${light},${bright * 0.55})`],
        [1, `rgba(${light},0)`],
      ]);
      fillCircle(context, at, radius, glow);
    }
  }
  if (isStill) return;

  // A ring on the ground runs outwards, half of it behind the slime.
  isolated(context, () => {
    const radius = size * (0.25 + 0.5 * Math.sqrt(age));
    context.globalAlpha = (1 - age) ** 1.5;
    context.lineWidth = size * 0.03 * (1 - age) + 1;
    context.strokeStyle = `rgb(${lightOf(typeAt(0))})`;
    context.beginPath();
    const start = side === "behind" ? Math.PI : 0;
    context.ellipse(x, y, radius, radius * 0.24, 0, start, start + Math.PI);
    context.stroke();
  });

  // Small signs of the types circle upwards.
  for (let index = 0; index < MOTES[strength]; index++) {
    const own = age * 1.35 - scatter(index + 5) * 0.35;
    if (own <= 0 || own >= 1) continue;
    const angle = scatter(index + seed) * TURN + own * 3;
    if (Math.sin(angle) > 0 !== (side === "inFront")) continue;
    const at: Point = [
      x + Math.cos(angle) * size * 0.42,
      y - own * size * 0.85 + Math.sin(angle) * size * 0.08,
    ];
    const type = typeAt(index);
    const fade = Math.sin(own * Math.PI);
    isolated(context, () => {
      context.globalAlpha = fade;
      if (type) drawSign(context, type, at, size * 0.13);
      else fillCircle(context, at, size * 0.022, `rgb(${PLAIN_LIGHT})`);
    });
  }
}

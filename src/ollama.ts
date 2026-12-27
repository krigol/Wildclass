import type { Proposal } from "./askModel";
import { type Direction, directionFor } from "./direction";
import { type GearModel, gearPrompt, gearSchema } from "./forge";
import { type FusionModel, fusionPrompt, fusionSchema } from "./fusion";
import {
  type Drawback,
  type EffectType,
  effectsToAdd,
  MAX_FLAVOUR_LENGTH,
  MAX_NAME_LENGTH,
  MAX_WEIGHT,
  type SpellClass,
  type Trigger,
} from "./skill";
import type { Goal, SkillModel, SkillRequest } from "./skillMaker";
import { TERMS_SCHEMA, termsPrompt } from "./terms";
import type { ModelWork } from "./timing";
import { WISH_SCHEMA, type WishModel, wishPrompt } from "./wish";

export const MODEL_NAME = "qwen3.5:4b";
const OLLAMA_URL = "http://localhost:11434";
const CHECK_TIMEOUT_MS = 60_000; // Leaves time to answer the browser's permission prompt.
const WARM_UP_TIMEOUT_MS = 300_000; // Loading took about two minutes on an RTX 5050.
/** A graphics card takes seconds, but a slow computer without one can take minutes. */
const SKILL_TIMEOUT_MS = 180_000;
const MAX_SKILL_TOKENS = 400;
const MAX_WISH_TOKENS = 500;
const MAX_TERMS_TOKENS = 120;
const MAX_GEAR_TOKENS = 400;
const FLAVOUR_WORDS = 15;

export type Connection =
  | "connected"
  | "model-missing"
  | "origin-blocked"
  | "permission-denied"
  | "unreachable";

/**
 * Limits the answer to what the direction allows. The model writes the fields in
 * this order, so it decides what the skill does before it names and describes it.
 */
function skillSchema(direction: Direction) {
  const { shapes, effects, triggers, drawbacks, idea } = direction;
  return {
    type: "object",
    properties: {
      shape: { enum: shapes },
      drawback: {
        enum: idea?.drawback ? [idea.drawback] : ["none", ...drawbacks],
      },
      effects: {
        type: "array",
        minItems: 1,
        maxItems: effectsToAdd(direction),
        items: {
          type: "object",
          properties: {
            type: { enum: effects },
            when: { enum: ["now", ...triggers] },
            weight: { type: "integer", minimum: 1, maximum: MAX_WEIGHT },
          },
          required: ["type", "when", "weight"],
        },
      },
      name: { type: "string", maxLength: MAX_NAME_LENGTH },
      flavour: { type: "string", maxLength: MAX_FLAVOUR_LENGTH },
    },
    required: ["shape", "drawback", "effects", "name", "flavour"],
  };
}

/** Tells the model how strong the skill should feel, by energy cost. */
const SIZES: Readonly<Record<number, string>> = {
  1: "a small, quick skill",
  2: "a solid skill of medium strength",
  3: "a big, powerful skill that takes a whole turn",
};

const GOALS: Readonly<Record<Goal, string>> = {
  strengthen: "Design one new skill that strengthens how this player fights.",
  twist:
    "Design one new skill that takes how this player fights in a surprising direction.",
  new: "Design one new skill that adds a new kind of power to how this player fights.",
};

const THEMES: Readonly<Record<SpellClass, string>> = {
  physical: "weapon skill, steel, strength and footwork, with no magic",
  fire: "fire magic: flames, embers and heat",
  frost: "frost magic: ice, snow and cold",
  storm: "storm magic: lightning, thunder and wind",
  nature: "nature magic: roots, thorns and growth",
  shadow: "shadow magic: darkness, smoke and curses",
  holy: "holy magic: light, blessings and oaths",
};

const EFFECT_MEANINGS: Readonly<Partial<Record<EffectType, string>>> = {
  burn: "hurts the enemy over several turns",
  freeze: "the enemy skips its next move",
  weaken: "the enemy hits less hard",
  empower: "the hero's next attack hits harder",
  summon: "an ally fights for a few turns",
  drain: "hurts the enemy and heals the hero",
};

const TRIGGER_MEANINGS: Readonly<Partial<Record<Trigger, string>>> = {
  hit: "each time the enemy attacks the hero",
  skill: "each time the hero uses another skill of these types",
  thaw: "when the frozen enemy thaws",
  block: "each time the hero's shield blocks an attack",
  bloom: "two turns later",
};

const DRAWBACK_MEANINGS: Readonly<Record<Drawback, string>> = {
  health: "the hero pays with health for more power",
  once: "works once per fight, but much stronger",
};

function meanings<T extends string>(
  words: readonly T[],
  text: Readonly<Partial<Record<T, string>>>,
): string {
  return words
    .map((word) => (text[word] ? `${word} (${text[word]})` : word))
    .join(", ");
}

/** Healing is only mentioned if the skill can heal, or a small model writes about it. */
function whatHelps({ effects, idea }: Direction): string {
  const possible = [
    ...effects,
    ...(idea?.effects ?? []).map((effect) => effect.type),
  ];
  const shields = possible.includes("shield");
  const heals = possible.includes("heal") || possible.includes("drain");
  if (shields && heals) {
    return "Attacks land on the enemy, and shields and healing help the hero.";
  }
  if (shields) return "Attacks land on the enemy, and shields help the hero.";
  if (heals) return "Attacks land on the enemy, and healing helps the hero.";
  return "Attacks land on the enemy.";
}

export function buildPrompt({
  goal,
  direction,
  avoidNames,
}: SkillRequest): string {
  const { types, shapes, effects, triggers, drawbacks, cost, idea } = direction;
  const most = effectsToAdd(direction);
  const [main, ...others] = types;
  const lines = [
    "You design skills for a turn-based RPG set on a dark fantasy frontier.",
    GOALS[goal],
    "",
    `Theme: ${THEMES[main]}.`,
  ];
  for (const type of others) {
    lines.push(`Add a touch of this theme: ${THEMES[type]}.`);
  }
  if (idea) {
    lines.push("", `Core idea, already part of the skill: ${idea.pitch}.`);
  }
  lines.push(
    "",
    `Size: ${SIZES[cost]}.`,
    "",
    "Rules:",
    `- shape: one of ${shapes.join(", ")}.`,
    idea?.drawback
      ? `- drawback: ${meanings([idea.drawback], DRAWBACK_MEANINGS)}.`
      : `- drawback: none, ${meanings(drawbacks, DRAWBACK_MEANINGS)}.`,
    `- effects: 1 to ${most} ${idea ? "more effects that support the core idea," : "different effects"} from ${meanings(effects, EFFECT_MEANINGS)}. Each has a weight from 1 to ${MAX_WEIGHT} for its importance. Make them work together.`,
    `- when, for each effect: now, ${meanings(triggers, TRIGGER_MEANINGS)}.`,
    `- name: an evocative name of 2 to 4 words, at most ${MAX_NAME_LENGTH} characters.`,
    `- flavour: one short sentence in English, at most ${FLAVOUR_WORDS} words, that describes only what the player sees when the hero uses the skill: one clear movement and what the magic or weapon looks like. ${whatHelps(direction)} Never say what the skill changes in the fight, such as making anyone stronger or weaker. Do not mention numbers or rules.`,
    "- The name and flavour must fit the theme. Do not hint at any other kind of power, including through colours.",
  );
  if (avoidNames.length > 0) {
    lines.push(`- Be clearly different from: ${avoidNames.join(", ")}.`);
  }
  lines.push("", "Answer with JSON only.");
  return lines.join("\n");
}

/** Chrome needs targetAddressSpace before an HTTPS page may call this computer. */
function callOllama(
  path: string,
  timeoutMs: number,
  init: RequestInit = {},
): Promise<Response> {
  const options: RequestInit & { targetAddressSpace: string } = {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
    targetAddressSpace: "loopback",
  };
  return fetch(`${OLLAMA_URL}${path}`, options);
}

async function isPermissionDenied(): Promise<boolean> {
  try {
    const status = await navigator.permissions.query({
      name: "loopback-network" as PermissionName,
    });
    return status.state === "denied";
  } catch {
    return false; // This browser has no such permission.
  }
}

/** Finds out whether the model is ready and, if not, which setup step is missing. */
export async function checkConnection(): Promise<Connection> {
  try {
    const response = await callOllama("/api/tags", CHECK_TIMEOUT_MS);
    if (!response.ok) return "unreachable";
    const { models } = (await response.json()) as {
      models?: { name?: string }[];
    };
    return models?.some((model) => model.name === MODEL_NAME)
      ? "connected"
      : "model-missing";
  } catch {
    if (await isPermissionDenied()) return "permission-denied";
  }
  try {
    // A no-cors call succeeds when Ollama runs but doesn't allow this address.
    await callOllama("/api/version", CHECK_TIMEOUT_MS, { mode: "no-cors" });
    return "origin-blocked";
  } catch {
    return "unreachable";
  }
}

/** The parts of Ollama's answer that the game uses. Times are in nanoseconds. */
interface Generated {
  readonly response: string;
  readonly load_duration?: number;
  readonly prompt_eval_duration?: number;
  readonly prompt_eval_count?: number;
  readonly eval_duration?: number;
  readonly eval_count?: number;
}

const NANOSECONDS_PER_MS = 1_000_000;

function workOf(generated: Generated): ModelWork | undefined {
  if (generated.eval_duration === undefined) return undefined;
  return {
    loadMs: (generated.load_duration ?? 0) / NANOSECONDS_PER_MS,
    readMs: (generated.prompt_eval_duration ?? 0) / NANOSECONDS_PER_MS,
    writeMs: generated.eval_duration / NANOSECONDS_PER_MS,
    tokensRead: generated.prompt_eval_count ?? 0,
    tokensWritten: generated.eval_count ?? 0,
  };
}

interface Question {
  readonly prompt: string;
  /** The JSON schema of the answer. */
  readonly format: object;
  readonly temperature: number;
}

function skillQuestion(request: SkillRequest): Question {
  return {
    prompt: buildPrompt(request),
    format: skillSchema(request.direction),
    temperature: 0.9,
  };
}

async function generate(
  { prompt, format, temperature }: Question,
  maxTokens: number,
  timeoutMs: number,
): Promise<Generated> {
  // Some Ollama versions ignore `format` on /api/chat when thinking is off:
  // https://github.com/ollama/ollama/issues/14645
  const response = await callOllama("/api/generate", timeoutMs, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL_NAME,
      prompt,
      format,
      think: false,
      stream: false,
      keep_alive: "30m",
      options: { temperature, num_ctx: 4096, num_predict: maxTokens },
    }),
  });
  if (!response.ok) {
    throw new Error(`Ollama returned status ${response.status}`);
  }
  const body = (await response.json()) as Partial<Generated>;
  if (typeof body.response !== "string") {
    throw new Error("Ollama returned no text");
  }
  return { ...body, response: body.response };
}

/**
 * Loads the model before the first skill is needed. It sends a real request
 * for a single token, because the first prompt is slow as well as the loading.
 */
export async function warmUp(): Promise<void> {
  await generate(
    skillQuestion({
      goal: "strengthen",
      direction: directionFor(["physical"]),
      avoidNames: [],
    }),
    1,
    WARM_UP_TIMEOUT_MS,
  );
}

async function ask(question: Question, maxTokens: number): Promise<Proposal> {
  const generated = await generate(question, maxTokens, SKILL_TIMEOUT_MS);
  const work = workOf(generated);
  return {
    answer: JSON.parse(generated.response),
    ...(work ? { work } : {}),
  };
}

export const ollamaModel: SkillModel & WishModel & FusionModel & GearModel = {
  propose: (request) => ask(skillQuestion(request), MAX_SKILL_TOKENS),
  // It only has to find something, so it needs no imagination.
  findTerms: (wish) =>
    ask(
      { prompt: termsPrompt(wish), format: TERMS_SCHEMA, temperature: 0 },
      MAX_TERMS_TOKENS,
    ),
  // Colder than the other skills, because it has to follow the wish.
  grant: (request) =>
    ask(
      {
        prompt: wishPrompt(request),
        format: WISH_SCHEMA,
        temperature: 0.7,
      },
      MAX_WISH_TOKENS,
    ),
  fuse: (request) =>
    ask(
      {
        prompt: fusionPrompt(request),
        format: fusionSchema(request),
        temperature: 0.7,
      },
      MAX_WISH_TOKENS,
    ),
  forge: (request) =>
    ask(
      {
        prompt: gearPrompt(request),
        format: gearSchema(request),
        temperature: 0.9,
      },
      MAX_GEAR_TOKENS,
    ),
};

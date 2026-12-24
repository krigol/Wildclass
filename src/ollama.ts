import { type Direction, directionFor } from "./direction";
import {
  MAX_COST,
  MAX_EFFECTS,
  MAX_FLAVOUR_LENGTH,
  MAX_NAME_LENGTH,
  MAX_WEIGHT,
  type SpellClass,
} from "./skill";
import type { SkillModel, SkillRequest } from "./skillMaker";
import { ACTIONS, type Action, NEW_STYLE } from "./style";

export const MODEL_NAME = "qwen3.5:4b";
const OLLAMA_URL = "http://localhost:11434";
const CHECK_TIMEOUT_MS = 60_000; // Leaves time to answer the browser's permission prompt.
const WARM_UP_TIMEOUT_MS = 300_000; // Loading took about two minutes on an RTX 5050.
const SKILL_TIMEOUT_MS = 120_000;
const MAX_SKILL_TOKENS = 400;

export type Connection =
  | "connected"
  | "model-missing"
  | "origin-blocked"
  | "permission-denied"
  | "unreachable";

/** Limits the answer to what the player's direction allows. */
function skillSchema({ shapes, effects }: Direction) {
  return {
    type: "object",
    properties: {
      name: { type: "string", maxLength: MAX_NAME_LENGTH },
      flavour: { type: "string", maxLength: MAX_FLAVOUR_LENGTH },
      shape: { enum: shapes },
      cost: { type: "integer", minimum: 1, maximum: MAX_COST },
      effects: {
        type: "array",
        minItems: 1,
        maxItems: MAX_EFFECTS,
        items: {
          type: "object",
          properties: {
            type: { enum: effects },
            weight: { type: "integer", minimum: 1, maximum: MAX_WEIGHT },
          },
          required: ["type", "weight"],
        },
      },
    },
    required: ["name", "flavour", "shape", "cost", "effects"],
  };
}

const ACTION_LABELS: Readonly<Record<Action, string>> = {
  strike: "Sword strikes",
  frost: "Frost spells",
  guard: "Guarding with a shield",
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

export function buildPrompt({ style, avoidNames }: SkillRequest): string {
  const { types, shapes, effects } = directionFor(style);
  const [main, ...others] = types;
  // Only actions the player used are listed. Naming an unused one, even with a
  // count of zero, can still lead a small model towards it.
  const used = ACTIONS.filter((action) => style[action] > 0);
  const lines = [
    "You design skills for a turn-based RPG set on a dark fantasy frontier.",
    "Design one new skill that strengthens how this player fights.",
    "",
    "The player's actions so far:",
    ...used.map((action) => `- ${ACTION_LABELS[action]}: ${style[action]}`),
    "",
    `Theme: ${THEMES[main]}.`,
  ];
  for (const type of others) {
    lines.push(`Add a touch of this theme: ${THEMES[type]}.`);
  }
  lines.push(
    "",
    "Rules:",
    `- name: an evocative name of 2 to 4 words, at most ${MAX_NAME_LENGTH} characters.`,
    "- flavour: one short sentence about how the skill looks or feels. Do not mention numbers or rules.",
    "- The name and flavour must fit the theme. Do not hint at any other kind of power, including through colours.",
    `- shape: one of ${shapes.join(", ")}.`,
    `- cost: 1 to ${MAX_COST}. Higher cost means a stronger skill.`,
    `- effects: 1 to ${MAX_EFFECTS} different effects from ${effects.join(", ")}. Each has a weight from 1 to ${MAX_WEIGHT} for its importance.`,
    "- Make the effects work together, and make the name match them.",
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

async function generate(
  request: SkillRequest,
  maxTokens: number,
  timeoutMs: number,
): Promise<string> {
  // Some Ollama versions ignore `format` on /api/chat when thinking is off:
  // https://github.com/ollama/ollama/issues/14645
  const response = await callOllama("/api/generate", timeoutMs, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL_NAME,
      prompt: buildPrompt(request),
      format: skillSchema(directionFor(request.style)),
      think: false,
      stream: false,
      keep_alive: "30m",
      options: { temperature: 0.9, num_ctx: 4096, num_predict: maxTokens },
    }),
  });
  if (!response.ok) {
    throw new Error(`Ollama returned status ${response.status}`);
  }
  const body = (await response.json()) as { response?: unknown };
  if (typeof body.response !== "string") {
    throw new Error("Ollama returned no text");
  }
  return body.response;
}

/**
 * Loads the model before the first skill is needed. It sends a real request
 * for a single token, because the first prompt is slow as well as the loading.
 */
export async function warmUp(): Promise<void> {
  await generate({ style: NEW_STYLE, avoidNames: [] }, 1, WARM_UP_TIMEOUT_MS);
}

export const ollamaModel: SkillModel = {
  async propose(request) {
    return JSON.parse(
      await generate(request, MAX_SKILL_TOKENS, SKILL_TIMEOUT_MS),
    );
  },
};

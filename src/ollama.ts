import { type Direction, directionFor } from "./direction";
import {
  MAX_COST,
  MAX_EFFECTS,
  MAX_FLAVOUR_LENGTH,
  MAX_NAME_LENGTH,
  MAX_WEIGHT,
  type SpellClass,
} from "./skill";
import type { Goal, SkillModel, SkillRequest } from "./skillMaker";

export const MODEL_NAME = "qwen3.5:4b";
const OLLAMA_URL = "http://localhost:11434";
const CHECK_TIMEOUT_MS = 60_000; // Leaves time to answer the browser's permission prompt.
const WARM_UP_TIMEOUT_MS = 300_000; // Loading took about two minutes on an RTX 5050.
const SKILL_TIMEOUT_MS = 30_000; // A loaded model takes seconds, and the player is waiting.
const MAX_SKILL_TOKENS = 400;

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
function skillSchema({ shapes, effects }: Direction) {
  return {
    type: "object",
    properties: {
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
      name: { type: "string", maxLength: MAX_NAME_LENGTH },
      flavour: { type: "string", maxLength: MAX_FLAVOUR_LENGTH },
    },
    required: ["shape", "cost", "effects", "name", "flavour"],
  };
}

const GOALS: Readonly<Record<Goal, string>> = {
  strengthen: "Design one new skill that strengthens how this player fights.",
  twist:
    "Design one new skill that takes how this player fights in a surprising direction.",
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

export function buildPrompt({
  goal,
  direction: { types, shapes, effects },
  avoidNames,
}: SkillRequest): string {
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
  lines.push(
    "",
    "Rules:",
    `- shape: one of ${shapes.join(", ")}.`,
    `- cost: 1 to ${MAX_COST}. Higher cost means a stronger skill.`,
    `- effects: 1 to ${MAX_EFFECTS} different effects from ${effects.join(", ")}. Each has a weight from 1 to ${MAX_WEIGHT} for its importance. Make them work together.`,
    `- name: an evocative name of 2 to 4 words, at most ${MAX_NAME_LENGTH} characters.`,
    "- flavour: one short sentence that describes a single, clear action and how it causes the effects you chose. Attacks land on the enemy, and shields and healing help the hero. Leave out any detail that does nothing. Do not mention numbers or rules.",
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
      format: skillSchema(request.direction),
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
  await generate(
    {
      goal: "strengthen",
      direction: directionFor(["physical"]),
      avoidNames: [],
    },
    1,
    WARM_UP_TIMEOUT_MS,
  );
}

export const ollamaModel: SkillModel = {
  async propose(request) {
    return JSON.parse(
      await generate(request, MAX_SKILL_TOKENS, SKILL_TIMEOUT_MS),
    );
  },
};

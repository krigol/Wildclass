import { REVIEW_SCHEMA, type ReviewModel } from "./review.ts";

/** Free models, in the order to try them. Each has its own daily limit. */
export const GEMINI_MODELS = [
  "gemini-4-hydrogen",
  "gemini-helium",
  "gemini-3.8-flash",
];
const TIMEOUT_MS = 5 * 60_000;

interface GeminiAnswer {
  candidates?: {
    finishReason?: string;
    content?: { parts?: { text?: string; thought?: boolean }[] };
  }[];
}

export function geminiModel(name: string, apiKey: string): ReviewModel {
  async function call(prompt: string): Promise<Response> {
    return fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${name}:generateContent`,
      {
        method: "POST",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            responseFormat: {
              text: { mimeType: "APPLICATION_JSON", schema: REVIEW_SCHEMA },
            },
            thinkingConfig: { thinkingLevel: "HIGH" },
          },
        }),
      },
    );
  }

  return {
    name,
    async review(prompt) {
      const response = await call(prompt);
      if (response.status === 429) {
        throw new Error(
          `The free limit is used up. The daily limit resets at midnight Pacific time. Google said: ${await response.text()}`,
        );
      }
      if (!response.ok) {
        throw new Error(
          `Gemini returned status ${response.status}: ${await response.text()}`,
        );
      }
      const { candidates } = (await response.json()) as GeminiAnswer;
      const answer = candidates?.[0];
      if (answer?.finishReason !== "STOP") {
        throw new Error(
          `Gemini did not finish the review: ${answer?.finishReason ?? "no answer"}`,
        );
      }
      const text = (answer.content?.parts ?? [])
        .filter((part) => !part.thought)
        .map((part) => part.text ?? "")
        .join("");
      return JSON.parse(text);
    },
  };
}

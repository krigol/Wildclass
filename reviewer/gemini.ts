import { setTimeout as wait } from "node:timers/promises";
import { REVIEW_SCHEMA, type ReviewModel } from "./review.ts";

const MODEL_NAME = "gemini-4-hydrogen";
const TIMEOUT_MS = 5 * 60_000;
const RETRY_DELAYS_MS = [20_000, 60_000]; // Free requests are often turned away when Google is busy.

interface GeminiAnswer {
  candidates?: {
    finishReason?: string;
    content?: { parts?: { text?: string; thought?: boolean }[] };
  }[];
}

export function geminiModel(
  apiKey: string,
  retryDelaysMs = RETRY_DELAYS_MS,
): ReviewModel {
  async function call(prompt: string): Promise<Response> {
    return fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL_NAME}:generateContent`,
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
    name: MODEL_NAME,
    async review(prompt) {
      let response = await call(prompt);
      for (const delay of retryDelaysMs) {
        if (response.status < 500) break;
        await wait(delay);
        response = await call(prompt);
      }
      if (response.status === 429) {
        throw new Error(
          `Gemini's free limit is used up, so this pull request was not reviewed. The daily limit resets at midnight Pacific time. Re-run this job after that. Google said: ${await response.text()}`,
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

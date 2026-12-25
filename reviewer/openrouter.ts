import { REVIEW_SCHEMA, type ReviewModel } from "./review.ts";

/** Free models from outside Google, in the order to try them. */
export const OPENROUTER_MODELS = [
  "z-ai/glm-5.3:free",
  "prime-intellect/intellect-4:free",
  "openrouter/free", // Picks any free model, for when the ones above are gone.
];
const TIMEOUT_MS = 10 * 60_000; // Free models can think slowly.

interface OpenRouterAnswer {
  error?: { message?: string };
  choices?: {
    finish_reason?: string;
    message?: { content?: string | null };
  }[];
}

export function openRouterModel(name: string, apiKey: string): ReviewModel {
  // Not every free model accepts a schema setting, so the prompt carries it.
  const format = `# Your answer\n\nAnswer only with JSON that matches this schema:\n${JSON.stringify(REVIEW_SCHEMA)}`;
  return {
    name,
    async review(prompt) {
      const response = await fetch(
        "https://openrouter.ai/api/v1/chat/completions",
        {
          method: "POST",
          signal: AbortSignal.timeout(TIMEOUT_MS),
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: name,
            messages: [{ role: "user", content: `${prompt}\n\n${format}` }],
          }),
        },
      );
      if (!response.ok) {
        throw new Error(
          `OpenRouter returned status ${response.status}: ${await response.text()}`,
        );
      }
      // OpenRouter can also report a failure inside a successful response.
      const { error, choices } = (await response.json()) as OpenRouterAnswer;
      const answer = choices?.[0];
      if (error || answer?.finish_reason !== "stop") {
        throw new Error(
          `The model did not finish the review: ${error?.message ?? answer?.finish_reason ?? "no answer"}`,
        );
      }
      // Some models wrap the JSON in a code block or add a sentence around it.
      const text = answer.message?.content ?? "";
      return JSON.parse(
        text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1),
      );
    },
  };
}

import { setTimeout as wait } from "node:timers/promises";
import { parseReview, type Review, type ReviewModel } from "./review.ts";

/** Waits before the second and third round. Overloads often pass within the hour. */
const PAUSES_MS = [60_000, 20 * 60_000];

/**
 * Asks each model in turn until one gives a valid review, then goes round
 * again after each pause. Changing model beats repeating an overloaded one: its
 * failed requests count towards its daily limit, and each model has its own.
 * Later rounds include models that hit a limit, as it may be the per-minute one.
 */
export async function reviewWithBackups(
  models: ReviewModel[],
  prompt: string,
  pausesMs = PAUSES_MS,
): Promise<{ review: Review; modelName: string }> {
  const failures: string[] = [];
  for (const [index, pause] of [0, ...pausesMs].entries()) {
    await wait(pause);
    for (const model of models) {
      try {
        const review = parseReview(await model.review(prompt));
        return { review, modelName: model.name };
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        console.log(`${model.name}, round ${index + 1}: ${reason}`);
        failures.push(`${model.name}: ${reason}`);
      }
    }
  }
  const last = failures.slice(-models.length).join(" | ");
  throw new Error(
    `No model could review this pull request. Re-run this job later. ${last}`,
  );
}

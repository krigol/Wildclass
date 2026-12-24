import { setTimeout as wait } from "node:timers/promises";
import { parseReview, type Review, type ReviewModel } from "./review.ts";

const PAUSE_MS = 60_000;

/**
 * Asks each model in turn until one gives a valid review, then goes round once
 * more after a pause. Changing model beats repeating one that is overloaded:
 * refused requests count towards its daily limit, and each model has its own.
 */
export async function reviewWithBackups(
  models: ReviewModel[],
  prompt: string,
  pauseMs = PAUSE_MS,
): Promise<{ review: Review; modelName: string }> {
  const failures: string[] = [];
  for (const round of [1, 2]) {
    if (round === 2) await wait(pauseMs);
    for (const model of models) {
      try {
        const review = parseReview(await model.review(prompt));
        return { review, modelName: model.name };
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        console.log(`${model.name}, round ${round}: ${reason}`);
        failures.push(`${model.name}: ${reason}`);
      }
    }
  }
  const last = failures.slice(-models.length).join(" | ");
  throw new Error(
    `No model could review this pull request. Re-run this job later. ${last}`,
  );
}

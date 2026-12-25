/** Ollama lets the model sleep after 30 minutes, so this leaves plenty of time. */
export const WAKE_AFTER_MS = 5 * 60_000;

/**
 * Returns a function to call whenever the player does something in a fight. After a
 * quiet while it wakes the model, so loading doesn't start with the level-up.
 */
export function stayAwake(
  wake: () => Promise<void>,
  now: () => number = Date.now,
): () => void {
  let last = Number.NEGATIVE_INFINITY;
  return () => {
    if (now() - last < WAKE_AFTER_MS) return;
    last = now();
    // Nobody waits for this. The level-up reports a model that doesn't answer.
    wake().catch(() => {});
  };
}

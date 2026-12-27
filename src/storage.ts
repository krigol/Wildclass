import { readRun, type SavedRun, writeRun } from "./savedRun";

/** Other pages on the same address share this storage, so the name says whose it is. */
const RUN_KEY = "wildclass.run";

/** Whether it worked. A browser can forbid saving, and the game goes on without it. */
export function saveRun(saved: SavedRun): boolean {
  try {
    localStorage.setItem(RUN_KEY, writeRun(saved));
    return true;
  } catch (error) {
    console.warn("The run can't be saved", error);
    return false;
  }
}

/** The saved run, or "unreadable" if this version of the game can't continue it. */
export function loadRun(): SavedRun | "unreadable" | undefined {
  try {
    const text = localStorage.getItem(RUN_KEY);
    return text === null ? undefined : (readRun(text) ?? "unreadable");
  } catch {
    return undefined;
  }
}

export function forgetRun(): void {
  try {
    localStorage.removeItem(RUN_KEY);
  } catch (error) {
    console.warn("The saved run can't be removed", error);
  }
}

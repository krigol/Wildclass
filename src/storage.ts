import {
  type Collection,
  NO_COLLECTION,
  readCollection,
  writeCollection,
} from "./collection";
import { readRun, type SavedRun, writeRun } from "./savedRun";

/** Other pages on the same address share this storage, so the name says whose it is. */
const RUN_KEY = "wildclass.run";
const SKILLS_KEY = "wildclass.skills";
const CONNECTED_KEY = "wildclass.ai-connected";
/** A copy of saved skills that this version of the game can't read completely. */
const BACKUP_KEY = "wildclass.skills-backup";

/** Whether it worked. A browser can forbid saving, and the game goes on without it. */
function store(key: string, text: string): boolean {
  try {
    localStorage.setItem(key, text);
    return true;
  } catch (error) {
    console.warn(`The game can't save ${key}`, error);
    return false;
  }
}

/** Remembers that the AI worked once, so that the next visit can connect by itself. */
export function rememberConnection(): void {
  store(CONNECTED_KEY, "yes");
}

/** Without this, the browser's permission prompt would greet every first-time visitor. */
export function wasConnected(): boolean {
  try {
    return localStorage.getItem(CONNECTED_KEY) === "yes";
  } catch {
    return false;
  }
}

/** Returns whether it worked. */
export function saveRun(saved: SavedRun): boolean {
  return store(RUN_KEY, writeRun(saved));
}

/** Returns whether it worked. */
export function saveCollection(collection: Collection): boolean {
  return store(SKILLS_KEY, writeCollection(collection));
}

/** Read it again right before a change, because another tab may have changed it. */
export function loadCollection(): Collection {
  try {
    const text = localStorage.getItem(SKILLS_KEY);
    if (text === null) return NO_COLLECTION;
    const { collection, isWhole } = readCollection(text);
    if (!isWhole) store(BACKUP_KEY, text);
    return collection;
  } catch {
    return NO_COLLECTION;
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

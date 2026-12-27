import { type Connection, checkConnection } from "./ollama";

const REMEMBER_KEY = "wildclass.ai-connected";

export const CONNECTION_MESSAGES: Readonly<Record<Connection, string>> = {
  connected: "The AI is connected, so you can go back to the game and play.",
  "model-missing":
    "Ollama is running, but the game's model isn't downloaded. Run the setup file again.",
  "origin-blocked":
    "Ollama is running, but it doesn't allow this website yet. Run the setup file.",
  "permission-denied":
    "Your browser is blocking the game from reaching this computer. Allow local network access in this site's settings, then try again.",
  unreachable: "Ollama isn't running, or it isn't installed yet.",
};

/**
 * Checks the AI and remembers success, so the next visit can connect by itself. A
 * later failure changes nothing, because Ollama is often just not running yet.
 */
export async function connect(): Promise<Connection> {
  const connection = await checkConnection();
  if (connection === "connected") localStorage.setItem(REMEMBER_KEY, "yes");
  return connection;
}

/** Without this, the browser's permission prompt would greet every first-time visitor. */
export function wasConnected(): boolean {
  return localStorage.getItem(REMEMBER_KEY) === "yes";
}

import { CONNECTION_MESSAGES, connect } from "./connection";
import { button, create } from "./dom";
import { warmUp } from "./ollama";

interface ConnectOptions {
  /** What the button says. */
  readonly label: string;
  /** What the player reads before they press it. */
  readonly text: string;
  /** Connects at once. When the AI is ready, the button says this and goes on. */
  readonly connectNow?: string;
}

/** Leads the player to a working AI, and only then goes on. */
export function connectView(
  { label, text, connectNow }: ConnectOptions,
  onReady: () => void,
): HTMLElement {
  const status = create("p", "", text);
  status.role = "status";
  let isReady = false;

  /** Returns what is wrong, or nothing when the AI is ready. */
  const wake = async (): Promise<string | undefined> => {
    status.textContent = "Looking for the AI on this computer…";
    const connection = await connect();
    if (connection !== "connected") return CONNECTION_MESSAGES[connection];
    status.textContent = "Waking up the AI. This can take a few minutes.";
    try {
      await warmUp();
      return undefined;
    } catch {
      return "The AI was found, but it didn't wake up. Try again, or restart Ollama first.";
    }
  };
  const go = async (): Promise<void> => {
    start.disabled = true;
    const problem = await wake();
    isReady = problem === undefined;
    status.textContent = problem ?? "The AI is ready.";
    start.disabled = false;
  };
  const start = button(label, () => {
    if (isReady) onReady();
    else void go().then(() => isReady && onReady());
  });
  if (connectNow) {
    void go().then(() => {
      if (isReady) start.textContent = connectNow;
    });
  }
  // In a new tab, so that a run on this page stays.
  const setup = create("a", "", "Help with the setup");
  setup.href = "./setup.html";
  setup.target = "_blank";
  return create(
    "section",
    "panel",
    status,
    create("div", "actions", start, setup),
  );
}

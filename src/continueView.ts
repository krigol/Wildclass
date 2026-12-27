import { actPlan } from "./acts";
import { asSign, onParchment } from "./art/painted";
import { button, create } from "./dom";
import { maxHealth } from "./fight";
import type { SavedRun } from "./savedRun";

/** Which sheet of parchment it is. */
const PAPER = 8000;

/** Offers to go on with the saved run, above the start of a new one. */
export function continueView(
  saved: SavedRun | "unreadable" | undefined,
  onContinue: (saved: SavedRun) => void,
): HTMLElement | undefined {
  if (!saved) return undefined;
  if (saved === "unreadable") {
    return onParchment(
      create(
        "p",
        "",
        "The game has changed since your last visit, so your saved run can't be continued. Sorry! You can start a new one.",
      ),
      PAPER,
    );
  }
  const { act, hero, route, path } = saved.run;
  const isWon = saved.stage.at === "won";
  const go = button(isWon ? "Collect your prize" : "Continue your run", () =>
    onContinue(saved),
  );
  go.dataset.key = "continue";
  asSign(go);
  return onParchment(
    create(
      "section",
      "",
      create(
        "h2",
        "",
        isWon ? "You won your last run!" : "Your run is waiting",
      ),
      create(
        "p",
        "",
        isWon
          ? "One more place for saved skills is yours, and you can still save a skill of that run."
          : `Act ${act}: ${actPlan(act).name}, step ${route.length} of ${path.length}. Level ${hero.level}, with ${hero.health} of ${maxHealth(hero)} health.`,
      ),
      create("div", "actions", go),
      create(
        "p",
        "",
        isWon
          ? "Starting a new run without collecting it loses both."
          : "Starting a new run replaces this one.",
      ),
    ),
    PAPER,
  );
}

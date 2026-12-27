import { asSign } from "./art/painted";
import type { PlaceName } from "./art/places";
import type { Cast } from "./art/scenery";
import { button, create } from "./dom";
import { feedbackUrl } from "./feedback";
import type { Fight } from "./fight";
import { gearCard } from "./gearView";
import {
  paintedCard,
  paintedNote,
  paintedTitle,
  scenicPage,
  signs,
  toldOn,
} from "./paintedView";
import type { Run } from "./run";
import { skillCard } from "./skillCard";

/** Which sheets of parchment they are. */
const PAPERS = { end: 50_000, report: 51_000, skills: 52_000, cores: 56_000 };

/** What a run came to, with the report that the player can send. */
export function endView(
  place: PlaceName,
  cast: Cast,
  { act, hero, route, path }: Run,
  { outcome, enemy, health }: Fight,
  /** How many skills the player can save by now. */
  places: number,
  report: readonly string[],
  onNewRun: () => void,
): HTMLElement {
  const isWon = outcome === "won";
  const again = button("New run", onNewRun);
  asSign(again);
  const page = scenicPage(
    place,
    cast,
    toldOn(
      PAPERS.end,
      create("h2", "", isWon ? "You won the run!" : "Your hero has fallen"),
      create(
        "p",
        "",
        isWon
          ? `${enemy.kind.name} is defeated, and you have ${health} health left. You now have ${places} places for saved skills.`
          : `${enemy.kind.name} won in act ${act}, step ${route.length} of ${path.length}, with ${enemy.health} health left.`,
      ),
      create("div", "actions", again),
    ),
    toldOn(
      PAPERS.end + 700,
      create(
        "p",
        "",
        "Feedback opens a short Google Form with the report of this run filled in. You don't need an account. You can also copy the report and paste it anywhere.",
      ),
      signs(feedbackLink(report), copyButton(report)),
    ),
  );
  page.classList.add("ending");
  const { skills, gear, level } = hero;
  page.append(
    paintedTitle("Your hero's skills"),
    create(
      "div",
      "cards",
      ...skills.map((skill, index) =>
        paintedCard(
          skillCard(skill, level),
          skill.types,
          PAPERS.skills + index * 700,
        ),
      ),
    ),
    ...(gear.length > 0
      ? [
          paintedTitle("The monster cores inside your slime"),
          create(
            "div",
            "cards",
            ...gear.map((piece, index) =>
              paintedCard(
                gearCard(piece, level),
                piece.types,
                PAPERS.cores + index * 700,
              ),
            ),
          ),
        ]
      : []),
    paintedNote(
      create(
        "details",
        "",
        create("summary", "", "See the report"),
        ...report.map((line) => create("p", "", line)),
      ),
      PAPERS.report,
    ),
  );
  return page;
}

/** Opens in a new tab, so the run's end screen stays. */
function feedbackLink(report: readonly string[]): HTMLAnchorElement {
  const link = create("a", "button", "Give feedback");
  link.href = feedbackUrl(report);
  link.target = "_blank";
  link.rel = "noopener";
  return link;
}

async function copyText(text: string): Promise<boolean> {
  try {
    // Without HTTPS there is no clipboard, so this throws.
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function copyButton(report: readonly string[]): HTMLButtonElement {
  const copy = button("Copy the report", () => {
    void copyText(report.join("\n")).then((copied) => {
      // The report is at the bottom of the page, where it can be selected.
      copy.textContent = copied ? "Copied" : "Failed, copy it from below";
    });
  });
  return copy;
}

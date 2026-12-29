import { eatingMoment } from "./art/eating";
import type { SlimeLook } from "./art/slime/slime";
import { button, create } from "./dom";
import type { ForgedGear, GearGoal } from "./forge";
import { describeGear, type Gear } from "./gear";
import { coreIcon, gearCard, paintedGearRow } from "./gearView";
import {
  paintedBanner,
  paintedCard,
  paintedNote,
  paintedPage,
  paintedTitle,
} from "./paintedView";
import { inSeconds } from "./timing";

const TITLES: Readonly<Record<GearGoal, string>> = {
  fits: "Made for you",
  wild: "Something strange",
};
const HINTS: Readonly<Record<GearGoal, string>> = {
  fits: "Feeds what you already do.",
  wild: "Bends a rule of the game.",
};

/** Which sheets of parchment they are. */
const PAPERS = { note: 30_000, forms: 31_000, eaten: 33_000 };

function describeOrigin({ gear, timing }: ForgedGear): string {
  // A run saved by an older version can still offer hand-made ones.
  if (!gear.byAi) return "Hand-made core.";
  const time = timing ? ` in ${inSeconds(timing.ms)}` : "";
  return `Designed by AI on this computer${time}.`;
}

function corePage(
  enemyName: string,
  ...content: readonly HTMLElement[]
): HTMLElement {
  // Some names already begin with it.
  const name = enemyName.replace(/^The /, "");
  const title = paintedTitle(`The core of the ${name}`);
  return paintedPage("cores column", "dusk", title, ...content);
}

/** The screen while the core is being made, or while the AI is gone. */
export function wakingView(
  enemyName: string,
  content: HTMLElement,
): HTMLElement {
  return corePage(enemyName, paintedNote(content, PAPERS.note));
}

/** Two forms of one core to choose from, after a win over a powerful monster. */
export function dropView(
  enemyName: string,
  level: number,
  known: readonly Gear[],
  forged: readonly ForgedGear[],
  /** Shows the skills that the core would work with. */
  lookUp: HTMLButtonElement,
  onSwallow: (gear: Gear) => void,
): HTMLElement {
  const cards = forged.map((piece, index) => {
    const { goal, gear } = piece;
    const consume = button("Consume it", () => onSwallow(gear));
    consume.ariaLabel = `Consume ${gear.name}`;
    const origin = create("p", "origin", describeOrigin(piece));
    const card = gearCard(gear, level, origin, consume);
    card.classList.add("offer");
    card.prepend(
      paintedBanner(TITLES[goal]),
      create("p", "hint", HINTS[goal]),
      coreIcon(gear),
    );
    return paintedCard(card, gear.types, PAPERS.forms + index * 700);
  });
  const intro = create(
    "p",
    "",
    "Few monsters grow strong enough to have a core, and this one did. Its essence can take two forms, and your slime can consume one. It works by itself from then on, together with every core you consumed before.",
  );
  return corePage(
    enemyName,
    ...paintedGearRow(known, level),
    paintedNote(create("div", "intro", intro, lookUp), PAPERS.note),
    create("div", "cards", ...cards),
  );
}

/** The slime eats the core. The player can go on at any time. */
export function eatingView(
  gear: Gear,
  look: SlimeLook,
  level: number,
  onContinue: () => void,
): HTMLElement {
  const effects = create("p", "", `${describeGear(gear, level).join(". ")}.`);
  const next = create("div", "", effects, button("Continue", onContinue));
  return create(
    "div",
    "painted eating",
    eatingMoment(gear, look).element,
    paintedTitle(`You consume ${gear.name}`),
    paintedNote(next, PAPERS.eaten),
  );
}

import { asSign, onParchment } from "./art/painted";
import { button, create } from "./dom";
import type { Fused } from "./fusion";
import { paintedCard, paintedTitle, signs } from "./paintedView";
import type { Fusion, Pair } from "./run";
import type { Skill } from "./skill";
import { skillCard } from "./skillCard";
import { type FailedWish, MAX_WISH_LENGTH } from "./wish";

/** Fusions for each level-up, as many as wishes. */
export const MAX_FUSIONS = 3;

/** Which sheets of parchment they are. */
const PAPERS = { invite: 51_000, form: 52_000, known: 53_000, made: 58_000 };

/** The way from the level-up to the fusions. */
export function fusionInvite(onOpen: () => void): HTMLElement {
  const open = button("Choose two skills", onOpen);
  asSign(open);
  return onParchment(
    create(
      "section",
      "invite",
      create("h2", "", "Fuse two skills"),
      create(
        "p",
        "",
        "They become one stronger skill with a new trick, and a skill place is free again.",
      ),
      open,
    ),
    PAPERS.invite,
  );
}

interface FusionActions {
  /** Why these two can't be fused, or nothing if they can. */
  readonly problemWith: (pair: Pair) => string | undefined;
  readonly onFuse: (pair: Pair, wish: string) => Promise<Fused | FailedWish>;
  readonly onChoose: (fusion: Fusion) => void;
  readonly onBack: () => void;
  /** Made before the game was closed. */
  readonly made: readonly Fusion[];
}

/**
 * Where the player picks two skills and sees what becomes of them. It works like a
 * wish: each try puts one more card in the row, and the two stay marked below. These
 * parts of a page can leave the screen and come back.
 */
export function fusionPanels(
  skills: readonly Skill[],
  level: number,
  { problemWith, onFuse, onChoose, onBack, made: earlier }: FusionActions,
): HTMLElement[] {
  let picked: number[] = [];
  let left = MAX_FUSIONS - earlier.length;
  let isBusy = false;

  const names = create("h2", "", "");
  const field = create("input", "");
  field.type = "text";
  field.id = "fusion-wish";
  field.maxLength = MAX_WISH_LENGTH;
  field.placeholder = "my shield should bite back";
  field.autocomplete = "off";
  const label = create("label", "", "If you like, say what you want from it");
  label.htmlFor = field.id;
  const submit = create("button", "", "Fuse");
  submit.type = "submit";
  asSign(submit);
  const form = create("form", "", label, field, submit);
  const status = create("p", "", `You have ${left} tries.`);
  status.role = "status";
  const results = create("div", "cards wish-cards fusions");

  const others = (index: number) =>
    [...skills.keys()].filter((other) => other !== index);
  /** Why this one can't be picked now, or nothing if it can. */
  const refusal = (index: number): string | undefined => {
    const [first] = picked;
    if (first !== undefined && picked.length === 1 && first !== index) {
      return problemWith([first, index]);
    }
    // Nobody should pick a skill first that goes with no other.
    const problems = others(index).map((other) => problemWith([index, other]));
    return problems.every(Boolean) ? problems[0] : undefined;
  };
  const picks = skills.map((skill, index) => {
    const pick = button("Pick", () => {
      if (picked.includes(index)) {
        picked = picked.filter((other) => other !== index);
      } else picked = picked.length < 2 ? [...picked, index] : [index];
      update();
    });
    const card = skillCard(skill, level, pick);
    paintedCard(card, skill.types, PAPERS.known + index * 700);
    return { skill, pick, card };
  });

  const pairOf = (): Pair | undefined => {
    const [first, second] = picked;
    return first === undefined || second === undefined
      ? undefined
      : [first, second];
  };
  const update = (): void => {
    const chosen = picked.map((index) => skills[index]?.name);
    names.textContent =
      [
        "Pick two of your skills",
        `${chosen[0]} and…`,
        `${chosen[0]} and ${chosen[1]}`,
      ][picked.length] ?? "";
    picks.forEach(({ skill, pick }, index) => {
      const isPicked = picked.includes(index);
      const problem = isPicked ? undefined : refusal(index);
      pick.textContent = problem ?? (isPicked ? "Picked" : "Pick");
      pick.ariaLabel = `${pick.textContent}: ${skill.name}`;
      pick.ariaPressed = String(isPicked);
      pick.disabled = isBusy || left <= 0 || problem !== undefined;
    });
    field.disabled = isBusy || left <= 0;
    submit.disabled = isBusy || left <= 0 || !pairOf();
  };

  const shown: Fusion[] = [];
  const addResult = (fusion: Fusion): void => {
    const { pair, skill } = fusion;
    const choose = button("Choose", () => onChoose(fusion));
    choose.ariaLabel = `Choose ${skill.name}`;
    const parts = pair.map((index) => skills[index]?.name).join(" + ");
    const card = skillCard(skill, level, choose);
    card.prepend(create("p", "hint parts", parts));
    const seed = PAPERS.made + shown.length * 700;
    results.prepend(paintedCard(card, skill.types, seed));
    shown.push(fusion);
    // The picked skills are marked below, so this only helps once there were others.
    const pairs = new Set(shown.map((one) => one.pair.toSorted().join()));
    results.classList.toggle("mixed", pairs.size > 1);
  };
  const showLeft = (): void => {
    status.textContent =
      left > 0
        ? `Take it, or try again with the same two or others. Tries left: ${left}.`
        : "That was your last try. Take one of these, or go back to the offers.";
  };
  if (earlier.length > 0) {
    earlier.forEach(addResult);
    picked = [...(earlier.at(-1)?.pair ?? [])];
    showLeft();
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const pair = pairOf();
    if (!pair || isBusy || left <= 0) return;
    isBusy = true;
    status.textContent = "The AI looks for what joins the two…";
    update();
    void onFuse(pair, field.value.trim()).then((result) => {
      isBusy = false;
      if ("problem" in result) {
        status.textContent = `This one didn't work out. ${result.problem} It didn't cost you a try.`;
        update();
        return;
      }
      left--;
      addResult({ pair, skill: result.skill });
      showLeft();
      update();
    });
  });
  update();
  const panel = create("section", "wish", names, form, status);
  return [
    paintedTitle("Fuse two skills"),
    onParchment(panel, PAPERS.form),
    results,
    create("div", "cards fusible", ...picks.map(({ card }) => card)),
    signs(button("Back to the offers", onBack)),
  ];
}

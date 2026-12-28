import { asSign, onParchment } from "./art/painted";
import { button, create } from "./dom";
import { FUSION_OPTIONS } from "./fusion";
import { paintedCard, paintedTitle, signs } from "./paintedView";
import type { Fusion, Pair } from "./run";
import type { Skill } from "./skill";
import { skillCard } from "./skillCard";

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
        "Choose one of three stronger skills that they could become. A skill place is free again.",
      ),
      open,
    ),
    PAPERS.invite,
  );
}

interface FusionActions {
  /** Why these two can't be fused, or nothing if they can. */
  readonly problemWith: (pair: Pair) => string | undefined;
  /** Makes the options that are missing, and returns a problem if some still are. */
  readonly onFuse: (
    pair: Pair,
    made: readonly Skill[],
    onMade: (skill: Skill) => void,
  ) => Promise<string | undefined>;
  readonly onChoose: (fusion: Fusion) => void;
  readonly onBack: () => void;
  /** Made before the game was closed. */
  readonly made: readonly Fusion[];
}

function isSamePair(one: Pair, other: Pair): boolean {
  return one.toSorted().join() === other.toSorted().join();
}

/**
 * Where the player picks two skills and sees the three skills that they could become.
 * A pair keeps its options, so picking it again shows the same ones. These parts of a
 * page can leave the screen and come back.
 */
export function fusionPanels(
  skills: readonly Skill[],
  level: number,
  { problemWith, onFuse, onChoose, onBack, made: earlier }: FusionActions,
): HTMLElement[] {
  const all = [...earlier];
  let picked: number[] = [...(all.at(-1)?.pair ?? [])];
  let isBusy = false;

  const names = create("h2", "", "");
  const status = create("p", "", "");
  status.role = "status";
  const more = button("Ask the AI again", () => void fusePicked());
  asSign(more);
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
      showOptions();
      // The options are above all skills, and may be out of sight from here.
      if (pairOf()) window.scrollTo(0, 0);
      if (pairOf() && !isComplete()) void fusePicked();
      else update();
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
      pick.disabled = isBusy || problem !== undefined;
    });
    more.hidden = isBusy || !pairOf() || isComplete();
  };

  const optionsOf = (pair: Pair) =>
    all.filter((fusion) => isSamePair(fusion.pair, pair));
  /** Pairs that have all the options they can have, which is rarely less than three. */
  const complete: Pair[] = [];
  const isComplete = (): boolean => {
    const pair = pairOf();
    if (!pair) return false;
    return (
      optionsOf(pair).length >= FUSION_OPTIONS ||
      complete.some((other) => isSamePair(other, pair))
    );
  };
  const addOption = (fusion: Fusion): void => {
    const { skill } = fusion;
    const choose = button("Choose", () => onChoose(fusion));
    choose.ariaLabel = `Choose ${skill.name}`;
    const card = skillCard(skill, level, choose);
    const seed = PAPERS.made + all.indexOf(fusion) * 700;
    results.append(paintedCard(card, skill.types, seed));
  };
  const showOptions = (): void => {
    results.replaceChildren();
    const pair = pairOf();
    if (pair) optionsOf(pair).forEach(addOption);
    status.textContent = !pair
      ? "You see three skills that they could become, and can take one."
      : isComplete()
        ? "Take one of these, or pick two others."
        : "Some of the options are still missing.";
  };
  const fusePicked = async (): Promise<void> => {
    const pair = pairOf();
    if (!pair || isBusy) return;
    isBusy = true;
    update();
    status.textContent = "The AI looks for new tricks in the two…";
    const made = optionsOf(pair).map(({ skill }) => skill);
    const problem = await onFuse(pair, made, (skill) => {
      const fusion = { pair, skill };
      all.push(fusion);
      addOption(fusion);
    });
    isBusy = false;
    if (problem === undefined) complete.push(pair);
    status.textContent =
      problem === undefined
        ? "Take one of these, or pick two others."
        : `The AI couldn't make all of them. ${problem}`;
    update();
  };
  showOptions();
  update();
  return [
    paintedTitle("Fuse two skills"),
    onParchment(create("section", "wish", names, status, more), PAPERS.form),
    results,
    create("div", "cards fusible", ...picks.map(({ card }) => card)),
    signs(button("Back to the offers", onBack)),
  ];
}

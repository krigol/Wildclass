import { asSign, onParchment } from "./art/painted";
import { button, create } from "./dom";
import { paintedCard } from "./paintedView";
import type { Skill } from "./skill";
import { skillCard } from "./skillCard";
import { type FailedWish, type GrantedWish, MAX_WISH_LENGTH } from "./wish";

/** Wishes for each level-up. A bad one can be reworded, but not forever. */
export const MAX_WISHES = 3;

/** Which sheets of parchment they are. */
const PAPER = 12000;
const CARD_PAPERS = 13000;

const EXAMPLES = [
  "wolves jump out when my ice breaks",
  "my burning enemies feed me health",
  "it gets better every time I use it",
] as const;

interface WishActions {
  readonly onWish: (wish: string) => Promise<GrantedWish | FailedWish>;
  readonly onChoose: (skill: Skill) => void;
  /** Skills from wishes made before the game was closed. */
  readonly granted: readonly Skill[];
  /** Shows the skills that the player has already. */
  readonly lookUp: HTMLButtonElement;
}

/**
 * Where the player asks for a skill in their own words. It keeps what was typed
 * and granted, so it can leave the screen and come back.
 */
export function wishPanel(
  level: number,
  { onWish, onChoose, granted: earlier, lookUp }: WishActions,
): HTMLElement {
  let left = MAX_WISHES - earlier.length;
  const field = create("input", "");
  field.type = "text";
  field.id = "wish";
  field.maxLength = MAX_WISH_LENGTH;
  field.placeholder = EXAMPLES[level % EXAMPLES.length] ?? EXAMPLES[0];
  field.autocomplete = "off";
  const label = create("label", "", "I want a skill where…");
  label.htmlFor = field.id;
  const submit = create("button", "", "Make my wish");
  submit.type = "submit";
  asSign(submit);
  asSign(lookUp);
  const form = create("form", "", label, field, submit);
  const status = create("p", "", `You have ${left} tries.`);
  status.role = "status";
  const granted = create("div", "cards wish-cards");

  const addCard = (skill: Skill) => {
    const choose = button("Choose", () => onChoose(skill));
    choose.ariaLabel = `Choose ${skill.name}`;
    const seed = CARD_PAPERS + granted.childElementCount * 700;
    granted.prepend(
      paintedCard(skillCard(skill, level, choose), skill.types, seed),
    );
  };
  const showLeft = (note = "") => {
    submit.disabled = left <= 0;
    field.disabled = left <= 0;
    const next =
      left > 0
        ? `Take it, or word it differently. Tries left: ${left}.`
        : "That was your last try. Take one of these, or one of the offers.";
    status.textContent = note ? `${note} ${next}` : next;
  };
  if (earlier.length > 0) {
    earlier.forEach(addCard);
    showLeft();
  }

  const showResult = (result: GrantedWish | FailedWish) => {
    if ("problem" in result) {
      status.textContent = `The AI couldn't turn that into a skill: ${result.problem}. This didn't cost you a try.`;
      return;
    }
    left--;
    addCard(result.skill);
    showLeft(result.note);
  };

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const wish = field.value.trim();
    if (!wish || left === 0 || submit.disabled) return;
    submit.disabled = true;
    status.textContent = "The AI is shaping your wish…";
    void onWish(wish).then((result) => {
      submit.disabled = false;
      showResult(result);
    });
  });
  const panel = create(
    "section",
    "wish",
    create("div", "wish-title", create("h2", "", "Make a wish"), lookUp),
    form,
    status,
  );
  return create("div", "", onParchment(panel, PAPER), granted);
}
